//! Relational projection of the single serialized Market. Callers own BEGIN IMMEDIATE.
use super::*;
use crate::Result;
use huber_core::simulation::Ride;
use rusqlite::{Transaction, params};

const SCHEMA: &str = include_str!("schema.sql");
const VERSION: i64 = 2;

pub(crate) fn initialize(
    tx: &Transaction,
    registry: Option<&Registry>,
    epoch: u64,
    fresh: bool,
) -> Result<()> {
    initialize_format(tx, registry, epoch, fresh, ("", VERSION))
}

/// Formats share the booking tables. A format may add its own after them, and never opens
/// or converts another format's store.
pub(crate) fn initialize_format(
    tx: &Transaction,
    registry: Option<&Registry>,
    epoch: u64,
    fresh: bool,
    (extra, expected): (&str, i64),
) -> Result<()> {
    let version: i64 = tx.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    let mut definitions =
        tx.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid")?;
    let actual = definitions
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    if version == 0 && actual.is_empty() && fresh {
        tx.execute_batch(SCHEMA)?;
        tx.execute_batch(extra)?;
        tx.pragma_update(None, "user_version", expected)?;
        tx.execute(
            "INSERT INTO authority VALUES(1,?,0,0,?,?)",
            params![
                epoch,
                serde_json::to_string(&quote().sheet)?,
                registry.map(Registry::pin).unwrap_or_default()
            ],
        )?;
        for actor in 1..=5 {
            tx.execute(
                "INSERT INTO participant(actor, public_key) VALUES(?,?)",
                params![actor, registry.map(|r| &r.keys[actor - 1])],
            )?;
        }
    } else if version != expected
        || !actual.iter().map(|s| s.trim()).eq(SCHEMA
            .split_terminator(';')
            .chain(extra.split_terminator(';'))
            .map(str::trim)
            .filter(|s| !s.is_empty()))
    {
        return Err(format!("incompatible Market schema (expected AUTH-01 v{expected}). Preserve the old database and select a fresh synthetic path").into());
    }
    load(tx, registry)?;
    Ok(())
}

fn decode<T: serde::de::DeserializeOwned>(field: Option<String>) -> Result<Option<T>> {
    Ok(field.as_deref().map(serde_json::from_str).transpose()?)
}

pub(crate) fn load(tx: &Transaction, registry: Option<&Registry>) -> Result<State> {
    let (epoch, now, seq, sheet, pin): (u64, u64, u64, String, String) = tx.query_row(
        "SELECT epoch,now,seq,sheet,pin FROM authority WHERE singleton=1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    if pin != registry.map(Registry::pin).unwrap_or_default() {
        return Err("market binding mismatch".into());
    }
    let mut shifts = BTreeMap::new();
    let mut sequence = BTreeMap::new();
    let mut participants = tx.prepare_cached(
        "SELECT actor,public_key,shift_until,high_water FROM participant ORDER BY actor",
    )?;
    let mut rows = participants.query([])?;
    for actor in 1..=5 {
        let row = rows.next()?.ok_or("missing participant")?;
        if row.get::<_, usize>(0)? != actor
            || row.get::<_, Option<String>>(1)?.as_ref() != registry.map(|r| &r.keys[actor - 1])
        {
            return Err("participant binding mismatch".into());
        }
        if let Some(until) = row.get(2)? {
            shifts.insert(actor as u64, until);
        }
        if let Some(n) = row.get::<_, Option<u64>>(3)? {
            if n > seq {
                return Err("invalid sequence".into());
            }
            sequence.insert(actor as u64, n);
        }
    }
    let mut rides = BTreeMap::new();
    let mut trips = BTreeMap::new();
    let mut query = tx.prepare_cached("SELECT request,passenger,driver,deadline,quote,phase,revision,needs_sync,settlement,pickup,destination,confirm_at,halfway,reported,agreement FROM ride")?;
    let mut rows = query.query([])?;
    while let Some(r) = rows.next()? {
        let id = r.get(0)?;
        let terms = RideAgreement {
            request: id,
            passenger: r.get(1)?,
            driver: r.get(2)?,
            deadline: r.get(3)?,
            quote: serde_json::from_str(&r.get::<_, String>(4)?)?,
        };
        let phase = serde_json::from_value(Value::String(r.get(5)?))?;
        rides.insert(
            id,
            Ride {
                terms,
                phase,
                revision: r.get(6)?,
                needs_sync: r.get(7)?,
                settlement: decode(r.get(8)?)?,
            },
        );
        trips.insert(
            id,
            Detail {
                route: [r.get(9)?, r.get(10)?],
                confirm_at: r.get(11)?,
                halfway: r.get(12)?,
                reported: r.get(13)?,
                agreement: decode(r.get(14)?)?,
            },
        );
    }
    let mut holds = tx.prepare_cached("SELECT request,passenger,driver FROM hold")?;
    let stored = holds
        .query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?
        .collect::<rusqlite::Result<BTreeMap<u64, _>>>()?;
    if !stored
        .into_iter()
        .eq(rides.iter().filter_map(|(&id, r)| hold(r).map(|h| (id, h))))
    {
        return Err("inconsistent Market holds".into());
    }
    let market = Market::restore(serde_json::from_str(&sheet)?, now, rides, sequence)
        .map_err(|_| "invalid ride key")?;
    Ok(State {
        epoch,
        now,
        seq,
        market,
        shifts,
        trips,
        registry: None,
        suspended: vec![],
        spatial: Spatial::default(),
    })
}

