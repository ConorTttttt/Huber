//! PR #18's samples and the vectors its Python tests build from them.
use huber_geo::*;
use serde_json::{Value, json};

fn load(text: &str) -> Value {
    serde_json::from_str(text).unwrap()
}
fn good() -> Value {
    load(include_str!("fixtures/geo-02/positive.json"))
}
fn bad() -> Value {
    load(include_str!("fixtures/geo-02/negative.json"))
}
fn array(value: &Value) -> &Vec<Value> {
    let items = value.as_array().unwrap();
    assert!(!items.is_empty());
    items
}
fn decode(value: &Value) -> Result<Route, ErrorCode> {
    decode_route_response(&value.to_string())
}
fn geometry(value: &Value) -> Result<Geometry, serde_json::Error> {
    serde_json::from_str(&value.to_string())
}

#[test]
fn successful_samples_decode() {
    let good = good();
    for (name, profile) in [
        ("route_geojson", RoutingProfile::Auto),
        ("route_polyline6", RoutingProfile::Taxi),
    ] {
        let route = decode(&good[name]).unwrap();
        assert_eq!(route.marketplace_id, 1);
        assert_eq!(route.road_distance_metres.get(), 5200);
        assert_eq!(route.estimated_duration_seconds.get(), 840);
        assert_eq!(route.to_snap.snap_distance_metres, 3);
        assert_eq!(route.routing_profile, profile);
        assert_eq!(route.provider.id(), "recorded");
        assert_eq!(
            route.geometry.points(),
            [
                Point::new(54.010123, -2.810456).unwrap(),
                Point::new(54.023456, -2.820789).unwrap()
            ]
        );
    }
    serde_json::from_value::<RouteRequest>(good["route_request"].clone()).unwrap();
    let found: SearchResult = serde_json::from_value(good["search_result"].clone()).unwrap();
    assert_eq!(found.results[0].label, "Synthetic pickup A");
    let found: ReverseResult = serde_json::from_value(good["reverse_result"].clone()).unwrap();
    assert_eq!(found.result, None);
    let mut missing = good["reverse_result"].clone();
    missing.as_object_mut().unwrap().remove("result");
    assert!(serde_json::from_value::<ReverseResult>(missing).is_err());
}

#[test]
fn failure_samples_keep_their_code_and_status() {
    let good = good();
    let mut seen = 0;
    for (status, envelopes) in good["failures"].as_object().unwrap() {
        for envelope in array(envelopes) {
            let code: ErrorCode =
                serde_json::from_value(envelope["error"]["code"].clone()).unwrap();
            assert_eq!(decode(envelope), Err(code));
            assert_eq!(code.http_status().to_string(), *status);
            seen += 1;
        }
    }
    assert_eq!(seen, 17);
    // A code outside the list, a leaked detail or a metric beside an error is malformed.
    for envelope in array(&bad()["error_envelopes"]) {
        assert_eq!(
            decode(envelope),
            Err(ErrorCode::MalformedResponse),
            "{envelope}"
        );
    }
}

#[test]
fn marketplace_ids_are_canonical() {
    for id in [0, 1, (1 << 53) + 1, u64::MAX] {
        assert_eq!(parse_marketplace_id(&id.to_string()), Ok(id));
    }
    for id in ["", "+1", " 1", "1 ", "00", "\u{0661}"] {
        assert!(parse_marketplace_id(id).is_err(), "{id:?}");
    }
    for id in array(&bad()["marketplace_ids"]) {
        let mut route = good()["route_geojson"].clone();
        route["marketplace_id"] = id.clone();
        assert_eq!(decode(&route), Err(ErrorCode::MalformedResponse), "{id}");
    }
}

#[test]
fn wire_metrics_are_bounded() {
    let (good, bad) = (good(), bad());
    for field in ["road_distance_metres", "estimated_duration_seconds"] {
        for value in array(&bad["road_metrics"]) {
            let mut route = good["route_geojson"].clone();
            route[field] = value.clone();
            assert_eq!(
                decode(&route),
                Err(ErrorCode::MalformedResponse),
                "{field} {value}"
            );
        }
    }
    for value in array(&bad["snap_metrics"]) {
        for snap in ["from_snap", "to_snap"] {
            let mut route = good["route_geojson"].clone();
            route[snap]["snap_distance_metres"] = value.clone();
            assert_eq!(
                decode(&route),
                Err(ErrorCode::MalformedResponse),
                "{snap} {value}"
            );
        }
    }
    let mut upper = good["route_geojson"].clone();
    upper["road_distance_metres"] = json!(u32::MAX);
    upper["estimated_duration_seconds"] = json!(u32::MAX);
    upper["to_snap"]["snap_distance_metres"] = json!(u32::MAX);
    assert!(decode(&upper).is_ok());
}

