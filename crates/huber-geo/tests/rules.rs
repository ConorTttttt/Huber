//! Market-side rules: which routes may be priced, and what a failure returns.
use huber_core::fare::{FareError, FareQuote, PriceSheet};
use huber_geo::*;
use serde_json::{Value, json};

fn point(lat: f64, lon: f64) -> Point {
    Point::new(lat, lon).unwrap()
}
fn area(south: f64, west: f64, north: f64, east: f64) -> Area {
    Area::new(point(south, west), point(north, east)).unwrap()
}
/// Invented limits for these synthetic points, not an approved service area.
fn rules() -> ServiceRules {
    ServiceRules {
        market: 1,
        area: area(54.0, -2.9, 54.1, -2.7),
        max_snap_metres: 50,
    }
}
fn samples() -> Value {
    serde_json::from_str(include_str!("fixtures/geo-02/positive.json")).unwrap()
}
fn sample_route() -> Route {
    decode_route_response(&samples()["route_geojson"].to_string()).unwrap()
}
fn ends() -> (Point, Point) {
    (point(54.010123, -2.810456), point(54.023456, -2.820789))
}
fn lancaster() -> FareQuote {
    serde_json::from_str(include_str!("../../../fixtures/lancaster.json")).unwrap()
}
fn quote(outcome: Result<Route, ErrorCode>) -> Result<RoutedQuote, QuoteError> {
    let (from, to) = ends();
    let router = RecordedRouter::default().record(from, to, outcome);
    quote_route(&router, &rules(), lancaster().sheet, from, to)
}

/// Fails the test if a rule should have stopped the call first.
struct Unreachable;
impl Router for Unreachable {
    fn route(&self, _: Point, _: Point) -> Result<Route, ErrorCode> {
        panic!("the provider was called")
    }
}

#[test]
fn recorded_route_gives_the_existing_lancaster_fare() {
    for name in ["route_geojson", "route_polyline6"] {
        let route = decode_route_response(&samples()[name].to_string()).unwrap();
        let priced = quote(Ok(route.clone())).unwrap();
        assert_eq!(priced.quote, lancaster());
        assert_eq!(priced.quote.fare.total, 1295);
        assert_eq!(priced.route, route);
    }
}

#[test]
fn every_failure_code_gives_no_quote() {
    let mut seen = 0;
    for envelopes in samples()["failures"].as_object().unwrap().values() {
        for envelope in envelopes.as_array().unwrap() {
            let code = decode_route_response(&envelope.to_string()).unwrap_err();
            assert_eq!(quote(Err(code)), Err(QuoteError::Route(code)));
            seen += 1;
        }
    }
    assert_eq!(seen, 17);
    let garbage = decode_route_response("<html>502</html>");
    assert_eq!(
        quote(garbage),
        Err(QuoteError::Route(ErrorCode::MalformedResponse))
    );
}

#[test]
fn unrecorded_and_reversed_trips_are_not_guessed() {
    let (from, to) = ends();
    let router = RecordedRouter::default().record(from, to, Ok(sample_route()));
    assert_eq!(
        quote_route(&router, &rules(), lancaster().sheet, to, from),
        Err(QuoteError::Route(ErrorCode::ProviderUnavailable))
    );
}

#[test]
fn invalid_endpoints_never_reach_the_provider() {
    for (lat, lon) in [
        (f64::NAN, 0.0),
        (0.0, f64::INFINITY),
        (90.1, 0.0),
        (0.0, -180.1),
    ] {
        assert_eq!(Point::new(lat, lon), Err(ErrorCode::InvalidCoordinates));
    }
    let (from, to) = ends();
    let outside = point(53.99, -2.8);
    for (a, b, code) in [
        (outside, to, ErrorCode::OutsideServiceArea),
        (from, outside, ErrorCode::OutsideServiceArea),
        (from, from, ErrorCode::IdenticalEndpoints),
    ] {
        assert_eq!(
            quote_route(&Unreachable, &rules(), lancaster().sheet, a, b),
            Err(QuoteError::Route(code))
        );
    }
    assert!(point(15.0, -180.0).same_place(point(15.0, 180.0)));
    assert!(point(90.0, 0.0).same_place(point(90.0, 90.0)));
    assert!(!point(15.0, 0.0).same_place(point(15.0, 90.0)));
}

#[test]
fn service_area_is_inclusive() {
    let area = rules().area;
    assert!(area.contains(point(54.0, -2.9)) && area.contains(point(54.1, -2.7)));
    assert!(!area.contains(point(54.100001, -2.8)));
    assert!(Area::new(point(54.0, 179.0), point(54.1, -179.0)).is_err());
    assert!(Area::new(point(54.0, 1.0), point(54.0, 2.0)).is_err());
}

#[test]
fn snap_limit_allows_equality() {
    let mut route = sample_route();
    route.to_snap.snap_distance_metres = 50;
    assert!(quote(Ok(route.clone())).is_ok());
    route.to_snap.snap_distance_metres = 51;
    let excessive = Err(QuoteError::Route(ErrorCode::ExcessiveSnapDistance));
    assert_eq!(quote(Ok(route.clone())), excessive);
    route.to_snap = sample_route().to_snap;
    route.from_snap.snap_distance_metres = 51;
    assert_eq!(quote(Ok(route)), excessive);
}

fn with_geometry(value: Value) -> Route {
    Route {
        geometry: serde_json::from_value(value).unwrap(),
        ..sample_route()
    }
}

