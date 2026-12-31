//! Trusted synthetic actors only. Serialize the clock, Market and command outcomes together.
mod agreement;
mod authority;
mod city;
use agreement::Registry;
use authority::{Command, State, storage};
use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::{
    error::Error,
    io::Read,
    time::{SystemTime, UNIX_EPOCH},
};
use tiny_http::{Header, Method, Response, Server};

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

trait Clock {
    fn seconds(self) -> Result<u64>;
}
struct WallClock;
impl Clock for WallClock {
    fn seconds(self) -> Result<u64> {
        Ok(SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs())
    }
}

struct Service {
    suspended: Vec<u64>,
    registry: Option<Arc<Registry>>,
    db: Connection,
    spatial: int01::Spatial,
}
fn open(path: &str) -> Result<Service> {
    open_mode(path, None)
}
fn open_mode(path: &str, registry: Option<Arc<Registry>>) -> Result<Service> {
    let mut db = Connection::open(path)?;
    db.execute_batch("PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;")?;
    let fresh = db.query_row("PRAGMA page_count", [], |r| r.get::<_, i64>(0))? == 0;
    let epoch = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    storage::initialize(&tx, registry.as_deref(), epoch, fresh)?;
    tx.commit()?;
    Ok(Service {
        suspended: Vec::new(),
        registry,
        db,
        spatial: Default::default(),
    })
}

/// Add what a store never holds: caller policy, keys and live presence.
fn attach(
    original: &State,
    suspended: &[u64],
    registry: &Option<Arc<Registry>>,
    spatial: &int01::Spatial,
) -> State {
    let mut state = original.clone();
    state.suspended = suspended.to_vec();
    state.registry.clone_from(registry);
    state.spatial = spatial.clone();
    state
}

fn outcome(c: &Command, error: Option<String>, s: &State) -> Value {
    json!({"version":1,"event":"Outcome","id":c.id,"error":error,"snapshot":s.snapshot(c.actor)})
}

/// Apply one new command. Returns its result and whether that result must be journalled.
fn stage(state: &mut State, c: &Command) -> (Value, bool) {
    // Discard *all* staged mutations on failure, including acceptance before Busy.
    let mut staged = state.clone();
    let error = match staged.apply(c) {
        Ok(()) => {
            *state = staged;
            None
        }
        Err(e) => Some(format!("{e:?}")),
    };
    // Participants retry retention under one deterministic ID. Journaling a
    // transient rejection (such as a racing suspension) would strand both holds.
    let durable = error.is_none() || c.action != "Retain";
    (outcome(c, error, state), durable)
}

fn journal(tx: &Transaction, c: &Command, payload: &str, result: &str) -> Result<()> {
    tx.execute(
        "INSERT INTO outcomes VALUES(?,?,?,?)",
        params![c.id, &Sha256::digest(payload)[..], payload, result],
    )?;
    Ok(())
}