fn hold(ride: &Ride) -> Option<(u64, Option<u64>)> {
    let passenger = ride.terms.passenger;
    match ride.holds() {
        Holds::Released => None,
        Holds::Passenger => Some((passenger, None)),
        Holds::Both => Some((passenger, Some(ride.terms.driver))),
    }
}

/// Returns whether anything other than the clock changed.
pub(crate) fn save(tx: &Transaction, old: &State, state: &State) -> Result<bool> {
    let mut changed = state.seq != old.seq;
    if (state.now, state.seq) != (old.now, old.seq) {
        tx.execute(
            "UPDATE authority SET now=?,seq=? WHERE singleton=1",
            params![state.now, state.seq],
        )?;
    }
    for driver in DRIVERS {
        let watermark = state.market.high_water(driver);
        if old.shifts.get(&driver) != state.shifts.get(&driver)
            || old.market.high_water(driver) != watermark
        {
            changed = true;
            tx.execute(
                "UPDATE participant SET shift_until=?,high_water=? WHERE actor=?",
                params![state.shifts.get(&driver), watermark, driver],
            )?;
        }
    }
    // Expiry and reassignment can share a transaction. Free old rows before
    // inserting any new holds, independently of request ordering.
    let mut acquire = Vec::new();
    for (&id, d) in &state.trips {
        let r = state.market.ride(id).map_err(|_| "missing ride")?;
        let previous = old.market.ride(id).ok();
        if previous == Some(r) && old.trips.get(&id) == Some(d) {
            continue;
        }
        changed = true;
        let t = r.terms;
        let phase = serde_json::to_value(r.phase)?;
        tx.execute(
            "INSERT INTO ride(request,passenger,driver,deadline,quote,phase,revision,needs_sync,settlement,pickup,destination,confirm_at,halfway,reported,agreement)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(request) DO UPDATE SET phase=excluded.phase, revision=excluded.revision,
            needs_sync=excluded.needs_sync, settlement=excluded.settlement, confirm_at=excluded.confirm_at,
            halfway=excluded.halfway, reported=excluded.reported, agreement=excluded.agreement",
            params![
                id, t.passenger, t.driver, t.deadline, serde_json::to_string(&t.quote)?,
                phase.as_str(), r.revision, r.needs_sync,
                r.settlement.as_ref().map(serde_json::to_string).transpose()?,
                d.route[0], d.route[1], d.confirm_at, d.halfway, d.reported,
                d.agreement.as_ref().map(serde_json::to_string).transpose()?,
            ],
        )?;
        if previous.and_then(hold) != hold(r) {
            tx.execute("DELETE FROM hold WHERE request=?", [id])?;
            if let Some((p, driver)) = hold(r) {
                acquire.push((id, p, driver));
            }
        }
    }
    for row in acquire {
        tx.execute("INSERT INTO hold VALUES(?,?,?)", row)?;
    }
    Ok(changed)
}