#[test]
fn provider_metrics_round_up_exactly() {
    for (text, expected) in [
        ("0.00001", 1),
        ("5199.01", 5200),
        ("839.99", 840),
        ("4294967294.00001", u32::MAX),
        ("4294967295", u32::MAX),
        ("4294967295.000", u32::MAX),
        ("5.2e3", 5200),
        ("52E+2", 5200),
        ("520000e-2", 5200),
        ("0.0052e6", 5200),
        ("1e-400", 1),
        // Rounds to 5200 as an f64, which would lose the extra metre.
        ("5200.0000000000000000001", 5201),
    ] {
        assert_eq!(ceil_metric(text, false), Ok(expected), "{text}");
    }
    for zero in ["0", "0.000", "-0", "0e9"] {
        assert_eq!(ceil_metric(zero, true), Ok(0), "{zero}");
        assert!(ceil_metric(zero, false).is_err(), "{zero}");
    }
    let mut rejected: Vec<String> = [
        "",
        " 1",
        "1\n",
        "01",
        "1.",
        ".5",
        "+1",
        "true",
        "null",
        "\"1\"",
        "1e10",
        "1e99999999999999999999",
        "-1e-400",
    ]
    .map(String::from)
    .into();
    for text in array(&bad()["provider_numbers"]) {
        rejected.push(text.as_str().unwrap().into());
    }
    for text in rejected {
        assert_eq!(
            ceil_metric(&text, true),
            Err(ErrorCode::MalformedResponse),
            "{text:?}"
        );
    }
}

#[test]
fn geometry_is_strict() {
    let line = |n: usize| {
        json!({"format": "geojson", "value": {
        "type": "LineString", "coordinates": vec![[0, 0]; n]}})
    };
    let poly = |s: String| json!({"format": "polyline6", "value": s});
    let mut rejected = array(&bad()["geometries"]).clone();
    rejected.extend([
        poly("?".repeat(2 * 10_001)),
        poly("?".repeat(120_001)),
        poly("~~~~~~????".into()),
        poly("??".into()),
        poly(String::new()),
        line(10_001),
        json!({"format": "geojson", "value": {"type": "LineString",
            "coordinates": [[0, 0], [1, 1]], "bbox": []}}),
    ]);
    for (index, value) in rejected.iter().enumerate() {
        assert!(geometry(value).is_err(), "geometry {index}");
    }
    assert_eq!(
        geometry(&poly("?".repeat(20_000))).unwrap().points().len(),
        10_000
    );
    assert_eq!(geometry(&line(10_000)).unwrap().points().len(), 10_000);
    assert!(
        geometry(&json!({"format": "geojson", "value": {"type": "LineString",
        "coordinates": [[-180, -90], [180, 90]]}}))
        .is_ok()
    );
}

#[test]
fn geometry_does_not_depend_on_key_order() {
    let line = r#"{"value":{"coordinates":[[0,0],[1,1]],"type":"LineString"},"format":"geojson"}"#;
    assert!(serde_json::from_str::<Geometry>(line).is_ok());
    let extra = r#"{"value":"????","format":"polyline6","precision":5}"#;
    assert!(serde_json::from_str::<Geometry>(extra).is_err());
}

#[test]
fn metadata_is_required() {
    let good = good();
    for field in [
        "id",
        "software_version",
        "map_dataset_version",
        "map_attribution",
    ] {
        let mut route = good["route_geojson"].clone();
        route["provider"].as_object_mut().unwrap().remove(field);
        assert!(decode(&route).is_err(), "{field}");
        for invalid in [json!(""), json!(" "), json!("x".repeat(513))] {
            route["provider"][field] = invalid;
            assert!(decode(&route).is_err(), "{field}");
        }
    }
    let mut route = good["route_geojson"].clone();
    route["routing_profile"] = json!("walking");
    assert!(decode(&route).is_err());
    let mut route = good["route_geojson"].clone();
    route["fare"] = json!(0);
    assert!(decode(&route).is_err());
}
