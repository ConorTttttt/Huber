use super::*;

fn status(db: &mut Service, now: u64) -> Value {
    handle(db, "/v1/status/1", "", now).unwrap()
}
fn command(db: &mut Service, actor: u64, id: u64, action: &str, now: u64) -> Value {
    let s = handle(db, &format!("/v1/status/{actor}"), "", now).unwrap();
    let revision = s["trips"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["terms"]["request"] == id)
        .map_or(0, |t| t["revision"].as_u64().unwrap());
    json!({"id":format!("{actor}-{id}-{action}-{now}"),"market":1,"epoch":s["epoch"],
 "actor":actor,"request":id,"revision":revision,"action":action,"expiry":s["expiry"],
 "route":["lan-station","lan-uni"],"quote_digest":s["quote_digest"]})
}
fn submit(db: &mut Service, c: &Value, now: u64) -> Value {
    handle(db, "/v1/command", &c.to_string(), now).unwrap()
}
fn run(db: &mut Service, actor: u64, id: u64, action: &str, now: u64) -> Value {
    let c = command(db, actor, id, action, now);
    submit(db, &c, now)["error"].clone()
}
fn offer() -> Service {
    let mut db = open(":memory:").unwrap();
    assert_eq!(run(&mut db, 2, 10, "Request", 1), "Unavailable");
    assert!(run(&mut db, 1, 0, "Available", 2).is_null());
    assert!(run(&mut db, 2, 10, "Request", 3).is_null());
    db
}

#[test]
fn competition_and_overlap() {
    let mut db = offer();
    assert_eq!(run(&mut db, 2, 11, "Request", 4), "Busy");
    assert!(run(&mut db, 3, 12, "Request", 4).is_null());
    assert!(run(&mut db, 1, 10, "Accept", 5).is_null());
    assert_eq!(run(&mut db, 1, 12, "Accept", 5), "Busy");
    let s = status(&mut db, 10);
    assert_eq!(s["trips"][0]["phase"], "Confirmed");
    assert_eq!(s["trips"][1]["phase"], "Offered");
    assert_eq!(run(&mut db, 1, 12, "Accept", 11), "Busy");
}

#[test]
fn expiry_and_delayed_accept() {
    let mut db = offer();
    let c = command(&mut db, 1, 10, "Accept", 4);
    assert_eq!(submit(&mut db, &c, 93)["error"], "Stale");
    assert_eq!(status(&mut db, 93)["trips"][0]["phase"], "Expired");
}

#[test]
fn cancel_before_or_after_commit() {
    for cancel in [8, 9] {
        let mut db = offer();
        assert!(run(&mut db, 1, 10, "Accept", 4).is_null());
        assert_eq!(
            status(&mut db, 5)["trips"][0]["phase"],
            "ReservationPending"
        );
        let c = command(&mut db, 2, 10, "Cancel", 6);
        let reply = submit(&mut db, &c, cancel);
        assert_eq!(reply["error"].is_null(), cancel == 8);
        assert_eq!(
            status(&mut db, 10)["trips"][0]["phase"],
            if cancel == 8 {
                "Cancelled"
            } else {
                "Confirmed"
            }
        );
    }
}

#[test]
fn immutable_outcomes_and_lost_confirmation() {
    let mut db = offer();
    let mut c = command(&mut db, 1, 10, "Accept", 4);
    let reply = submit(&mut db, &c, 4);
    assert!(reply["error"].is_null());
    drop(status(&mut db, 9));
    assert_eq!(submit(&mut db, &c, 11), reply);
    assert_eq!(
        handle(&mut db, "/v1/outcome/1-10-Accept-4", "", 12).unwrap(),
        reply
    );
    c["action"] = json!("Decline");
    assert_eq!(submit(&mut db, &c, 13)["error"], "Conflict");
    let current = handle(&mut db, "/v1/status/2", "", 14).unwrap();
    assert_eq!(current["trips"][0]["phase"], "Confirmed");
    let driver = status(&mut db, 14);
    for field in [
        "terms",
        "phase",
        "revision",
        "route",
        "agreement_digest",
        "quote_digest",
    ] {
        assert_eq!(current["trips"][0][field], driver["trips"][0][field]);
    }
    assert_eq!(current["trips"][0]["steps"], json!([]));
    assert_eq!(driver["trips"][0]["steps"][0], json!(["Approach"]));
}