fn handle(service: &mut Service, path: &str, body: &str, clock: impl Clock) -> Result<Value> {
    let tx = service
        .db
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    // Waiting for the lock takes time. Read the clock only once this writer can decide.
    let now = clock.seconds()?;
    let original = storage::load(&tx, service.registry.as_deref())?;
    let mut state = attach(
        &original,
        &service.suspended,
        &service.registry,
        &service.spatial,
    );
    let status = path
        .strip_prefix("/v1/status/")
        .map(|tail| tail.split_once('/').unwrap_or((tail, "")));
    let actor = status.map(|(id, _)| id.parse::<u64>()).transpose()?;
    state.tick(now, actor);
    let response = if let Some((_, pickup)) = status {
        let mut response = state.snapshot(actor.unwrap());
        // Only status carries ephemeral candidates. Never journal coordinates in outcomes.
        if !pickup.is_empty() {
            response["candidates"] = json!(state.nearby(pickup));
            response["pickup"] = json!(pickup);
        }
        response
    } else if let Some(id) = path.strip_prefix("/v1/outcome/") {
        let result: Option<String> = tx
            .query_row("SELECT result FROM outcomes WHERE id=?", [id], |r| r.get(0))
            .optional()?;
        match result {
            Some(s) => serde_json::from_str(&s)?,
            None => json!({"version":1,"event":"Unknown"}),
        }
    } else if path == "/v1/command" {
        let c: Command = serde_json::from_str(body)?;
        if c.id.is_empty() || c.id.len() > 80 {
            return Err("invalid command id".into());
        }
        let payload = serde_json::to_string(&c)?;
        let digest = Sha256::digest(payload.as_bytes());
        let prior: Option<(String, String)> = tx
            .query_row(
                "SELECT CASE WHEN digest=? THEN command ELSE '' END,result FROM outcomes WHERE id=?",
                params![&digest[..],c.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match prior {
            Some((old, result)) if old == payload => serde_json::from_str(&result)?,
            Some(_) => outcome(&c, Some("Conflict".into()), &state),
            None => {
                let (result, durable) = stage(&mut state, &c);
                if durable {
                    journal(&tx, &c, &payload, &result.to_string())?;
                }
                result
            }
        }
    } else {
        return Err("unknown path".into());
    };
    storage::save(&tx, &original, &state)?;
    #[cfg(test)]
    tests::persistence::crash_point(path, "before");
    tx.commit()?;
    #[cfg(test)]
    tests::persistence::crash_point(path, "after");
    service.spatial = state.spatial;
    Ok(response)
}

// No HTTP listener in integrated mode. The local bridge owns this child and its pipes.
fn worker(scoped: bool) -> Result<()> {
    use std::io::{BufRead, stdin};
    let mut lines = stdin().lock().lines();
    let (path, keys, seed): (String, [String; 5], String) =
        serde_json::from_str(&lines.next().ok_or("missing binding")??)?;
    let signer = ed25519_dalek::SigningKey::from_bytes(
        &hex::decode(seed)?.try_into().map_err(|_| "invalid seed")?,
    );
    let mut service = open_mode(&path, Some(Arc::new(Registry { keys, signer })))?;
    println!("true");
    for line in lines {
        let line = line?;
        let (path, body): (String, String) = if scoped {
            let (path, body, suspended) = serde_json::from_str(&line)?;
            service.suspended = suspended;
            (path, body)
        } else {
            serde_json::from_str(&line)?
        };
        let result = handle(&mut service, &path, &body, WallClock).unwrap_or(Value::Null);
        println!("{result}");
    }
    Ok(())
}

fn main() -> Result<()> {
    if std::env::args().nth(1).as_deref() == Some("--int02") {
        return worker(false);
    }
    if std::env::args().nth(1).as_deref() == Some("--sec01") {
        return worker(true);
    }

    if let Ok(name) = std::env::var("HUBER_CITY") {
        city::select(&name)?;
    }
    let server = Server::http("127.0.0.1:4317")?;
    let mut db =
        open(&std::env::var("INT01_DB").unwrap_or_else(|_| "int01-format2.sqlite".into()))?;
    eprintln!("Local synthetic Market on 127.0.0.1:4317");
    for mut req in server.incoming_requests() {
        let origin = req
            .headers()
            .iter()
            .find(|h| h.field.equiv("Origin"))
            .map(|h| h.value.as_str())
            .unwrap_or("")
            .to_owned();
        if !matches!(
            origin.as_str(),
            "" | "http://localhost:3000" | "http://127.0.0.1:3000"
        ) || !matches!(req.method(), Method::Post | Method::Options)
        {
            let _ = req.respond(Response::empty(403));
            continue;
        }
        let (code, result) = if req.method() == &Method::Options {
            (200, Value::Null)
        } else {
            let mut body = String::new();
            let path = req.url().to_owned();
            if req
                .as_reader()
                .take(8193)
                .read_to_string(&mut body)
                .is_err()
                || body.len() > 8192
            {
                (400, json!({"version":1,"error":"Invalid"}))
            } else {
                match handle(&mut db, &path, &body, WallClock) {
                    Ok(v) => (200, v),
                    Err(e)
                        if e.is::<serde_json::Error>()
                            && serde_json::from_str::<Command>(&body).is_err()
                            && path == "/v1/command" =>
                    {
                        (400, json!({"version":1,"error":"Invalid"}))
                    }
                    Err(_) => (503, json!({"version":1,"error":"Unavailable"})),
                }
            }
        };
        let mut response = Response::from_string(result.to_string()).with_status_code(code);
        for (name, value) in [
            ("Content-Type", "application/json"),
            ("Access-Control-Allow-Origin", &origin),
            ("Access-Control-Allow-Headers", "content-type"),
            ("Access-Control-Allow-Methods", "POST"),
        ] {
            response.add_header(Header::from_bytes(name, value).unwrap());
        }
        let _ = req.respond(response);
    }
    Ok(())
}

#[cfg(test)]
mod tests;