#[test]
fn geometry_must_meet_the_snapped_points() {
    let bad: Value = serde_json::from_str(include_str!("fixtures/geo-02/negative.json")).unwrap();
    let line = |coordinates: Value| {
        with_geometry(json!({"format": "geojson",
            "value": {"type": "LineString", "coordinates": coordinates}}))
    };
    // Half a microdegree is accepted. Anything more is a different place.
    assert!(
        quote(Ok(line(json!([
            [-2.8104565, 54.010123],
            [-2.820789, 54.023456]
        ]))))
        .is_ok()
    );
    for route in [
        line(json!([[-2.8104566, 54.010123], [-2.820789, 54.023456]])),
        line(json!([[-2.820789, 54.023456], [-2.810456, 54.010123]])),
        line(json!([[54.010123, -2.810456], [54.023456, -2.820789]])),
        with_geometry(json!({"format": "polyline6", "value": bad["mislabeled_polyline5"]})),
    ] {
        assert_eq!(
            quote(Ok(route)),
            Err(QuoteError::Route(ErrorCode::MalformedResponse))
        );
    }
}

#[test]
fn a_route_for_another_journey_is_not_priced() {
    // Consistent geometry and a small reported snap, but the road starts 1 km away.
    let elsewhere = json!([-2.810456, 54.019123]);
    let mut route = with_geometry(json!({"format": "geojson", "value": {
        "type": "LineString", "coordinates": [elsewhere, [-2.820789, 54.023456]]}}));
    route.from_snap.point = point(54.019123, -2.810456);
    let malformed = Err(QuoteError::Route(ErrorCode::MalformedResponse));
    assert_eq!(quote(Ok(route)), malformed);

    let mut route = sample_route();
    route.marketplace_id = 2;
    assert_eq!(quote(Ok(route)), malformed);
}

#[test]
fn a_snap_outside_the_service_area_is_refused() {
    let (from, to) = (point(54.0, -2.810456), ends().1);
    let snapped = point(53.9999, -2.810456); // About 11 m south of the boundary.
    let mut route = with_geometry(json!({"format": "geojson", "value": {
        "type": "LineString", "coordinates": [[-2.810456, 53.9999], [-2.820789, 54.023456]]}}));
    route.from_snap = Snap {
        point: snapped,
        snap_distance_metres: 12,
    };
    let router = RecordedRouter::default().record(from, to, Ok(route));
    assert_eq!(
        checked_route(&router, &rules(), from, to),
        Err(ErrorCode::OutsideServiceArea)
    );
}

#[test]
fn price_sheet_failures_give_no_quote() {
    let (from, to) = ends();
    let sheet = lancaster().sheet;
    assert_eq!(
        quote_route(
            &Unreachable,
            &rules(),
            PriceSheet { market: 2, ..sheet },
            from,
            to
        ),
        Err(QuoteError::WrongMarket)
    );
    let router = RecordedRouter::default().record(from, to, Ok(sample_route()));
    let invalid = PriceSheet {
        fee_bps: 10_001,
        ..sheet
    };
    assert_eq!(
        quote_route(&router, &rules(), invalid, from, to),
        Err(QuoteError::Fare(FareError::InvalidSheet))
    );
}

#[test]
fn address_lookups_stay_inside_their_area() {
    let samples = samples();
    let request = &samples["search_request"];
    let text = request["text"].as_str().unwrap();
    let within: Area = serde_json::from_value(request["area"].clone()).unwrap();
    let found: SearchResult = serde_json::from_value(samples["search_result"].clone()).unwrap();
    let unmatched: ReverseResult =
        serde_json::from_value(samples["reverse_result"].clone()).unwrap();
    let at = ends().0;
    let run = |outcome: SearchResult| {
        let geocoder = RecordedGeocoder::default().record_search(text, within, Ok(outcome));
        search(&geocoder, &rules(), &format!(" {text} "), within)
    };
    assert_eq!(run(found.clone()), Ok(found.clone()));
    let mut empty = found.clone();
    empty.results.clear();
    assert!(run(empty).is_ok());

    let mut wrong_market = found.clone();
    wrong_market.marketplace_id = 2;
    let mut too_many = found.clone();
    too_many.results = vec![found.results[0].clone(); 21];
    let mut outside = found.clone();
    outside.results[0].point = point(55.0, -2.8);
    let mut blank = found.clone();
    blank.results[0].label = " ".into();
    for outcome in [wrong_market, too_many, outside, blank] {
        assert_eq!(run(outcome), Err(ErrorCode::MalformedResponse));
    }

    let geocoder = RecordedGeocoder::default().record_reverse(at, Ok(unmatched.clone()));
    for text in [" ", &"x".repeat(257)] {
        assert_eq!(
            search(&geocoder, &rules(), text, within),
            Err(ErrorCode::InvalidRequest)
        );
    }
    assert_eq!(
        search(&geocoder, &rules(), text, area(53.0, -2.9, 54.1, -2.7)),
        Err(ErrorCode::OutsideServiceArea)
    );
    assert_eq!(reverse(&geocoder, &rules(), at), Ok(unmatched.clone()));
    assert_eq!(
        reverse(&geocoder, &rules(), point(55.0, -2.8)),
        Err(ErrorCode::OutsideServiceArea)
    );
    let mut stray = unmatched;
    stray.result = Some(LabelledPoint {
        point: point(55.0, -2.8),
        label: "Elsewhere".into(),
    });
    let geocoder = RecordedGeocoder::default().record_reverse(at, Ok(stray));
    assert_eq!(
        reverse(&geocoder, &rules(), at),
        Err(ErrorCode::MalformedResponse)
    );
}
