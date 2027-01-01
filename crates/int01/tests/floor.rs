//! The participant's floor program as a real process on real files. The witness here is a signing
//! key and a list of heads, so each test can present any history, honest or not.
use ed25519_dalek::SigningKey;
use huber_authority::{
    DOMAIN, Evidence, Head, Outcome, Receipt, SignedHead, VERSION, authorship, digest, genesis,
    status::SignedStatus,
};
use serde_json::{Value, json};
use std::{
    fs,
    io::Write,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::atomic::{AtomicU64, Ordering::SeqCst},
};

const MARKETPLACE: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}
fn nonce(n: u8) -> String {
    hex::encode([n; 32])
}
fn pin() -> Value {
    json!({"marketplace":MARKETPLACE,"market":1,"epoch":7,"key_version":1,
        "key":hex::encode(key(7).verifying_key().to_bytes())})
}
fn outcome(n: u64) -> Outcome {
    Outcome {
        id: format!("2-{n}"),
        command: digest(&format!("command {n}")),
        authorship: authorship("statement", "signature"),
        result: json!({"id":format!("2-{n}"),"error":null}).to_string(),
    }
}
/// Every third head commits an outcome. `story` makes histories differ from `split` onwards.
fn history(len: u64, split: u64, story: &str) -> Vec<Head> {
    let mut heads: Vec<Head> = Vec::new();
    for n in 0..len {
        let story = if n < split { "shared" } else { story };
        heads.push(Head {
            domain: DOMAIN.into(),
            version: VERSION,
            market: 1,
            epoch: 7,
            sequence: n,
            previous: heads.last().map_or_else(genesis, Head::digest),
            state: digest(&format!("{story} {n}")),
            outcome: (n > 0 && n % 3 == 0).then(|| outcome(n).digest()),
            key_version: 1,
        });
    }
    heads
}
fn texts(heads: &[Head]) -> Vec<String> {
    heads.iter().map(Head::encode).collect()
}

