//! Valhalla adapter against a mock. Nothing here says anything about real roads.
mod mock;

use huber_core::fare::PriceSheet;
use huber_geo::*;
use huber_geo_providers::{Limits, Origin, SetupError, ValhallaRouter};
use mock::*;
use serde_json::{Value, json};
use std::{
    net::TcpListener,
    sync::atomic::Ordering::SeqCst,
    time::{Duration, Instant},
};

const FROM: (f64, f64) = (54.0472, -2.7988);
const TO: (f64, f64) = (54.0488, -2.8077);
/// On the synthetic road, a few metres from each request.
const ROAD: [(f64, f64); 3] = [(54.04722, -2.79884), (54.048, -2.803), (54.04882, -2.80768)];

fn good() -> Value {
    valhalla(json!(0.61), json!(85.2), &ROAD)
}

fn ask(router: &ValhallaRouter) -> Result<Route, ErrorCode> {
    let (from, to) = (point(FROM.0, FROM.1), point(TO.0, TO.1));
    let route = checked_route(router, &rules(), from, to);
    // The Market's own entry point must agree: a price needs a route.
    let lancaster: Value =
        serde_json::from_str(include_str!("../../../fixtures/lancaster.json")).unwrap();
    let sheet: PriceSheet = serde_json::from_value(lancaster["sheet"].clone()).unwrap();
    let quote = quote_route(router, &rules(), sheet, from, to);
    match (&route, quote) {
        (Ok(a), Ok(b)) => assert_eq!(*a, b.route),
        (Err(a), Err(QuoteError::Route(b))) => assert_eq!(*a, b),
        (a, b) => panic!("{a:?} but the quote was {b:?}"),
    }
    route
}

fn route_from(answer: impl Fn(&str) -> Answer + Send + Sync + 'static) -> Result<Route, ErrorCode> {
    let mock = Mock::start(answer);
    ask(&ValhallaRouter::connect(config("valhalla", mock.address)).unwrap())
}

#[test]
fn a_good_answer_is_converted_exactly() {
    let mock = Mock::start(|_| Answer::ok(good()));
    let route = ask(&ValhallaRouter::connect(config("valhalla", mock.address)).unwrap()).unwrap();
    assert_eq!(route.road_distance_metres.get(), 610);
    assert_eq!(route.estimated_duration_seconds.get(), 86);
    assert_eq!(route.geometry.points().len(), 3);
    // 3.4 m and 2.6 m, rounded up.
    assert_eq!(route.from_snap.snap_distance_metres, 4);
    assert_eq!(route.to_snap.snap_distance_metres, 3);
    assert_eq!(route.provider, provider("valhalla", "9.9.9-mock"));
    assert_eq!(route.routing_profile, RoutingProfile::Auto);

    let request = mock.last_request();
    let (head, body) = request.split_once("\r\n\r\n").unwrap();
    // No point may be in the URL, which Valhalla logs.
    assert!(head.starts_with("POST /route HTTP/1.1\r\n"), "{head}");
    assert_eq!(
        serde_json::from_str::<Value>(body).unwrap(),
        json!({
            "locations": [
                {"lat": FROM.0, "lon": FROM.1, "type": "break"},
                {"lat": TO.0, "lon": TO.1, "type": "break"},
            ],
            "costing": "auto", "units": "kilometers",
            "shape_format": "polyline6", "directions_type": "none",
        })
    );
}

/// The pending `upstream-*` cases in `fixtures/geo-02/fault-cases.jsonl`, in process. The HTTP
/// envelope they also describe belongs to the WP4b facade.
#[test]
fn every_adapter_fault_case_gives_its_contract_code() {
    let mut seen = 0;
    for line in include_str!("../../../fixtures/geo-02/fault-cases.jsonl").lines() {
        let case: Value = serde_json::from_str(line).unwrap();
        if case["fault_mode"] != "adapter_through_upstream" {
            continue;
        }
        seen += 1;
        let fault = case["params"]["fault"].as_str().unwrap().to_owned();
        let name = fault.clone();
        let mock = Mock::start(move |_| match fault.as_str() {
            "malformed-json" => Answer::ok("{\"trip\":"),
            "wrong-response-type" => Answer::ok("[]"),
            "nan" => Answer::ok(good().to_string().replace("0.61", "NaN")),
            "infinity" => Answer::ok(good().to_string().replace("0.61", "Infinity")),
            "missing-metrics" => {
                let mut body = good();
                body["trip"]["summary"] = json!({"time": 85.2});
                Answer::ok(body)
            }
            "invalid-geometry" => Answer::ok(valhalla(
                json!(0.61),
                json!(85.2),
                &[(140.0, 54.0), ROAD[2]],
            )),
            // Valhalla has no separate waypoints. Snaps come from the leg's shape.
            "missing-waypoints" => {
                let mut body = good();
                body["trip"]["legs"] = json!([]);
                Answer::ok(body)
            }
            "slow-response" => {
                Answer::After(Duration::from_millis(350), Box::new(Answer::ok(good())))
            }
            "timeout" => Answer::After(Duration::from_secs(2), Box::new(Answer::ok(good()))),
            "connection-refused" => Answer::ok(good()),
            http => Answer::Status(
                http.strip_prefix("http-").unwrap().parse().unwrap(),
                "{}".into(),
            ),
        });
        let mut config = config("valhalla", mock.address);
        if name == "timeout" {
            config.limits.deadline = Duration::from_millis(300);
        }
        let router = ValhallaRouter::connect(config).unwrap();
        if name == "connection-refused" {
            drop(mock);
        }
        let outcome = ask(&router);
        if case["expected"]["status"] == "route" {
            assert!(outcome.is_ok(), "{name}: {outcome:?}");
            continue;
        }
        let expected = &case["expected"]["errors"][0];
        let code = outcome.expect_err(&name);
        assert_eq!(
            code,
            ErrorCode::deserialize_from(&expected["code"]),
            "{name}"
        );
        assert_eq!(json!(code.http_status()), expected["http_status"], "{name}");
    }
    assert_eq!(seen, 14);
}

