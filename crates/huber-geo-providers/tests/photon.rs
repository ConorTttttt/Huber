//! Photon adapter against a mock. Nothing here says anything about real addresses.
mod mock;

use huber_geo::*;
use huber_geo_providers::{PhotonGeocoder, SetupError};
use mock::*;
use serde_json::{Value, json};
use std::time::Duration;

fn feature(lat: f64, lon: f64, properties: Value) -> Value {
    json!({"type": "Feature", "properties": properties,
           "geometry": {"type": "Point", "coordinates": [lon, lat]}})
}

fn collection(features: Value) -> Value {
    json!({"type": "FeatureCollection", "features": features})
}

fn station() -> Value {
    feature(
        54.0488,
        -2.8077,
        json!({
            "name": "Station", "street": "Meeting House Lane", "housenumber": "1", "district": "Lancaster",
            "city": "Lancaster", "postcode": "LA1 1NW", "osm_id": 1, "countrycode": "GB", "extra": {"a": "b"},
        }),
    )
}

fn connect(mock: &Mock) -> PhotonGeocoder {
    PhotonGeocoder::connect(config("photon", mock.address), "en").unwrap()
}

fn both(
    answer: impl Fn(&str) -> Answer + Send + Sync + 'static,
) -> [Result<Vec<LabelledPoint>, ErrorCode>; 2] {
    let mock = Mock::start(answer);
    let geocoder = connect(&mock);
    let rules = rules();
    [
        search(&geocoder, &rules, "station", rules.area).map(|r| r.results),
        reverse(&geocoder, &rules, point(54.05, -2.8)).map(|r| r.result.into_iter().collect()),
    ]
}

#[test]
fn search_sends_only_the_query_and_keeps_provider_order() {
    let bare = feature(
        54.05,
        -2.8,
        json!({"name": "Station Road", "city": "Morecambe"}),
    );
    let body = collection(json!([station(), bare]));
    let mock = Mock::start(move |_| Answer::ok(&body));
    let rules = rules();
    let found = search(&connect(&mock), &rules, " Café & 1+1 #é=? ", rules.area).unwrap();
    let labels: Vec<_> = found.results.iter().map(|r| r.label.as_str()).collect();
    assert_eq!(
        labels,
        [
            "Station, 1 Meeting House Lane, Lancaster, LA1 1NW",
            "Station Road, Morecambe"
        ]
    );
    assert_eq!(found.results[0].point, point(54.0488, -2.8077));
    assert_eq!(found.provider, provider("photon", "9.9.9-mock"));

    let request = mock.last_request();
    let line = request.lines().next().unwrap();
    let query = line
        .strip_prefix("GET /api?")
        .unwrap()
        .strip_suffix(" HTTP/1.1")
        .unwrap();
    let fields: Vec<_> = query.split('&').collect();
    assert_eq!(fields.len(), 4, "{query}");
    assert!(
        !fields[0].contains(['#', '+', ' ']) && fields[0].is_ascii(),
        "{query}"
    );
    assert!(fields[0].contains("%26") && fields[0].contains("%2B") && fields[0].contains("%C3%A9"));
    assert_eq!(fields[1].replace("%2C", ","), "bbox=-2.9,54,-2.7,54.1");
    assert_eq!(fields[2..], ["limit=10", "lang=en"]);
    assert!(!request.to_lowercase().contains("user-agent"));
}

#[test]
fn reverse_labels_the_nearest_place_or_none() {
    let body = collection(json!([station()]));
    let mock = Mock::start(move |_| Answer::ok(&body));
    let found = reverse(&connect(&mock), &rules(), point(54.05, -2.8)).unwrap();
    assert_eq!(found.result.unwrap().point, point(54.0488, -2.8077));
    assert!(
        mock.last_request()
            .starts_with("GET /reverse?lat=54.05&lon=-2.8&limit=1&lang=en HTTP/1.1")
    );

    assert_eq!(
        both(|_| Answer::ok(collection(json!([])))),
        [Ok(vec![]), Ok(vec![])]
    );
}