#[test]
fn no_manual_confirmation_or_release() {
    let mut db = offer();
    for action in ["Confirm", "Approach", "Report", "Settled"] {
        assert_eq!(run(&mut db, 1, 10, action, 4), "Invalid");
    }
    assert!(run(&mut db, 1, 10, "Accept", 5).is_null());
    assert_eq!(run(&mut db, 1, 10, "Approach", 6), "Invalid");
    for (actor, action) in [
        (1, "Approach"),
        (1, "Arrive"),
        (2, "Verify"),
        (1, "Start"),
        (1, "Progress"),
        (1, "Report"),
    ] {
        assert!(run(&mut db, actor, 10, action, 11).is_null());
    }
    assert_eq!(run(&mut db, 1, 10, "Acknowledge", 12), "Invalid");
    assert_eq!(run(&mut db, 3, 10, "Acknowledge", 12), "Invalid");
    assert_eq!(status(&mut db, 12)["trips"][0]["phase"], "Reported");
    assert!(run(&mut db, 2, 10, "Dispute", 13).is_null());
    assert_eq!(status(&mut db, 14)["trips"][0]["phase"], "Disputed");
    assert_eq!(run(&mut db, 3, 13, "Request", 15), "Busy");
}

#[test]
fn duplicate_request_and_stale_epoch() {
    let mut db = open(":memory:").unwrap();
    assert!(run(&mut db, 1, 0, "Available", 1).is_null());
    let mut c = command(&mut db, 2, 10, "Request", 2);
    let first = submit(&mut db, &c, 2);
    assert!(first["error"].is_null());
    assert_eq!(submit(&mut db, &c, 3), first);
    c["id"] = json!("fresh-id");
    assert_eq!(submit(&mut db, &c, 4)["error"], "Conflict");
    assert_eq!(status(&mut db, 4)["trips"].as_array().unwrap().len(), 1);
    let mut stale = command(&mut db, 1, 10, "Accept", 5);
    stale["epoch"] = json!(0);
    assert_eq!(submit(&mut db, &stale, 6)["error"], "Stale");
}

fn discover(service: &mut Service, now: u64) -> Value {
    handle(service, "/v1/status/2/lan-station", "", now).unwrap()
}

#[test]
fn discovery_is_advisory_and_driver_scoped() {
    let mut db = open(":memory:").unwrap();
    for id in [1, 4, 5] {
        assert!(run(&mut db, id, 0, "Available", 1).is_null())
    }
    let initial = discover(&mut db, 2);
    assert_eq!(initial["candidates"][0]["driver"], 4);
    assert_eq!(initial["trips"], json!([]));
    let mut request = command(&mut db, 2, 20, "Request", 3);
    request["driver"] = json!(5);
    let response = submit(&mut db, &request, 3);
    assert_eq!(response["snapshot"]["trips"][0]["terms"]["driver"], 5);
    assert_eq!(
        discover(&mut db, 4)["candidates"].as_array().unwrap().len(),
        3
    );
    assert_eq!(run(&mut db, 1, 20, "Accept", 4), "Invalid");
    assert!(run(&mut db, 5, 20, "Decline", 5).is_null());
    assert!(run(&mut db, 2, 21, "Request", 6).is_null());
    assert!(run(&mut db, 4, 21, "Accept", 7).is_null());
    assert!(
        discover(&mut db, 8)["candidates"]
            .as_array()
            .unwrap()
            .iter()
            .all(|c| c["driver"] != 4)
    );
    assert!(run(&mut db, 3, 22, "Request", 8).is_null());
    assert!(run(&mut db, 1, 22, "Accept", 9).is_null());
    assert_eq!(status(&mut db, 15)["trips"][0]["terms"]["passenger"], 3);
    let state = discover(&mut db, 15);
    assert_eq!(state["trips"][1]["phase"], "Confirmed");
    assert_eq!(state["trips"][1]["terms"]["driver"], 4);
    for query in ["SELECT state FROM head", "SELECT result FROM outcomes"] {
        let mut stmt = db.db.prepare(query).unwrap();
        for row in stmt.query_map([], |r| r.get::<_, String>(0)).unwrap() {
            let stored = row.unwrap();
            for field in ["\"lat\"", "\"lng\"", "\"candidates\""] {
                assert!(!stored.contains(field));
            }
        }
    }
}