trait FromCode {
    fn deserialize_from(code: &Value) -> ErrorCode;
}
impl FromCode for ErrorCode {
    fn deserialize_from(code: &Value) -> ErrorCode {
        serde_json::from_value(code.clone()).unwrap()
    }
}

#[test]
fn untrustworthy_routes_are_refused() {
    let edit = |pointer: &str, value: Value| {
        let mut body = good();
        *body.pointer_mut(pointer).unwrap() = value;
        body
    };
    let shape = |points: &[(f64, f64)]| valhalla(json!(0.61), json!(85.2), points);
    let length = "/trip/summary/length";
    let time = "/trip/summary/time";
    let leg = good()["trip"]["legs"][0].clone();
    let malformed = ErrorCode::MalformedResponse;
    for (name, body, expected) in [
        ("empty object", json!({}), malformed),
        ("no trip", json!({"trip": null}), malformed),
        ("failed status", edit("/trip/status", json!(1)), malformed),
        ("miles", edit("/trip/units", json!("miles")), malformed),
        ("two legs", edit("/trip/legs", json!([leg, leg])), malformed),
        (
            "empty shape",
            edit("/trip/legs/0/shape", json!("")),
            malformed,
        ),
        ("one point", shape(&ROAD[..1]), malformed),
        (
            "bad characters",
            edit("/trip/legs/0/shape", json!("!!!!")),
            malformed,
        ),
        (
            "latitude over 90",
            shape(&[ROAD[0], (91.0, -2.8)]),
            malformed,
        ),
        ("zero distance", edit(length, json!(0.0)), malformed),
        ("negative distance", edit(length, json!(-0.61)), malformed),
        ("text distance", edit(length, json!("0.61")), malformed),
        (
            "distance over u32",
            edit(length, json!(4294967.296)),
            malformed,
        ),
        (
            "metres sent as kilometres",
            edit(length, json!(610)),
            malformed,
        ),
        (
            "far shorter than the line",
            edit(length, json!(0.05)),
            malformed,
        ),
        ("zero duration", edit(time, json!(0)), malformed),
        ("negative duration", edit(time, json!(-85.2)), malformed),
        ("null duration", edit(time, json!(null)), malformed),
        (
            "minutes sent as seconds",
            edit(time, json!(1.42)),
            malformed,
        ),
        (
            "start 100 m away",
            shape(&[(54.0481, -2.7988), ROAD[1], ROAD[2]]),
            ErrorCode::ExcessiveSnapDistance,
        ),
        (
            "end 100 m away",
            shape(&[ROAD[0], ROAD[1], (54.0497, -2.8077)]),
            ErrorCode::ExcessiveSnapDistance,
        ),
        (
            "reversed",
            shape(&[ROAD[2], ROAD[1], ROAD[0]]),
            ErrorCode::ExcessiveSnapDistance,
        ),
    ] {
        let outcome = route_from(move |_| Answer::ok(&body));
        assert_eq!(outcome, Err(expected), "{name}");
    }
    // Latitude and longitude swapped, and the same string read at the wrong precision.
    let swapped = ROAD.map(|(lat, lon)| (lon, lat));
    let tenfold = ROAD.map(|(lat, lon)| (lat / 10.0, lon / 10.0));
    for points in [swapped, tenfold] {
        assert!(route_from(move |_| Answer::ok(shape(&points))).is_err());
    }
}

