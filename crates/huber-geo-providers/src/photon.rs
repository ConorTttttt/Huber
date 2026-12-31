use crate::{
    ProviderConfig, Reported, SetupError, check_version,
    http::{Client, Reply},
};
use huber_geo::{Area, ErrorCode, Geocoder, LabelledPoint, Point, ReverseResult, SearchResult};
use serde::Deserialize;

const SEARCH_RESULTS: &str = "10";

/// Address search and labels from Photon's `/api` and `/reverse`.
///
/// Photon has no POST form, so the search text and point are in the URL it receives. It does
/// not log them as configured in `infra/geo-experimental`. A proxy placed in between might.
pub struct PhotonGeocoder {
    client: Client,
    config: ProviderConfig,
    language: String,
}

#[derive(Deserialize)]
struct Status {
    version: String,
    import_date: String,
}

#[derive(Deserialize)]
enum CollectionType {
    FeatureCollection,
}

#[derive(Deserialize)]
enum GeometryType {
    Point,
}

#[derive(Deserialize)]
struct Collection {
    #[serde(rename = "type")]
    _type: CollectionType,
    features: Vec<Feature>,
}

#[derive(Deserialize)]
struct Feature {
    geometry: Position,
    properties: Address,
}

#[derive(Deserialize)]
struct Position {
    #[serde(rename = "type")]
    _type: GeometryType,
    /// `[longitude, latitude]`
    coordinates: [f64; 2],
}

#[derive(Deserialize)]
struct Address {
    name: Option<String>,
    housenumber: Option<String>,
    street: Option<String>,
    district: Option<String>,
    city: Option<String>,
    postcode: Option<String>,
}

impl PhotonGeocoder {
    /// The `Provider` ID this adapter answers for.
    pub const ID: &str = "photon";

    /// `language` is the two-letter code for place names. The index must have been imported
    /// with it. Fails unless the provider answers now and runs the configured version.
    pub fn connect(config: ProviderConfig, language: &str) -> Result<Self, SetupError> {
        let valid = language.len() == 2 && language.bytes().all(|b| b.is_ascii_lowercase());
        if config.provider.id() != Self::ID || !valid {
            return Err(SetupError::InvalidConfig);
        }
        let geocoder = Self {
            client: Client::new(config.origin, config.limits)?,
            config,
            language: language.into(),
        };
        geocoder.check()?;
        Ok(geocoder)
    }

    /// Ask the provider for its version again, for example after it restarts.
    pub fn check(&self) -> Result<Reported, SetupError> {
        let status: Status = self.client.status().map_err(SetupError::Provider)?;
        let reported = Reported {
            software_version: status.version,
            data_time: status.import_date,
        };
        check_version(&self.config, reported)
    }
}

impl Geocoder for PhotonGeocoder {
    fn search(&self, text: &str, area: Area) -> Result<SearchResult, ErrorCode> {
        let (low, high) = (area.south_west(), area.north_east());
        let bounds = format!("{},{},{},{}", low.lon(), low.lat(), high.lon(), high.lat());
        let reply = self.client.get(
            "/api",
            &[
                ("q", text),
                ("bbox", &bounds),
                ("limit", SEARCH_RESULTS),
                ("lang", &self.language),
            ],
        )?;
        Ok(SearchResult {
            marketplace_id: self.config.market,
            results: places(reply)?,
            provider: self.config.provider.clone(),
        })
    }

    fn reverse(&self, point: Point) -> Result<ReverseResult, ErrorCode> {
        let reply = self.client.get(
            "/reverse",
            &[
                ("lat", &point.lat().to_string()),
                ("lon", &point.lon().to_string()),
                ("limit", "1"),
                ("lang", &self.language),
            ],
        )?;
        Ok(ReverseResult {
            marketplace_id: self.config.market,
            result: places(reply)?.into_iter().next(),
            provider: self.config.provider.clone(),
        })
    }
}

fn places(reply: Reply) -> Result<Vec<LabelledPoint>, ErrorCode> {
    if !reply.ok {
        return Err(ErrorCode::MalformedResponse);
    }
    let mut places = Vec::new();
    for feature in reply.json::<Collection>()?.features {
        let [lon, lat] = feature.geometry.coordinates;
        let point = Point::new(lat, lon).map_err(|_| ErrorCode::MalformedResponse)?;
        let label = label(feature.properties);
        // A place with no name or address cannot be offered to a person.
        if !label.is_empty() {
            places.push(LabelledPoint { point, label });
        }
    }
    Ok(places)
}

/// One line with the town, without repeats.
fn label(address: Address) -> String {
    let street = [address.housenumber, address.street];
    let street = street.into_iter().flatten().collect::<Vec<_>>().join(" ");
    let mut parts = Vec::<String>::new();
    for part in [
        address.name,
        Some(street),
        address.district,
        address.city,
        address.postcode,
    ] {
        // Anyone can edit map names, so drop characters that could disguise a label.
        let part: String = part
            .iter()
            .flat_map(|p| p.trim().chars())
            .filter(|c| {
                !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
            })
            .collect();
        if !part.is_empty() && !parts.contains(&part) {
            parts.push(part);
        }
    }
    parts.join(", ")
}
