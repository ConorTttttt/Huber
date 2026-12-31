//! Trusted synthetic actors only. Serialize the clock, Market and command outcomes together.
mod agreement;
mod authority;
mod city;
use agreement::Registry;
use authority::{Command, State};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde_json::{Value, json};
use std::sync::Arc;
use std::{
    error::Error,
    io::Read,
    time::{SystemTime, UNIX_EPOCH},
};
use tiny_http::{Header, Method, Response, Server};

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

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
    let pin = registry.as_ref().map(|r| r.pin()).unwrap_or_default();
    db.execute_batch("PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS head(singleton INTEGER PRIMARY KEY CHECK(singleton=1), state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS outcomes(id TEXT PRIMARY KEY, command TEXT NOT NULL, result TEXT NOT NULL);")?;
    let epoch = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS binding(pin TEXT NOT NULL)")?;
    let saved: Option<String> = tx
        .query_row("SELECT pin FROM binding", [], |r| r.get(0))
        .optional()?;
    let existing: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM head)", [], |r| r.get(0))?;
    if existing && saved.as_deref().unwrap_or("") != pin || !existing && saved.is_some() {
        return Err("market binding mismatch".into());
    }
    if saved.is_none() {
        tx.execute("INSERT INTO binding VALUES(?)", [pin])?;
    }
    tx.execute(
        "INSERT OR IGNORE INTO head VALUES(1,?)",
        [serde_json::to_string(&State::new(epoch))?],
    )?;
    tx.commit()?;
    Ok(Service {
        suspended: Vec::new(),
        registry,
        db,
        spatial: Default::default(),
    })
}

fn handle(service: &mut Service, path: &str, body: &str, now: u64) -> Result<Value> {
    let tx = service
        .db
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    let original: String = tx.query_row("SELECT state FROM head", [], |r| r.get(0))?;
    let mut state: State = serde_json::from_str(&original)?;
    state.suspended.clone_from(&service.suspended);
    state.registry = service.registry.clone();
    state.spatial = service.spatial.clone();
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
        let prior: Option<(String, String)> = tx
            .query_row(
                "SELECT command,result FROM outcomes WHERE id=?",
                [&c.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let outcome = |error: Option<String>, s: &State| json!({"version":1,"event":"Outcome","id":c.id,"error":error,"snapshot":s.snapshot(c.actor)});
        match prior {
            Some((old, result)) if old == payload => serde_json::from_str(&result)?,
            Some(_) => outcome(Some("Conflict".into()), &state),
            None => {
                // Discard *all* staged mutations on failure, including acceptance before Busy.
                let mut staged: State = serde_json::from_value(serde_json::to_value(&state)?)?;
                staged.suspended.clone_from(&service.suspended);
                staged.registry = service.registry.clone();
                staged.spatial = state.spatial.clone();
                let error = match staged.apply(&c) {
                    Ok(()) => {
                        state = staged;
                        None
                    }
                    Err(e) => Some(format!("{e:?}")),
                };
                // Participants retry retention under one deterministic ID. Journaling a
                // transient rejection (such as a racing suspension) would strand both holds.
                let durable = error.is_none() || c.action != "Retain";
                let result = outcome(error, &state);
                if durable {
                    tx.execute(
                        "INSERT INTO outcomes VALUES(?,?,?)",
                        params![c.id, payload, result.to_string()],
                    )?;
                }
                result
            }
        }
    } else {
        return Err("unknown path".into());
    };
    let next = serde_json::to_string(&state)?;
    if next != original {
        tx.execute("UPDATE head SET state=? WHERE singleton=1", [next])?;
    }
    tx.commit()?;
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
        let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs();
        let result = handle(&mut service, &path, &body, now).unwrap_or(Value::Null);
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
    let mut db = open(&std::env::var("INT01_DB").unwrap_or_else(|_| "int01.sqlite".into()))?;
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
                let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs();
                match handle(&mut db, &path, &body, now) {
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
