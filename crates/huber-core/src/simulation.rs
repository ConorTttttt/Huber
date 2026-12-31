use crate::fare::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Phase {
    Requested,
    Searching,
    Offered,
    Accepted,
    ReservationPending,
    Confirmed,
    DriverEnRoute,
    DriverArrived,
    PickupVerified,
    InProgress,
    Completed,
    SettlementPending,
    Settled,
    Cancelled,
    Declined,
    Expired,
    Disputed,
}
use Phase::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RideAgreement {
    pub request: u64,
    pub passenger: u64,
    pub driver: u64,
    pub quote: FareQuote,
    pub deadline: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SettlementRequest {
    pub request: u64,
    pub measured: MeteredService,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentReceipt {
    pub payment: SettlementRequest,
    pub allocation: FareBreakdown,
    pub unit: PaymentUnit,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum SettlementOutcome {
    Pending(PaymentReceipt),
    SimulatedAccepted(PaymentReceipt),
}

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Offline,
    Stale,
    Busy,
    Unavailable,
    Invalid,
    Unknown,
    Conflict,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ride {
    pub terms: RideAgreement,
    pub phase: Phase,
    pub revision: u64,
    pub settlement: Option<SettlementOutcome>,
    pub needs_sync: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Market {
    sheet: PriceSheet,
    now: u64,
    online: bool,
    rides: BTreeMap<u64, Ride>,
    // A restart discards location samples. Keep only sequence high-water marks.
    sequence: BTreeMap<u64, u64>,
    #[serde(skip)]
    presence: BTreeMap<u64, Sample>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sample {
    pub seq: u64,
    pub at: u64,
    pub lat: f64,
    pub lon: f64,
}

pub trait RealtimePort {
    fn publish(&mut self, driver: u64, sample: Sample) -> Result<(), Error>;
    fn latest(&self, driver: u64) -> Option<Sample>;
}

const TTL: u64 = 30;
impl RealtimePort for Market {
    fn publish(&mut self, driver: u64, s: Sample) -> Result<(), Error> {
        if !self.online {
            return Err(Error::Offline);
        }
        if !(-90.0..=90.0).contains(&s.lat) || !(-180.0..=180.0).contains(&s.lon) || s.at > self.now
        {
            return Err(Error::Invalid);
        }
        if self.now - s.at >= TTL
            || self.sequence.get(&driver).is_some_and(|&n| n >= s.seq)
            || self.latest(driver).is_some_and(|old| old.at > s.at)
        {
            return Err(Error::Stale);
        }
        self.sequence.insert(driver, s.seq);
        self.presence.insert(driver, s);
        Ok(())
    }
    fn latest(&self, driver: u64) -> Option<Sample> {
        self.presence.get(&driver).copied()
    }
}

/// Candidate requests count toward INT-01's one-open-request policy.
/// Core simulations can race candidates, but only one may reserve.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Holds {
    Released,
    Passenger,
    Both,
}

impl Phase {
    fn holds(self, needs_sync: bool) -> Holds {
        if needs_sync {
            return Holds::Both;
        }
        match self {
            Requested | Searching | Offered | Accepted => Holds::Passenger,
            ReservationPending | Confirmed | DriverEnRoute | DriverArrived | PickupVerified
            | InProgress | Disputed => Holds::Both,
            Completed | SettlementPending | Settled | Cancelled | Declined | Expired => {
                Holds::Released
            }
        }
    }
}

impl Ride {
    pub fn holds(&self) -> Holds {
        self.phase.holds(self.needs_sync)
    }
}

impl Market {
    pub fn new(sheet: PriceSheet) -> Self {
        Self {
            sheet,
            now: 0,
            online: true,
            rides: BTreeMap::new(),
            sequence: BTreeMap::new(),
            presence: BTreeMap::new(),
        }
    }
    /// Restore a serialized writer's durable data. Presence must be refreshed locally.
    pub fn restore(
        sheet: PriceSheet,
        now: u64,
        rides: BTreeMap<u64, Ride>,
        sequence: BTreeMap<u64, u64>,
    ) -> Result<Self, Error> {
        if rides.iter().any(|(&id, ride)| id != ride.terms.request) {
            return Err(Error::Invalid);
        }
        Ok(Self {
            now,
            rides,
            sequence,
            ..Self::new(sheet)
        })
    }

    pub fn high_water(&self, driver: u64) -> Option<u64> {
        self.sequence.get(&driver).copied()
    }

    pub fn connection(&mut self, online: bool) {
        self.online = online;
    }
    pub fn advance(&mut self, seconds: u64) {
        self.now = self.now.saturating_add(seconds);
        self.presence.retain(|_, s| self.now - s.at < TTL);
        for r in self.rides.values_mut() {
            if r.terms.deadline <= self.now
                && matches!(
                    r.phase,
                    Requested | Searching | Offered | Accepted | ReservationPending
                )
            {
                r.phase = Expired;
                r.revision += 1;
            }
        }
    }
    pub fn ride(&self, id: u64) -> Result<&Ride, Error> {
        self.rides.get(&id).ok_or(Error::Unknown)
    }

    // One candidate per immutable request. Retries read the existing outcome.
    pub fn request(&mut self, terms: RideAgreement) -> Result<(), Error> {
        if !self.online {
            return Err(Error::Offline);
        }
        if let Some(old) = self.rides.get(&terms.request) {
            return if old.terms == terms {
                Ok(())
            } else {
                Err(Error::Conflict)
            };
        }
        if terms.deadline <= self.now || self.sheet.quote(terms.quote.estimate) != Ok(terms.quote) {
            return Err(Error::Invalid);
        }
        self.rides.insert(
            terms.request,
            Ride {
                terms,
                phase: Requested,
                revision: 0,
                settlement: None,
                needs_sync: false,
            },
        );
        Ok(())
    }

    // Exclusive &mut access is the atomic boundary. IDs are never recycled.
    pub fn transition(&mut self, id: u64, expected: u64, next: Phase) -> Result<(), Error> {
        let r = self.ride(id)?;
        if expected != r.revision {
            return Err(Error::Stale);
        }
        let travel = matches!(
            (r.phase, next),
            (Confirmed, DriverEnRoute)
                | (DriverEnRoute, DriverArrived)
                | (DriverArrived, PickupVerified)
                | (PickupVerified, InProgress)
                | (InProgress, Completed)
        );
        if !travel {
            if !self.online {
                return Err(Error::Offline);
            }
            if !matches!(
                (r.phase, next),
                (Requested, Searching)
                    | (Searching, Offered)
                    | (Offered, Accepted | Declined)
                    | (Accepted, ReservationPending)
                    | (ReservationPending, Confirmed)
                    | (
                        Requested | Searching | Offered | Accepted | ReservationPending,
                        Cancelled
                    )
                    | (Completed | SettlementPending, Disputed)
            ) {
                return Err(Error::Invalid);
            }
        }
        if matches!(next, Offered | ReservationPending | Confirmed)
            && self.latest(r.terms.driver).is_none()
        {
            return Err(Error::Unavailable);
        }
        // A late dispute can reacquire holds after a completed ride released them.
        if next.holds(r.needs_sync) == Holds::Both
            && (r.holds() != Holds::Both || next == Confirmed)
            && self.rides.values().any(|other| {
                other.terms.request != id
                    && other.holds() == Holds::Both
                    && (other.terms.driver == r.terms.driver
                        || other.terms.passenger == r.terms.passenger)
            })
        {
            return Err(Error::Busy);
        }
        let r = self.rides.get_mut(&id).unwrap();
        r.needs_sync |= !self.online;
        r.phase = next;
        r.revision += 1;
        Ok(())
    }

    /// Synthetic acknowledgement. Offline progress retains both locks until sync.
    pub fn reconcile(&mut self, id: u64, expected: u64) -> Result<(), Error> {
        if !self.online {
            return Err(Error::Offline);
        }
        let r = self.rides.get_mut(&id).ok_or(Error::Unknown)?;
        if expected != r.revision {
            return Err(Error::Stale);
        }
        if r.needs_sync {
            r.needs_sync = false;
            r.revision += 1;
        }
        Ok(())
    }

    /// Synthetic meter input only. A real adapter must require validated evidence.
    pub fn execute(&mut self, payment: SettlementRequest) -> Result<SettlementOutcome, Error> {
        if !self.online {
            return Err(Error::Offline);
        }
        let r = self.rides.get_mut(&payment.request).ok_or(Error::Unknown)?;
        if r.phase == Disputed || r.needs_sync {
            return Err(Error::Invalid);
        }
        if let Some(result) = r.settlement {
            let (SettlementOutcome::Pending(p) | SettlementOutcome::SimulatedAccepted(p)) = result;
            return if p.payment == payment {
                Ok(result)
            } else {
                Err(Error::Conflict)
            };
        }
        if r.phase != Completed {
            return Err(Error::Invalid);
        }
        let sheet = r.terms.quote.sheet;
        let allocation = sheet
            .quote(payment.measured)
            .map_err(|_| Error::Invalid)?
            .fare;
        let result = SettlementOutcome::Pending(PaymentReceipt {
            payment,
            allocation,
            unit: sheet.payment,
        });
        r.phase = SettlementPending;
        r.settlement = Some(result);
        r.revision += 1;
        Ok(result)
    }
    pub fn accept_payment(&mut self, id: u64) -> Result<SettlementOutcome, Error> {
        if !self.online {
            return Err(Error::Offline);
        }
        let r = self.rides.get_mut(&id).ok_or(Error::Unknown)?;
        match (r.phase, r.settlement) {
            (SettlementPending, Some(SettlementOutcome::Pending(p))) => {
                let result = SettlementOutcome::SimulatedAccepted(p);
                r.settlement = Some(result);
                r.phase = Settled;
                r.revision += 1;
                Ok(result)
            }
            (Settled, Some(result)) => Ok(result),
            _ => Err(Error::Invalid),
        }
    }
}
