//! In-process RetainedAuthority over the format 2 rows plus a signed history (format 3).
//!
//! Every commit appends exactly one head in the same transaction as the rows it describes.
//! This store shares one rollback domain with its heads. Restoring the whole file restores a
//! valid older history, so this module alone does not detect rollback.
use super::*;
use crate::{Result, Service, attach, journal, stage};
use ed25519_dalek::SigningKey;
use huber_authority::{
    Evidence, FreshHead, Head, Outcome, Receipt, Refusal, RetainedAuthority, SignedHead,
    Submission, Trust, digest as sha256, genesis, is_nonce,
};
use rusqlite::{
    Connection, OpenFlags, OptionalExtension, Transaction, TransactionBehavior, params,
    types::ValueRef,
};

const SCHEMA: &str = include_str!("retained.sql");
const VERSION: i64 = 3;
const MARKET: u64 = 1;
type Reply<T> = std::result::Result<T, Refusal>;

pub(crate) struct Key {
    pub version: u64,
    pub signer: SigningKey,
}

pub(crate) struct Retained {
    pub(crate) service: Service,
    key: Key,
    trust: Trust,
    /// The authority's own clock in seconds. Callers never supply the time.
    clock: Box<dyn Fn() -> u64 + Send>,
}

impl Retained {
    /// Create a new store. An existing path, even an empty file, is refused.
    pub(crate) fn create(
        path: &str,
        registry: Option<Arc<Registry>>,
        key: Key,
        epoch: u64,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        std::fs::File::create_new(path)?;
        Self::start(path, registry, key, Some(epoch), clock)
    }

    /// Open an existing store. A missing, empty or unverifiable one is refused, never replaced.
    pub(crate) fn open(
        path: &str,
        registry: Option<Arc<Registry>>,
        key: Key,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        Self::start(path, registry, key, None, clock)
    }

    fn start(
        path: &str,
        registry: Option<Arc<Registry>>,
        key: Key,
        create: Option<u64>,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        let mut db = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        db.execute_batch("PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;")?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        storage::initialize_format(
            &tx,
            registry.as_deref(),
            create.unwrap_or_default(),
            create.is_some(),
            (SCHEMA, VERSION),
        )?;
        let public = hex::encode(key.signer.verifying_key().to_bytes());
        if create.is_some() {
            tx.execute(
                "INSERT INTO key_version VALUES(?,?)",
                params![key.version, public],
            )?;
        }
        let keys = tx
            .prepare("SELECT version,public_key FROM key_version")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(u64, String)>>>()?;
        if keys != [(key.version, public)] {
            return Err("authority signing key mismatch".into());
        }
        let trust = Trust {
            market: MARKET,
            epoch: tx.query_row("SELECT epoch FROM authority", [], |r| r.get(0))?,
            key_version: key.version,
            key: key.signer.verifying_key(),
        };
        if create.is_some() {
            append(&tx, &trust, &key, None, None)?;
        }
        verify_history(&tx, &trust)?;
        tx.commit()?;
        Ok(Self {
            service: Service {
                suspended: Vec::new(),
                registry,
                db,
                spatial: Default::default(),
            },
            key,
            trust,
            clock,
        })
    }

    /// Let time act on pending rides, optionally refreshing one driver's presence. Commits a
    /// head without an outcome only if a row other than the clock changed.
    pub(crate) fn advance(&mut self, heartbeat: Option<u64>) -> Reply<SignedHead> {
        self.write(None, heartbeat)
            .map(|(head, _)| head)
            .map_err(refusal)
    }

