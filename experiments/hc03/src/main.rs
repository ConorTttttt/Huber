//! Private pure transition worker. Only the SQLite owner invokes this binary.
//! No authority key, persistent IO or receipt signing lives here.
use hc02_authority::{quote, verify};
use hc02_protocol::{encode, hash, parse, Intent, Terms};
use huber_core::simulation::{Market, Phase, RealtimePort, RideAgreement, Sample};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

#[derive(Deserialize, Serialize)]
struct State {
    market: Market,
    clock: u64,
    sequence: u64,
    actors: BTreeMap<String, u64>,
    bindings: BTreeMap<u32, Binding>,
}
#[derive(Deserialize, Serialize)]
struct Binding {
    passenger: String,
    driver: String,
    digest: String,
    quote: String,
    expires: u64,
    report: bool,
    decision: Option<String>,
}
#[derive(Deserialize)]
struct Input {
    state: Option<State>,
    now: u64,
    id: u32,
    who: String,
    op: String,
    revision: u64,
    intent: Option<Intent>,
}
impl State {
    fn actor(&mut self, name: &str) -> u64 {
        let next = self.actors.len() as u64 + 1;
        *self.actors.entry(name.to_owned()).or_insert(next)
    }
    fn presence(&mut self, driver: u64) -> Result<(), String> {
        self.sequence += 1;
        self.market
            .publish(
                driver,
                Sample {
                    seq: self.sequence,
                    at: self.clock,
                    lat: 0.,
                    lon: 0.,
                },
            )
            .map_err(|e| format!("{e:?}"))
    }
    fn step(&mut self, id: u64, r: u64, p: Phase) -> Result<(), String> {
        self.market
            .transition(id, r, p)
            .map_err(|e| format!("{e:?}"))
    }
    fn allocate(&mut self, id: u32, who: &str, i: Intent) -> Result<(), String> {
        let t: Terms = parse(&i.terms)?;
        let q = quote();
        if !t.validate()
            || t.request != id
            || t.passenger != who
            || t.quote != hash(&encode(&q))
            || u64::from(t.minor) != q.fare.total
            || t.expires <= self.clock
            || t.expires - self.clock > 600
            || !t.note.is_empty()
        {
            return Err("terms".into());
        }
        verify(&t.passenger, &t.consent("passenger"), &i.passenger)?;
        verify(&t.driver, &t.consent("driver"), &i.driver)?;
        if self.bindings.contains_key(&id) {
            return Err("request already used".into());
        }
        let passenger = self.actor(who);
        let driver = self.actor(&t.driver);
        self.presence(driver)?;
        self.market
            .request(RideAgreement {
                request: id.into(),
                passenger,
                driver,
                deadline: t.expires,
                quote: q,
            })
            .map_err(|e| format!("{e:?}"))?;
        for (r, p) in [
            Phase::Searching,
            Phase::Offered,
            Phase::Accepted,
            Phase::ReservationPending,
        ]
        .into_iter()
        .enumerate()
        {
            self.step(id.into(), r as u64, p)?;
        }
        self.bindings.insert(
            id,
            Binding {
                passenger: t.passenger,
                driver: t.driver,
                digest: hash(&i.terms),
                quote: t.quote,
                expires: t.expires,
                report: false,
                decision: None,
            },
        );
        Ok(())
    }
}
fn apply(input: Input) -> Result<Value, String> {
    let Input {
        state,
        now,
        id,
        who,
        op,
        revision,
        intent,
    } = input;
    let mut s = state.unwrap_or_else(|| State {
        market: Market::new(quote().sheet),
        clock: 0,
        sequence: 0,
        actors: BTreeMap::new(),
        bindings: BTreeMap::new(),
    });
    s.market.advance(now.checked_sub(s.clock).ok_or("clock")?);
    s.clock = now;
    let k = u64::from(id);
    if op == "reserve" && revision == 0 {
        s.allocate(id, &who, intent.ok_or("missing")?)?;
    } else {
        let b = s.bindings.get(&id).ok_or("unknown")?;
        let passenger = who == b.passenger;
        let driver = who == b.driver;
        let ride = s.market.ride(k).map_err(|_| "unknown")?;
        if op != "status" && revision != ride.revision {
            return Err("Stale".into());
        }
        match op.as_str() {
            "status" if passenger || driver => {}
            "confirm" if passenger => {
                let d = ride.terms.driver;
                s.presence(d)?;
                s.step(k, revision, Phase::Confirmed)?;
            }
            "cancel" if passenger => s.step(k, revision, Phase::Cancelled)?,
            "start" if passenger => {
                for (offset, p) in [
                    Phase::DriverEnRoute,
                    Phase::DriverArrived,
                    Phase::PickupVerified,
                    Phase::InProgress,
                ]
                .into_iter()
                .enumerate()
                {
                    s.step(k, revision + offset as u64, p)?;
                }
            }
            "report" if driver && ride.phase == Phase::InProgress && !b.report => {
                s.bindings.get_mut(&id).unwrap().report = true
            }
            "agree" | "dispute"
                if passenger
                    && b.report
                    && b.decision.is_none()
                    && ride.phase == Phase::InProgress =>
            {
                s.step(k, revision, Phase::Completed)?;
                if op == "dispute" {
                    s.step(k, revision + 1, Phase::Disputed)?;
                }
                s.bindings.get_mut(&id).unwrap().decision = Some(op);
            }
            _ => return Err("role or phase".into()),
        }
    }
    let r = s.market.ride(k).unwrap();
    let b = &s.bindings[&id];
    Ok(
        json!({"state":s,"result":{"id":id,"revision":r.revision,"phase":r.phase,"binding":b,"eligible":b.decision.as_deref()==Some("agree"),"paid":false}}),
    )
}
fn main() {
    let i: Input = serde_json::from_reader(std::io::stdin()).unwrap();
    println!("{}", apply(i).unwrap_or_else(|e| json!({"error":e})));
}

#[cfg(test)]
mod tests {
    use super::*;
    // Regression for the driver-only model's counterexample: two distinct requests
    // retain the same passenger across a serialized restart.
    #[test]
    fn two_drivers_cannot_hold_one_passenger_after_restore() {
        let mut s = State {
            market: Market::new(quote().sheet),
            clock: 0,
            sequence: 0,
            actors: BTreeMap::new(),
            bindings: BTreeMap::new(),
        };
        for driver in [2, 3] {
            s.presence(driver).unwrap();
            s.market
                .request(RideAgreement {
                    request: driver,
                    driver,
                    passenger: 1,
                    deadline: 20,
                    quote: quote(),
                })
                .unwrap();
            for (rev, phase) in [Phase::Searching, Phase::Offered, Phase::Accepted]
                .into_iter()
                .enumerate()
            {
                s.step(driver, rev as u64, phase).unwrap();
            }
            let res = s.step(driver, 3, Phase::ReservationPending);
            if driver == 2 {
                res.unwrap();
                s = serde_json::from_str(&encode(&s)).unwrap();
            } else {
                assert_eq!(res.unwrap_err(), "Busy");
            }
        }
    }
}
