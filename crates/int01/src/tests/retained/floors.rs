//! Participant floors against the real witness store, including a store restored from a copy.
use super::*;
use huber_authority::floor::{Attested, Challenge, Floor, Pin, Refused, compare};

fn pin() -> Pin {
    Pin {
        marketplace: hash(&founding().genesis).to_string(),
        market: 1,
        epoch: EPOCH,
        key_version: 1,
        key: public(&key(7).signer),
    }
}
/// Heads strictly between two sequences, as the Market relays them.
fn between(db: &mut Retained, after: Option<u64>, before: u64) -> Vec<String> {
    after.map_or_else(Vec::new, |after| {
        db.links(after, before.saturating_sub(1)).unwrap()
    })
}
fn sequence(head: &str) -> u64 {
    Head::parse(head).unwrap().sequence
}

/// A participant service: only its own number and what it has on disk.
struct Person {
    actor: u64,
    floor: Floor,
}
impl Person {
    fn new(actor: u64) -> Self {
        let floor = Floor::new(pin()).unwrap();
        Self { actor, floor }
    }
    fn at(&self) -> Option<u64> {
        self.floor.reference().unwrap().map(|r| r.sequence)
    }
    fn ask(&self) -> Challenge {
        Challenge {
            nonce: nonce(3),
            issued: self.at(),
        }
    }
    fn restart(&mut self) {
        self.floor = Floor::parse(&self.floor.encode(), &pin()).unwrap();
    }
    fn look(&mut self, db: &mut Retained) -> std::result::Result<Value, Refused> {
        let asked = self.ask();
        let status = db.attest(self.actor, None, &asked.nonce).unwrap();
        let links = between(db, self.at(), sequence(&status.head));
        self.floor = self.floor.status(&asked, self.actor, &status, &links)?;
        Ok(serde_json::from_str(&status.view).unwrap())
    }
    fn prove(&mut self, db: &mut Retained, s: &Submission) -> std::result::Result<Value, Refused> {
        let asked = self.ask();
        let evidence = db.outcome(&s.id, &asked.nonce).unwrap();
        let links = between(db, self.at(), sequence(&evidence.receipt.head.head));
        self.floor = self
            .floor
            .outcome(&asked, &s.id, Some(&s.digest), &evidence, &links)?;
        Ok(error(&evidence.receipt))
    }
}
fn ride(view: &Value) -> &str {
    view["trips"][0]["phase"].as_str().unwrap()
}

/// A confirmed ride that both parties saw, and a store restored to just before confirmation.
/// Both parties' signatures are already in it, so nothing about the old copy looks wrong.
fn restored() -> (Rig, Person, Person) {
    let mut r = Rig::offered();
    assert!(r.run(2, 1, 10, 2, "Accept").is_null());
    r.consent();
    r = r.reopen();
    let backup = fs::read(r.store.path()).unwrap();
    let (mut driver, mut passenger) = (Person::new(1), Person::new(2));
    r.at(7);
    r.db.advance(Some(1)).unwrap();
    assert_eq!(r.phase(10), "Confirmed");
    driver.look(&mut r.db).unwrap();
    passenger.look(&mut r.db).unwrap();
    let Rig { store, clock, db } = r;
    drop(db);
    fs::write(store.path(), backup).unwrap();
    clock.store(3, SeqCst);
    let db = reopen(&store, &clock).unwrap();
    (Rig { store, clock, db }, driver, passenger)
}

/// Blocker B2. The first half is all a client could check before floors existed, and it passes.
#[test]
fn b2_a_restored_witness_passes_every_earlier_check_and_fails_the_floor() {
    let (mut r, mut driver, mut passenger) = restored();
    // A valid signature, a new nonce, the right key, epoch and marketplace. The ride that both
    // people saw confirmed is open again, and the witness lets the passenger cancel it.
    let fresh = nonce(5);
    let old = r.db.head(&fresh).unwrap().verify(&trust(), &fresh).unwrap();
    let cancel = submission(&mut r.db, 3, 2, 10, 4, "Cancel");
    let receipt = r.db.submit(&cancel).unwrap();
    receipt
        .verify(&trust(), &cancel.id, &cancel.digest)
        .unwrap();
    assert!(error(&receipt).is_null());
    let proof = r.db.outcome(&cancel.id, &fresh).unwrap();
    proof
        .verify(&trust(), &cancel.id, &cancel.digest, &fresh)
        .unwrap();
    assert!(old.sequence < driver.at().unwrap());

    // The same answers, checked against a floor. The fork has already caught up in height.
    let before = (driver.floor.clone(), passenger.floor.clone());
    assert_eq!(passenger.prove(&mut r.db, &cancel), Err(Refused::Fork));
    assert_eq!(passenger.look(&mut r.db), Err(Refused::Fork));
    assert_eq!(driver.look(&mut r.db), Err(Refused::Fork));
    // It stays a fork however far the false history runs.
    for now in 0..4 {
        r.run(
            4 + now,
            1,
            0,
            0,
            if now % 2 == 0 { "Away" } else { "Available" },
        );
    }
    assert!(r.head().sequence > driver.at().unwrap());
    assert_eq!(driver.look(&mut r.db), Err(Refused::Fork));
    assert_eq!((driver.floor, passenger.floor), before);
}