    fn write(
        &mut self,
        command: Option<(&Submission, &Command)>,
        heartbeat: Option<u64>,
    ) -> Result<(SignedHead, Option<Outcome>)> {
        let service = &mut self.service;
        // Take the write lock before reading, so no other writer can share this revision.
        let tx = service
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Waiting for the lock takes time. Read the clock only once this writer can decide.
        let now = (self.clock)();
        let (sealed, current) = current(&tx, &self.trust)?;
        if let Some((s, _)) = command {
            // A lost reply is answered before the revision check, which it would always fail.
            if let Some((stored, receipt)) = find(&tx, &self.trust, &s.id)? {
                return if stored == s.command {
                    Ok((receipt.head, Some(receipt.outcome)))
                } else {
                    Err(Refusal::Conflict.into())
                };
            }
            if s.expected != current.reference() {
                return Err(Refusal::Stale.into());
            }
        }
        let original = storage::load(&tx, service.registry.as_deref())?;
        let mut state = attach(
            &original,
            &service.suspended,
            &service.registry,
            &service.spatial,
        );
        state.tick(now, heartbeat);
        let mut outcome = None;
        let mut rejected = None;
        if let Some((s, c)) = command {
            let (result, durable) = stage(&mut state, c);
            if durable {
                let result = result.to_string();
                journal(&tx, c, &s.command, &result)?;
                outcome = Some(Outcome {
                    id: s.id.clone(),
                    command: s.digest.clone(),
                    result,
                });
            } else {
                let error = result["error"].as_str().unwrap_or_default();
                rejected = Some(Refusal::Rejected(error.into()));
            }
        }
        let changed = storage::save(&tx, &original, &state)?;
        let head = if changed || outcome.is_some() {
            let head = append(
                &tx,
                &self.trust,
                &self.key,
                Some(&current),
                outcome.as_ref(),
            )?;
            #[cfg(test)]
            let path = command.map_or("", |_| "/v1/command");
            #[cfg(test)]
            crate::tests::persistence::crash_point(path, "before");
            tx.commit()?;
            #[cfg(test)]
            crate::tests::persistence::crash_point(path, "after");
            service.spatial = state.spatial;
            head
        } else {
            // Leave the clock alone too: no row may change without a head.
            tx.rollback()?;
            sealed
        };
        match rejected {
            Some(r) => Err(r.into()),
            None => Ok((head, outcome)),
        }
    }

    fn evidence(&mut self, id: &str, nonce: &str) -> Result<Evidence> {
        let tx = self.service.db.transaction()?;
        let (_, current) = current(&tx, &self.trust)?;
        let (_, receipt) = find(&tx, &self.trust, id)?.ok_or(Refusal::Unknown)?;
        let links = tx
            .prepare_cached(
                "SELECT head FROM history WHERE sequence>(SELECT sequence FROM history WHERE command=?) ORDER BY sequence",
            )?
            .query_map([id], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
        let evidence = Evidence::seal(receipt, links, nonce, &self.key.signer);
        // Never release a proof that the caller would have to reject.
        let command = &evidence.receipt.outcome.command;
        if evidence.verify(&self.trust, id, command, nonce) != Ok(current) {
            return Err("inconsistent authority history".into());
        }
        Ok(evidence)
    }
}

impl RetainedAuthority for Retained {
    fn head(&mut self, nonce: &str) -> Reply<FreshHead> {
        if !is_nonce(nonce) {
            return Err(Refusal::Malformed);
        }
        let read = |service: &mut Service| {
            let tx = service.db.transaction()?;
            Ok(current(&tx, &self.trust)?.1)
        };
        let head = read(&mut self.service).map_err(refusal)?;
        Ok(FreshHead::seal(&head, nonce, &self.key.signer))
    }

    fn submit(&mut self, s: &Submission) -> Reply<Receipt> {
        let c: Command = serde_json::from_str(&s.command).map_err(|_| Refusal::Malformed)?;
        if !valid_id(&s.id)
            || c.id != s.id
            || serde_json::to_string(&c).ok().as_ref() != Some(&s.command)
            || sha256(&s.command) != s.digest
        {
            return Err(Refusal::Malformed);
        }
        let (head, outcome) = self.write(Some((s, &c)), None).map_err(refusal)?;
        let outcome = outcome.ok_or_else(|| Refusal::Unavailable("missing outcome".into()))?;
        Ok(Receipt { outcome, head })
    }

