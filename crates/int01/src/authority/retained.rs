//! The witness's RetainedAuthority: format 2 rows plus signed history and authorship (format 4).
//!
//! Every ride command must carry its participant's signature, checked here under the write lock
//! against keys this store committed itself. Nothing the caller says about identity counts.
//! Every commit appends exactly one head in the same transaction as the rows it describes.
//! This store shares one rollback domain with its heads. Restoring the whole file restores a
//! valid older history, so this module alone does not detect rollback.
use super::*;
use crate::{Result, Service, attach, journal, stage};
use ed25519_dalek::SigningKey;
use huber_authority::{
    Evidence, FreshHead, Head, Outcome, Receipt, Refusal, RetainedAuthority, SignedHead,
    Submission, Trust, authorship, digest as sha256, genesis, is_nonce, status::SignedStatus,
};
use huber_statements::{
    Binding, CommandAuthorship, Genesis, Hex, Invalid, Marketplace, RideCommand, Role, Roster,
    SignedCommand, Statement,
};
use rusqlite::{
    Connection, OpenFlags, OptionalExtension, Transaction, TransactionBehavior, params,
    types::ValueRef,
};

const SCHEMA: &str = include_str!("retained.sql");
const VERSION: i64 = 4;
const MARKET: u64 = 1;
/// Heads returned at once when a caller follows history.
pub(crate) const PAGE: usize = 256;
type Reply<T> = std::result::Result<T, Refusal>;

pub(crate) struct Key {
    pub version: u64,
    pub signer: SigningKey,
}

/// What a new store commits before its first head. Opening one reads all of this back.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Founding {
    pub epoch: u64,
    /// Agent keys of participants 1 to 5.
    pub agents: [String; 5],
    pub genesis: String,
    pub roster: String,
    pub policy: String,
}

/// Who may author commands, from committed rows only.
struct Law {
    market: Marketplace,
    bindings: Vec<Binding>,
    suspended: Vec<u64>,
}

