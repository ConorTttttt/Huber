//! Keeps one participant's history floor. It runs in the participant's own service and container,
//! never the witness's, and holds no booking rule or key. One JSON request on standard input, one
//! reply on standard output.
//!
//! An answer is released only after the floor it proves is on disk. Creation is its own request:
//! a missing or damaged floor is an error, because starting again would forget what was verified.
use huber_authority::{
    Evidence,
    floor::{Attested, Challenge, Floor, Pin, Refused},
    status::SignedStatus,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io::{ErrorKind, Read, Write, stdin},
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
struct Request {
    path: PathBuf,
    pin: Pin,
    #[serde(flatten)]
    op: Op,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Op {
    /// Deliberate, at setup. Refuses an existing floor.
    Create,
    Show,
    Status {
        asked: Challenge,
        actor: u64,
        proof: SignedStatus,
        links: Vec<String>,
    },
    Outcome {
        asked: Challenge,
        id: String,
        /// Digest of the command this participant signed, when it still knows it.
        command: Option<String>,
        evidence: Evidence,
        links: Vec<String>,
    },
}

/// Both sides of a proven conflict. The first one is kept and never overwritten.
#[derive(Serialize)]
struct Conflict<'a> {
    domain: &'a str,
    version: u8,
    verdict: String,
    floor: Option<&'a Attested>,
    answer: &'a Value,
}

struct Failure {
    verdict: &'static str,
    detail: String,
}
impl Failure {
    fn new(verdict: &'static str, detail: impl ToString) -> Self {
        let detail = detail.to_string();
        Self { verdict, detail }
    }
}
impl From<std::io::Error> for Failure {
    fn from(e: std::io::Error) -> Self {
        Self::new("Storage", e)
    }
}
impl From<Refused> for Failure {
    fn from(r: Refused) -> Self {
        let verdict = match r {
            Refused::Invalid(_) => "Invalid",
            Refused::Incomplete => "Incomplete",
            Refused::Superseded => "Superseded",
            Refused::Rollback => "Rollback",
            Refused::Fork => "Fork",
            Refused::Regressed => "Regressed",
        };
        Self::new(verdict, format!("{r:?}"))
    }
}

fn beside(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    name.into()
}

/// Whole file or nothing: a crash leaves the old floor, or the new one.
fn replace(dir: &File, path: &Path, text: &str) -> std::io::Result<()> {
    let pending = beside(path, ".new");
    let mut file = File::create(&pending)?;
    file.write_all(text.as_bytes())?;
    file.sync_all()?;
    fs::rename(&pending, path)?;
    dir.sync_all()
}

fn load(path: &Path, pin: &Pin) -> Result<Floor, Failure> {
    let text = match fs::read(path) {
        Ok(bytes) => String::from_utf8(bytes).map_err(|e| Failure::new("Corrupt", e))?,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Err(Failure::new("Missing", "no history floor"));
        }
        Err(e) => return Err(e.into()),
    };
    Floor::parse(&text, pin).map_err(|e| Failure::new("Corrupt", format!("{e:?}")))
}

fn run(text: &str) -> Result<Value, Failure> {
    let malformed = |e: serde_json::Error| Failure::new("Invalid", e);
    let r: Request = serde_json::from_str(text).map_err(malformed)?;
    let dir = File::open(r.path.parent().unwrap_or(Path::new(".")))?;
    // Held until this process exits, so two checks cannot interleave.
    dir.lock()?;
    if let Op::Create = r.op {
        if r.path.try_exists()? {
            return Err(Failure::new("Exists", "a floor is never replaced"));
        }
        let floor = Floor::new(r.pin).map_err(|e| Failure::new("Invalid", format!("{e:?}")))?;
        replace(&dir, &r.path, &floor.encode())?;
        return Ok(Value::Null);
    }
    let floor = load(&r.path, &r.pin)?;
    let (next, answer) = match &r.op {
        Op::Create | Op::Show => {
            let at = floor.reference().map_err(Refused::from)?;
            return Ok(json!(at));
        }
        Op::Status {
            asked,
            actor,
            proof,
            links,
        } => (floor.status(asked, *actor, proof, links), &proof.view),
        Op::Outcome {
            asked,
            id,
            command,
            evidence,
            links,
        } => (
            floor.outcome(asked, id, command.as_deref(), evidence, links),
            &evidence.receipt.outcome.result,
        ),
    };
    match next {
        Ok(next) => {
            if next.reference() != floor.reference() {
                replace(&dir, &r.path, &next.encode())?;
            }
            Ok(json!(answer))
        }
        Err(refused) => {
            let kept = beside(&r.path, ".conflict");
            if refused.is_conflict() && !kept.try_exists()? {
                let answer = serde_json::from_str(text).map_err(malformed)?;
                let conflict = Conflict {
                    domain: "huber.conflict",
                    version: 1,
                    verdict: format!("{refused:?}"),
                    floor: floor.attested(),
                    answer: &answer,
                };
                // Evidence for people. Failing to keep it must not hide the refusal itself.
                if let Err(e) = replace(&dir, &kept, &json!(conflict).to_string()) {
                    eprintln!("conflict evidence not kept: {e}");
                }
            }
            Err(refused.into())
        }
    }
}

fn main() {
    let mut text = String::new();
    let reply = stdin()
        .read_to_string(&mut text)
        .map_err(Failure::from)
        .and_then(|_| run(&text));
    println!(
        "{}",
        match reply {
            Ok(v) => json!({"ok":v}),
            Err(f) => json!({"refused":f.verdict,"detail":f.detail}),
        }
    );
}