struct Participant(PathBuf);
impl Drop for Participant {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}
impl Participant {
    fn empty() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let n = NEXT.fetch_add(1, SeqCst);
        let dir = std::env::temp_dir().join(format!("floor-{}-{n}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        Self(dir)
    }
    fn new() -> Self {
        let p = Self::empty();
        assert_eq!(p.run(json!({"op":"create"})), json!({"ok":null}));
        p
    }
    /// Has verified the shared history up to one sequence.
    fn at(sequence: u64) -> Self {
        let p = Self::new();
        let h = history(sequence + 1, 99, "");
        assert_eq!(p.status(None, &h, &[]), "ok");
        p
    }
    fn file(&self) -> PathBuf {
        self.0.join("floor.json")
    }
    fn spawn(&self, mut request: Value) -> Child {
        let fields = request.as_object_mut().unwrap();
        fields.entry("path").or_insert(json!(self.file()));
        fields.entry("pin").or_insert(pin());
        let mut child = Command::new(env!("CARGO_BIN_EXE_huber-floor"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut input = child.stdin.take().unwrap();
        input.write_all(request.to_string().as_bytes()).unwrap();
        child
    }
    fn run(&self, request: Value) -> Value {
        reply(self.spawn(request))
    }
    fn sequence(&self) -> Option<u64> {
        self.run(json!({"op":"show"}))["ok"]["sequence"].as_u64()
    }
    fn status(&self, issued: Option<u64>, h: &[Head], links: &[String]) -> String {
        verdict(&self.run(asked(issued, h, links)))
    }
}
fn reply(child: Child) -> Value {
    let out = child.wait_with_output().unwrap();
    assert!(out.status.success());
    serde_json::from_slice(&out.stdout).unwrap()
}
fn verdict(reply: &Value) -> String {
    reply["refused"].as_str().unwrap_or("ok").to_owned()
}
/// A status over the last head of a history, signed for participant 2.
fn asked(issued: Option<u64>, h: &[Head], links: &[String]) -> Value {
    let head = h.last().unwrap().encode();
    let view = format!(r#"{{"at":{}}}"#, h.len() - 1);
    let proof = SignedStatus::seal(head, MARKETPLACE, 2, view, &nonce(1), &key(7));
    json!({"op":"status","asked":{"nonce":nonce(1),"issued":issued},"actor":2,
        "proof":proof,"links":links})
}
fn evidence(h: &[Head], n: usize) -> Evidence {
    let receipt = Receipt {
        outcome: outcome(n as u64),
        head: SignedHead::seal(&h[n], &key(7)),
    };
    Evidence::seal(receipt, texts(&h[n + 1..]), &nonce(1), &key(7))
}
fn proved(issued: Option<u64>, e: &Evidence, n: u64, links: &[String]) -> Value {
    json!({"op":"outcome","asked":{"nonce":nonce(1),"issued":issued},"id":format!("2-{n}"),
        "command":digest(&format!("command {n}")),"evidence":e,"links":links})
}

#[test]
fn a_floor_advances_only_over_every_link_and_survives_each_process() {
    let p = Participant::new();
    assert_eq!(p.sequence(), None);
    let h = history(12, 99, "");
    let first = p.run(asked(None, &h[..4], &[]));
    assert_eq!(first, json!({"ok":"{\"at\":3}"}));
    assert_eq!(p.sequence(), Some(3));
    // The same head again, then later ones with no, one and many heads between.
    for (to, links) in [(4, 4..4), (5, 4..4), (7, 5..6), (12, 7..11)] {
        let issued = p.sequence();
        assert_eq!(p.status(issued, &h[..to], &texts(&h[links])), "ok");
        assert_eq!(p.sequence(), Some(to as u64 - 1));
    }
}

#[test]
fn an_incomplete_or_altered_proof_never_moves_the_floor() {
    let p = Participant::at(3);
    let before = fs::read(p.file()).unwrap();
    let h = history(10, 99, "");
    let good = texts(&h[4..9]);
    for missing in 0..good.len() {
        let mut cut = good.clone();
        cut.remove(missing);
        assert_eq!(p.status(Some(3), &h, &cut), "Incomplete", "{missing}");
    }
    assert_eq!(p.status(Some(3), &h, &[]), "Incomplete");
    let mut swapped = good.clone();
    swapped.swap(1, 2);
    assert_eq!(p.status(Some(3), &h, &swapped), "Incomplete");
    // Links from another story do not hash into the signed head, so they accuse nobody.
    let other = texts(&history(10, 4, "other")[4..9]);
    assert_eq!(p.status(Some(3), &h, &other), "Invalid");
    let mut garbage = good.clone();
    garbage[2] = "{}".into();
    assert_eq!(p.status(Some(3), &h, &garbage), "Invalid");
    assert_eq!(fs::read(p.file()).unwrap(), before);
    assert!(!p.0.join("floor.json.conflict").exists());
    assert_eq!(p.status(Some(3), &h, &good), "ok");
}

#[test]
fn forged_misdirected_and_replayed_answers_are_invalid() {
    let p = Participant::at(3);
    let before = fs::read(p.file()).unwrap();
    let h = history(5, 99, "");
    let good = asked(Some(3), &h, &[]);
    let head = h[4].encode();
    let seal = |head: &str, marketplace: &str, actor, nonce: &str, seed| {
        json!(SignedStatus::seal(
            head.into(),
            marketplace,
            actor,
            "{}".into(),
            nonce,
            &key(seed)
        ))
    };
    let foreign = |change: fn(&mut Head)| {
        let mut x = h[4].clone();
        change(&mut x);
        seal(&x.encode(), MARKETPLACE, 2, &nonce(1), 7)
    };
    let mut relabelled = good["proof"].clone();
    relabelled["view"] = json!(r#"{"at":4,"phase":"Completed"}"#);
    for (why, proof) in [
        ("another key", seal(&head, MARKETPLACE, 2, &nonce(1), 8)),
        (
            "another marketplace",
            seal(&head, &"b".repeat(64), 2, &nonce(1), 7),
        ),
        (
            "another participant",
            seal(&head, MARKETPLACE, 3, &nonce(1), 7),
        ),
        (
            "an earlier question",
            seal(&head, MARKETPLACE, 2, &nonce(9), 7),
        ),
        ("another market number", foreign(|h| h.market = 2)),
        ("another epoch", foreign(|h| h.epoch = 8)),
        ("another key version", foreign(|h| h.key_version = 2)),
        ("a view the Market rewrote", relabelled),
    ] {
        let mut request = good.clone();
        request["proof"] = proof;
        assert_eq!(verdict(&p.run(request)), "Invalid", "{why}");
        assert_eq!(fs::read(p.file()).unwrap(), before, "{why}");
    }
    assert_eq!(verdict(&p.run(good)), "ok");
}

#[test]
fn rollback_fork_delay_and_a_lowered_floor_are_told_apart() {
    let p = Participant::at(6);
    let before = fs::read(p.file()).unwrap();
    let h = history(7, 99, "");
    // Asked when the floor was already 6, answered with less.
    assert_eq!(p.status(Some(6), &h[..5], &[]), "Rollback");
    // Asked at 3 and overtaken. Nothing is wrong with the witness.
    assert_eq!(p.status(Some(3), &h[..5], &[]), "Superseded");
    assert_eq!(p.status(None, &h[..5], &[]), "Superseded");
    let kept = p.0.join("floor.json.conflict");
    let evidence = fs::read(&kept).unwrap();
    // The same height, one later, and far past the floor.
    for (len, links) in [(7, 7..7), (8, 7..7), (12, 7..11)] {
        let fork = history(len, 5, "other");
        assert_eq!(
            p.status(Some(6), &fork, &texts(&fork[links])),
            "Fork",
            "{len}"
        );
    }
    // This floor was replaced by an older copy after the question was asked.
    assert_eq!(p.status(Some(9), &history(11, 99, ""), &[]), "Regressed");
    assert_eq!(fs::read(p.file()).unwrap(), before);
    assert_eq!(
        fs::read(&kept).unwrap(),
        evidence,
        "the first conflict is kept"
    );
    // A witness that returns to the history it signed is believed again.
    assert_eq!(p.status(Some(6), &history(8, 99, ""), &[]), "ok");
}

#[test]
fn an_outcome_is_proved_on_either_side_of_the_floor() {
    let h = history(10, 99, "");
    // Committed after, at and before the floor. The last is an exact retry.
    for (floor, n) in [(1, 3), (2, 3), (3, 3), (5, 3), (5, 6), (9, 6)] {
        let p = Participant::at(floor);
        let links = texts(&h[floor as usize + 1..n.max(floor as usize + 1)]);
        let e = evidence(&h, n);
        let r = p.run(proved(Some(floor), &e, n as u64, &links));
        assert_eq!(r["ok"], json!(e.receipt.outcome.result), "{floor} {n}: {r}");
        assert_eq!(p.sequence(), Some(9));
    }
    let p = Participant::at(1);
    let links = texts(&h[2..3]);
    let e = evidence(&h, 3);
    let check = |change: &dyn Fn(&mut Value)| {
        let mut request = proved(Some(1), &e, 3, &links);
        change(&mut request);
        verdict(&p.run(request))
    };
    assert_eq!(check(&|r| r["links"] = json!([])), "Incomplete");
    // Without the last head, or one in the middle.
    for cut in [5, 2] {
        assert_eq!(
            check(&|r| {
                r["evidence"]["links"].as_array_mut().unwrap().remove(cut);
            }),
            "Invalid"
        );
    }
    assert_eq!(check(&|r| r["command"] = json!(digest("other"))), "Invalid");
    assert_eq!(check(&|r| r["id"] = json!("2-6")), "Invalid");
    assert_eq!(
        check(&|r| r["evidence"]["receipt"]["outcome"]["result"] = json!("{}")),
        "Invalid"
    );
    assert_eq!(p.sequence(), Some(1));
    // The outcome is genuine in both, but one history is not the one this participant saw.
    let p = Participant::at(5);
    let fork = history(10, 4, "other");
    let e = evidence(&fork, 3);
    assert_eq!(verdict(&p.run(proved(Some(5), &e, 3, &[]))), "Fork");
    assert_eq!(p.sequence(), Some(5));
}

#[test]
fn a_missing_or_damaged_floor_is_never_recreated() {
    let h = history(5, 99, "");
    let p = Participant::empty();
    assert_eq!(verdict(&p.run(json!({"op":"show"}))), "Missing");
    assert_eq!(p.status(None, &h, &[]), "Missing");
    assert!(!p.file().exists());

    let p = Participant::at(3);
    let whole = fs::read_to_string(p.file()).unwrap();
    assert_eq!(verdict(&p.run(json!({"op":"create"}))), "Exists");
    let damaged = [
        String::new(),
        whole[..whole.len() / 2].into(),
        format!("{whole}\n"),
        whole.replace(r#"\"sequence\":3"#, r#"\"sequence\":2"#),
        whole.replace("huber.floor", "huber.fl00r"),
    ];
    for text in damaged {
        assert_ne!(text, whole);
        fs::write(p.file(), &text).unwrap();
        assert_eq!(verdict(&p.run(json!({"op":"show"}))), "Corrupt");
        assert_eq!(p.status(Some(3), &h, &[]), "Corrupt");
        assert_eq!(fs::read_to_string(p.file()).unwrap(), text, "left as found");
    }
    fs::write(p.file(), &whole).unwrap();
    // A floor kept for one marketplace, epoch or key says nothing about another.
    for (field, value) in [
        ("marketplace", json!("b".repeat(64))),
        ("epoch", json!(8)),
        ("key", json!(hex::encode(key(8).verifying_key().to_bytes()))),
    ] {
        let mut other = pin();
        other[field] = value;
        let r = p.run(json!({"op":"show","pin":other}));
        assert_eq!(verdict(&r), "Corrupt", "{field}");
    }
    assert_eq!(p.sequence(), Some(3));
}

#[test]
fn an_answer_is_withheld_unless_its_floor_is_stored() {
    let p = Participant::at(3);
    let before = fs::read(p.file()).unwrap();
    let h = history(5, 99, "");
    let pending = p.0.join("floor.json.new");
    // The write cannot finish, so neither may the answer.
    fs::create_dir(&pending).unwrap();
    assert_eq!(p.status(Some(3), &h, &[]), "Storage");
    assert_eq!(fs::read(p.file()).unwrap(), before);
    fs::remove_dir(&pending).unwrap();
    // A process that died while writing left part of a file behind.
    fs::write(&pending, &before[..40]).unwrap();
    assert_eq!(p.sequence(), Some(3));
    assert_eq!(p.status(Some(3), &h, &[]), "ok");
    assert_eq!(p.sequence(), Some(4));
}

#[test]
fn simultaneous_checks_cannot_lower_the_floor() {
    let p = Participant::at(3);
    let h = history(20, 99, "");
    let children: Vec<Child> = (5..=20)
        .rev()
        .map(|n| p.spawn(asked(Some(3), &h[..n], &texts(&h[4..n - 1]))))
        .collect();
    for child in children {
        let v = verdict(&reply(child));
        assert!(v == "ok" || v == "Superseded", "{v}");
    }
    assert_eq!(p.sequence(), Some(19));
}
