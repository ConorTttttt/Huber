//! GEO-03 driver observations and shift sessions. Pure logic: no network, clock, storage,
//! randomness or logging. Nothing uses this crate yet.
//!
//! Presence answers "who seems to be nearby and willing". It never answers "who is
//! booked". Nothing here can create, confirm or release a hold.
//!
//! The caller must authenticate the driver first and pass the result as a [`Caller`].
//! An observation carries no driver identity of its own.
mod observation;
mod registry;
mod session;
mod supply;

pub use observation::{
    LocationObservation, LocationQuality, MAX_OBSERVATION_BYTES, Position, RawObservation,
    SCHEMA_VERSION, SessionId,
};
pub use registry::{Caller, DriverEligibility, OnConflict, PresenceRegistry, Started};
pub use session::{DriverSession, PresenceUpdate, ShiftEpoch, ShiftStatus};
pub use supply::{CoarseSupplySummary, EtaBucket, SupplyBoard, SupplyRules, SupplyTier};

/// Every failure. The variants hold no data, so an error cannot carry a position.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PresenceError {
    /// Not a version 1 observation. The parser's message is dropped, as it can quote input.
    Malformed,
    UnsupportedVersion,
    InvalidCoordinates,
    InvalidAccuracy,
    InvalidMotion,
    InvalidRules,
    WrongMarket,
    /// The Market says this driver may not start a shift.
    NotEligible,
    /// Another device holds the shift and the caller did not ask to replace it.
    ActiveElsewhere,
    AtCapacity,
    /// No open shift: never started, stopped, revoked or idle for too long.
    NoActiveShift,
    /// A newer shift replaced this one. The device must stop publishing.
    StaleEpoch,
    /// The epoch, session or device does not belong to the open shift.
    WrongSession,
    /// The sequence was already used, whether duplicated or late.
    Replayed,
    /// The server passed a time before one it already used.
    ServerClock,
    /// The fix is older than allowed on receipt.
    Stale,
    /// The device clock is ahead, or drifted from the server during the shift.
    DeviceClock,
    /// The fix is not newer than the previous one, for example a cached position.
    NotNewer,
    MockLocation,
    ApproximateLocation,
    PoorAccuracy,
    ImplausibleMovement,
}

/// Server time, always supplied by the caller.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ServerTime {
    /// Never goes back, such as time since process start. Decides every expiry.
    pub monotonic_ms: u64,
    /// Unix time. Only compared with the time a device claims.
    pub utc_ms: u64,
}

/// Limits for one marketplace. The maintainer has not approved real values.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PresenceRules {
    /// Life of a position on the server's clock, exclusive. Time the fix already spent in
    /// transit is taken off, so a late fix does not live longer, as in GEO-01.
    pub ttl_ms: u64,
    /// A fix this old on receipt is refused. Also the most drift allowed between device
    /// and server. At most `ttl_ms`.
    pub max_age_ms: u64,
    /// Furthest a device clock may be ahead.
    pub max_ahead_ms: u64,
    /// Worst accepted accuracy radius, inclusive.
    pub max_accuracy_m: u32,
    pub max_speed_m_s: u32,
    /// A shift ends after this long without an authenticated, in-order observation.
    pub idle_ms: u64,
    pub max_sessions: usize,
}

impl PresenceRules {
    /// R05B's proposals (sections 6.1, 11.1). `max_sessions` is a guess. For tests and
    /// demonstrations, not production policy.
    pub fn provisional() -> Self {
        Self {
            ttl_ms: 30_000,
            max_age_ms: 30_000,
            max_ahead_ms: 60_000,
            max_accuracy_m: 40,
            max_speed_m_s: 45,
            idle_ms: 600_000,
            max_sessions: 10_000,
        }
    }

    fn check(self) -> Result<Self, PresenceError> {
        let valid = self.ttl_ms > 0
            && (1..=self.ttl_ms).contains(&self.max_age_ms)
            && self.max_accuracy_m > 0
            && self.max_speed_m_s > 0
            && self.idle_ms >= self.ttl_ms
            && self.max_sessions > 0;
        valid.then_some(self).ok_or(PresenceError::InvalidRules)
    }
}
