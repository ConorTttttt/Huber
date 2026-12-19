use ed25519_dalek::{Signer, SigningKey};
use hc02_authority::*;
use hc02_protocol::*;

fn actor(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}
fn proposal(id: u32, p: u8, d: u8) -> Intent {
    let t = Terms {
        domain: "hc02.terms".into(),
        version: 1,
        market: 1,
        request: id,
        passenger: public(&actor(p)),
        driver: public(&actor(d)),
        minor: 1295,
        quote: hash(&encode(&quote())),
        expires: 120,
        note: "TEST-ONLY".into(),
    };
    let consent = |role: &str, k| hex::encode(actor(k).sign(t.consent(role).as_bytes()).to_bytes());
    Intent {
        terms: encode(&t),
        passenger: consent("passenger", p),
        driver: consent("driver", d),
    }
}
#[test]
fn exclusivity() {
    for rival in [proposal(2, 3, 2), proposal(2, 1, 3)] {
        for (winner, loser) in [
            (proposal(1, 1, 2), rival.clone()),
            (rival, proposal(1, 1, 2)),
        ] {
            let mut m = Adapter::new(100);
            let t: Terms = parse(&winner.terms).unwrap();
            assert_eq!(m.reserve(winner.clone(), 100), Ok(4));
            assert_eq!(m.reserve(winner, 100), Ok(4));
            let checkpoint = encode(&m);
            assert_eq!(m.reserve(loser.clone(), 100).unwrap_err(), "Busy");
            let mut m: Adapter = serde_json::from_str(&checkpoint).unwrap();
            m.confirm(t.request, 4, 101, &actor(9)).unwrap();
            assert_eq!(m.reserve(loser, 102).unwrap_err(), "Busy");
        }
    }
}

#[test]
fn lost_response_replay_and_cancellation() {
    let key = actor(9);
    for cancel in [false, true] {
        let mut m = Adapter::new(100);
        assert!(m.confirm(1, 4, 100, &key).is_err());
        let i = proposal(1, 1, 2);
        m.reserve(i.clone(), 100).unwrap();
        assert!(m.confirm(1, 3, 101, &key).is_err());
        assert!(m.lookup(1).is_err());
        if cancel {
            m.cancel(1, 4, 102).unwrap();
            assert!(m.confirm(1, 4, 102, &key).is_err());
            assert!(m.lookup(1).is_err());
            continue;
        }
        let first = m.confirm(1, 4, 102, &key).unwrap();
        let mut m: Adapter = serde_json::from_str(&serde_json::to_string(&m).unwrap()).unwrap();
        assert!(m.cancel(1, 4, 103).is_err());
        assert!(m.confirm(1, 4, 103, &key).is_err());
        assert_eq!(m.lookup(1).unwrap(), first);
        assert_eq!(m.reserve(i, 103), Ok(5));
        verify(&public(&key), &first.receipt, &first.signature).unwrap();
        assert!(verify(&public(&actor(8)), &first.receipt, &first.signature).is_err());
    }
}
#[test]
fn expiry_and_binding() {
    let mut m = Adapter::new(100);
    let i = proposal(1, 1, 2);
    for change in [
        ("1295", "1294"),
        ("TEST", "FAKE"),
        ("market\":1", "market\":2"),
        ("version\":1", "version\":2"),
        ("request\":1", "request\":1.0"),
        ("request\":1", "request\":1,\"request\":1"),
        ("request\":1", "request\":1,\"other\":3"),
    ] {
        let mut altered = i.clone();
        altered.terms = i.terms.replace(change.0, change.1);
        assert_ne!(altered, i);
        assert!(m.reserve(altered, 100).is_err());
    }
    m.reserve(i, 100).unwrap();
    assert!(m.confirm(1, 4, 120, &actor(9)).is_err());
    assert!(m.lookup(1).is_err());
}

#[test]
fn conductor_vector() {
    let v: serde_json::Value = serde_json::from_str(include_str!("../../v1.json")).unwrap();
    let a = v["authority"].as_str().unwrap();
    let e: Evidence = serde_json::from_value(v["evidence"].clone()).unwrap();
    let t: Terms = parse(&e.intent.terms).unwrap();
    assert!(t.validate());
    assert_eq!(t.quote, hash(&encode(&quote())));
    let receipt = t.receipt(a, 5);
    assert_eq!(receipt, e.seal.receipt);
    let messages = [
        hash(&e.intent.terms),
        t.consent("passenger"),
        t.consent("driver"),
        completion(&receipt, "reported"),
        completion(&receipt, &e.decision),
    ];
    assert_eq!(v["statements"], serde_json::json!(messages));
    for (key, text, sig) in [
        (a, &receipt, &e.seal.signature),
        (&t.passenger, &messages[1], &e.intent.passenger),
        (&t.driver, &messages[2], &e.intent.driver),
        (&t.driver, &messages[3], &e.report),
        (&t.passenger, &messages[4], &e.response),
    ] {
        verify(key, text, sig).unwrap();
        assert!(verify(key, &format!("{text} "), sig).is_err());
    }
}
