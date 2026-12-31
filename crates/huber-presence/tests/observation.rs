mod common;
use common::*;
use huber_presence::{PresenceError::*, *};
use serde_json::{Value, json};

const LAT: &str = "394669123";
const LON: &str = "-3774321";

fn wire() -> Value {
    json!({
        "schema_version": 1, "session": "0123456789abcdef0123456789abcdef",
        "shift_epoch": 7, "sequence": 3, "observed_at_ms": UTC, "device_monotonic_ms": 5000,
        "lat_e7": 394669123, "lon_e7": -3774321, "speed_cm_s": 870, "heading_deg_x10": 3600,
        "quality": {"horizontal_accuracy_m": 8, "approximate": false, "mock_reported": null}
    })
}
fn decode(v: &Value) -> Result<LocationObservation, PresenceError> {
    LocationObservation::decode(v.to_string().as_bytes())
}
fn with(path: &str, v: Value) -> Value {
    let mut w = wire();
    *w.pointer_mut(path).unwrap() = v;
    w
}

#[test]
fn accepts_a_complete_observation_and_absent_optionals() {
    let seen = decode(&wire()).unwrap();
    assert_eq!(
        seen.position(),
        Position::from_e7(394669123, -3774321).unwrap()
    );
    assert_eq!(seen.speed_cm_s(), Some(870));
    assert_eq!(seen.heading_deg_x10(), Some(3600));
    for field in ["/speed_cm_s", "/heading_deg_x10", "/device_monotonic_ms"] {
        assert!(decode(&with(field, Value::Null)).is_ok(), "{field}");
    }
    for (lat, lon) in [(900_000_000, 1_800_000_000), (-900_000_000, -1_800_000_000)] {
        let mut edge = with("/lat_e7", json!(lat));
        edge["lon_e7"] = json!(lon);
        assert!(decode(&edge).is_ok());
    }
}

#[test]
fn rejects_malformed_observations() {
    for (path, value, error) in [
        ("/schema_version", json!(2), UnsupportedVersion),
        ("/lat_e7", json!(900_000_001), InvalidCoordinates),
        ("/lat_e7", json!(-900_000_001), InvalidCoordinates),
        ("/lon_e7", json!(1_800_000_001), InvalidCoordinates),
        ("/lon_e7", json!(-1_800_000_001), InvalidCoordinates),
        ("/lat_e7", json!(39.4669123), Malformed),
        ("/lat_e7", json!(null), Malformed),
        ("/lon_e7", json!(3_000_000_000u64), Malformed),
        ("/quality/horizontal_accuracy_m", json!(0), InvalidAccuracy),
        ("/quality/horizontal_accuracy_m", json!(-1), Malformed),
        ("/quality/horizontal_accuracy_m", json!(7.5), Malformed),
        ("/heading_deg_x10", json!(3601), InvalidMotion),
        ("/speed_cm_s", json!(-1), Malformed),
        ("/sequence", json!(-1), Malformed),
        ("/session", json!("0123"), Malformed),
        (
            "/session",
            json!("+123456789abcdef0123456789abcdef"),
            Malformed,
        ),
        (
            "/session",
            json!("0123456789ABCDEF0123456789ABCDEF"),
            Malformed,
        ),
    ] {
        assert_eq!(
            decode(&with(path, value.clone())),
            Err(error),
            "{path} {value}"
        );
    }
}

#[test]
fn every_field_is_required_and_no_other_is_allowed() {
    for field in wire().as_object().unwrap().keys() {
        let mut w = wire();
        w.as_object_mut().unwrap().remove(field);
        assert_eq!(decode(&w), Err(Malformed), "{field}");
    }
    for field in ["horizontal_accuracy_m", "approximate", "mock_reported"] {
        let mut w = wire();
        w["quality"].as_object_mut().unwrap().remove(field);
        assert_eq!(decode(&w), Err(Malformed), "{field}");
    }
    // A claimed identity in the message is refused, not ignored.
    let mut w = wire();
    w["driver"] = json!(4);
    assert_eq!(decode(&w), Err(Malformed));
}

#[test]
fn oversized_input_is_refused_before_parsing() {
    let mut bytes = wire().to_string().into_bytes();
    assert!(bytes.len() < MAX_OBSERVATION_BYTES / 2);
    bytes.resize(MAX_OBSERVATION_BYTES, b' ');
    assert!(LocationObservation::decode(&bytes).is_ok());
    bytes.push(b' ');
    assert_eq!(LocationObservation::decode(&bytes), Err(Malformed));
}

#[test]
fn debug_output_hides_position_motion_and_session() {
    let raw: RawObservation = serde_json::from_value(wire()).unwrap();
    let seen = decode(&wire()).unwrap();
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let here = (394669123, -3774321);
    let update = send(&mut r, 1, fix(1, epoch, 1, 0, here), 0).unwrap();
    for text in [
        format!("{raw:#?}"),
        format!("{seen:#?}"),
        format!("{update:#?}"),
        format!("{:#?}", seen.position()),
        format!("{:#?}", session(0x12)),
        format!("{:?}", Some(vec![(update, seen)])),
    ] {
        assert!(text.contains("redacted"), "{text}");
        for secret in [
            LAT,
            LON.trim_start_matches('-'),
            "39.46",
            "0.377",
            "870",
            "3600",
        ] {
            assert!(!text.contains(secret), "{secret} in {text}");
        }
        for secret in ["0123456789abcdef", "12121212"] {
            assert!(!text.contains(secret), "{secret} in {text}");
        }
    }
}

/// serde quotes the bad value, so `decode` must not pass its message on.
#[test]
fn parser_errors_cannot_carry_a_coordinate() {
    let bad = with("/lat_e7", json!(39.4669123)).to_string();
    let direct = serde_json::from_str::<RawObservation>(&bad).unwrap_err();
    assert!(direct.to_string().contains("39.4669123"));
    let error = LocationObservation::decode(bad.as_bytes()).unwrap_err();
    assert_eq!(format!("{error:?}"), "Malformed");
}
