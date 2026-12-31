use huber_mobile::{DiagnosticError as Error, *};
use serde_json::{Value, json};

fn fixture(name: &str) -> Value {
    let path = format!("{}/../fixtures/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}
fn text(v: &Value, name: &str) -> String {
    v[name].as_str().unwrap().into()
}
fn some(v: &Value, name: &str) -> Option<String> {
    Some(text(v, name))
}

#[test]
fn golden_vector_matches_the_frozen_protocol() {
    let g = fixture("golden-v2.json");
    assert_eq!(verify_golden_vector(), Ok(text(&g, "digest")));
    // The protocol crate keeps its vector inside a test, so compare with that source.
    let source = include_str!("../../../../int02/protocol/src/lib.rs");
    assert!(source.contains(&format!("\"{}\"", text(&g, "digest"))));
    let a = validate_agreement(text(&g, "terms")).unwrap();
    assert_eq!(a.digest, text(&g, "digest"));
    assert_eq!((a.epoch, a.request, a.revision, a.expiry), (7, 42, 5, 100));
}

#[test]
fn statements_match_the_independent_generator() {
    for f in ["golden-v2.json", "signed-v2.json"].map(fixture) {
        for (name, statement) in [
            (
                "consent_passenger",
                Statement::Consent {
                    role: Role::Passenger,
                },
            ),
            ("consent_driver", Statement::Consent { role: Role::Driver }),
            ("receipt", Statement::Receipt),
            (
                "retained_passenger",
                Statement::Retained {
                    role: Role::Passenger,
                },
            ),
            (
                "retained_driver",
                Statement::Retained { role: Role::Driver },
            ),
        ] {
            assert_eq!(
                statement_text(text(&f, "terms"), statement),
                Ok(text(&f, name))
            );
        }
    }
}

#[test]
fn complete_evidence_verifies_for_each_party() {
    let s = fixture("signed-v2.json");
    let verify = |who: &str| {
        verify_evidence(
            text(&s, "evidence_json"),
            text(&s, "authority"),
            text(&s, who),
        )
    };
    assert_eq!(verify("passenger").unwrap().role, Role::Passenger);
    let driver = verify("driver").unwrap();
    assert_eq!(driver.role, Role::Driver);
    assert_eq!(driver.agreement.digest, text(&s, "digest"));
    assert_eq!(verify("authority"), Err(Error::NotParticipant));
    let retained = Statement::Retained { role: Role::Driver };
    let ack = text(&s, "signature_retained_driver");
    assert_eq!(
        verify_statement(text(&s, "terms"), retained, ack.clone()),
        Ok(())
    );
    // An acknowledgement must not pass as consent, nor for the other role.
    for wrong in [
        Statement::Consent { role: Role::Driver },
        Statement::Retained {
            role: Role::Passenger,
        },
        Statement::Receipt,
    ] {
        assert_eq!(
            verify_statement(text(&s, "terms"), wrong, ack.clone()),
            Err(Error::InvalidSignature)
        );
    }
}

#[test]
fn altered_evidence_is_refused_with_its_class() {
    let s = fixture("signed-v2.json");
    let evidence = s["evidence"].clone();
    let (authority, me) = (text(&s, "authority"), text(&s, "driver"));
    let verify = |e: &Value| verify_evidence(e.to_string(), authority.clone(), me.clone());
    assert!(verify(&evidence).is_ok());
    for field in ["passenger", "driver", "seal"] {
        for bad in [
            json!(""),
            json!("00"),
            json!("zz".repeat(64)),
            json!("00".repeat(64)),
        ] {
            let mut e = evidence.clone();
            e[field] = bad;
            assert_eq!(verify(&e), Err(Error::InvalidSignature), "{field}");
        }
    }
    let mut swapped = evidence.clone();
    swapped["passenger"] = evidence["driver"].clone();
    swapped["driver"] = evidence["passenger"].clone();
    assert_eq!(verify(&swapped), Err(Error::InvalidSignature));

    let terms = text(&s, "terms");
    for (altered, class) in [
        (
            terms.replace("\"expiry\":100", "\"expiry\":101"),
            Error::InvalidSignature,
        ),
        (
            terms.replace("\"version\":2", "\"version\":3"),
            Error::UnsupportedVersion,
        ),
        (format!(" {terms}"), Error::Malformed),
        (terms.replace("1-7-42", "1-8-42"), Error::Malformed),
        ("{}".into(), Error::Malformed),
    ] {
        let mut e = evidence.clone();
        e["terms"] = json!(altered);
        assert_eq!(verify(&e), Err(class));
    }
    let mut extra = evidence.clone();
    extra["note"] = json!("x");
    assert_eq!(verify(&extra), Err(Error::Malformed));

    let valid = evidence.to_string();
    let call = |a: &str, p: &str| verify_evidence(valid.clone(), a.into(), p.into());
    assert_eq!(call(&me, &me), Err(Error::UntrustedAuthority));
    assert_eq!(call("AB", &me), Err(Error::InvalidKey));
    assert_eq!(call(&authority, ""), Err(Error::InvalidKey));
    let huge = "x".repeat(MAX_INPUT_BYTES as usize + 1);
    assert_eq!(
        verify_evidence(huge.clone(), authority.clone(), me.clone()),
        Err(Error::TooLarge)
    );
    assert_eq!(validate_agreement(huge.clone()), Err(Error::TooLarge));
    assert_eq!(ride_status(huge), Err(Error::TooLarge));
}

#[test]
fn weak_keys_are_refused() {
    // The identity point lets one signature match many messages unless verification is strict.
    let s = fixture("signed-v2.json");
    let weak = format!("01{}", "00".repeat(31));
    let terms = text(&s, "terms").replace(&text(&s, "driver"), &weak);
    let forged = format!("{weak}{}", "00".repeat(32));
    let result = verify_statement(terms, Statement::Consent { role: Role::Driver }, forged);
    assert_eq!(result, Err(Error::InvalidSignature));
}

#[test]
fn status_reports_only_what_signatures_prove() {
    let s = fixture("signed-v2.json");
    let e = &s["evidence"];
    let status =
        |p, d, seal| agreement_status(text(&s, "terms"), text(&s, "authority"), p, d, seal);
    let (p, d, seal) = (some(e, "passenger"), some(e, "driver"), some(e, "seal"));
    let stage = |p, d, seal| status(p, d, seal).map(|s| s.stage);
    assert_eq!(stage(None, None, None), Ok(Stage::Unsigned));
    assert_eq!(stage(p.clone(), None, None), Ok(Stage::PartlySigned));
    assert_eq!(stage(p.clone(), d.clone(), None), Ok(Stage::AwaitingSeal));
    assert_eq!(stage(p.clone(), d.clone(), seal.clone()), Ok(Stage::Sealed));
    assert_eq!(
        stage(p.clone(), None, seal.clone()),
        Err(Error::MissingConsent)
    );
    assert_eq!(stage(d, None, None), Err(Error::InvalidSignature));
    let other = text(&s, "driver");
    let result = agreement_status(text(&s, "terms"), other, p, None, None);
    assert_eq!(result, Err(Error::UntrustedAuthority));
}

#[test]
fn ride_status_uses_the_core_hold_rules() {
    use huber_core::{fare::*, simulation as core};
    let unit = |index| ServiceUnit {
        index,
        size: 1,
        rate: 1,
    };
    let sheet = PriceSheet {
        market: 1,
        alliance: 1,
        id: 1,
        version: 1,
        payment: PaymentUnit {
            index: 0,
            decimals: 2,
        },
        distance: unit(1),
        travel: unit(2),
        waiting: unit(3),
        base: 0,
        minimum: 0,
        fee_bps: 0,
    };
    let estimate = MeteredService {
        metres: 1,
        travel_seconds: 1,
        billable_wait_seconds: 0,
    };
    let mut ride = core::Ride {
        terms: core::RideAgreement {
            request: 9,
            passenger: 2,
            driver: 1,
            deadline: 60,
            quote: sheet.quote(estimate).unwrap(),
        },
        phase: core::Phase::Confirmed,
        revision: 5,
        settlement: None,
        needs_sync: false,
    };
    let read = |r: &core::Ride| ride_status(serde_json::to_string(r).unwrap()).unwrap();
    let s = read(&ride);
    assert_eq!(
        (s.request, s.revision, s.phase),
        (9, 5, RidePhase::Confirmed)
    );
    assert_eq!(s.holds, RideHolds::Both);
    ride.phase = core::Phase::Completed;
    assert_eq!(read(&ride).holds, RideHolds::Released);
    ride.needs_sync = true;
    assert_eq!(read(&ride).holds, RideHolds::Both);
    assert_eq!(ride_status("{}".into()), Err(Error::Malformed));
}

#[test]
fn versions_and_errors_are_stable_and_carry_no_input() {
    let v = versions();
    assert_eq!((v.interface, v.protocol), (1, 2));
    let secret = "canary-7f3a";
    let e = validate_agreement(secret.into()).unwrap_err();
    assert!(!format!("{e} {e:?}").contains(secret));
}
