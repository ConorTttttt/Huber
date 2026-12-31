use super::*;
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Child, Command as Process},
    time::{Duration, Instant},
};

pub(super) struct Store(pub(super) PathBuf);
impl Store {
    pub(super) fn new() -> Self {
        let dir = env::temp_dir().join(format!(
            "wp2-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        Self(dir)
    }
    pub(super) fn path(&self) -> String {
        self.0.join("market").to_str().unwrap().to_owned()
    }
    fn db(&self) -> Service {
        open(&self.path()).unwrap()
    }
    fn offered(&self) -> Service {
        let mut db = self.db();
        assert!(run(&mut db, 1, 0, "Available", 1).is_null());
        assert!(run(&mut db, 2, 10, "Request", 2).is_null());
        db
    }
    fn spawn(&self, name: &str, command: &Value, now: u64, stop: &str) -> Child {
        Process::new(env::current_exe().unwrap())
            .args([
                "--exact",
                "tests::persistence::competing_processes_reserve_once_and_replay_exactly",
            ])
            .env("WP2_DIR", &self.0)
            .env("WP2_NAME", name)
            .env("WP2_INPUT", command.to_string())
            .env("WP2_TIME", now.to_string())
            .env("WP2_STOP", stop)
            .spawn()
            .unwrap()
    }
    fn race(&self, a: (&Value, u64), b: (&Value, u64)) -> [Value; 2] {
        let children = [self.spawn("a", a.0, a.1, ""), self.spawn("b", b.0, b.1, "")];
        for name in ["a", "b"] {
            wait(&self.0.join(name));
        }
        fs::write(self.0.join("go"), "").unwrap();
        for mut child in children {
            assert!(child.wait().unwrap().success());
        }
        ["a.out", "b.out"]
            .map(|name| serde_json::from_slice(&fs::read(self.0.join(name)).unwrap()).unwrap())
    }
}
impl Drop for Store {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

pub(super) fn wait(path: &Path) {
    let start = Instant::now();
    while !path.exists() {
        assert!(
            start.elapsed() < Duration::from_secs(20),
            "timeout waiting for {path:?}"
        );
        std::thread::sleep(Duration::from_millis(5));
    }
}

pub(crate) fn crash_point(path: &str, stage: &str) {
    if path == "/v1/command" && env::var("WP2_STOP").as_deref() == Ok(stage) {
        let dir = PathBuf::from(env::var_os("WP2_DIR").unwrap());
        fs::write(dir.join("paused"), "").unwrap();
        wait(&dir.join("never"));
    }
}

fn writer_process(dir: PathBuf) {
    let name = env::var("WP2_NAME").unwrap();
    let mut db = open(dir.join("market").to_str().unwrap()).unwrap();
    // Refresh process-local presence before lining up the competing commands.
    status(&mut db, 3);
    fs::write(dir.join(&name), "").unwrap();
    wait(&dir.join("go"));
    let now = env::var("WP2_TIME").unwrap().parse().unwrap();
    let input = env::var("WP2_INPUT").unwrap();
    let result = if input == "null" {
        status(&mut db, now)
    } else {
        handle(&mut db, "/v1/command", &input, now).unwrap()
    };
    fs::write(dir.join(format!("{name}.out")), result.to_string()).unwrap();
}

#[test]
fn competing_processes_reserve_once_and_replay_exactly() {
    if let Some(dir) = env::var_os("WP2_DIR") {
        return writer_process(dir.into());
    }
    for duplicate in [false, true] {
        let store = Store::new();
        let mut db = store.offered();
        assert!(run(&mut db, 3, 11, "Request", 3).is_null());
        let a = command(&mut db, 1, 10, "Accept", 3);
        let b = if duplicate {
            a.clone()
        } else {
            command(&mut db, 1, 11, "Accept", 3)
        };
        let [x, y] = store.race((&a, 4), (&b, 4));
        if duplicate {
            assert_eq!(x, y);
            assert!(x["error"].is_null());
        } else {
            assert!(
                (x["error"].is_null() && y["error"] == "Busy")
                    || (y["error"].is_null() && x["error"] == "Busy")
            );
        }
        let s = status(&mut db, 9);
        assert_eq!(
            s["trips"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|r| r["phase"] == "Confirmed")
                .count(),
            1
        );
        assert_eq!(submit(&mut db, &a, 10), x);
        assert_eq!(submit(&mut db, &b, 10), y);
    }
}

#[test]
fn confirmation_serializes_with_cancel_or_another_confirmation() {
    for cancel in [true, false] {
        let store = Store::new();
        let mut db = store.offered();
        assert!(run(&mut db, 1, 10, "Accept", 3).is_null());
        let c = command(&mut db, 2, 10, "Cancel", 4);
        let [a, b] = store.race(
            if cancel { (&c, 7) } else { (&Value::Null, 8) },
            (&Value::Null, 8),
        );
        let expected = if cancel && a["error"].is_null() {
            "Cancelled"
        } else {
            "Confirmed"
        };
        assert_eq!(b["trips"][0]["phase"], expected);
        assert_eq!(status(&mut db, 9)["trips"][0]["phase"], expected);
        if !cancel {
            assert_eq!(a["trips"][0]["revision"], b["trips"][0]["revision"]);
        }
    }
}

#[test]
fn kill_writer_on_each_side_of_commit() {
    for stage in ["before", "after"] {
        let store = Store::new();
        let mut db = store.offered();
        let a = command(&mut db, 1, 10, "Accept", 3);
        drop(db);
        fs::write(store.0.join("go"), "").unwrap();
        let mut child = store.spawn("writer", &a, 4, stage);
        wait(&store.0.join("paused"));
        child.kill().unwrap();
        assert!(!child.wait().unwrap().success());
        let mut db = store.db();
        let committed = stage == "after";
        let result = handle(&mut db, "/v1/outcome/1-10-Accept-3", "", 5).unwrap();
        assert_eq!(result["event"] == "Outcome", committed);
        let s = status(&mut db, 5);
        assert_eq!(
            s["trips"][0]["phase"],
            if committed {
                "ReservationPending"
            } else {
                "Offered"
            }
        );
        let replay = submit(&mut db, &a, 5);
        assert!(replay["error"].is_null());
        if committed {
            assert_eq!(replay, result);
        }
        assert_eq!(status(&mut db, 10)["trips"][0]["phase"], "Confirmed");
    }
}

#[test]
fn database_rejects_duplicate_holds_and_mismatched_parties() {
    let store = Store::new();
    let mut db = store.offered();
    assert!(run(&mut db, 3, 11, "Request", 3).is_null());
    assert!(run(&mut db, 1, 10, "Accept", 4).is_null());
    let tx = db.db.transaction().unwrap();
    // Bypass Rust deliberately. Both requests name the same driver.
    let e = tx
        .execute("UPDATE hold SET driver=1 WHERE request=11", [])
        .unwrap_err();
    assert_eq!(
        e.sqlite_error().unwrap().extended_code,
        rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE
    );
    tx.execute("DELETE FROM hold WHERE request=11", []).unwrap();
    tx.execute("UPDATE ride SET passenger=2,driver=4 WHERE request=11", [])
        .unwrap();
    let e = tx
        .execute("INSERT INTO hold VALUES(11,2,4)", [])
        .unwrap_err();
    assert_eq!(
        e.sqlite_error().unwrap().extended_code,
        rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE
    );
    let e = tx
        .execute("INSERT INTO hold VALUES(11,3,NULL)", [])
        .unwrap_err();
    assert_eq!(
        e.sqlite_error().unwrap().extended_code,
        rusqlite::ffi::SQLITE_CONSTRAINT_FOREIGNKEY
    );
    tx.rollback().unwrap();
    db.db
        .execute("DELETE FROM hold WHERE request=10", [])
        .unwrap();
    assert!(handle(&mut db, "/v1/status/1", "", 5).is_err());
    assert!(open(&store.path()).is_err());
}

#[test]
fn locked_and_interrupted_writes_do_not_publish_or_journal_success() {
    let store = Store::new();
    let mut db = store.offered();
    let other = store.db();
    let accept = command(&mut db, 1, 10, "Accept", 3);
    db.db.busy_timeout(Duration::ZERO).unwrap();
    other.db.execute_batch("BEGIN IMMEDIATE").unwrap();
    let err = handle(&mut db, "/v1/command", &accept.to_string(), 4).unwrap_err();
    assert_eq!(
        err.downcast_ref::<rusqlite::Error>()
            .unwrap()
            .sqlite_error_code(),
        Some(rusqlite::ErrorCode::DatabaseBusy)
    );
    other.db.execute_batch("ROLLBACK").unwrap();
    db.db.execute_batch("CREATE TEMP TRIGGER interrupt BEFORE INSERT ON hold BEGIN SELECT RAISE(ABORT,'injected'); END;").unwrap();
    assert!(handle(&mut db, "/v1/command", &accept.to_string(), 4).is_err());
    drop(db);
    let mut db = store.db();
    assert_eq!(
        handle(&mut db, "/v1/outcome/1-10-Accept-3", "", 5).unwrap()["event"],
        "Unknown"
    );
    assert_eq!(status(&mut db, 5)["trips"][0]["phase"], "Offered");
    assert!(submit(&mut db, &accept, 5)["error"].is_null());
}

// Another writer holds the lock until SQLite reports contention. Only then does time reach the
// deadline and the lock free up, so the waiting writer always decides after the deadline.
#[test]
fn deadline_passing_while_a_writer_waits_is_honoured() {
    use std::cell::{Cell, RefCell};
    thread_local! {
        static HOLDER: RefCell<Option<Connection>> = const { RefCell::new(None) };
        static NOW: Cell<u64> = const { Cell::new(8) };
    }
    struct Shared;
    impl Clock for Shared {
        fn seconds(self) -> Result<u64> {
            Ok(NOW.get())
        }
    }
    fn release(_: i32) -> bool {
        let Some(holder) = HOLDER.take() else {
            return false;
        };
        NOW.set(9);
        holder.execute_batch("ROLLBACK").unwrap();
        true
    }
    for pending in [false, true] {
        let store = Store::new();
        let mut db = store.db();
        assert!(run(&mut db, 1, 0, "Available", 1).is_null());
        let mut request = command(&mut db, 2, 10, "Request", 2);
        request["expiry"] = json!(9);
        assert!(submit(&mut db, &request, 2)["error"].is_null());
        if pending {
            assert!(run(&mut db, 1, 10, "Accept", 3).is_null());
        }
        // One second before the deadline, acceptance and confirmation are both still allowed.
        NOW.set(8);
        let accept = command(&mut db, 1, 10, "Accept", 7).to_string();
        let holder = Connection::open(store.path()).unwrap();
        holder.execute_batch("BEGIN IMMEDIATE").unwrap();
        HOLDER.set(Some(holder));
        db.db.busy_handler(Some(release)).unwrap();
        if pending {
            handle(&mut db, "/v1/status/1", "", Shared).unwrap();
        } else {
            let reply = handle(&mut db, "/v1/command", &accept, Shared).unwrap();
            assert!(!reply["error"].is_null());
        }
        assert!(HOLDER.take().is_none(), "the writer never waited");
        assert_eq!(status(&mut db, 9)["trips"][0]["phase"], "Expired");
    }
}

#[test]
fn legacy_unknown_and_partial_schemas_are_never_reinitialized() {
    for sql in [
        "CREATE TABLE head(state TEXT); INSERT INTO head VALUES('legacy')",
        "PRAGMA user_version=99",
        "PRAGMA user_version=2; CREATE TABLE authority(epoch INTEGER)",
    ] {
        let store = Store::new();
        Connection::open(store.path())
            .unwrap()
            .execute_batch(sql)
            .unwrap();
        let original = fs::read(store.path()).unwrap();
        assert!(
            open(&store.path())
                .err()
                .unwrap()
                .to_string()
                .contains("incompatible Market schema")
        );
        assert_eq!(original, fs::read(store.path()).unwrap());
    }
}

#[test]
fn identity_binding_survives_restart() {
    use ed25519_dalek::SigningKey;
    let store = Store::new();
    let registry = |seed| {
        Arc::new(Registry {
            keys: std::array::from_fn(|i| {
                hex::encode(
                    SigningKey::from_bytes(&[i as u8 + 1; 32])
                        .verifying_key()
                        .to_bytes(),
                )
            }),
            signer: SigningKey::from_bytes(&[seed; 32]),
        })
    };
    drop(open_mode(&store.path(), Some(registry(9))).unwrap());
    assert!(open(&store.path()).is_err());
    assert!(open_mode(&store.path(), Some(registry(8))).is_err());
    let db = open_mode(&store.path(), Some(registry(9))).unwrap();
    db.db
        .execute("UPDATE participant SET public_key=NULL WHERE actor=2", [])
        .unwrap();
    assert!(open_mode(&store.path(), Some(registry(9))).is_err());
}

#[test]
fn another_writers_withdrawal_invalidates_local_discovery() {
    let store = Store::new();
    let mut db = store.db();
    assert!(run(&mut db, 1, 0, "Available", 1).is_null());
    let mut other = store.db();
    assert!(run(&mut other, 1, 0, "Away", 2).is_null());
    assert_eq!(run(&mut db, 2, 10, "Request", 3), "Unavailable");
}

#[test]
fn complete_database_restore_can_fork_history() {
    let store = Store::new();
    let mut db = store.offered();
    assert!(run(&mut db, 1, 10, "Accept", 3).is_null());
    let cancel = command(&mut db, 2, 10, "Cancel", 4);
    drop(db);
    let backup = fs::read(store.path()).unwrap();
    let mut db = store.db();
    assert_eq!(status(&mut db, 8)["trips"][0]["phase"], "Confirmed");
    assert!(!submit(&mut db, &cancel, 9)["error"].is_null());
    drop(db);
    // Negative control: restore the *entire* closed store including outcomes.
    fs::write(store.path(), backup).unwrap();
    let mut restored = store.db();
    assert!(submit(&mut restored, &cancel, 5)["error"].is_null());
    assert_eq!(status(&mut restored, 9)["trips"][0]["phase"], "Cancelled");
}

#[test]
fn disputed_and_suspended_holds_survive_reopen() {
    let store = Store::new();
    let mut db = store.offered();
    assert!(run(&mut db, 1, 10, "Accept", 3).is_null());
    assert_eq!(status(&mut db, 8)["trips"][0]["phase"], "Confirmed");
    drop(db);
    let mut db = store.db();
    db.suspended = vec![2];
    assert_eq!(status(&mut db, 9)["trips"][0]["recovery_required"], true);
    assert_eq!(run(&mut db, 3, 11, "Request", 10), "Busy");
    db.suspended.clear();
    for (actor, action) in [
        (1, "Approach"),
        (1, "Arrive"),
        (2, "Verify"),
        (1, "Start"),
        (1, "Progress"),
        (1, "Report"),
        (2, "Dispute"),
    ] {
        assert!(run(&mut db, actor, 10, action, 11).is_null());
    }
    drop(db);
    let mut db = store.db();
    assert_eq!(status(&mut db, 12)["trips"][0]["phase"], "Disputed");
    assert_eq!(run(&mut db, 3, 12, "Request", 13), "Busy");
    assert!(run(&mut db, 4, 0, "Available", 14).is_null());
    assert_eq!(run(&mut db, 2, 13, "Request", 15), "Busy");
}

#[test]
fn competing_passenger_requests_across_processes() {
    let store = Store::new();
    let mut db = store.db();
    assert!(run(&mut db, 1, 0, "Available", 1).is_null());
    let a = command(&mut db, 2, 10, "Request", 2);
    let b = command(&mut db, 2, 11, "Request", 2);
    let [x, y] = store.race((&a, 4), (&b, 4));
    assert!(
        (x["error"].is_null() && y["error"] == "Busy")
            || (y["error"].is_null() && x["error"] == "Busy")
    );
    assert_eq!(status(&mut db, 5)["trips"].as_array().unwrap().len(), 1);
}

#[test]
fn reader_blocking_commit_leaves_no_acknowledgement() {
    let store = Store::new();
    let mut db = store.offered();
    let reader = store.db();
    let c = command(&mut db, 1, 10, "Accept", 3);
    db.db.busy_timeout(Duration::ZERO).unwrap();
    reader
        .db
        .execute_batch("BEGIN; SELECT * FROM ride;")
        .unwrap();
    let error = handle(&mut db, "/v1/command", &c.to_string(), 4).unwrap_err();
    assert_eq!(
        error
            .downcast_ref::<rusqlite::Error>()
            .unwrap()
            .sqlite_error_code(),
        Some(rusqlite::ErrorCode::DatabaseBusy)
    );
    reader.db.execute_batch("ROLLBACK").unwrap();
    assert_eq!(status(&mut db, 5)["trips"][0]["phase"], "Offered");
    assert_eq!(
        handle(&mut db, "/v1/outcome/1-10-Accept-3", "", 5).unwrap()["event"],
        "Unknown"
    );
    assert!(submit(&mut db, &c, 6)["error"].is_null());
}

#[test]
fn storage_sample() {
    // Measure the service boundary, excluding command construction. No timing assertions.
    let store = Store::new();
    let mut db = store.db();
    assert!(run(&mut db, 1, 0, "Available", 1).is_null());
    let mut samples = Vec::new();
    for id in 1..=50 {
        for action in ["Request", "Cancel"] {
            let c = command(&mut db, 2, id, action, 2);
            let body = c.to_string();
            let start = Instant::now();
            let result = handle(&mut db, "/v1/command", &body, 2).unwrap();
            samples.push(start.elapsed().as_micros());
            assert!(result["error"].is_null());
        }
    }
    samples.sort_unstable();
    drop(db);
    let bytes = fs::metadata(store.path()).unwrap().len();
    let start = Instant::now();
    let db = store.db();
    let reopen = start.elapsed().as_micros();
    assert_eq!(
        db.db
            .query_row("SELECT count(*) FROM ride", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        50
    );
    println!(
        "WP2 100 commands: p50={}us p95={}us reopen={reopen}us file={bytes}B",
        samples[49], samples[94]
    );
}

#[test]
fn expiry_and_lower_numbered_replacement_share_one_transaction() {
    let store = Store::new();
    let mut db = store.db();
    assert!(run(&mut db, 1, 0, "Available", 1).is_null());
    let mut first = command(&mut db, 2, 20, "Request", 2);
    first["expiry"] = json!(6);
    assert!(submit(&mut db, &first, 2)["error"].is_null());
    assert!(run(&mut db, 1, 20, "Accept", 3).is_null());
    let delayed = command(&mut db, 2, 20, "Cancel", 4);
    let next = command(&mut db, 2, 10, "Request", 4);
    assert!(submit(&mut db, &next, 6)["error"].is_null());
    drop(db);
    let mut db = store.db();
    let s = status(&mut db, 7);
    assert_eq!(s["trips"][0]["phase"], "Offered");
    assert_eq!(s["trips"][1]["phase"], "Expired");
    assert_eq!(submit(&mut db, &delayed, 8)["error"], "Stale");
    assert!(run(&mut db, 1, 10, "Accept", 9).is_null());
}