#[test]
fn only_valhallas_no_route_codes_mean_no_route() {
    for (status, body, expected) in [
        (
            400,
            json!({"error_code": 171, "error": "No suitable edges near location"}),
            ErrorCode::NoRoute,
        ),
        (400, json!({"error_code": 170}), ErrorCode::NoRoute),
        (400, json!({"error_code": 442}), ErrorCode::NoRoute),
        (
            400,
            json!({"error_code": 100}),
            ErrorCode::MalformedResponse,
        ),
        (
            400,
            json!({"error": "no code"}),
            ErrorCode::MalformedResponse,
        ),
        (
            404,
            json!({"error_code": 106}),
            ErrorCode::MalformedResponse,
        ),
        (401, json!({}), ErrorCode::ProviderAuthenticationFailed),
        (403, json!({}), ErrorCode::ProviderAuthorisationFailed),
        (504, json!({}), ErrorCode::ProviderUnavailable),
        (204, json!({}), ErrorCode::MalformedResponse),
    ] {
        let text = body.to_string();
        let outcome = route_from(move |_| Answer::Status(status, text.clone()));
        assert_eq!(outcome, Err(expected), "{status} {body}");
    }
}

#[test]
fn broken_transport_never_gives_a_route() {
    let raw = |bytes: String| route_from(move |_| Answer::Raw(bytes.clone().into_bytes()));
    let body = good().to_string();
    assert_eq!(
        raw("garbage\r\n\r\n".into()),
        Err(ErrorCode::MalformedResponse)
    );
    // Stops halfway through a body that claims to be longer.
    assert!(
        raw(format!(
            "HTTP/1.1 200 OK\r\nContent-Length: 9999\r\n\r\n{body}"
        ))
        .is_err()
    );
    assert_eq!(raw(String::new()), Err(ErrorCode::ProviderUnavailable));
    let padding = " ".repeat(600 * 1024);
    assert_eq!(
        route_from(move |_| Answer::ok(format!("{padding}{}", good()))),
        Err(ErrorCode::MalformedResponse)
    );
    let deep = "[".repeat(100_000);
    assert_eq!(
        route_from(move |_| Answer::ok(&deep)),
        Err(ErrorCode::MalformedResponse)
    );
}

#[test]
fn redirects_are_not_followed() {
    let target = Mock::start(|_| Answer::ok(good()));
    let location = target.address;
    for status in [301, 302, 303, 307, 308] {
        let redirect = format!(
            "HTTP/1.1 {status} Moved\r\nLocation: http://{location}/route\r\nContent-Length: 0\r\n\r\n"
        );
        let outcome = route_from(move |_| Answer::Raw(redirect.clone().into_bytes()));
        assert_eq!(outcome, Err(ErrorCode::MalformedResponse), "{status}");
    }
    assert_eq!(target.count(), 0);
}

#[test]
fn the_deadline_covers_a_trickling_body() {
    let mock = Mock::start(|_| Answer::Trickle);
    let mut config = config("valhalla", mock.address);
    config.limits.deadline = Duration::from_millis(300);
    let router = ValhallaRouter::connect(config).unwrap();
    let (from, to) = (point(FROM.0, FROM.1), point(TO.0, TO.1));
    let started = Instant::now();
    assert_eq!(router.route(from, to), Err(ErrorCode::Timeout));
    assert!(started.elapsed() < Duration::from_millis(1000));
}

#[test]
fn a_restarted_provider_is_used_again() {
    let mock = Mock::start(|_| Answer::ok(good()));
    let address = mock.address;
    let router = ValhallaRouter::connect(config("valhalla", address)).unwrap();
    assert!(ask(&router).is_ok());
    drop(mock);
    assert_eq!(ask(&router), Err(ErrorCode::ProviderUnavailable));
    assert_eq!(
        router.check(),
        Err(SetupError::Provider(ErrorCode::ProviderUnavailable))
    );
    let _mock = Mock::on(address, |_| Answer::ok(good()));
    assert!(ask(&router).is_ok());
    assert_eq!(router.check().unwrap().software_version, "9.9.9-mock");
}