#[test]
fn faults_give_a_fixed_code_and_no_place() {
    let malformed = ErrorCode::MalformedResponse;
    for (name, body) in [
        ("truncated", "{\"type\":".to_owned()),
        ("html", "<html>".into()),
        ("array", "[]".into()),
        ("not a collection", json!({"type": "Feature", "features": []}).to_string()),
        ("no features", json!({"type": "FeatureCollection"}).to_string()),
        ("null features", collection(json!(null)).to_string()),
        ("latitude over 90", collection(json!([feature(91.0, 0.0, json!({"name": "A"}))])).to_string()),
        ("outside the area", collection(json!([feature(-2.8, 54.05, json!({"name": "A"}))])).to_string()),
        ("one ordinate", collection(json!([{"geometry": {"type": "Point", "coordinates": [1.0]}, "properties": {}}])).to_string()),
        ("a line", collection(json!([{"geometry": {"type": "LineString", "coordinates": [1.0, 2.0]}, "properties": {}}])).to_string()),
        ("not a number", collection(json!([station()])).to_string().replace("54.0488", "NaN")),
        ("numeric name", collection(json!([feature(54.05, -2.8, json!({"name": 7}))])).to_string()),
        ("long label", collection(json!([feature(54.05, -2.8, json!({"name": "a".repeat(513)}))])).to_string()),
        ("oversized", format!("{}{}", " ".repeat(600 * 1024), collection(json!([])))),
    ] {
        assert_eq!(both(move |_| Answer::ok(&body)), [Err(malformed), Err(malformed)], "{name}");
    }
    for (status, code) in [
        (302, malformed),
        (400, malformed),
        (429, ErrorCode::ProviderRateLimited),
        (500, ErrorCode::ProviderUnavailable),
    ] {
        let outcome = both(move |_| Answer::Status(status, collection(json!([])).to_string()));
        assert_eq!(outcome, [Err(code), Err(code)], "{status}");
    }
    let twenty_one = collection(json!(vec![station(); 21]));
    assert_eq!(both(move |_| Answer::ok(&twenty_one))[0], Err(malformed));
}

#[test]
fn labels_cannot_hide_text() {
    let body = collection(json!([
        feature(
            54.05,
            -2.8,
            json!({"name": "Bad\u{202e}\nplace", "city": " "})
        ),
        feature(54.05, -2.8, json!({"osm_id": 5})),
    ]));
    let [found, _] = both(move |_| Answer::ok(&body));
    let labels: Vec<_> = found.unwrap().into_iter().map(|p| p.label).collect();
    // The second place has no name or address, so it is left out.
    assert_eq!(labels, ["Badplace"]);
}

#[test]
fn slow_and_stopped_providers_fail() {
    let mock = Mock::start(|_| Answer::Trickle);
    let mut config = config("photon", mock.address);
    config.limits.deadline = Duration::from_millis(300);
    let geocoder = PhotonGeocoder::connect(config, "en").unwrap();
    let at = point(54.05, -2.8);
    assert_eq!(geocoder.reverse(at), Err(ErrorCode::Timeout));
    let address = mock.address;
    drop(mock);
    assert_eq!(geocoder.reverse(at), Err(ErrorCode::ProviderUnavailable));
    let _mock = Mock::on(address, |_| Answer::ok(collection(json!([station()]))));
    assert!(geocoder.reverse(at).unwrap().result.is_some());
}

#[test]
fn only_trusted_configuration_connects() {
    let mock = Mock::start(|_| Answer::ok("{}"));
    let connect = |id, version, language| {
        let mut config = config("photon", mock.address);
        config.provider = provider(id, version);
        PhotonGeocoder::connect(config, language).err()
    };
    assert_eq!(connect("photon", "9.9.9-mock", "es"), None);
    assert_eq!(
        connect("photon", "1.2.0", "es"),
        Some(SetupError::VersionMismatch)
    );
    assert_eq!(
        connect("valhalla", "9.9.9-mock", "es"),
        Some(SetupError::InvalidConfig)
    );
    for language in ["", "eng", "E1", "&a"] {
        assert_eq!(
            connect("photon", "9.9.9-mock", language),
            Some(SetupError::InvalidConfig)
        );
    }
}
