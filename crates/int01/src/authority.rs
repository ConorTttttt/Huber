pub(crate) mod retained;
pub(crate) mod storage;
use crate::agreement::{Agreement, Registry};
use huber_core::{
    fare::FareQuote,
    simulation::{Error, Holds, Market, Phase::*, RealtimePort, RideAgreement, Sample},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::sync::Arc;

use int01::{Candidate, Nearest, Point, Presence, PresenceStore, Search, Spatial, TTL};

const DRIVERS: [u64; 3] = [1, 4, 5];
fn place(id: &str) -> Option<Point> {
    let (lat, lng) = match id {
        "lan-dalton-sq" => (54.0472, -2.7988),
        "lan-station" => (54.0488, -2.8077),
        "lan-uni" => (54.0104, -2.7877),
        "lan-rli" => (54.0424, -2.7981),
        _ => return None,
    };
    Point::new(lat, lng).ok()
}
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub driver: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
    pub route: Option<[String; 2]>,
    pub quote_digest: Option<String>,
}

/// Only a verified command converts. Naming every field keeps the two types in step.
impl From<huber_statements::RideCommand> for Command {
    fn from(c: huber_statements::RideCommand) -> Self {
        let huber_statements::RideCommand {
            id,
            actor,
            request,
            revision,
            action,
            epoch,
            market,
            expiry,
            driver,
            signature,
            route,
            quote_digest,
        } = c;
        Self {
            id,
            actor,
            request,
            revision,
            action: format!("{action:?}"),
            epoch,
            market,
            expiry,
            driver,
            signature: signature.map(|s| s.to_string()),
            route,
            quote_digest: quote_digest.map(|d| d.to_string()),
        }
    }
}

#[derive(Clone, PartialEq, Eq)]
struct Detail {
    route: [String; 2],
    confirm_at: u64,
    halfway: bool,
    reported: bool,
    agreement: Option<Agreement>,
}

#[derive(Clone)]
pub struct State {
    pub suspended: Vec<u64>,
    pub registry: Option<Arc<Registry>>,
    market: Market,
    now: u64,
    epoch: u64,
    shifts: BTreeMap<u64, u64>,
    pub spatial: Spatial,
    seq: u64,
    trips: BTreeMap<u64, Detail>,
}

impl State {
    fn online(&self, driver: u64) -> bool {
        self.shifts.contains_key(&driver)
            && !self.suspended.contains(&driver)
            && self.spatial.latest(1, driver, self.now).is_some()
    }

    /// Whether a driver's lease and position both have over half their life left. A status read
    /// then need not commit another head.
    fn fresh(&self, driver: u64, now: u64) -> bool {
        self.shifts
            .get(&driver)
            .is_some_and(|until| *until > now + TTL / 2)
            && self.spatial.latest(1, driver, now).is_some()
    }

    fn busy(&self, driver: u64, except: Option<u64>) -> bool {
        self.trips.keys().any(|&id| {
            let r = self.market.ride(id).unwrap();
            Some(id) != except && r.terms.driver == driver && r.holds() == Holds::Both
        })
    }

    pub fn nearby(&self, pickup: &str) -> Vec<Candidate> {
        let Some(center) = place(pickup) else {
            return vec![];
        };
        let query = Search {
            market: 1,
            center,
            initial_m: 1000,
            limit_m: 8000,
            minimum: 3,
        };
        self.spatial
            .discover(
                &query,
                self.now,
                &|driver| {
                    self.shifts.contains_key(&driver)
                        && !self.suspended.contains(&driver)
                        && !self.busy(driver, None)
                },
                &Nearest,
            )
            .unwrap()
    }

    fn beacon(&mut self, driver: u64, available: bool) {
        let fixture = match driver {
            1 => "lan-dalton-sq",
            4 => "lan-station",
            5 => "lan-uni",
            _ => unreachable!(),
        };
        self.seq += 1;
        self.spatial
            .publish(
                Presence {
                    market: 1,
                    driver,
                    available,
                    point: place(fixture).unwrap(),
                    at: self.now,
                    seq: self.seq,
                    accuracy_m: None,
                },
                self.now,
            )
            .unwrap();
        if available {
            self.shifts.insert(driver, self.now + TTL);
        } else {
            self.shifts.remove(&driver);
        }
    }