#[test]
fn excess_calls_are_refused_without_reaching_the_provider() {
    let (from, to) = (point(FROM.0, FROM.1), point(TO.0, TO.1));
    let slow = || Answer::After(Duration::from_millis(400), Box::new(Answer::ok(good())));
    let mock = Mock::start(move |_| slow());
    let mut busy = config("valhalla", mock.address);
    busy.limits.max_in_flight = 1;
    let router = ValhallaRouter::connect(busy).unwrap();
    std::thread::scope(|s| {
        let first = s.spawn(|| router.route(from, to));
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(router.route(from, to), Err(ErrorCode::RateLimited));
        assert!(first.join().unwrap().is_ok());
    });
    // The place is free again, also after a failure.
    assert!(router.route(from, to).is_ok());
    assert_eq!(mock.count(), 2);

    let mock = Mock::start(|_| Answer::Status(500, "{}".into()));
    let mut few = config("valhalla", mock.address);
    few.limits.max_per_second = 3;
    few.limits.max_in_flight = 1;
    let router = ValhallaRouter::connect(few).unwrap();
    std::thread::sleep(Duration::from_millis(1000));
    let codes: Vec<_> = (0..5)
        .map(|_| router.route(from, to).unwrap_err())
        .collect();
    assert_eq!(codes[..3], [ErrorCode::ProviderUnavailable; 3]);
    assert_eq!(codes[3..], [ErrorCode::RateLimited; 2]);
    assert_eq!(mock.count(), 3);
    std::thread::sleep(Duration::from_millis(1000));
    assert_eq!(router.route(from, to), Err(ErrorCode::ProviderUnavailable));
}

#[test]
fn health_checks_have_their_own_small_allowance() {
    let limited = Err(SetupError::Provider(ErrorCode::RateLimited));
    let (from, to) = (point(FROM.0, FROM.1), point(TO.0, TO.1));
    let mock = Mock::start(|_| Answer::ok(good()));
    let mut few = config("valhalla", mock.address);
    few.limits.max_per_second = 1;
    let router = ValhallaRouter::connect(few).unwrap();
    std::thread::sleep(Duration::from_millis(1000));

    // Used-up lookups do not make a working provider look down.
    assert!(router.route(from, to).is_ok());
    assert_eq!(router.route(from, to), Err(ErrorCode::RateLimited));
    let sent = mock.health_checks.load(SeqCst);
    let outcomes: Vec<_> = (0..20).map(|_| router.check()).collect();
    assert!(outcomes[..5].iter().all(Result::is_ok));
    assert!(outcomes[5..].iter().all(|o| *o == limited));
    assert_eq!(mock.health_checks.load(SeqCst) - sent, 5);

    // A flood of checks does not use up lookups, and only one runs at a time.
    std::thread::sleep(Duration::from_millis(1000));
    mock.health_delay.store(400, SeqCst);
    std::thread::scope(|s| {
        let first = s.spawn(|| router.check());
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(router.check(), limited);
        assert!(router.route(from, to).is_ok());
        assert!(first.join().unwrap().is_ok());
    });
    assert_eq!(mock.health_checks.load(SeqCst) - sent, 6);
}

#[test]
fn only_trusted_configuration_connects() {
    let origin = |text: &str| text.parse().map(Origin::loopback).unwrap();
    assert!(origin("127.0.0.1:18002").is_ok() && origin("[::1]:18002").is_ok());
    for text in [
        "0.0.0.0:80",
        "10.0.0.1:80",
        "8.8.8.8:80",
        "169.254.169.254:80",
        "127.0.0.1:0",
        "[::ffff:127.0.0.1]:80",
    ] {
        assert_eq!(origin(text), Err(SetupError::ForbiddenOrigin), "{text}");
    }
    let private = |text: &str| text.parse().map(Origin::private_network).unwrap();
    for text in [
        "10.0.0.1:80",
        "172.16.0.2:80",
        "192.168.1.1:80",
        "[fd00::1]:80",
    ] {
        assert!(private(text).is_ok(), "{text}");
    }
    for text in [
        "8.8.8.8:80",
        "169.254.169.254:80",
        "172.32.0.1:80",
        "127.0.0.1:80",
        "[fe80::1]:80",
        "[2001:db8::1]:80",
        "[::ffff:10.0.0.1]:80",
        "[fd00::1%2]:80",
    ] {
        assert_eq!(private(text), Err(SetupError::ForbiddenOrigin), "{text}");
    }

    let mock = Mock::start(|_| Answer::ok(good()));
    let base = || config("valhalla", mock.address);
    let refused = |config| ValhallaRouter::connect(config).err().unwrap();
    let limits = base().limits;
    for limits in [
        Limits {
            deadline: Duration::ZERO,
            ..limits
        },
        Limits {
            deadline: Duration::from_secs(31),
            ..limits
        },
        Limits {
            max_in_flight: 0,
            ..limits
        },
        Limits {
            max_per_second: 0,
            ..limits
        },
    ] {
        let mut config = base();
        config.limits = limits;
        assert_eq!(refused(config), SetupError::InvalidConfig);
    }
    let mut wrong = base();
    wrong.provider = provider("photon", "9.9.9-mock");
    assert_eq!(refused(wrong), SetupError::InvalidConfig);
    let mut wrong = base();
    wrong.provider = provider("valhalla", "3.8.3");
    assert_eq!(refused(wrong), SetupError::VersionMismatch);
    let closed = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    assert_eq!(
        refused(config("valhalla", closed)),
        SetupError::Provider(ErrorCode::ProviderUnavailable)
    );
}
