use super::persistence::{Store, wait};
use super::*;
use authority::retained::{Founding, Key, Retained};
use ed25519_dalek::{Signer, SigningKey};
use huber_authority::{
    Head, HeadRef, Receipt, Refusal, RetainedAuthority, Submission, Trust, authorship,
    digest as sha256,
};
use huber_statements::{CommandAuthorship, Role, Statement, digest as hash};
use std::{
    env, fs,
    process::Command as Process,
    sync::{
        Barrier,
        atomic::{AtomicU64, Ordering::SeqCst},
    },
    time::Duration,
};

mod floors;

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
fn person(actor: u64) -> SigningKey {
    SigningKey::from_bytes(&[actor as u8; 32])
}
fn public(k: &SigningKey) -> String {
    hex::encode(k.verifying_key().to_bytes())
}
fn receipts() -> SigningKey {
    person(9)
}
fn founding() -> Founding {
    let policy = r#"{"domain":"huber.policy","version":1,"rules":[{"action":"admit","with":null,"approvals":1,"organisations":1}]}"#;
    let members = format!(
        r#"[{{"key":"{}","person":"p1","organisation":"o1","duties":["enrol"]}}]"#,
        public(&person(8))
    );
    let genesis = format!(
        r#"{{"domain":"huber.genesis","version":1,"market":1,"authority":"{}","witness":"{}","members":"{}","policy":"{}","salt":"{}"}}"#,
        public(&receipts()),
        public(&key(7).signer),
        hash(&members),
        hash(policy),
        nonce(0)
    );
    let roster = format!(
        r#"{{"domain":"huber.roster","version":1,"marketplace":"{}","sequence":1,"previous":"{}","members":{members},"policy":"{}"}}"#,
        hash(&genesis),
        nonce(0),
        hash(policy)
    );
    Founding {
        epoch: EPOCH,
        agents: std::array::from_fn(|i| public(&person(i as u64 + 1))),
        genesis,
        roster,
        policy: policy.into(),
    }
}
fn reopen(store: &Store, clock: &Clock) -> Result<Retained> {
    Retained::open(&store.path(), receipts(), key(7), time(clock))
}