impl Law {
    fn load(tx: &Transaction, registry: &Registry, head: &SigningKey) -> Result<Self> {
        let (genesis, roster, policy): (String, String, String) =
            tx.query_row("SELECT genesis,roster,policy FROM marketplace", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
        let market = Marketplace::pinned(&genesis, &roster, &policy)?;
        // The marketplace participants sign for must name exactly the keys this process holds.
        let named = Genesis::parse(&genesis)?;
        let public = |k: &SigningKey| Hex(k.verifying_key().to_bytes());
        if (named.market, named.authority, named.witness)
            != (MARKET, public(&registry.signer), public(head))
        {
            return Err("marketplace names other keys".into());
        }
        let staff = Roster::parse(&roster)?.members;
        let bindings = tx
            .prepare_cached(
                "SELECT participant,agent_version,role,agent FROM binding ORDER BY participant,agent_version",
            )?
            .query_map([], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?
            .collect::<rusqlite::Result<Vec<(u64, u64, String, String)>>>()?
            .into_iter()
            .map(|(participant, agent_version, role, agent)| {
                Ok(Binding {
                    marketplace: market.id(),
                    participant,
                    role: serde_json::from_value(Value::String(role))?,
                    agent_version,
                    agent: Hex::parse(&agent)?,
                    recovery: None,
                })
            })
            .collect::<Result<Vec<_>>>()?;
        // Succession does not exist yet, so each participant has exactly one key.
        let expected = (1..=5).map(|n| (n, 1, role(n), registry.keys[n as usize - 1].clone()));
        if !bindings
            .iter()
            .map(|b| (b.participant, b.agent_version, b.role, b.agent.to_string()))
            .eq(expected)
            || bindings.iter().any(|b| {
                [named.authority, named.witness].contains(&b.agent)
                    || staff.iter().any(|m| m.key == b.agent)
            })
        {
            return Err("invalid participant bindings".into());
        }
        let suspended = tx
            .prepare_cached("SELECT participant FROM standing ORDER BY participant")?
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(Self {
            market,
            bindings,
            suspended,
        })
    }

    /// The command, if the participant that its statement names really signed it.
    fn author(
        &self,
        command: &str,
        statement: &str,
        signature: &str,
        epoch: u64,
        now: u64,
    ) -> std::result::Result<RideCommand, Invalid> {
        let participant = CommandAuthorship::parse(statement)?.participant;
        let binding = self
            .bindings
            .iter()
            .find(|b| b.participant == participant)
            .ok_or(Invalid::Participant)?;
        let signed = SignedCommand {
            command: command.into(),
            statement: statement.into(),
            signature: Hex::parse(signature)?,
        };
        Ok((*signed.verify(&self.market, binding, epoch, now)?).clone())
    }
}

fn role(participant: u64) -> Role {
    if DRIVERS.contains(&participant) {
        Role::Driver
    } else {
        Role::Passenger
    }
}

/// Everything that may change this store. Only `Command` can move a ride on a person's behalf.
enum Step<'a> {
    Command(&'a Submission),
    /// Time acts on pending rides, and one driver's existing shift may be extended.
    Advance(Option<u64>),
    /// The complete list of suspended participants.
    Standing(&'a [u64]),
}

struct Written {
    head: SignedHead,
    outcome: Option<Outcome>,
    state: State,
}

pub(crate) struct Retained {
    pub(crate) service: Service,
    registry: Arc<Registry>,
    key: Key,
    trust: Trust,
    marketplace: String,
    /// The authority's own clock in seconds. Callers never supply the time.
    clock: Box<dyn Fn() -> u64 + Send>,
}

impl Retained {
    /// Create a new store. An existing path, even an empty file, is refused.
    pub(crate) fn create(
        path: &str,
        founding: &Founding,
        receipts: SigningKey,
        key: Key,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        std::fs::File::create_new(path)?;
        let made = Self::start(path, receipts, key, Some(founding), clock);
        if made.is_err() {
            // Ours, and nothing was committed. Leaving it would block a corrected attempt.
            std::fs::remove_file(path)?;
        }
        made
    }

    /// Open an existing store. A missing, empty or unverifiable one is refused, never replaced.
    pub(crate) fn open(
        path: &str,
        receipts: SigningKey,
        key: Key,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        Self::start(path, receipts, key, None, clock)
    }

    fn start(
        path: &str,
        receipts: SigningKey,
        key: Key,
        create: Option<&Founding>,
        clock: Box<dyn Fn() -> u64 + Send>,
    ) -> Result<Self> {
        let mut db = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        db.execute_batch("PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;")?;
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let keys: Vec<String> = match create {
            Some(f) => f.agents.to_vec(),
            None => tx
                .prepare("SELECT agent FROM binding ORDER BY participant,agent_version")
                .map_err(|_| "not a witness store")?
                .query_map([], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?,
        };
        if keys.iter().any(|k| !int02_protocol::key(k))
            || keys.iter().collect::<std::collections::BTreeSet<_>>().len() != keys.len()
        {
            return Err("invalid participant keys".into());
        }
        let registry = Arc::new(Registry {
            keys: keys.try_into().map_err(|_| "invalid participant count")?,
            signer: receipts,
        });
        storage::initialize_format(
            &tx,
            Some(&registry),
            create.map(|f| f.epoch).unwrap_or_default(),
            create.is_some(),
            (SCHEMA, VERSION),
        )?;
        let public = hex::encode(key.signer.verifying_key().to_bytes());
        if let Some(f) = create {
            tx.execute(
                "INSERT INTO key_version VALUES(?,?)",
                params![key.version, public],
            )?;
            tx.execute(
                "INSERT INTO marketplace VALUES(?,?,?)",
                params![f.genesis, f.roster, f.policy],
            )?;
            for (participant, agent) in (1..).zip(&f.agents) {
                let role = serde_json::to_value(role(participant))?;
                tx.execute(
                    "INSERT INTO binding VALUES(?,1,?,?)",
                    params![participant, role.as_str(), agent],
                )?;
            }
        }
        let keys = tx
            .prepare("SELECT version,public_key FROM key_version")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(u64, String)>>>()?;
        if keys != [(key.version, public)] {
            return Err("authority signing key mismatch".into());
        }
        let law = Law::load(&tx, &registry, &key.signer)?;
        let trust = Trust {
            market: MARKET,
            epoch: tx.query_row("SELECT epoch FROM authority", [], |r| r.get(0))?,
            key_version: key.version,
            key: key.signer.verifying_key(),
        };
        if create.is_some() {
            append(&tx, &trust, &key, None, None)?;
        }
        verify_history(&tx, &trust, &law)?;
        tx.commit()?;
        Ok(Self {
            service: Service {
                suspended: Vec::new(),
                registry: Some(registry.clone()),
                db,
                spatial: Default::default(),
            },
            registry,
            key,
            trust,
            marketplace: law.market.id().to_string(),
            clock,
        })
    }

    /// Let time act on pending rides, optionally refreshing one driver's presence. Commits a
    /// head without an outcome only if a row other than the clock changed.
    pub(crate) fn advance(&mut self, heartbeat: Option<u64>) -> Reply<SignedHead> {
        self.write(Step::Advance(heartbeat))
            .map(|w| w.head)
            .map_err(refusal)
    }

    /// Commit who is suspended. The witness's own operator decides, never the Market. It cancels
    /// what is still pending, as before, and releases no confirmed ride.
    pub(crate) fn standing(&mut self, suspended: &[u64]) -> Reply<SignedHead> {
        if !suspended.iter().all(|n| (1..=5).contains(n))
            || !suspended.windows(2).all(|n| n[0] < n[1])
        {
            return Err(Refusal::Malformed);
        }
        self.write(Step::Standing(suspended))
            .map(|w| w.head)
            .map_err(refusal)
    }

    /// One participant's view. The front end vouches for who is asking, so this can disclose and
    /// extend an existing shift, but never moves a ride for anyone.
    pub(crate) fn status(&mut self, actor: u64, pickup: Option<&str>) -> Reply<Value> {
        self.view(actor, pickup).map(|(_, view)| view)
    }

    /// The same view, signed for one participant's nonce over the head it describes.
    pub(crate) fn attest(
        &mut self,
        actor: u64,
        pickup: Option<&str>,
        nonce: &str,
    ) -> Reply<SignedStatus> {
        if !is_nonce(nonce) {
            return Err(Refusal::Malformed);
        }
        let (head, view) = self.view(actor, pickup)?;
        Ok(SignedStatus::seal(
            head.head,
            &self.marketplace,
            actor,
            view.to_string(),
            nonce,
            &self.key.signer,
        ))
    }

    fn view(&mut self, actor: u64, pickup: Option<&str>) -> Reply<(SignedHead, Value)> {
        if !(1..=5).contains(&actor) {
            return Err(Refusal::Malformed);
        }
        let Written { head, state, .. } =
            self.write(Step::Advance(Some(actor))).map_err(refusal)?;
        if state.suspended.contains(&actor) {
            return Err(Refusal::Rejected("Suspended".into()));
        }
        let mut view = state.snapshot(actor);
        if let Some(pickup) = pickup {
            view["candidates"] = json!(state.nearby(pickup));
            view["pickup"] = json!(pickup);
        }
        Ok((head, view))
    }

    /// Up to [`PAGE`] canonical heads after one sequence, for evidence that was cut short.
    pub(crate) fn links(&mut self, after: u64, through: u64) -> Reply<Vec<String>> {
        let read = |db: &Connection| -> Result<Vec<String>> {
            Ok(db
                .prepare_cached(
                    "SELECT head FROM history WHERE sequence>? AND sequence<=? ORDER BY sequence LIMIT ?",
                )?
                .query_map(params![after, through, PAGE as u64], |r| r.get(0))?
                .collect::<rusqlite::Result<_>>()?)
        };
        read(&self.service.db).map_err(refusal)
    }

    fn write(&mut self, step: Step) -> Result<Written> {
        let service = &mut self.service;
        // Take the write lock before reading, so no other writer can share this revision.
        let tx = service
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        // Waiting for the lock takes time. Read the clock only once this writer can decide.
        let now = (self.clock)();
        let (sealed, current) = current(&tx, &self.trust)?;
        let law = Law::load(&tx, &self.registry, &self.key.signer)?;
        let original = storage::load(&tx, service.registry.as_deref())?;
        let mut author = None;
        if let Step::Command(s) = &step {
            // Stored time never runs back, so a clock that does cannot revive a command.
            let checked = law.author(
                &s.command,
                &s.statement,
                &s.signature,
                self.trust.epoch,
                now.max(original.now),
            );
            if let Err(e) = checked
                && e != Invalid::Expired
            {
                return Err(Refusal::Rejected(format!("{e:?}")).into());
            }
            // Only now is the ID known to be its owner's. A lost reply is answered before the
            // expiry and revision checks, which it would otherwise fail.
            if let Some((stored, receipt)) = find(&tx, &self.trust, &law, &s.id)? {
                return if stored == s.command {
                    Ok(Written {
                        head: receipt.head,
                        outcome: Some(receipt.outcome),
                        state: original,
                    })
                } else {
                    Err(Refusal::Conflict.into())
                };
            }
            let c = checked.map_err(|_| Refusal::Rejected("Stale".into()))?;
            if s.expected != current.reference() {
                return Err(Refusal::Stale.into());
            }
            if law.suspended.contains(&c.actor) {
                return Err(Refusal::Rejected("Suspended".into()).into());
            }
            author = Some((s, Command::from(c)));
        }
        let mut suspended = law.suspended;
        let mut restanding = false;
        if let Step::Standing(next) = &step
            && *next != suspended
        {
            restanding = true;
            suspended = next.to_vec();
            tx.execute("DELETE FROM standing", [])?;
            for participant in &suspended {
                tx.execute("INSERT INTO standing VALUES(?,'suspended')", [participant])?;
            }
        }
        let mut state = attach(&original, &suspended, &service.registry, &service.spatial);
        let heartbeat = match step {
            Step::Advance(driver) => driver.filter(|&d| !state.fresh(d, now)),
            _ => None,
        };
        state.tick(now, heartbeat);
        let mut outcome = None;
        let mut rejected = None;
        if let Some((s, c)) = &author {
            let (result, durable) = stage(&mut state, c);
            if durable {
                let result = result.to_string();
                journal(&tx, c, &s.command, &result)?;
                tx.execute(
                    "INSERT INTO authorship VALUES(?,?,?)",
                    params![s.id, s.statement, s.signature],
                )?;
                outcome = Some(Outcome {
                    id: s.id.clone(),
                    command: s.digest.clone(),
                    authorship: authorship(&s.statement, &s.signature),
                    result,
                });
            } else {
                let error = result["error"].as_str().unwrap_or_default();
                rejected = Some(Refusal::Rejected(error.into()));
            }
        }
        let changed = storage::save(&tx, &original, &state)?;
        let head = if changed || restanding || outcome.is_some() {
            let head = append(
                &tx,
                &self.trust,
                &self.key,
                Some(&current),
                outcome.as_ref(),
            )?;
            #[cfg(test)]
            let path = author.as_ref().map_or("", |_| "/v1/command");
            #[cfg(test)]
            crate::tests::persistence::crash_point(path, "before");
            tx.commit()?;
            #[cfg(test)]
            crate::tests::persistence::crash_point(path, "after");
            service.spatial.clone_from(&state.spatial);
            head
        } else {
            // Leave the clock alone too: no row may change without a head.
            tx.rollback()?;
            sealed
        };
        match rejected {
            Some(r) => Err(r.into()),
            None => Ok(Written {
                head,
                outcome,
                state,
            }),
        }
    }

    fn evidence(&mut self, id: &str, nonce: &str) -> Result<Evidence> {
        let tx = self.service.db.transaction()?;
        let (_, current) = current(&tx, &self.trust)?;
        let law = Law::load(&tx, &self.registry, &self.key.signer)?;
        let (_, receipt) = find(&tx, &self.trust, &law, id)?.ok_or(Refusal::Unknown)?;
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
        // The parser owns the canonical form and who may use which command ID.
        let c = RideCommand::parse(&s.command).map_err(|_| Refusal::Malformed)?;
        if c.id != s.id || sha256(&s.command) != s.digest {
            return Err(Refusal::Malformed);
        }
        let written = self.write(Step::Command(s)).map_err(refusal)?;
        let outcome = written
            .outcome
            .ok_or_else(|| Refusal::Unavailable("missing outcome".into()))?;
        Ok(Receipt {
            outcome,
            head: written.head,
        })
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

/// Bind every mutable row. Outcomes and their signatures are bound one by one through the head chain instead, so a
/// commit does not rehash the whole journal. Column order is fixed by the validated schema.
fn state_digest(tx: &Transaction) -> Result<String> {
    let mut tables = Vec::new();
    for table in [
        "authority",
        "participant",
        "ride",
        "hold",
        "key_version",
        "marketplace",
        "binding",
        "standing",
    ] {
        let mut query = tx.prepare_cached(&format!("SELECT * FROM {table} ORDER BY 1,2"))?;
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
    Ok(sha256(&serde_json::to_string(&("huber.state", 2, tables))?))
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

/// A stored command and its receipt. An outcome without valid history or without its author's
/// signature is an error, not unknown: unknown would let the same ID execute twice.
fn find(tx: &Transaction, trust: &Trust, law: &Law, id: &str) -> Result<Option<(String, Receipt)>> {
    let row = tx
        .prepare_cached(
            "SELECT o.command,o.result,h.head,h.signature,a.statement,a.signature FROM outcomes o
             LEFT JOIN history h ON h.command=o.id LEFT JOIN authorship a ON a.command=o.id WHERE o.id=?",
        )?
        .query_row([id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get(1)?,
                SignedHead {
                    head: r.get(2)?,
                    signature: r.get(3)?,
                },
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })
        .optional()?;
    let Some((command, result, head, statement, signature)) = row else {
        return Ok(None);
    };
    // Expiry was judged when it committed. Everything else must still hold.
    let author = law
        .author(&command, &statement, &signature, trust.epoch, 0)
        .map_err(|e| format!("stored outcome without its author: {e:?}"))?;
    let receipt = Receipt {
        outcome: Outcome {
            id: id.into(),
            command: sha256(&command),
            authorship: authorship(&statement, &signature),
            result,
        },
        head,
    };
    receipt
        .verify(trust, id, &receipt.outcome.command)
        .map_err(|e| format!("invalid stored outcome: {e:?}"))?;
    if author.id != id {
        return Err("stored outcome under another ID".into());
    }
    Ok(Some((command, receipt)))
}

/// Full check on open: signatures, continuity from creation, every outcome and its author, and
/// the live rows.
fn verify_history(tx: &Transaction, trust: &Trust, law: &Law) -> Result<()> {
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
                let (_, receipt) = find(tx, trust, law, id)?.ok_or("missing outcome")?;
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
