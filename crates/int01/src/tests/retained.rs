use super::persistence::{Store, wait};
use super::*;
use authority::retained::{Key, Retained};
use ed25519_dalek::{Signer, SigningKey};
use huber_authority::{
    Head, HeadRef, Receipt, Refusal, RetainedAuthority, Submission, Trust, digest as sha256,
};
use std::{
    env, fs,
    process::Command as Process,
    sync::{
        Barrier,
        atomic::{AtomicU64, Ordering::SeqCst},
    },
    time::Duration,
};

const EPOCH: u64 = 7;
fn nonce(n: u8) -> String {
    hex::encode([n; 32])
}
fn key(seed: u8) -> Key {
    Key {
        version: 1,
        signer: SigningKey::from_bytes(&[seed; 32]),
    }
}
fn trust() -> Trust {
    Trust {
        market: 1,
        epoch: EPOCH,
        key_version: 1,
        key: key(7).signer.verifying_key(),
    }
}
type Clock = Arc<AtomicU64>;
fn time(clock: &Clock) -> Box<dyn Fn() -> u64 + Send> {
    let clock = clock.clone();
    Box::new(move || clock.load(SeqCst))
}
fn reopen(store: &Store, clock: &Clock) -> Result<Retained> {
    Retained::open(&store.path(), None, key(7), time(clock))
}

struct Rig {
    store: Store,
    clock: Clock,
    db: Retained,
}
impl Rig {
    fn new(registry: Option<Arc<Registry>>) -> Self {
        let store = Store::new();
        let clock = Clock::default();
        let db = Retained::create(&store.path(), registry, key(7), EPOCH, time(&clock)).unwrap();
        Self { store, clock, db }
    }
    /// Driver 1 online, with passengers 2 and 3 both offered to that driver.
    fn offered() -> Self {
        let mut r = Self::new(None);
        for (actor, id, action) in [(1, 0, "Available"), (2, 10, "Request"), (3, 11, "Request")] {
            assert!(r.run(1, actor, id, 0, action).is_null());
        }
        r
    }
    fn at(&self, now: u64) {
        self.clock.store(now, SeqCst);
    }
    fn head(&mut self) -> Head {
        head(&mut self.db)
    }
    fn run(&mut self, now: u64, actor: u64, id: u64, revision: u64, action: &str) -> Value {
        self.at(now);
        let s = submission(&mut self.db, now, actor, id, revision, action);
        error(&self.db.submit(&s).unwrap())
    }
    fn phase(&mut self, id: u64) -> String {
        phase(&self.db, id)
    }
    fn confirmed() -> Self {
        let mut r = Self::offered();
        assert!(r.run(2, 1, 10, 2, "Accept").is_null());
        r.at(7);
        r.db.advance(None).unwrap();
        assert_eq!(r.phase(10), "Confirmed");
        r
    }
    fn reopen(self) -> Self {
        let Self { store, clock, db } = self;
        drop(db);
        let db = reopen(&store, &clock).unwrap();
        Self { store, clock, db }
    }
}
fn phase(db: &Retained, id: u64) -> String {
    db.service
        .db
        .query_row("SELECT phase FROM ride WHERE request=?", [id], |r| r.get(0))
        .unwrap()
}
fn head(db: &mut Retained) -> Head {
    db.head(&nonce(1))
        .unwrap()
        .verify(&trust(), &nonce(1))
        .unwrap()
}
fn error(r: &Receipt) -> Value {
    serde_json::from_str::<Value>(&r.outcome.result).unwrap()["error"].clone()
}
fn submission(
    db: &mut Retained,
    now: u64,
    actor: u64,
    request: u64,
    revision: u64,
    action: &str,
) -> Submission {
    let quote: huber_core::fare::FareQuote = {
        let f: huber_core::fare::FareQuote =
            serde_json::from_str(include_str!("../../../../fixtures/lancaster.json")).unwrap();
        f.sheet.quote(f.estimate).unwrap()
    };
    let command = Command {
        id: format!("{actor}-{request}-{action}-{now}"),
        actor,
        request,
        revision,
        action: action.into(),
        epoch: EPOCH,
        market: 1,
        expiry: now + 60,
        driver: None,
        signature: None,
        route: Some(["lan-station".into(), "lan-uni".into()]),
        quote_digest: Some(sha256(&serde_json::to_string(&quote).unwrap())),
    };
    package(&command, head(db).reference())
}
fn package(c: &Command, expected: HeadRef) -> Submission {
    let command = serde_json::to_string(c).unwrap();
    Submission {
        id: c.id.clone(),
        digest: sha256(&command),
        expected,
        command,
    }
}
fn altered(s: &Submission, change: impl FnOnce(&mut Command)) -> Submission {
    let mut c = serde_json::from_str(&s.command).unwrap();
    change(&mut c);
    package(&c, s.expected.clone())
}

