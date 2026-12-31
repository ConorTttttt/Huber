use crate::{
    DriverSession, LocationObservation, PresenceError, PresenceRules, PresenceUpdate, ServerTime,
    SessionId, ShiftEpoch, ShiftStatus,
};
use huber_core::fare::MarketplaceId;
use std::collections::HashMap;

/// Who is calling, as proven by the authenticated connection. Never build this from
/// message fields. It has no `Deserialize` for that reason.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Caller {
    pub market: MarketplaceId,
    pub driver: u64,
    /// SHA-256 of the client certificate, as in SEC-01.
    pub device: [u8; 32],
}

/// The Market's current answer about a driver. Ask again each time. Presence never
/// stores it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DriverEligibility {
    Eligible,
    /// Holds a booking. May open a shift, for example after a phone restart, but is not
    /// offered to passengers.
    Engaged,
    NotEnrolled,
    Suspended,
}

/// What to do if a different device already holds the shift.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OnConflict {
    Refuse,
    /// The driver chose to move the shift to this device.
    Replace,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Started {
    pub epoch: ShiftEpoch,
    /// The shift this one replaced, which can no longer publish.
    pub fenced: Option<ShiftEpoch>,
}

/// All open shifts of one marketplace, in memory only.
pub struct PresenceRegistry {
    rules: PresenceRules,
    market: MarketplaceId,
    /// One counter for all drivers. A driver's epochs still only increase, and nothing
    /// has to be remembered about closed shifts.
    last_epoch: u64,
    last_order: u64,
    clock_ms: u64,
    sessions: HashMap<u64, DriverSession>,
}

impl PresenceRegistry {
    /// `epoch_floor` is the highest epoch any earlier process could have issued.
    pub fn new(
        market: MarketplaceId,
        rules: PresenceRules,
        epoch_floor: u64,
    ) -> Result<Self, PresenceError> {
        Ok(Self {
            rules: rules.check()?,
            market,
            last_epoch: epoch_floor,
            last_order: 0,
            clock_ms: 0,
            sessions: HashMap::new(),
        })
    }

    /// Open a shift. A repeat by the same device, such as after an app restart, starts
    /// again with a new epoch.
    pub fn start(
        &mut self,
        caller: &Caller,
        eligibility: DriverEligibility,
        id: SessionId,
        conflict: OnConflict,
        now: ServerTime,
    ) -> Result<Started, PresenceError> {
        self.enter(caller, now)?;
        match eligibility {
            DriverEligibility::Eligible | DriverEligibility::Engaged => {}
            DriverEligibility::NotEnrolled | DriverEligibility::Suspended => {
                return Err(PresenceError::NotEligible);
            }
        }
        let now_ms = now.monotonic_ms;
        let open = self
            .sessions
            .get(&caller.driver)
            .filter(|s| s.open(&self.rules, now_ms));
        if open.is_some_and(|s| s.device != caller.device) && conflict == OnConflict::Refuse {
            return Err(PresenceError::ActiveElsewhere);
        }
        let fenced = open.map(DriverSession::epoch);
        if !self.sessions.contains_key(&caller.driver)
            && self.sessions.len() >= self.rules.max_sessions
        {
            self.prune(now_ms);
            if self.sessions.len() >= self.rules.max_sessions {
                return Err(PresenceError::AtCapacity);
            }
        }
        self.last_epoch = self
            .last_epoch
            .checked_add(1)
            .ok_or(PresenceError::AtCapacity)?;
        let epoch = ShiftEpoch(self.last_epoch);
        self.sessions.insert(
            caller.driver,
            DriverSession::new(caller.driver, caller.device, id, epoch, now),
        );
        Ok(Started { epoch, fenced })
    }

    /// Apply one observation. On an error the driver's position is unchanged or, for a
    /// mock or approximate fix, withdrawn.
    pub fn observe(
        &mut self,
        caller: &Caller,
        seen: &LocationObservation,
        now: ServerTime,
    ) -> Result<PresenceUpdate, PresenceError> {
        self.enter(caller, now)?;
        let session = Self::find(&mut self.sessions, &self.rules, caller.driver, now)?;
        session.admit(&caller.device, seen.session, seen.epoch)?;
        let order = self.last_order + 1;
        let update = session.observe(seen, &self.rules, now, order)?;
        self.last_order = order;
        Ok(update)
    }

    /// End a shift and erase its position. A replaced device cannot end the new shift.
    pub fn stop(
        &mut self,
        caller: &Caller,
        id: SessionId,
        epoch: u64,
        now: ServerTime,
    ) -> Result<(), PresenceError> {
        self.enter(caller, now)?;
        Self::find(&mut self.sessions, &self.rules, caller.driver, now)?.admit(
            &caller.device,
            id,
            epoch,
        )?;
        self.sessions.remove(&caller.driver);
        Ok(())
    }

    /// End a shift by order of the Market, such as on suspension. Returns whether one
    /// was stored. A booking is unaffected.
    pub fn revoke(&mut self, driver: u64) -> bool {
        self.sessions.remove(&driver).is_some()
    }

    /// Erase expired positions and idle shifts. Reads never depend on this having run,
    /// but memory does, so call it at least once per `ttl_ms`. Returns shifts closed.
    pub fn prune(&mut self, now_ms: u64) -> usize {
        let before = self.sessions.len();
        let rules = self.rules;
        self.sessions.retain(|_, session| {
            session.erase_expired(now_ms);
            session.open(&rules, now_ms)
        });
        before - self.sessions.len()
    }

    pub fn status(&self, driver: u64, now_ms: u64) -> ShiftStatus {
        match self.sessions.get(&driver) {
            Some(s) if s.open(&self.rules, now_ms) => match s.current(now_ms) {
                Some(_) => ShiftStatus::Present,
                None => ShiftStatus::NoPosition,
            },
            _ => ShiftStatus::OffShift,
        }
    }

    /// Unexpired positions of drivers the Market calls eligible right now. Exact, so for
    /// use inside the Market only.
    pub fn available<'a>(
        &'a self,
        now_ms: u64,
        eligibility: &'a dyn Fn(u64) -> DriverEligibility,
    ) -> impl Iterator<Item = &'a PresenceUpdate> {
        self.sessions
            .values()
            .filter_map(move |s| s.current(now_ms))
            .filter(|u| eligibility(u.driver) == DriverEligibility::Eligible)
    }

    /// The highest epoch issued. Keep it durably and pass it to [`Self::new`] on restart.
    pub fn last_epoch(&self) -> u64 {
        self.last_epoch
    }

    /// Stored shifts, including any not yet pruned.
    pub fn len(&self) -> usize {
        self.sessions.len()
    }

    pub fn is_empty(&self) -> bool {
        self.sessions.is_empty()
    }

    fn enter(&mut self, caller: &Caller, now: ServerTime) -> Result<(), PresenceError> {
        if caller.market != self.market {
            return Err(PresenceError::WrongMarket);
        }
        if now.monotonic_ms < self.clock_ms {
            return Err(PresenceError::ServerClock);
        }
        self.clock_ms = now.monotonic_ms;
        Ok(())
    }

    fn find<'a>(
        sessions: &'a mut HashMap<u64, DriverSession>,
        rules: &PresenceRules,
        driver: u64,
        now: ServerTime,
    ) -> Result<&'a mut DriverSession, PresenceError> {
        sessions
            .get_mut(&driver)
            .filter(|s| s.open(rules, now.monotonic_ms))
            .ok_or(PresenceError::NoActiveShift)
    }
}
