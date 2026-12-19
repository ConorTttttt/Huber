use huber_core::{
    fare::FareQuote,
    simulation::{Error, Market, Phase::*, RealtimePort, RideAgreement, Sample},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

const DRIVER: u64 = 1;
const PLACES: [&str; 4] = ["lan-dalton-sq", "lan-station", "lan-uni", "lan-rli"];

fn quote() -> FareQuote {
    let fixture: FareQuote =
        serde_json::from_str(include_str!("../../../fixtures/lancaster.json")).unwrap();
    fixture.sheet.quote(fixture.estimate).unwrap()
}

fn digest(value: impl Serialize) -> String {
    format!("{:x}", Sha256::digest(serde_json::to_vec(&value).unwrap()))
}

#[derive(Deserialize, Serialize, Debug, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Command {
    pub id: String,
    pub actor: u64,
    pub request: u64,
    pub revision: u64,
    pub action: String,
    pub epoch: u64,
    pub market: u64,
    pub expiry: u64,
    pub route: Option<[String; 2]>,
    pub quote_digest: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct Detail {
    route: [String; 2],
    confirm_at: u64,
    halfway: bool,
    reported: bool,
}

#[derive(Serialize, Deserialize)]
pub struct State {
    market: Market,
    now: u64,
    epoch: u64,
    available_until: u64,
    seq: u64,
    trips: BTreeMap<u64, Detail>,
}

impl State {
    pub fn new(epoch: u64) -> Self {
        Self {
            market: Market::new(quote().sheet),
            epoch,
            now: 0,
            available_until: 0,
            seq: 0,
            trips: BTreeMap::new(),
        }
    }

    fn available(&self) -> bool {
        self.available_until > self.now
    }
    fn presence(&mut self) {
        // Recover the volatile synthetic sample using a strictly increasing sequence.
        if self.available() && self.market.latest(DRIVER).is_none() {
            self.seq += 1;
            self.market
                .publish(
                    DRIVER,
                    Sample {
                        seq: self.seq,
                        at: self.now,
                        lat: 54.0472,
                        lon: -2.7988,
                    },
                )
                .unwrap();
        }
    }

    pub fn tick(&mut self, now: u64, heartbeat: bool) {
        self.market.advance(now.saturating_sub(self.now));
        self.now = self.now.max(now);
        if heartbeat && self.available() {
            self.available_until = self.now + 30;
        }
        self.presence();
        for (&id, d) in &self.trips {
            let ride = self.market.ride(id).unwrap();
            if ride.phase == ReservationPending && self.now >= d.confirm_at && self.available() {
                self.market
                    .transition(id, ride.revision, Confirmed)
                    .unwrap();
            }
        }
    }

    fn revision(&self, id: u64) -> u64 {
        let d = &self.trips[&id];
        self.market.ride(id).unwrap().revision + u64::from(d.halfway) + u64::from(d.reported)
    }

    pub fn apply(&mut self, c: &Command) -> Result<(), Error> {
        if c.market != 1 || c.epoch != self.epoch {
            return Err(Error::Stale);
        }
        let driver = c.actor == DRIVER;
        let id = c.request;
        if !(1..=3).contains(&c.actor) || id > 9_007_199_254_740_991 {
            return Err(Error::Invalid);
        }
        let action = c.action.as_str();
        if matches!(
            action,
            "Available" | "Away" | "Request" | "Accept" | "Decline" | "Cancel"
        ) && (c.expiry <= self.now || c.expiry > self.now + 90)
        {
            return Err(Error::Stale);
        }
        if driver && matches!(action, "Available" | "Away") {
            if action == "Away"
                && self
                    .trips
                    .keys()
                    .any(|&k| self.market.ride(k).unwrap().phase == ReservationPending)
            {
                return Err(Error::Busy);
            }
            self.available_until = if action == "Available" {
                self.now + 30
            } else {
                0
            };
            self.presence();
            return Ok(());
        }
        if id == 0 {
            return Err(Error::Invalid);
        }
        if !driver && action == "Request" {
            if self.trips.contains_key(&id) {
                return Err(Error::Conflict);
            }
            if !self.available() {
                return Err(Error::Unavailable);
            }
            let route = c.route.clone().ok_or(Error::Invalid)?;
            let fare = quote();
            if route[0] == route[1]
                || route.iter().any(|p| !PLACES.contains(&p.as_str()))
                || c.quote_digest != Some(digest(fare))
                || c.revision != 0
            {
                return Err(Error::Invalid);
            }
            for &k in self.trips.keys() {
                let r = self.market.ride(k)?;
                if r.terms.passenger == c.actor
                    && !matches!(r.phase, Completed | Expired | Cancelled | Declined)
                {
                    return Err(Error::Busy);
                }
                if r.phase == Disputed {
                    return Err(Error::Busy);
                }
            }
            self.market.request(RideAgreement {
                passenger: c.actor,
                driver: DRIVER,
                request: id,
                quote: fare,
                deadline: c.expiry,
            })?;
            self.market.transition(id, 0, Searching)?;
            self.market.transition(id, 1, Offered)?;
            self.trips.insert(
                id,
                Detail {
                    route,
                    confirm_at: 0,
                    halfway: false,
                    reported: false,
                },
            );
            return Ok(());
        }
        let r = self.market.ride(id)?;
        if !driver && r.terms.passenger != c.actor {
            return Err(Error::Invalid);
        }
        if self.revision(id) != c.revision {
            return Err(Error::Stale);
        }
        let rev = r.revision;
        let d = self.trips.get_mut(&id).unwrap();
        match (driver, action, r.phase) {
            (true, "Accept", Offered) if self.available_until > self.now => {
                if self
                    .trips
                    .keys()
                    .any(|&k| self.market.ride(k).unwrap().phase == Disputed)
                {
                    return Err(Error::Busy);
                }
                self.market.transition(id, rev, Accepted)?;
                self.market.transition(id, rev + 1, ReservationPending)?;
                self.trips.get_mut(&id).unwrap().confirm_at = self.now + 5;
                Ok(())
            }
            (true, "Decline", Offered) => self.market.transition(id, rev, Declined),
            (false, "Cancel", _) => self.market.transition(id, rev, Cancelled),
            (true, "Approach", _) => self.market.transition(id, rev, DriverEnRoute),
            (true, "Arrive", _) => self.market.transition(id, rev, DriverArrived),
            (false, "Verify", _) => self.market.transition(id, rev, PickupVerified),
            (true, "Start", _) => self.market.transition(id, rev, InProgress),
            (true, "Progress", InProgress) if !d.halfway => {
                d.halfway = true;
                Ok(())
            }
            (true, "Report", InProgress) if d.halfway && !d.reported => {
                d.reported = true;
                Ok(())
            }
            (false, "Acknowledge" | "Dispute", InProgress) if d.reported => {
                self.market.transition(id, rev, Completed)?;
                if action == "Dispute" {
                    self.market.transition(id, rev + 1, Disputed)?;
                }
                Ok(())
            }
            _ => Err(Error::Invalid),
        }
    }

    pub fn snapshot(&self, actor: u64) -> Value {
        let mut trips = Vec::new();
        for (&id, d) in &self.trips {
            let r = self.market.ride(id).unwrap();
            if actor != DRIVER && actor != r.terms.passenger {
                continue;
            }
            let phase = match r.phase {
                InProgress if d.reported => "Reported".into(),
                InProgress if d.halfway => "Halfway".into(),
                p => format!("{p:?}"),
            };
            // Only consecutive post-confirmation steps may be queued locally.
            let steps: &[&[&str]] = match (actor == DRIVER, phase.as_str()) {
                (true, "Offered") if self.available() => &[&["Accept", "Decline"]],
                (false, "Offered" | "ReservationPending") => &[&["Cancel"]],
                (true, "Confirmed") => &[&["Approach"], &["Arrive"]],
                (true, "DriverEnRoute") => &[&["Arrive"]],
                (false, "DriverArrived") => &[&["Verify"]],
                (true, "PickupVerified") => &[&["Start"], &["Progress"], &["Report"]],
                (true, "InProgress") => &[&["Progress"], &["Report"]],
                (true, "Halfway") => &[&["Report"]],
                (false, "Reported") => &[&["Acknowledge", "Dispute"]],
                _ => &[],
            };
            trips.push(json!({
                "terms":r.terms,"route":d.route,"phase":phase,"revision":self.revision(id),
                "steps":steps,"offline":!matches!(r.phase,Offered|ReservationPending),
                "agreement_digest":digest(("int01/v1",self.epoch,r.terms,&d.route)),
                "quote_digest":digest(r.terms.quote)
            }));
        }
        let fare = quote();
        json!({
            "version":1,"event":"Snapshot","epoch":self.epoch,"market":1,"available":self.available(),
            "now":self.now,"expiry":self.now+90,"trips":trips,"quote":fare,"quote_digest":digest(fare)
        })
    }
}