#[test]
fn withdrawal_after_discovery_or_acceptance() {
    let mut db = offer();
    assert!(run(&mut db, 4, 0, "Available", 4).is_null());
    let mut request = command(&mut db, 3, 11, "Request", 5);
    request["driver"] = discover(&mut db, 5)["candidates"][0]["driver"].clone();
    assert_eq!(request["driver"], 4);
    assert!(run(&mut db, 4, 0, "Away", 6).is_null());
    assert_eq!(submit(&mut db, &request, 7)["error"], "Unavailable");
    assert!(run(&mut db, 1, 10, "Accept", 8).is_null());
    assert!(run(&mut db, 1, 0, "Away", 9).is_null());
    assert_eq!(discover(&mut db, 15)["trips"][0]["phase"], "Cancelled");
}

#[test]
fn stale_presence_cannot_confirm_or_reappear_after_restart() {
    let mut db = offer();
    assert!(run(&mut db, 1, 10, "Accept", 4).is_null());
    db.spatial = Default::default();
    let s = discover(&mut db, 10);
    assert_eq!(s["candidates"], json!([]));
    assert_eq!(s["trips"][0]["phase"], "ReservationPending");
    assert_eq!(discover(&mut db, 34)["trips"][0]["phase"], "Cancelled");
    assert_eq!(status(&mut db, 35)["available"], false);
}

