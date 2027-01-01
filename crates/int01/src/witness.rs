//! The witness process: sole owner of the booking store, its clock and both signing keys.
//!
//! One JSON request per line on private pipes. Its host puts them behind mutual TLS and must
//! never forward `standing`. No listener here, and no request can name a time.
use crate::{
    Clock, Result, WallClock,
    authority::retained::{Founding, Key, PAGE, Retained},
};
use ed25519_dalek::SigningKey;
use huber_authority::{Head, Refusal, RetainedAuthority, Submission};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    io::{BufRead, stdin},
    sync::mpsc::{RecvTimeoutError, channel},
    time::{Duration, Instant},
};

/// A command, its statement and signature, escaped twice, fit well within this.
const MAX_LINE: usize = 16_384;
const TICK: Duration = Duration::from_secs(1);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    path: String,
    /// Seed of the frozen v2 receipt key.
    receipts: String,
    /// Seed of the separate key that signs heads.
    heads: String,
    key_version: u64,
    /// Present only to create a store. The process then exits, so a restart can never create one.
    found: Option<Founding>,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase", deny_unknown_fields)]
enum Request {
    Head {
        nonce: String,
    },
    Submit {
        submission: Submission,
    },
    Outcome {
        id: String,
        nonce: String,
    },
    Links {
        after: u64,
        through: u64,
    },
    Status {
        actor: u64,
        pickup: Option<String>,
        /// Present to have the view signed for the participant who chose it.
        nonce: Option<String>,
    },
    /// From this process's own host only.
    Standing {
        suspended: Vec<u64>,
    },
}

fn answer(db: &mut Retained, line: &str) -> std::result::Result<Value, Refusal> {
    if line.len() > MAX_LINE {
        return Err(Refusal::Malformed);
    }
    Ok(
        match serde_json::from_str(line).map_err(|_| Refusal::Malformed)? {
            Request::Head { nonce } => json!(db.head(&nonce)?),
            Request::Submit { submission } => json!(db.submit(&submission)?),
            Request::Outcome { id, nonce } => {
                let mut evidence = db.outcome(&id, &nonce)?;
                let tip = evidence.links.last().unwrap_or(&evidence.receipt.head.head);
                let through = Head::parse(tip).map_err(|_| Refusal::Malformed)?.sequence;
                // Cut short, it fails verification until the caller fetches the rest.
                evidence.links.truncate(PAGE);
                json!({"evidence":evidence,"through":through})
            }
            Request::Links { after, through } => json!(db.links(after, through)?),
            Request::Status {
                actor,
                pickup,
                nonce: Some(nonce),
            } => json!(db.attest(actor, pickup.as_deref(), &nonce)?),
            Request::Status { actor, pickup, .. } => db.status(actor, pickup.as_deref())?,
            Request::Standing { suspended } => json!(db.standing(&suspended)?),
        },
    )
}

fn reply(result: std::result::Result<Value, Refusal>) -> Value {
    let (refused, reason) = match result {
        Ok(v) => return json!({"ok":v}),
        Err(Refusal::Rejected(reason)) => ("Rejected", Some(reason)),
        Err(Refusal::Unavailable(e)) => {
            eprintln!("witness unavailable: {e}");
            ("Unavailable", None)
        }
        Err(Refusal::Malformed) => ("Malformed", None),
        Err(Refusal::Conflict) => ("Conflict", None),
        Err(Refusal::Stale) => ("Stale", None),
        Err(Refusal::Unknown) => ("Unknown", None),
    };
    json!({"refused":refused,"reason":reason})
}

fn seed(text: &str) -> Result<SigningKey> {
    let bytes = hex::decode(text)?.try_into().map_err(|_| "invalid seed")?;
    Ok(SigningKey::from_bytes(&bytes))
}

pub(crate) fn run() -> Result<()> {
    let mut first = String::new();
    stdin().lock().read_line(&mut first)?;
    let c: Config = serde_json::from_str(&first)?;
    let key = Key {
        version: c.key_version,
        signer: seed(&c.heads)?,
    };
    let receipts = seed(&c.receipts)?;
    // A clock before 1970 reads as zero, and stored time never runs back.
    let clock = Box::new(|| WallClock.seconds().unwrap_or_default());
    if let Some(founding) = &c.found {
        Retained::create(&c.path, founding, receipts, key, clock)?;
        println!("true");
        return Ok(());
    }
    let mut db = Retained::open(&c.path, receipts, key, clock)?;
    println!("true");
    let (send, lines) = channel();
    std::thread::spawn(move || {
        for line in stdin().lock().lines() {
            let Ok(line) = line else { break };
            if send.send(line).is_err() {
                break;
            }
        }
    });
    let mut ticked = Instant::now();
    loop {
        // Pending rides must confirm or expire even when nobody asks, and however many do.
        match lines.recv_timeout(TICK.saturating_sub(ticked.elapsed())) {
            Ok(line) => println!("{}", reply(answer(&mut db, &line))),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Ok(()),
        }
        if ticked.elapsed() >= TICK {
            if let Err(e) = db.advance(None) {
                eprintln!("witness could not advance: {e}");
            }
            ticked = Instant::now();
        }
    }
}
