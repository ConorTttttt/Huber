use crate::ErrorCode;
use serde::Deserialize;

const MAX_POINTS: usize = 10_000;
const MICRODEGREES: f64 = 1e6;
const EARTH_RADIUS_METRES: f64 = 6_371_008.8;

/// Finite WGS84 degrees.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(try_from = "RawPoint")]
pub struct Point {
    lat: f64,
    lon: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawPoint {
    lat: f64,
    lon: f64,
}

impl TryFrom<RawPoint> for Point {
    type Error = &'static str;
    fn try_from(raw: RawPoint) -> Result<Self, Self::Error> {
        Self::new(raw.lat, raw.lon).map_err(|_| "coordinate outside WGS84")
    }
}

impl Point {
    pub fn new(lat: f64, lon: f64) -> Result<Self, ErrorCode> {
        // NaN and infinities are in neither range.
        if (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon) {
            Ok(Self { lat, lon })
        } else {
            Err(ErrorCode::InvalidCoordinates)
        }
    }

    pub fn lat(self) -> f64 {
        self.lat
    }

    pub fn lon(self) -> f64 {
        self.lon
    }

    /// The same place, including both spellings of the antimeridian and of a pole.
    pub fn same_place(self, other: Self) -> bool {
        let same_lon =
            self.lon == other.lon || (self.lon.abs() == 180.0 && other.lon.abs() == 180.0);
        self.lat == other.lat && (same_lon || self.lat.abs() == 90.0)
    }

    /// Agreement to half a microdegree, with room for binary rounding of the decimals.
    pub(crate) fn matches(self, other: Self) -> bool {
        let close = |a: f64, b: f64| (a - b).abs() <= 0.5 / MICRODEGREES + 1e-12;
        close(self.lat, other.lat) && close(self.lon, other.lon)
    }

    /// Great-circle distance. Only for checking snaps. Never a road distance.
    pub(crate) fn straight_line_metres(self, other: Self) -> f64 {
        let (a, b) = (self.lat.to_radians(), other.lat.to_radians());
        let half_lat = ((b - a) / 2.0).sin();
        let half_lon = ((other.lon - self.lon).to_radians() / 2.0).sin();
        let h = half_lat * half_lat + a.cos() * b.cos() * half_lon * half_lon;
        2.0 * EARTH_RADIUS_METRES * h.sqrt().min(1.0).asin()
    }
}

/// Inclusive bounding box that is not empty and does not cross the antimeridian.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(try_from = "RawArea")]
pub struct Area {
    south_west: Point,
    north_east: Point,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawArea {
    west: f64,
    south: f64,
    east: f64,
    north: f64,
}

impl TryFrom<RawArea> for Area {
    type Error = &'static str;
    fn try_from(raw: RawArea) -> Result<Self, Self::Error> {
        let corner = |lat, lon| Point::new(lat, lon).map_err(|_| "coordinate outside WGS84");
        Self::new(corner(raw.south, raw.west)?, corner(raw.north, raw.east)?)
            .map_err(|_| "area is empty, inverted or wraps")
    }
}

impl Area {
    pub fn new(south_west: Point, north_east: Point) -> Result<Self, ErrorCode> {
        if south_west.lat < north_east.lat && south_west.lon < north_east.lon {
            Ok(Self {
                south_west,
                north_east,
            })
        } else {
            Err(ErrorCode::InvalidRequest)
        }
    }

    /// Live geocoders need the corners to send the box upstream.
    pub fn south_west(&self) -> Point {
        self.south_west
    }

    pub fn north_east(&self) -> Point {
        self.north_east
    }

    pub fn contains(&self, p: Point) -> bool {
        (self.south_west.lat..=self.north_east.lat).contains(&p.lat)
            && (self.south_west.lon..=self.north_east.lon).contains(&p.lon)
    }

    pub fn contains_area(&self, other: &Area) -> bool {
        self.contains(other.south_west) && self.contains(other.north_east)
    }
}

/// An ordered shape from origin to destination.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(
    tag = "format",
    content = "value",
    rename_all = "lowercase",
    deny_unknown_fields
)]
pub enum Geometry {
    Polyline6(Polyline6),
    GeoJson(LineString),
}

impl Geometry {
    pub fn points(&self) -> &[Point] {
        match self {
            Self::Polyline6(line) => &line.points,
            Self::GeoJson(line) => &line.0,
        }
    }

    /// First and last points. Both shapes hold at least two.
    pub(crate) fn ends(&self) -> (Point, Point) {
        let points = self.points();
        (points[0], points[points.len() - 1])
    }
}

/// Two-dimensional GeoJSON `LineString`.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(try_from = "RawLineString")]
pub struct LineString(Vec<Point>);

#[derive(Deserialize)]
enum LineStringType {
    LineString,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawLineString {
    #[serde(rename = "type")]
    _type: LineStringType,
    /// `[longitude, latitude]`
    coordinates: Vec<[f64; 2]>,
}

impl TryFrom<RawLineString> for LineString {
    type Error = &'static str;
    fn try_from(raw: RawLineString) -> Result<Self, Self::Error> {
        if !(2..=MAX_POINTS).contains(&raw.coordinates.len()) {
            return Err("LineString needs 2 to 10000 points");
        }
        raw.coordinates
            .into_iter()
            .map(|[lon, lat]| Point::new(lat, lon))
            .collect::<Result<_, _>>()
            .map(Self)
            .map_err(|_| "coordinate outside WGS84")
    }
}

/// Canonical precision-6 encoded polyline.
///
/// The bytes do not record their precision. An adapter may only pass through a string
/// that its provider protocol defines as precision 6.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(try_from = "String")]
pub struct Polyline6 {
    encoded: String,
    points: Vec<Point>,
}

impl TryFrom<String> for Polyline6 {
    type Error = &'static str;
    fn try_from(encoded: String) -> Result<Self, Self::Error> {
        let points = decode_polyline6(encoded.as_bytes()).ok_or("invalid polyline6")?;
        Ok(Self { encoded, points })
    }
}

impl Polyline6 {
    pub fn as_str(&self) -> &str {
        &self.encoded
    }
}

fn decode_polyline6(mut bytes: &[u8]) -> Option<Vec<Point>> {
    if bytes.len() > 12 * MAX_POINTS {
        return None;
    }
    let mut points = Vec::new();
    let (mut lat, mut lon) = (0i64, 0i64);
    while !bytes.is_empty() {
        lat += read_delta(&mut bytes)?;
        lon += read_delta(&mut bytes)?;
        if points.len() == MAX_POINTS {
            return None;
        }
        points.push(Point::new(lat as f64 / MICRODEGREES, lon as f64 / MICRODEGREES).ok()?);
    }
    (points.len() >= 2).then_some(points)
}

/// Read one signed delta of up to six groups, rejecting padded encodings.
fn read_delta(bytes: &mut &[u8]) -> Option<i64> {
    // A longitude delta can span 360 degrees. The sign takes the lowest bit.
    const MAX_ENCODED: i64 = 2 * 360_000_000;
    let mut encoded = 0;
    for group in 0..6 {
        let (&byte, rest) = bytes.split_first()?;
        *bytes = rest;
        let chunk = i64::from(byte.checked_sub(63).filter(|c| *c <= 63)?);
        let payload = chunk & 31;
        encoded |= payload << (5 * group);
        if chunk & 32 == 0 {
            if (group > 0 && payload == 0) || encoded > MAX_ENCODED {
                return None;
            }
            let magnitude = encoded >> 1;
            return Some(if encoded & 1 == 1 {
                !magnitude
            } else {
                magnitude
            });
        }
    }
    None
}