// Native contract tests use disposable Ed25519 keys. The conductor test uses embedded Lair.
mod signed {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use int02_protocol::Terms;
    fn signer(index: u8) -> SigningKey {
        SigningKey::from_bytes(&[index; 32])
    }
    fn reserved() -> (Service, Terms) {
        let registry = Registry {
            keys: std::array::from_fn(|i| {
                hex::encode(signer(i as u8 + 1).verifying_key().to_bytes())
            }),
            signer: signer(9),
        };
        let mut db = open_mode(":memory:", Some(Arc::new(registry))).unwrap();
        for (actor, id, action, t) in [
            (1, 0, "Available", 1),
            (2, 20, "Request", 2),
            (1, 20, "Accept", 3),
        ] {
            assert!(run(&mut db, actor, id, action, t).is_null());
        }
        let s = status(&mut db, 4);
        let terms = Terms::parse(s["trips"][0]["agreement"]["terms"].as_str().unwrap()).unwrap();
        (db, terms)
    }
    fn proof(db: &mut Service, actor: u64, text: String, now: u64, op: &str) -> Value {
        let mut c = command(db, actor, 20, op, now);
        c["signature"] = json!(hex::encode(
            signer(actor as u8).sign(text.as_bytes()).to_bytes()
        ));
        submit(db, &c, now)
    }
    #[test]
    fn reject_replay_and_mismatched_domains() {
        let (mut db, t) = reserved();
        for i in 0..6 {
            let mut changed = t.clone();
            match i {
                0 => changed.market += 1,
                1 => changed.request += 1,
                2 => changed.version += 1,
                3 => changed.quote = "00".repeat(32),
                4 => changed.epoch += 1,
                _ => changed.driver = changed.passenger.clone(),
            }
            assert_eq!(
                proof(&mut db, 2, changed.consent("passenger"), 5 + i, "Sign")["error"],
                "Invalid"
            );
        }
        assert_eq!(
            proof(&mut db, 1, t.consent("passenger"), 12, "Sign")["error"],
            "Invalid"
        );
        assert_eq!(
            status(&mut db, 13)["trips"][0]["phase"],
            "ReservationPending"
        );
    }
    #[test]
    fn single_consent_expires_without_confirmation() {
        let (mut db, t) = reserved();
        assert!(proof(&mut db, 2, t.consent("passenger"), 4, "Sign")["error"].is_null());
        for time in [20, 40, 60, 80] {
            assert_eq!(
                status(&mut db, time)["trips"][0]["phase"],
                "ReservationPending"
            )
        }
        assert_eq!(status(&mut db, t.expiry)["trips"][0]["phase"], "Expired");
        assert!(!proof(&mut db, 1, t.consent("driver"), t.expiry, "Sign")["error"].is_null());
    }
    #[test]
    fn require_both_durable_acknowledgements() {
        let (mut db, t) = reserved();
        let first = proof(&mut db, 2, t.consent("passenger"), 4, "Sign");
        assert!(first["error"].is_null());
        assert_eq!(proof(&mut db, 2, t.consent("passenger"), 4, "Sign"), first);
        assert!(proof(&mut db, 2, t.consent("passenger"), 5, "Sign")["error"].is_null());
        assert!(proof(&mut db, 1, t.consent("driver"), 6, "Sign")["error"].is_null());
        assert_eq!(status(&mut db, 8)["trips"][0]["phase"], "Recording");
        assert_eq!(run(&mut db, 3, 21, "Request", 9), "Busy");
        assert_eq!(run(&mut db, 1, 20, "Approach", 10), "Invalid");
        assert_eq!(
            proof(&mut db, 2, t.consent("passenger"), 11, "Retain")["error"],
            "Invalid"
        );
        assert!(proof(&mut db, 2, t.retained("passenger"), 12, "Retain")["error"].is_null());
        assert_eq!(status(&mut db, 13)["trips"][0]["phase"], "Recording");
        assert!(proof(&mut db, 1, t.retained("driver"), 14, "Retain")["error"].is_null());
        assert_eq!(status(&mut db, 15)["trips"][0]["phase"], "Confirmed");
    }

    #[test]
    fn suspension_precedes_tick_and_freezes_active_holds() {
        for stage in 0..4 {
            let (mut db, t) = reserved();
            for (actor, role) in [(1, "driver"), (2, "passenger")] {
                assert!(proof(&mut db, actor, t.consent(role), 5, "Sign")["error"].is_null());
            }
            if stage == 0 {
                db.suspended = vec![2];
                assert_eq!(status(&mut db, 9)["trips"][0]["phase"], "Cancelled");
                continue;
            }
            assert_eq!(status(&mut db, 9)["trips"][0]["phase"], "Recording");
            if stage >= 2 {
                for (actor, role) in [(1, "driver"), (2, "passenger")] {
                    assert!(
                        proof(&mut db, actor, t.retained(role), 10, "Retain")["error"].is_null()
                    );
                }
                for (actor, op) in [(1, "Approach"), (1, "Arrive"), (2, "Verify"), (1, "Start")] {
                    assert!(run(&mut db, actor, 20, op, 11).is_null());
                }
                if stage == 3 {
                    for op in ["Progress", "Report"] {
                        assert!(run(&mut db, 1, 20, op, 12).is_null());
                    }
                }
            }
            db.suspended = vec![2];
            let s = status(&mut db, 13);
            assert_eq!(s["trips"][0]["recovery_required"], true);
            assert_eq!(s["trips"][0]["steps"], json!([]));
            assert_eq!(run(&mut db, 1, 20, "Progress", 14), "Invalid");
            assert_eq!(run(&mut db, 3, 21, "Request", 15), "Busy");
            assert_eq!(
                status(&mut db, 10000)["trips"][0]["phase"],
                s["trips"][0]["phase"]
            );
        }
    }
}
