// Private, one-command-per-process lab. Never expose this command pipe as a service.
use ed25519_dalek::SigningKey;
use hc02_authority::{public, quote, Adapter};
use hc02_protocol::*;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    os::unix::fs::OpenOptionsExt,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Deserialize)]
#[serde(tag = "op", deny_unknown_fields)]
enum Command {
    Info,
    Report {
        id: u32,
        signature: String,
    },
    Decide {
        id: u32,
        state: String,
        signature: String,
    },
    Reserve {
        intent: Intent,
    },
    Confirm {
        id: u32,
        revision: u64,
    },
    Cancel {
        id: u32,
        revision: u64,
    },
    Lookup {
        id: u32,
    },
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = PathBuf::from(
        std::env::args()
            .nth(1)
            .ok_or("private directory required")?,
    );
    let lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .mode(0o600)
        .write(true)
        .open(dir.join("lock"))?;
    lock.try_lock()?;
    let path = dir.join("state");
    let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs();
    let command: Command = serde_json::from_reader(std::io::stdin())?;
    let (seed, mut m): ([u8; 32], Adapter) = if path.exists() {
        serde_json::from_reader(File::open(&path)?)?
    } else {
        if !matches!(command, Command::Info) {
            return Err("initialization required".into());
        }
        let mut bytes = [0; 32];
        File::open("/dev/urandom")?.read_exact(&mut bytes)?;
        (bytes, Adapter::new(now))
    };
    let key = SigningKey::from_bytes(&seed);
    let result: Result<Value, String> = match command {
        Command::Info => Ok(json!({"authority":public(&key),"quote":hash(&encode(&quote()))})),
        Command::Reserve { intent } => m.reserve(intent, now).map(|v| json!(v)),
        Command::Confirm { id, revision } => m.confirm(id, revision, now, &key).map(|v| json!(v)),
        Command::Cancel { id, revision } => m.cancel(id, revision, now).map(|_| Value::Null),
        Command::Report { id, signature } => m
            .report(id, &signature)
            .map(|_| json!({"reported":true,"paid":false})),
        Command::Decide {
            id,
            state,
            signature,
        } => m
            .decide(id, &state, &signature)
            .map(|eligible| json!({"eligible":eligible,"paid":false})),
        Command::Lookup { id } => m.lookup(id).map(|v| json!(v)),
    };
    let value = result?;
    // Acknowledgment follows the checkpoint. Failed commands discard their scratch state.
    let tmp = dir.join("new");
    let mut f = OpenOptions::new()
        .mode(0o600)
        .write(true)
        .create(true)
        .truncate(true)
        .open(&tmp)?;
    f.write_all(&serde_json::to_vec(&(seed, m))?)?;
    f.sync_all()?;
    fs::rename(tmp, path)?;
    File::open(dir)?.sync_all()?;
    println!("{value}");
    Ok(())
}