    // Market deliberately discards samples on serialization. Restore only a live beacon.
    fn publish_to_market(&mut self, driver: u64) -> Result<(), Error> {
        let p = self
            .spatial
            .latest(1, driver, self.now)
            .ok_or(Error::Unavailable)?;
        self.seq += 1;
        let (lat, lon) = p.point.coords();
        self.market.publish(
            driver,
            Sample {
                seq: self.seq,
                at: p.at,
                lat,
                lon,
            },
        )
    }

    pub fn tick(&mut self, now: u64, heartbeat: Option<u64>) {
        self.market.advance(now.saturating_sub(self.now));
        self.now = self.now.max(now);
        self.spatial.expire(self.now);
        self.shifts.retain(|_, until| *until > self.now);
        if let Some(driver) = heartbeat.filter(|id| self.shifts.contains_key(id)) {
            self.beacon(driver, true);
        }
        for id in self.trips.keys().copied().collect::<Vec<_>>() {
            let ride = self.market.ride(id).unwrap();
            let driver = ride.terms.driver;
            let revision = ride.revision;
            if !matches!(ride.phase, Offered | ReservationPending) {
                continue;
            }
            if self.suspended.contains(&driver)
                || self.suspended.contains(&ride.terms.passenger)
                || !self.shifts.contains_key(&driver)
            {
                self.market.transition(id, revision, Cancelled).unwrap();
            } else if ride.phase == ReservationPending
                && self.now >= self.trips[&id].confirm_at
                && (self.registry.is_none()
                    || self.trips[&id]
                        .agreement
                        .as_ref()
                        .is_some_and(Agreement::ready))
                && self.online(driver)
                && !self.busy(driver, Some(id))
            {
                self.publish_to_market(driver).unwrap();
                self.market.transition(id, revision, Confirmed).unwrap();
                if let Some(registry) = &self.registry {
                    self.trips
                        .get_mut(&id)
                        .unwrap()
                        .agreement
                        .as_mut()
                        .unwrap()
                        .committed(registry);
                }
            }
        }
    }

    fn revision(&self, id: u64) -> u64 {
        let d = &self.trips[&id];
        self.market.ride(id).unwrap().revision + u64::from(d.halfway) + u64::from(d.reported)
    }