    fn outcome(&mut self, id: &str, nonce: &str) -> Reply<Evidence> {
        if !valid_id(id) || !is_nonce(nonce) {
            return Err(Refusal::Malformed);
        }
        self.evidence(id, nonce).map_err(refusal)
    }
}

fn valid_id(id: &str) -> bool {
    (1..=80).contains(&id.len())
}

fn refusal(e: Box<dyn std::error::Error + Send + Sync>) -> Refusal {
    e.downcast()
        .map_or_else(Refusal::Unavailable, |refusal| *refusal)
}

/// Bind every mutable row. Outcomes are bound one by one through the head chain instead, so a
/// commit does not rehash the whole journal. Column order is fixed by the validated schema.
fn state_digest(tx: &Transaction) -> Result<String> {
    let mut tables = Vec::new();
    for table in ["authority", "participant", "ride", "hold", "key_version"] {
        let mut query = tx.prepare_cached(&format!("SELECT * FROM {table} ORDER BY 1"))?;
        let width = query.column_count();
        let mut rows = query.query([])?;
        let mut values = Vec::new();
        while let Some(row) = rows.next()? {
            let mut fields = Vec::new();
            for i in 0..width {
                fields.push(match row.get_ref(i)? {
                    ValueRef::Null => Value::Null,
                    ValueRef::Integer(n) => json!(n),
                    ValueRef::Text(t) => json!(std::str::from_utf8(t)?),
                    _ => return Err("unexpected column type".into()),
                });
            }
            values.push(fields);
        }
        tables.push((table, values));
    }
    Ok(sha256(&serde_json::to_string(&("huber.state", 1, tables))?))
}

/// The latest head, if it is ours and still describes the stored rows.
fn current(tx: &Transaction, trust: &Trust) -> Result<(SignedHead, Head)> {
    let sealed = tx.query_row(
        "SELECT head,signature FROM history ORDER BY sequence DESC LIMIT 1",
        [],
        |r| {
            Ok(SignedHead {
                head: r.get(0)?,
                signature: r.get(1)?,
            })
        },
    )?;
    let head = sealed
        .verify(trust)
        .map_err(|e| format!("invalid authority head: {e:?}"))?;
    if head.state != state_digest(tx)? {
        return Err("Market rows do not match the signed head".into());
    }
    Ok((sealed, head))
}

fn append(
    tx: &Transaction,
    trust: &Trust,
    key: &Key,
    previous: Option<&Head>,
    outcome: Option<&Outcome>,
) -> Result<SignedHead> {
    let head = Head {
        domain: huber_authority::DOMAIN.into(),
        version: huber_authority::VERSION,
        market: trust.market,
        epoch: trust.epoch,
        sequence: previous.map_or(0, |h| h.sequence + 1),
        previous: previous.map_or_else(genesis, Head::digest),
        state: state_digest(tx)?,
        outcome: outcome.map(Outcome::digest),
        key_version: trust.key_version,
    };
    let sealed = SignedHead::seal(&head, &key.signer);
    tx.execute(
        "INSERT INTO history VALUES(?,?,?,?)",
        params![
            head.sequence,
            sealed.head,
            sealed.signature,
            outcome.map(|o| &o.id)
        ],
    )?;
    Ok(sealed)
}

/// A stored command and its receipt. An outcome without valid history is an error, not unknown:
/// treating it as unknown would let the same ID execute twice.
fn find(tx: &Transaction, trust: &Trust, id: &str) -> Result<Option<(String, Receipt)>> {
    let row = tx
        .prepare_cached(
            "SELECT o.command,o.result,h.head,h.signature FROM outcomes o LEFT JOIN history h ON h.command=o.id WHERE o.id=?",
        )?
        .query_row([id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })
        .optional()?;
    let Some((command, result, head, signature)): Option<(String, _, _, _)> = row else {
        return Ok(None);
    };
    let receipt = Receipt {
        outcome: Outcome {
            id: id.into(),
            command: sha256(&command),
            result,
        },
        head: SignedHead { head, signature },
    };
    receipt
        .verify(trust, id, &receipt.outcome.command)
        .map_err(|e| format!("invalid stored outcome: {e:?}"))?;
    Ok(Some((command, receipt)))
}

/// Full check on open: signatures, continuity from creation, every outcome and the live rows.
fn verify_history(tx: &Transaction, trust: &Trust) -> Result<()> {
    let mut query =
        tx.prepare("SELECT sequence,head,signature,command FROM history ORDER BY sequence")?;
    let mut rows = query.query([])?;
    let mut previous: Option<Head> = None;
    let mut outcomes = 0u64;
    while let Some(r) = rows.next()? {
        let sealed = SignedHead {
            head: r.get(1)?,
            signature: r.get(2)?,
        };
        let command: Option<String> = r.get(3)?;
        let head = match &command {
            Some(id) => {
                let (_, receipt) = find(tx, trust, id)?.ok_or("missing outcome")?;
                outcomes += 1;
                (receipt.head == sealed)
                    .then(|| Head::parse(&sealed.head))
                    .ok_or("broken authority history")?
            }
            None => sealed.verify(trust),
        }
        .map_err(|e| format!("invalid authority head: {e:?}"))?;
        let linked = match &previous {
            None => head.sequence == 0,
            Some(p) => head.follows(p).is_ok(),
        };
        if !linked
            || r.get::<_, u64>(0)? != head.sequence
            || head.outcome.is_some() != command.is_some()
        {
            return Err("broken authority history".into());
        }
        previous = Some(head);
    }
    let stored: u64 = tx.query_row("SELECT count(*) FROM outcomes", [], |r| r.get(0))?;
    if stored != outcomes {
        return Err("outcome outside authority history".into());
    }
    current(tx, trust)?;
    Ok(())
}