#[test]
fn every_commit_appends_one_linked_head_with_its_outcome() {
    let mut r = Rig::new(None);
    let mut previous = r.head();
    assert_eq!((previous.sequence, &previous.outcome), (0, &None));
    for (actor, id, action) in [(1, 0, "Available"), (2, 10, "Request"), (2, 12, "Request")] {
        r.at(1);
        let s = submission(&mut r.db, 1, actor, id, 0, action);
        let receipt = r.db.submit(&s).unwrap();
        let committed = receipt.verify(&trust(), &s.id, &s.digest).unwrap();
        committed.follows(&previous).unwrap();
        // The second request is a durable rejection. Its result says so and no booking row moves.
        assert_eq!(error(&receipt) == "Busy", id == 12);
        assert_eq!(committed.state == previous.state, id == 12);
        assert_eq!(r.head(), committed);
        previous = committed;
    }
    // Neither reading nor time alone changes history.
    r.at(2);
    r.db.advance(None).unwrap();
    assert_eq!(r.head(), previous);
}

#[test]
fn head_is_bound_to_its_nonce() {
    let mut r = Rig::new(None);
    let a = r.db.head(&nonce(1)).unwrap();
    let b = r.db.head(&nonce(2)).unwrap();
    assert_eq!(a.head, b.head);
    assert!(a.verify(&trust(), &nonce(1)).is_ok());
    assert!(a.verify(&trust(), &nonce(2)).is_err());
    let upper = nonce(171).to_uppercase();
    for bad in ["", "00", &upper] {
        assert!(matches!(r.db.head(bad), Err(Refusal::Malformed)));
        assert!(matches!(r.db.outcome("x", bad), Err(Refusal::Malformed)));
    }
}