#[test]
fn a_shorter_restored_history_is_a_rollback_and_a_late_answer_is_not() {
    let (mut r, mut driver, _) = restored();
    assert!(r.head().sequence < driver.at().unwrap());
    let before = driver.floor.clone();
    // Ask for the head of the old store without letting it commit anything new.
    let asked = driver.ask();
    let status = r.db.attest(2, None, &asked.nonce).unwrap();
    driver.actor = 2;
    let judge = |asked: &Challenge| driver.floor.status(asked, 2, &status, &[]);
    assert_eq!(judge(&asked), Err(Refused::Rollback));
    let earlier = Challenge {
        issued: Some(1),
        ..asked
    };
    assert_eq!(judge(&earlier), Err(Refused::Superseded));
    driver.restart();
    assert_eq!(driver.look(&mut r.db), Err(Refused::Rollback));
    assert_eq!(driver.floor, before);
}

/// Negative control. This is the documented limit, not a defect to fix here.
#[test]
fn without_a_floor_or_with_every_floor_restored_too_the_fork_is_accepted() {
    let (mut r, _, _) = restored();
    let mut newcomer = Person::new(2);
    let view = newcomer.look(&mut r.db).unwrap();
    assert_eq!(ride(&view), "ReservationPending");
    let cancel = submission(&mut r.db, 3, 2, 10, 4, "Cancel");
    assert!(error(&r.db.submit(&cancel).unwrap()).is_null());
    assert!(newcomer.prove(&mut r.db, &cancel).unwrap().is_null());
}

#[test]
fn two_participants_learn_of_a_split_only_by_comparing() {
    let (mut r, mut driver, _) = restored();
    let mut passenger = Person::new(2);
    let cancel = submission(&mut r.db, 3, 2, 10, 4, "Cancel");
    r.db.submit(&cancel).unwrap();
    // One was shown the confirmed ride, the other its cancellation. Each story is consistent.
    assert_eq!(ride(&passenger.look(&mut r.db).unwrap()), "Cancelled");
    let of = |p: &Person| -> Attested { p.floor.attested().unwrap().clone() };
    let check = |a: &Attested, b: &Attested, links: &[String]| {
        assert_eq!(compare(&pin(), a, b, links), compare(&pin(), b, a, links));
        compare(&pin(), a, b, links)
    };
    assert_eq!(
        check(&of(&driver), &of(&passenger), &[]),
        Err(Refused::Fork)
    );
    // Later heads need the links between, or nothing is shown either way.
    let (low, at) = (of(&driver), driver.at());
    for now in 4..7 {
        r.run(
            now,
            1,
            0,
            0,
            if now % 2 == 0 { "Away" } else { "Available" },
        );
    }
    passenger.look(&mut r.db).unwrap();
    let links = between(&mut r.db, at, passenger.at().unwrap());
    assert!(!links.is_empty());
    assert_eq!(check(&low, &of(&passenger), &links), Err(Refused::Fork));
    assert_eq!(check(&low, &of(&passenger), &[]), Err(Refused::Incomplete));
    // Two honest floors at different heights agree.
    let early = of(&passenger);
    let at = passenger.at();
    r.run(8, 1, 0, 0, "Away");
    driver = Person::new(1);
    driver.look(&mut r.db).unwrap();
    let links = between(&mut r.db, at, driver.at().unwrap());
    assert_eq!(check(&early, &of(&driver), &links), Ok(()));
    // Nobody can be accused with a head the witness did not sign.
    let mut forged = of(&driver);
    forged.signature = early.signature.clone();
    assert!(matches!(
        check(&early, &forged, &links),
        Err(Refused::Invalid(_))
    ));
}

/// Floors follow an honest witness through a whole ride, restarts and retries, and a refusal to
/// believe an answer never releases the hold that protects the other person.
#[test]
fn floors_follow_a_ride_and_a_refusal_keeps_its_holds() {
    let mut r = Rig::established();
    let (mut driver, mut passenger) = (Person::new(1), Person::new(2));
    assert_eq!(ride(&passenger.look(&mut r.db).unwrap()), "Confirmed");
    let mut sent = Vec::new();
    for (now, actor, revision, action, phase) in [
        (10, 1, 5, "Approach", "DriverEnRoute"),
        (11, 1, 6, "Arrive", "DriverArrived"),
        (12, 2, 7, "Verify", "PickupVerified"),
    ] {
        r.at(now);
        let s = submission(&mut r.db, now, actor, 10, revision, action);
        r.db.submit(&s).unwrap();
        let who = if actor == 1 {
            &mut driver
        } else {
            &mut passenger
        };
        assert!(who.prove(&mut r.db, &s).unwrap().is_null());
        // Everyone restarts between steps, and the witness reopens from disk.
        r = r.reopen();
        driver.restart();
        passenger.restart();
        for p in [&mut driver, &mut passenger] {
            assert_eq!(ride(&p.look(&mut r.db).unwrap()), phase);
        }
        sent.push((actor, s));
    }
    // An exact retry of a command committed long before the floor is still proved.
    let (_, first) = &sent[0];
    let again = r.db.submit(first).unwrap();
    assert!(error(&again).is_null());
    assert!(driver.prove(&mut r.db, first).unwrap().is_null());

    let holds = r.holds();
    assert!(holds > 0);
    let floor = driver.floor.clone();
    // A relay that hides one head gets no answer believed, and nothing at the witness moves.
    r.run(13, 1, 10, 8, "Start");
    r.run(14, 1, 10, 9, "Progress");
    let asked = driver.ask();
    let status = r.db.attest(1, None, &asked.nonce).unwrap();
    assert_eq!(
        driver.floor.status(&asked, 1, &status, &[]),
        Err(Refused::Incomplete)
    );
    assert_eq!(driver.floor, floor);
    assert_eq!(r.holds(), holds);
    assert_eq!(ride(&driver.look(&mut r.db).unwrap()), "Halfway");
}
