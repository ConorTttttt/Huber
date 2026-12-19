use super::*;

fn status(db: &mut Connection, now: u64) -> Value {
    handle(db, "/v1/status/1", "", now).unwrap()
}
fn command(db: &mut Connection, actor: u64, id: u64, action: &str, now: u64) -> Value {
    let s = status(db, now);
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
fn submit(db: &mut Connection, c: &Value, now: u64) -> Value {
    handle(db, "/v1/command", &c.to_string(), now).unwrap()
}
fn run(db: &mut Connection, actor: u64, id: u64, action: &str, now: u64) -> Value {
    let c = command(db, actor, id, action, now);
    submit(db, &c, now)["error"].clone()
}
fn offer() -> Connection {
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