    pub fn apply(&mut self, c: &Command) -> Result<(), Error> {
        if self.suspended.contains(&c.actor) || c.market != 1 || c.epoch != self.epoch {
            return Err(Error::Stale);
        }
        let driver = DRIVERS.contains(&c.actor);
        let id = c.request;
        if !(1..=5).contains(&c.actor) || id > 9_007_199_254_740_991 {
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
            self.beacon(c.actor, action == "Available");
            self.tick(self.now, None);
            return Ok(());
        }
        if id == 0 {
            return Err(Error::Invalid);
        }
        if !driver && action == "Request" {
            if self.trips.contains_key(&id) {
                return Err(Error::Conflict);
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
                if r.terms.passenger == c.actor && r.holds() != Holds::Released {
                    return Err(Error::Busy);
                }
            }
            let candidates = self.nearby(&route[0]);
            let chosen = candidates
                .iter()
                .find(|p| c.driver.is_none_or(|id| id == p.driver));
            let Some(chosen) = chosen else {
                return Err(
                    if DRIVERS
                        .iter()
                        .any(|&id| self.online(id) && self.busy(id, None))
                    {
                        Error::Busy
                    } else {
                        Error::Unavailable
                    },
                );
            };
            self.publish_to_market(chosen.driver)?;
            self.market.request(RideAgreement {
                passenger: c.actor,
                driver: chosen.driver,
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
                    agreement: None,
                },
            );
            return Ok(());
        }
        let r = self.market.ride(id)?;
        if self.suspended.contains(&r.terms.driver)
            || self.suspended.contains(&r.terms.passenger)
            || (r.terms.driver != c.actor && r.terms.passenger != c.actor)
        {
            return Err(Error::Invalid);
        }
        if self.revision(id) != c.revision {
            return Err(Error::Stale);
        }
        let rev = r.revision;
        let d = self.trips.get_mut(&id).unwrap();
        if let Some(a) = &mut d.agreement {
            if matches!(
                (action, r.phase),
                ("Sign", ReservationPending) | ("Retain", Confirmed)
            ) {
                return a.submit(
                    driver,
                    action == "Retain",
                    c.signature.as_deref().ok_or(Error::Invalid)?,
                );
            }
            if !a.established() && action != "Cancel" {
                return Err(Error::Invalid);
            }
        }
        match (driver, action, r.phase) {
            (true, "Accept", Offered) => {
                // Accepting commits the driver to this fare, so the command must name it.
                if c.quote_digest != Some(digest(r.terms.quote)) {
                    return Err(Error::Invalid);
                }
                if self.busy(c.actor, None) {
                    return Err(Error::Busy);
                }
                self.publish_to_market(c.actor)?;
                self.market.transition(id, rev, Accepted)?;
                self.market.transition(id, rev + 1, ReservationPending)?;
                let pending = self.market.ride(id)?;
                let detail = self.trips.get_mut(&id).unwrap();
                detail.confirm_at = self.now + 5;
                detail.agreement = self
                    .registry
                    .as_ref()
                    .map(|reg| reg.prepare(pending.terms, self.epoch, pending.revision + 1));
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
            if actor != r.terms.driver && actor != r.terms.passenger {
                continue;
            }
            let phase = match r.phase {
                InProgress if d.reported => "Reported".into(),
                InProgress if d.halfway => "Halfway".into(),
                p => format!("{p:?}"),
            };
            // Only consecutive post-confirmation steps may be queued locally.
            let steps: &[&[&str]] = match (DRIVERS.contains(&actor), phase.as_str()) {
                (true, "Offered") if self.online(actor) => &[&["Accept", "Decline"]],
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
            let mut trip = json!({
                "terms":r.terms,"route":d.route,"phase":phase,"revision":self.revision(id),
                "steps":steps,"offline":!matches!(r.phase,Offered|ReservationPending),
                "agreement_digest":digest(("int01/v1",self.epoch,r.terms,&d.route)),
                "quote_digest":digest(r.terms.quote)
            });
            if let Some(a) = &d.agreement {
                let index = usize::from(actor == r.terms.driver);
                trip["agreement_digest"] = json!(int02_protocol::digest(&a.terms));
                trip["agreement"] = json!({
                   "terms":int02_protocol::encode(&a.terms),"evidence":a.evidence(),
                   "signed":[a.consents[0].is_some(),a.consents[1].is_some()],
                   "retained":a.acks[index].is_some(),"established":a.established(),
                   "revision":a.terms.revision
                });
                if r.phase == ReservationPending && a.consents[index].is_none() {
                    trip["steps"] = if index == 0 {
                        json!([["Sign", "Cancel"]])
                    } else {
                        json!([["Sign"]])
                    };
                }
                if r.phase == Confirmed && !a.established() {
                    trip["phase"] = json!("Recording");
                    trip["steps"] = json!([]);
                    trip["offline"] = json!(false);
                }
            }
            // Suspension is an online policy overlay. Keep the underlying phase and both holds.
            if (self.suspended.contains(&r.terms.driver)
                || self.suspended.contains(&r.terms.passenger))
                && r.holds() != Holds::Released
            {
                trip["recovery_required"] = json!(true);
                trip["steps"] = json!([]);
                trip["offline"] = json!(false);
            }
            trips.push(trip);
        }
        let fare = quote();
        json!({
            "version":1,"event":"Snapshot","epoch":self.epoch,"market":1,"available":if DRIVERS.contains(&actor){self.online(actor)}else{DRIVERS.iter().any(|&id|self.online(id)&&!self.busy(id,None))},
            "now":self.now,"expiry":self.now+90,"trips":trips,"quote":fare,"quote_digest":digest(fare)
        })
    }
}