#[test]
fn malformed_submissions_change_nothing() {
    let mut r = Rig::offered();
    r.at(2);
    let good = submission(&mut r.db, 2, 1, 10, 2, "Accept");
    let before = r.head();
    let edit = |change: &dyn Fn(&mut Submission)| {
        let mut s = good.clone();
        change(&mut s);
        s
    };
    let resign = |s: &mut Submission, text: String| {
        s.digest = sha256(&text);
        s.command = text;
    };
    for bad in [
        edit(&|s| s.digest = nonce(0)),
        edit(&|s| s.id = "other".into()),
        edit(&|s| resign(s, format!(" {}", s.command))),
        edit(&|s| resign(s, s.command.replace('{', r#"{"extra":1,"#))),
        edit(&|s| resign(s, "null".into())),
        altered(&good, |c| c.id = "".into()),
        altered(&good, |c| c.id = "x".repeat(81)),
    ] {
        assert!(matches!(r.db.submit(&bad), Err(Refusal::Malformed)));
    }
    assert_eq!(r.head(), before);
    assert!(error(&r.db.submit(&good).unwrap()).is_null());
}

#[test]
fn stale_or_foreign_expected_heads_are_refused_and_retryable() {
    let mut r = Rig::offered();
    r.at(2);
    let accept = submission(&mut r.db, 2, 1, 10, 2, "Accept");
    let before = r.head();
    for expected in [
        HeadRef {
            sequence: before.sequence - 1,
            digest: before.previous.clone(),
        },
        HeadRef {
            digest: nonce(9),
            ..before.reference()
        },
        HeadRef {
            sequence: before.sequence + 1,
            ..before.reference()
        },
    ] {
        let s = Submission {
            expected,
            ..accept.clone()
        };
        assert!(matches!(r.db.submit(&s), Err(Refusal::Stale)));
    }
    assert_eq!(r.head(), before);
    assert!(matches!(
        r.db.outcome(&accept.id, &nonce(1)),
        Err(Refusal::Unknown)
    ));
    assert!(error(&r.db.submit(&accept).unwrap()).is_null());
}

#[test]
fn conflicting_writers_at_one_revision_commit_once() {
    let mut r = Rig::offered();
    r.at(2);
    let mut other = reopen(&r.store, &r.clock).unwrap();
    // Both writers need live presence. Refresh it before either reads the shared revision.
    r.db.advance(Some(1)).unwrap();
    other.advance(Some(1)).unwrap();
    let a = submission(&mut r.db, 2, 1, 10, 2, "Accept");
    let b = submission(&mut other, 2, 1, 11, 2, "Accept");
    assert_eq!(a.expected, b.expected);
    let gate = Barrier::new(2);
    let race = |db: &mut Retained, s: &Submission| {
        gate.wait();
        db.submit(s)
    };
    let (x, y) = std::thread::scope(|scope| {
        let x = scope.spawn(|| race(&mut r.db, &a));
        let y = scope.spawn(|| race(&mut other, &b));
        (x.join().unwrap(), y.join().unwrap())
    });
    let (won, lost, retry) = match (x, y) {
        (Ok(won), Err(lost)) => (won, lost, b),
        (Err(lost), Ok(won)) => (won, lost, a),
        other => panic!("{other:?}"),
    };
    assert!(error(&won).is_null());
    assert!(matches!(lost, Refusal::Stale));
    let current = r.head();
    assert_eq!(current.sequence, retry.expected.sequence + 1);
    // At the new revision the loser is judged by the booking rules, and the driver is held.
    let retry = Submission {
        expected: current.reference(),
        ..retry
    };
    assert_eq!(error(&r.db.submit(&retry).unwrap()), "Busy");
    let held: u64 =
        r.db.service
            .db
            .query_row("SELECT count(*) FROM hold WHERE driver=1", [], |r| r.get(0))
            .unwrap();
    assert_eq!(held, 1);
}

#[test]
fn lost_reply_retry_returns_the_original_bytes() {
    let mut r = Rig::offered();
    r.at(2);
    let accept = submission(&mut r.db, 2, 1, 10, 2, "Accept");
    let original = r.db.submit(&accept).unwrap();
    r.at(7);
    r.db.advance(None).unwrap();
    assert_eq!(r.phase(10), "Confirmed");
    let mut r = r.reopen();
    let before = r.head();
    assert_eq!(r.db.submit(&accept).unwrap(), original);
    // A retry may name a newer revision. The command identifies it, not the revision.
    let newer = Submission {
        expected: before.reference(),
        ..accept.clone()
    };
    assert_eq!(r.db.submit(&newer).unwrap(), original);
    let changed = altered(&newer, |c| c.action = "Decline".into());
    assert_eq!(changed.id, accept.id);
    assert!(matches!(r.db.submit(&changed), Err(Refusal::Conflict)));
    assert_eq!(r.head(), before);

    let evidence = r.db.outcome(&accept.id, &nonce(3)).unwrap();
    assert_eq!(evidence.receipt, original);
    assert_eq!(evidence.links.len(), 1);
    let verify = |n: &str| evidence.verify(&trust(), &accept.id, &accept.digest, n);
    assert_eq!(verify(&nonce(3)), Ok(before));
    assert!(verify(&nonce(4)).is_err());
    assert!(matches!(
        r.db.outcome("never-sent", &nonce(3)),
        Err(Refusal::Unknown)
    ));
}

#[test]
fn killed_writer_leaves_both_head_and_outcome_or_neither() {
    if let Some(dir) = env::var_os("WP3_CHILD") {
        let dir = std::path::PathBuf::from(dir);
        let clock = Clock::new(2.into());
        let path = dir.join("market");
        let mut db = Retained::open(path.to_str().unwrap(), None, key(7), time(&clock)).unwrap();
        db.advance(Some(1)).unwrap();
        let accept = submission(&mut db, 2, 1, 10, 2, "Accept");
        fs::write(dir.join("sent"), serde_json::to_vec(&accept).unwrap()).unwrap();
        db.submit(&accept).unwrap();
        return;
    }
    for stage in ["before", "after"] {
        let r = Rig::offered();
        let mut child = Process::new(env::current_exe().unwrap())
            .args([
                "--exact",
                "tests::retained::killed_writer_leaves_both_head_and_outcome_or_neither",
            ])
            .env("WP3_CHILD", &r.store.0)
            .env("WP2_DIR", &r.store.0)
            .env("WP2_STOP", stage)
            .spawn()
            .unwrap();
        wait(&r.store.0.join("paused"));
        child.kill().unwrap();
        assert!(!child.wait().unwrap().success());
        let sent: Submission =
            serde_json::from_slice(&fs::read(r.store.0.join("sent")).unwrap()).unwrap();
        r.at(3);
        let mut r = r.reopen();
        let current = r.head();
        if stage == "before" {
            assert_eq!(current.reference(), sent.expected);
            assert_eq!(r.phase(10), "Offered");
            assert!(matches!(
                r.db.outcome(&sent.id, &nonce(1)),
                Err(Refusal::Unknown)
            ));
            r.db.advance(Some(1)).unwrap();
            let expected = r.head().reference();
            let receipt = r.db.submit(&Submission { expected, ..sent }).unwrap();
            assert!(error(&receipt).is_null());
        } else {
            assert_eq!(current.sequence, sent.expected.sequence + 1);
            assert_eq!(current.previous, sent.expected.digest);
            let receipt = r.db.submit(&sent).unwrap();
            assert_eq!(
                receipt.verify(&trust(), &sent.id, &sent.digest),
                Ok(current)
            );
        }
        assert_eq!(r.phase(10), "ReservationPending");
    }
}

#[test]
fn failed_statement_or_commit_publishes_no_head() {
    let mut r = Rig::offered();
    r.at(2);
    let accept = submission(&mut r.db, 2, 1, 10, 2, "Accept");
    let before = r.head();
    let sql = |r: &Rig, s: &str| r.db.service.db.execute_batch(s).unwrap();
    // The last write in the transaction fails, after the booking and outcome rows.
    sql(
        &r,
        "CREATE TEMP TRIGGER stop BEFORE INSERT ON history BEGIN SELECT RAISE(ABORT,'injected'); END;",
    );
    assert!(matches!(r.db.submit(&accept), Err(Refusal::Unavailable(_))));
    sql(&r, "DROP TRIGGER stop");
    // A reader blocks COMMIT itself.
    let reader = Connection::open(r.store.path()).unwrap();
    reader.execute_batch("BEGIN; SELECT * FROM ride;").unwrap();
    r.db.service.db.busy_timeout(Duration::ZERO).unwrap();
    assert!(matches!(r.db.submit(&accept), Err(Refusal::Unavailable(_))));
    reader.execute_batch("ROLLBACK").unwrap();
    assert_eq!(r.head(), before);
    assert_eq!(r.phase(10), "Offered");
    assert!(matches!(
        r.db.outcome(&accept.id, &nonce(1)),
        Err(Refusal::Unknown)
    ));
    assert!(error(&r.db.submit(&accept).unwrap()).is_null());
}

#[test]
fn expired_reservation_is_never_confirmed() {
    let mut r = Rig::new(None);
    assert!(r.run(1, 1, 0, 0, "Available").is_null());
    let request = submission(&mut r.db, 1, 2, 10, 0, "Request");
    let request = altered(&request, |c| c.expiry = 6);
    assert!(error(&r.db.submit(&request).unwrap()).is_null());
    assert!(r.run(2, 1, 10, 2, "Accept").is_null());
    let pending = r.head();
    r.at(20);
    r.db.advance(Some(1)).unwrap();
    assert_eq!(r.phase(10), "Expired");
    // Time committed this head, so it claims no command outcome.
    let expired = r.head();
    expired.follows(&pending).unwrap();
    assert_eq!(expired.outcome, None);
    assert!(!r.run(21, 1, 10, 5, "Accept").is_null());
    assert_eq!(r.phase(10), "Expired");
}

// Another writer holds the lock until SQLite reports contention. Only then does time reach the
// deadline and the lock free up, so the waiting writer always decides after the deadline.
#[test]
fn deadline_passing_while_a_writer_waits_is_honoured() {
    thread_local! {
        static HOLDER: std::cell::RefCell<Option<(Connection, Clock)>> = const { std::cell::RefCell::new(None) };
    }
    fn release(_: i32) -> bool {
        let Some((holder, clock)) = HOLDER.take() else {
            return false;
        };
        clock.store(9, SeqCst);
        holder.execute_batch("ROLLBACK").unwrap();
        true
    }
    for pending in [false, true] {
        let mut r = Rig::new(None);
        assert!(r.run(1, 1, 0, 0, "Available").is_null());
        let request = submission(&mut r.db, 1, 2, 10, 0, "Request");
        let request = altered(&request, |c| c.expiry = 9);
        assert!(error(&r.db.submit(&request).unwrap()).is_null());
        if pending {
            assert!(r.run(2, 1, 10, 2, "Accept").is_null());
        }
        // One second before the deadline, acceptance and confirmation are both still allowed.
        r.at(8);
        let accept = submission(&mut r.db, 8, 1, 10, 2, "Accept");
        let holder = Connection::open(r.store.path()).unwrap();
        holder.execute_batch("BEGIN IMMEDIATE").unwrap();
        HOLDER.set(Some((holder, r.clock.clone())));
        r.db.service.db.busy_handler(Some(release)).unwrap();
        if pending {
            r.db.advance(None).unwrap();
        } else {
            assert!(!error(&r.db.submit(&accept).unwrap()).is_null());
        }
        assert!(HOLDER.take().is_none(), "the writer never waited");
        assert_eq!(r.phase(10), "Expired");
    }
}

#[test]
fn confirmed_and_disputed_holds_survive_restart() {
    let mut r = Rig::confirmed();
    for (i, (actor, action)) in [
        (1, "Approach"),
        (1, "Arrive"),
        (2, "Verify"),
        (1, "Start"),
        (1, "Progress"),
        (1, "Report"),
        (2, "Dispute"),
    ]
    .into_iter()
    .enumerate()
    {
        let before = r.head();
        r = r.reopen();
        assert_eq!(r.head(), before);
        let i = i as u64;
        r.at(8 + i);
        r.db.advance(Some(1)).unwrap();
        assert_eq!(r.run(8 + i, 1, 11, 2, "Accept"), "Busy");
        assert!(r.run(8 + i, actor, 10, 5 + i, action).is_null());
        r.db.service
            .db
            .query_row("SELECT count(*) FROM hold WHERE driver=1", [], |r| {
                assert_eq!(r.get::<_, u64>(0)?, 1);
                Ok(())
            })
            .unwrap();
    }
    assert_eq!(r.phase(10), "Disputed");
    let mut r = r.reopen();
    assert!(r.run(20, 1, 0, 0, "Available").is_null());
    assert!(r.run(20, 4, 0, 0, "Available").is_null());
    assert_eq!(r.run(21, 1, 11, 2, "Accept"), "Busy");
    assert_eq!(r.run(21, 2, 12, 0, "Request"), "Busy");
}

#[test]
fn store_changed_without_the_key_is_refused() {
    for sql in [
        "UPDATE ride SET revision=revision+1 WHERE request=10",
        "UPDATE authority SET now=now+1",
        "UPDATE participant SET shift_until=99 WHERE actor=4",
        "UPDATE outcomes SET result='{}' WHERE id='2-10-Request-1'",
        "UPDATE history SET command=NULL WHERE command='2-10-Request-1'",
        "PRAGMA foreign_keys=OFF; DELETE FROM outcomes WHERE id='2-10-Request-1'",
        "INSERT INTO outcomes VALUES('forged',zeroblob(32),'{}','{}')",
        "UPDATE history SET signature=(SELECT signature FROM history WHERE sequence=1) WHERE sequence=3",
        "DELETE FROM history WHERE sequence=1",
        // Dropping the newest head leaves rows that no remaining head describes.
        "DELETE FROM history WHERE sequence=3",
        "INSERT INTO key_version VALUES(2,'00')",
    ] {
        let r = Rig::offered();
        r.db.service.db.execute_batch(sql).unwrap();
        assert!(r.db.service.db.changes() > 0, "{sql}");
        assert!(reopen(&r.store, &r.clock).is_err(), "{sql}");
    }
    // A running writer also stops before extending rows its head does not describe.
    let mut r = Rig::offered();
    let accept = submission(&mut r.db, 1, 1, 10, 2, "Accept");
    let evidence = "2-10-Request-1";
    r.db.service
        .db
        .execute("UPDATE outcomes SET result='{}' WHERE id=?", [evidence])
        .unwrap();
    assert!(matches!(
        r.db.outcome(evidence, &nonce(1)),
        Err(Refusal::Unavailable(_))
    ));
    r.db.service
        .db
        .execute("UPDATE authority SET seq=seq+1", [])
        .unwrap();
    assert!(matches!(r.db.head(&nonce(1)), Err(Refusal::Unavailable(_))));
    assert!(matches!(r.db.submit(&accept), Err(Refusal::Unavailable(_))));
}

#[test]
fn stores_are_never_reset_replaced_or_converted() {
    let store = Store::new();
    let clock = Clock::default();
    let path = store.path();
    let create = |seed| Retained::create(&path, None, key(seed), EPOCH, time(&clock));
    // Missing: open must not create one.
    assert!(reopen(&store, &clock).is_err());
    assert!(!fs::exists(&path).unwrap());
    // Empty: neither path adopts it.
    fs::write(&path, "").unwrap();
    assert!(reopen(&store, &clock).is_err());
    assert!(create(7).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"");
    // Format 2 is not converted.
    drop(open(&path).unwrap());
    let old = fs::read(&path).unwrap();
    assert!(reopen(&store, &clock).is_err());
    assert!(create(7).is_err());
    assert_eq!(fs::read(&path).unwrap(), old);
    // Format 3 is refused by the format 2 service, by another key and by a second create.
    fs::remove_file(&path).unwrap();
    drop(create(7).unwrap());
    let new = fs::read(&path).unwrap();
    assert!(open(&path).is_err());
    assert!(create(7).is_err());
    assert!(Retained::open(&path, None, key(8), time(&clock)).is_err());
    let rotated = Key {
        version: 2,
        ..key(7)
    };
    assert!(Retained::open(&path, None, rotated, time(&clock)).is_err());
    assert_eq!(fs::read(&path).unwrap(), new);
    assert!(reopen(&store, &clock).is_ok());
}

// Negative control. WP3 must not be read as rollback protection: the restored store is
// internally valid, keeps signing and forks. Only a head kept elsewhere shows the difference.
#[test]
fn restored_store_still_forks_with_valid_signatures() {
    let mut r = Rig::offered();
    assert!(r.run(2, 1, 10, 2, "Accept").is_null());
    r = r.reopen();
    let backup = fs::read(r.store.path()).unwrap();
    r.at(7);
    // Presence is not stored, so refresh it. This can confirm in the same step.
    r.db.advance(Some(1)).unwrap();
    assert_eq!(r.phase(10), "Confirmed");
    let kept_elsewhere = r.head();
    let Rig { store, clock, db } = r;
    drop(db);
    fs::write(store.path(), backup).unwrap();
    clock.store(3, SeqCst);
    let mut db = reopen(&store, &clock).unwrap();
    assert!(head(&mut db).sequence < kept_elsewhere.sequence);
    let cancel = submission(&mut db, 3, 2, 10, 4, "Cancel");
    let receipt = db.submit(&cancel).unwrap();
    assert!(error(&receipt).is_null());
    assert_eq!(phase(&db, 10), "Cancelled");
    let forked = receipt
        .verify(&trust(), &cancel.id, &cancel.digest)
        .unwrap();
    // Same height, same parent, both signed. Sequence alone would no longer reveal it.
    assert_eq!(forked.sequence, kept_elsewhere.sequence);
    assert_eq!(forked.previous, kept_elsewhere.previous);
    assert_ne!(forked.digest(), kept_elsewhere.digest());
}

#[test]
fn unjournalled_retention_rejection_commits_nothing_and_v2_evidence_is_unchanged() {
    let person = |i: u64| SigningKey::from_bytes(&[i as u8; 32]);
    let registry = Arc::new(Registry {
        keys: std::array::from_fn(|i| hex::encode(person(i as u64 + 1).verifying_key().to_bytes())),
        signer: person(9),
    });
    let mut r = Rig::new(Some(registry.clone()));
    for (actor, id, revision, action) in [
        (1, 0, 0, "Available"),
        (2, 10, 0, "Request"),
        (1, 10, 2, "Accept"),
    ] {
        assert!(r.run(1, actor, id, revision, action).is_null());
    }
    let agreement = |r: &Rig| {
        let text: String =
            r.db.service
                .db
                .query_row("SELECT agreement FROM ride", [], |r| r.get(0))
                .unwrap();
        serde_json::from_str::<agreement::Agreement>(&text).unwrap()
    };
    let terms = agreement(&r).terms;
    let signed = |r: &mut Rig, actor: u64, revision, action: &str, message: String| {
        let s = submission(&mut r.db, 2, actor, 10, revision, action);
        altered(&s, |c| {
            c.signature = Some(hex::encode(
                person(actor).sign(message.as_bytes()).to_bytes(),
            ));
        })
    };
    r.at(2);
    for (actor, role) in [(1, "driver"), (2, "passenger")] {
        let s = signed(&mut r, actor, 4, "Sign", terms.consent(role));
        assert!(error(&r.db.submit(&s).unwrap()).is_null());
    }
    r.at(7);
    r.db.advance(None).unwrap();
    assert_eq!(r.phase(10), "Confirmed");
    let retain = signed(&mut r, 1, 5, "Retain", terms.retained("driver"));
    let before = r.head();
    r.db.service.suspended = vec![2];
    assert!(matches!(r.db.submit(&retain), Err(Refusal::Rejected(e)) if e == "Invalid"));
    assert_eq!(r.head(), before);
    r.db.service.suspended.clear();
    assert!(error(&r.db.submit(&retain).unwrap()).is_null());
    // The ride receipt is still signed by the v2 key over the frozen v2 bytes.
    let seal = agreement(&r).evidence().unwrap().seal;
    let seal = ed25519_dalek::Signature::from_slice(&hex::decode(seal).unwrap()).unwrap();
    registry
        .signer
        .verifying_key()
        .verify_strict(terms.receipt().as_bytes(), &seal)
        .unwrap();
}