struct Rig {
    store: Store,
    clock: Clock,
    db: Retained,
}
impl Rig {
    fn new() -> Self {
        let store = Store::new();
        let clock = Clock::default();
        let db =
            Retained::create(&store.path(), &founding(), receipts(), key(7), time(&clock)).unwrap();
        Self { store, clock, db }
    }
    /// Driver 1 online, with passengers 2 and 3 both offered to that driver.
    fn offered() -> Self {
        let mut r = Self::new();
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
        r.consent();
        r.at(7);
        r.db.advance(None).unwrap();
        assert_eq!(r.phase(10), "Confirmed");
        r
    }
    /// Both parties also hold the signed receipt, so travel may begin.
    fn established() -> Self {
        let mut r = Self::confirmed();
        for actor in [1, 2] {
            let s = r.v2(7, actor, 5, "Retain");
            assert!(error(&r.db.submit(&s).unwrap()).is_null());
        }
        r
    }
    fn consent(&mut self) {
        for actor in [1, 2] {
            let s = self.v2(2, actor, 4, "Sign");
            assert!(error(&self.db.submit(&s).unwrap()).is_null());
        }
    }
    fn agreement(&self) -> agreement::Agreement {
        let text: String = self
            .db
            .service
            .db
            .query_row("SELECT agreement FROM ride WHERE request=10", [], |r| {
                r.get(0)
            })
            .unwrap();
        serde_json::from_str(&text).unwrap()
    }
    /// `Sign` or `Retain`, carrying the separate frozen v2 signature.
    fn v2(&mut self, now: u64, actor: u64, revision: u64, action: &str) -> Submission {
        let terms = self.agreement().terms;
        let role = if actor == 1 { "driver" } else { "passenger" };
        let s = submission(&mut self.db, now, actor, 10, revision, action);
        altered(&s, |c| {
            let message = if action == "Sign" {
                terms.consent(role)
            } else {
                c.id = format!("retain-{actor}-{}", int02_protocol::digest(&terms));
                terms.retained(role)
            };
            c.signature = Some(sign(actor, &message));
        })
    }
    fn holds(&self) -> u64 {
        self.db
            .service
            .db
            .query_row("SELECT count(*) FROM hold WHERE driver=1", [], |r| r.get(0))
            .unwrap()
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
/// Command IDs name their owner. The rest only has to look like a UUID.
fn id(actor: u64, request: u64, action: &str, now: u64) -> String {
    let h = sha256(&format!("{request}-{action}-{now}"));
    let parts = [&h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32]];
    format!("{actor}-{}", parts.join("-"))
}
fn sign(actor: u64, message: &str) -> String {
    hex::encode(person(actor).sign(message.as_bytes()).to_bytes())
}
fn statement(c: &Command, command: &str) -> CommandAuthorship {
    CommandAuthorship {
        domain: "huber.command".into(),
        version: 1,
        marketplace: hash(&founding().genesis),
        participant: c.actor,
        agent_version: 1,
        role: if [1, 4, 5].contains(&c.actor) {
            Role::Driver
        } else {
            Role::Passenger
        },
        id: c.id.clone(),
        command: hash(command),
    }
}
/// Author a statement with any key, honest or not.
fn authored(s: Submission, by: u64, change: impl FnOnce(&mut CommandAuthorship)) -> Submission {
    let mut a: CommandAuthorship = serde_json::from_str(&s.statement).unwrap();
    change(&mut a);
    let line = format!(r#"["huber.proof",1,"agent","{}"]"#, hash(&a.encode()));
    Submission {
        statement: a.encode(),
        signature: sign(by, &line),
        ..s
    }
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
        id: id(actor, request, action, now),
        actor,
        request,
        revision,
        action: action.into(),
        epoch: EPOCH,
        market: 1,
        expiry: now + 60,
        driver: None,
        signature: None,
        route: (action == "Request").then(|| ["lan-station".into(), "lan-uni".into()]),
        quote_digest: Some(sha256(&serde_json::to_string(&quote).unwrap())),
    };
    package(&command, head(db).reference())
}
fn package(c: &Command, expected: HeadRef) -> Submission {
    let command = serde_json::to_string(c).unwrap();
    let s = Submission {
        id: c.id.clone(),
        digest: sha256(&command),
        expected,
        statement: statement(c, &command).encode(),
        signature: String::new(),
        command,
    };
    authored(s, c.actor, |_| {})
}
fn altered(s: &Submission, change: impl FnOnce(&mut Command)) -> Submission {
    let mut c = serde_json::from_str(&s.command).unwrap();
    change(&mut c);
    package(&c, s.expected.clone())
}

#[test]
fn every_commit_appends_one_linked_head_with_its_outcome() {
    let mut r = Rig::new();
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
    let mut r = Rig::new();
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
    r.consent();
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
    assert_eq!(evidence.links.len(), 3);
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
        let mut db =
            Retained::open(path.to_str().unwrap(), receipts(), key(7), time(&clock)).unwrap();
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
    let mut r = Rig::new();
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
        let mut r = Rig::new();
        assert!(r.run(1, 1, 0, 0, "Available").is_null());
        let request = submission(&mut r.db, 1, 2, 10, 0, "Request");
        let request = altered(&request, |c| c.expiry = 9);
        assert!(error(&r.db.submit(&request).unwrap()).is_null());
        if pending {
            assert!(r.run(2, 1, 10, 2, "Accept").is_null());
            r.consent();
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
    let mut r = Rig::established();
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
        "UPDATE outcomes SET result='{}' WHERE id='{ID}'",
        "UPDATE history SET command=NULL WHERE command='{ID}'",
        "PRAGMA foreign_keys=OFF; DELETE FROM outcomes WHERE id='{ID}'",
        "INSERT INTO outcomes VALUES('forged',zeroblob(32),'{}','{}')",
        "UPDATE history SET signature=(SELECT signature FROM history WHERE sequence=1) WHERE sequence=3",
        "DELETE FROM history WHERE sequence=1",
        // Dropping the newest head leaves rows that no remaining head describes.
        "DELETE FROM history WHERE sequence=3",
        "INSERT INTO key_version VALUES(2,'00')",
        "INSERT INTO standing VALUES(2,'suspended')",
        "UPDATE binding SET agent=(SELECT public_key FROM key_version) WHERE participant=3",
        "UPDATE marketplace SET policy=roster",
        "DELETE FROM authorship WHERE command='{ID}'",
        "UPDATE authorship SET signature=(SELECT signature FROM authorship WHERE command<>'{ID}' LIMIT 1) WHERE command='{ID}'",
    ] {
        let r = Rig::offered();
        let sql = &sql.replace("{ID}", &id(2, 10, "Request", 1));
        r.db.service.db.execute_batch(sql).unwrap();
        assert!(r.db.service.db.changes() > 0, "{sql}");
        assert!(reopen(&r.store, &r.clock).is_err(), "{sql}");
    }
    // A running writer also stops before extending rows its head does not describe.
    let mut r = Rig::offered();
    let accept = submission(&mut r.db, 1, 1, 10, 2, "Accept");
    let evidence = &id(2, 10, "Request", 1);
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
    let create = |seed| Retained::create(&path, &founding(), receipts(), key(seed), time(&clock));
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
    // A founding that names other keys leaves nothing behind.
    fs::remove_file(&path).unwrap();
    assert!(create(8).is_err());
    assert!(!fs::exists(&path).unwrap());
    // The witness format is refused by the format 2 service, by another key and by a second create.
    drop(create(7).unwrap());
    let new = fs::read(&path).unwrap();
    assert!(open(&path).is_err());
    assert!(create(7).is_err());
    assert!(Retained::open(&path, receipts(), key(8), time(&clock)).is_err());
    let rotated = Key {
        version: 2,
        ..key(7)
    };
    assert!(Retained::open(&path, person(6), key(7), time(&clock)).is_err());
    assert!(Retained::open(&path, receipts(), rotated, time(&clock)).is_err());
    assert_eq!(fs::read(&path).unwrap(), new);
    assert!(reopen(&store, &clock).is_ok());
}

// Negative control. WP3 must not be read as rollback protection: the restored store is
// internally valid, keeps signing and forks. Only a head kept elsewhere shows the difference.
#[test]
fn restored_store_still_forks_with_valid_signatures() {
    let mut r = Rig::offered();
    assert!(r.run(2, 1, 10, 2, "Accept").is_null());
    r.consent();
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
    let mut r = Rig::confirmed();
    let retain = r.v2(7, 1, 5, "Retain");
    // The other party is suspended, so this genuine retention must be retryable later.
    r.db.standing(&[2]).unwrap();
    let before = r.head();
    let retain = |r: &mut Rig| {
        let expected = r.head().reference();
        r.db.submit(&Submission {
            expected,
            ..retain.clone()
        })
    };
    assert!(matches!(retain(&mut r), Err(Refusal::Rejected(e)) if e == "Invalid"));
    assert_eq!(r.head(), before);
    r.db.standing(&[]).unwrap();
    assert!(error(&retain(&mut r).unwrap()).is_null());
    // The ride receipt is still signed by the v2 key over the frozen v2 bytes.
    let a = r.agreement();
    let seal = hex::decode(a.evidence().unwrap().seal).unwrap();
    receipts()
        .verifying_key()
        .verify_strict(
            a.terms.receipt().as_bytes(),
            &ed25519_dalek::Signature::from_slice(&seal).unwrap(),
        )
        .unwrap();
}

/// Refused without a trace: no head, outcome, phase or hold changes, and the ID stays free.
fn refused(r: &mut Rig, s: &Submission, why: &str) {
    let (before, phase, holds) = (r.head(), r.phase(10), r.holds());
    match r.db.submit(s) {
        Err(Refusal::Rejected(e)) => assert_eq!(e, why, "{}", s.command),
        other => panic!("{why}: {other:?} {}", s.command),
    }
    assert_eq!((r.head(), r.phase(10), r.holds()), (before, phase, holds));
    let unused = r.db.outcome(&s.id, &nonce(1));
    assert!(matches!(unused, Err(Refusal::Unknown)));
}

// CM-01 to CM-05 for the command that matters most: it ends the ride and frees both people.
#[test]
fn completion_needs_the_passengers_own_signature_over_these_exact_bytes() {
    let mut r = Rig::established();
    let steps = [
        (1, "Approach"),
        (1, "Arrive"),
        (2, "Verify"),
        (1, "Start"),
        (1, "Progress"),
        (1, "Report"),
    ];
    for (i, (actor, action)) in steps.into_iter().enumerate() {
        assert!(r.run(8, actor, 10, 5 + i as u64, action).is_null());
    }
    let good = submission(&mut r.db, 8, 2, 10, 11, "Acknowledge");
    let earlier = submission(&mut r.db, 9, 2, 10, 10, "Acknowledge");
    let by = |who| authored(good.clone(), who, |_| {});
    let edit = |change: fn(&mut CommandAuthorship)| authored(good.clone(), 2, change);
    let with = |change: fn(&mut Submission)| {
        let mut s = good.clone();
        change(&mut s);
        s
    };
    // The driver, another passenger, the head key and the receipt key cannot speak for them.
    for who in [1, 3, 7, 9] {
        refused(&mut r, &by(who), "Signature");
    }
    for (s, why) in [
        (with(|s| s.statement = "".into()), "Malformed"),
        (with(|s| s.signature = "".into()), "Malformed"),
        (with(|s| s.signature = "00".repeat(64)), "Signature"),
        (with(|s| s.signature.make_ascii_uppercase()), "Malformed"),
        (edit(|a| a.marketplace = hash("other")), "Marketplace"),
        (edit(|a| a.agent_version = 2), "KeyVersion"),
        (edit(|a| a.participant = 3), "Participant"),
        (edit(|a| a.participant = 6), "Participant"),
        (edit(|a| a.role = Role::Driver), "Role"),
        (edit(|a| a.id = id(2, 10, "Other", 1)), "CommandId"),
    ] {
        refused(&mut r, &s, why);
    }
    // A genuine signature moved onto any changed command.
    for change in [
        (|c| c.revision = 10) as fn(&mut Command),
        |c| c.request = 11,
        |c| c.action = "Dispute".into(),
        |c| c.epoch += 1,
        |c| c.market = 2,
        |c| c.expiry += 1,
        |c| c.id = id(2, 10, "Other", 1),
    ] {
        let moved = Submission {
            statement: good.statement.clone(),
            signature: good.signature.clone(),
            ..altered(&good, change)
        };
        refused(&mut r, &moved, "CommandDigest");
    }
    // Properly signed, but for another role, epoch or marketplace number.
    let own = |change: fn(&mut Command)| altered(&good, change);
    refused(&mut r, &own(|c| c.action = "Report".into()), "Role");
    refused(&mut r, &own(|c| c.epoch += 1), "Epoch");
    refused(&mut r, &own(|c| c.market = 2), "Marketplace");
    // Signed for an earlier revision. This one is the passenger's own mistake, so it is recorded.
    assert_eq!(error(&r.db.submit(&earlier).unwrap()), "Stale");
    assert_eq!((r.phase(10).as_str(), r.holds()), ("InProgress", 1));

    // After all of that, the genuine command still works, once.
    let good = Submission {
        expected: r.head().reference(),
        ..good
    };
    let receipt = r.db.submit(&good).unwrap();
    assert!(error(&receipt).is_null());
    assert_eq!((r.phase(10).as_str(), r.holds()), ("Completed", 0));
    assert_eq!(
        receipt.outcome.authorship,
        authorship(&good.statement, &good.signature)
    );
    // Holding the ID does not let a relay read or repeat the outcome without the signature.
    let head = r.head();
    let forged = authored(good.clone(), 1, |_| {});
    assert!(matches!(r.db.submit(&forged), Err(Refusal::Rejected(_))));
    assert_eq!(r.db.submit(&good).unwrap(), receipt);
    assert_eq!(r.head(), head);
    drop(r.reopen());
}

#[test]
fn an_expired_command_is_refused_but_its_committed_retry_is_answered() {
    let mut r = Rig::offered();
    let accept = submission(&mut r.db, 1, 1, 10, 2, "Accept");
    r.at(61);
    refused(&mut r, &accept, "Stale");
    let mut r = Rig::offered();
    let original = r.db.submit(&accept).unwrap();
    r.at(500);
    assert_eq!(r.db.submit(&accept).unwrap(), original);
}

#[test]
fn accepting_commits_to_the_offered_fare() {
    let mut r = Rig::offered();
    let accept = submission(&mut r.db, 1, 1, 10, 2, "Accept");
    for quote in [None, Some(nonce(0))] {
        let now = u64::from(quote.is_some());
        let other = altered(&accept, |c| {
            c.quote_digest = quote;
            c.id = id(1, 10, "Other", now);
        });
        let expected = r.head().reference();
        let reply = r.db.submit(&Submission { expected, ..other }).unwrap();
        assert_eq!(error(&reply), "Invalid");
    }
    assert_eq!(r.phase(10), "Offered");
}

// A caller cannot leave suspension out, because no request carries it.
#[test]
fn suspension_is_committed_survives_restart_and_keeps_confirmed_holds() {
    let mut r = Rig::established();
    let approach = submission(&mut r.db, 8, 1, 10, 5, "Approach");
    r.at(8);
    let before = r.head();
    r.db.standing(&[1]).unwrap();
    r.head().follows(&before).unwrap();
    // Repeating the same policy writes nothing.
    let once = r.head();
    r.db.standing(&[1]).unwrap();
    assert_eq!(r.head(), once);
    let mut r = r.reopen();
    // Signed before the suspension and delivered after it, at the current revision.
    let current = |r: &mut Rig| Submission {
        expected: r.head().reference(),
        ..approach.clone()
    };
    let late = current(&mut r);
    refused(&mut r, &late, "Suspended");
    assert!(matches!(r.db.status(1, None), Err(Refusal::Rejected(e)) if e == "Suspended"));
    // The offer still waiting for this driver is cancelled. The confirmed ride is not.
    assert_eq!(
        (r.phase(11).as_str(), r.phase(10).as_str()),
        ("Cancelled", "Confirmed")
    );
    assert_eq!(r.holds(), 1);
    for bad in [&[0][..], &[6], &[2, 1], &[1, 1]] {
        assert!(matches!(r.db.standing(bad), Err(Refusal::Malformed)));
    }
    r.db.standing(&[]).unwrap();
    let again = current(&mut r);
    assert!(error(&r.db.submit(&again).unwrap()).is_null());
}

#[test]
fn a_status_read_commits_only_when_a_lease_needs_it() {
    let mut r = Rig::offered();
    let start = r.head();
    for now in 1..=15 {
        r.at(now);
        assert_eq!(r.db.status(1, None).unwrap()["now"], now);
        assert_eq!(
            r.db.status(2, None).unwrap()["trips"][0]["phase"],
            "Offered"
        );
    }
    assert_eq!(r.head(), start);
    r.at(16);
    r.db.status(1, None).unwrap();
    r.head().follows(&start).unwrap();
    // A passenger sees only their own rides, and only as themselves.
    assert_eq!(
        r.db.status(3, None).unwrap()["trips"][0]["terms"]["request"],
        11
    );
    assert!(matches!(r.db.status(6, None), Err(Refusal::Malformed)));
}

// The independent vectors in huber-statements must be the bytes that this Market stores.
#[test]
fn verified_commands_keep_their_exact_bytes() {
    let vectors: Value =
        serde_json::from_str(include_str!("../../../huber-statements/vectors/v1.json")).unwrap();
    let mut seen = 0;
    for case in vectors["cases"].as_array().unwrap() {
        if case["kind"] == "command" && case["expect"] == "ok" {
            let text = case["envelope"]["command"].as_str().unwrap();
            let c = Command::from(huber_statements::RideCommand::parse(text).unwrap());
            assert_eq!(serde_json::to_string(&c).unwrap(), text);
            seen += 1;
        }
    }
    assert!(seen >= 18);
}

#[test]
fn founding_keys_cannot_overlap() {
    let store = Store::new();
    let attempt = |change: &dyn Fn(&mut Founding)| {
        let mut f = founding();
        change(&mut f);
        Retained::create(
            &store.path(),
            &f,
            receipts(),
            key(7),
            time(&Clock::default()),
        )
    };
    // Another participant, the receipt key, the head key and an approver.
    for used in [2, 9, 7, 8] {
        assert!(attempt(&|f| f.agents[0] = public(&person(used))).is_err());
        assert!(!fs::exists(store.path()).unwrap());
    }
    assert!(attempt(&|f| f.agents[0].make_ascii_uppercase()).is_err());
    assert!(attempt(&|_| {}).is_ok());
}

// Everything that can happen without a signature, at every stage after confirmation: any amount
// of time, lapsed shifts, polling in anyone's name, suspension of either or both, and a restart.
#[test]
fn nothing_unsigned_moves_or_releases_a_confirmed_ride() {
    fn pressure(r: &mut Rig, now: &mut u64) {
        let row = |r: &Rig| -> (String, u64, bool, bool, u64) {
            r.db.service
                .db
                .query_row(
                    "SELECT phase,revision,halfway,reported,(SELECT count(*) FROM hold h WHERE h.request=10 AND h.passenger=2 AND h.driver=1) FROM ride WHERE request=10",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
                .unwrap()
        };
        let before = row(r);
        assert_eq!(before.4, 1);
        for suspended in [&[][..], &[1], &[2], &[1, 2], &[1, 2, 3, 4, 5], &[]] {
            *now += 100_000;
            r.at(*now);
            r.db.standing(suspended).unwrap();
            r.db.advance(None).unwrap();
            for actor in 1..=5 {
                r.db.advance(Some(actor)).unwrap();
                assert_eq!(
                    r.db.status(actor, Some("lan-station")).is_err(),
                    suspended.contains(&actor)
                );
            }
            assert_eq!(row(r), before);
        }
        drop(reopen(&r.store, &r.clock).unwrap());
        assert_eq!(row(r), before);
    }
    for last in ["Acknowledge", "Dispute"] {
        let mut now = 7;
        // Confirmed, before either party has acknowledged the receipt.
        let mut r = Rig::confirmed();
        pressure(&mut r, &mut now);
        for actor in [1, 2] {
            let s = r.v2(now, actor, 5, "Retain");
            assert!(error(&r.db.submit(&s).unwrap()).is_null());
            pressure(&mut r, &mut now);
        }
        for (i, (actor, action)) in [
            (1, "Approach"),
            (1, "Arrive"),
            (2, "Verify"),
            (1, "Start"),
            (1, "Progress"),
            (1, "Report"),
        ]
        .into_iter()
        .enumerate()
        {
            let revision = 5 + i as u64;
            // The other party's suspension stops this one too, even with a genuine signature.
            r.db.standing(&[3 - actor]).unwrap();
            assert_eq!(r.run(now, actor, 10, revision, action), "Invalid");
            r.db.standing(&[]).unwrap();
            assert!(r.run(now + 1, actor, 10, revision, action).is_null());
            pressure(&mut r, &mut now);
        }
        // Only the passenger's own signed answer ends it, and a dispute still keeps both holds.
        assert!(r.run(now, 2, 10, 11, last).is_null());
        if last == "Dispute" {
            assert_eq!(r.phase(10), "Disputed");
            pressure(&mut r, &mut now);
        } else {
            assert_eq!((r.phase(10).as_str(), r.holds()), ("Completed", 0));
        }
    }
}
