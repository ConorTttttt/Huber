//! RT-01 live position for one confirmed ride, independent of the transport that carries it.
//! Pure logic: no network, system clock, storage, randomness or logging. Nothing uses this
//! crate yet.
//!
//! Three layers, so that a transport never needs to read a position:
//!
//! 1. [`TrackSender`] and [`TrackReceiver`] run on the two phones. They turn a [`Sample`]
//!    into a [`Frame`] and back through a [`FrameSealer`], and decide what may be shown.
//! 2. [`RealtimeTransport`] carries opaque frames and keeps only the newest one.
//! 3. [`GrantVerifier`] decides whether a [`TrackingGrant`] is genuine.
//!
//! **There is no encryption and no signature check here.** The only implementations of the
//! sealer and the verifier are test stand-ins behind the `synthetic` feature.
//!
//! Nothing here can create, confirm, complete or release a booking. A lost position is
//! normal. A ride continues without this channel.
#![forbid(unsafe_code)]
#![deny(clippy::print_stdout, clippy::print_stderr, clippy::dbg_macro)]

pub mod bench;
mod grant;
mod port;
mod sample;
#[cfg(feature = "synthetic")]
pub mod synthetic;
mod track;

pub use grant::*;
pub use port::*;
pub use sample::*;
pub use track::*;

/// Every failure. No variant holds data, so an error cannot carry a position or a ride.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TransportError {
    InvalidLimits,
    /// Not a session between two different parties.
    InvalidSession,
    /// The verifier does not recognise this grant.
    GrantRefused,
    /// The connected participant is not the one the grant names.
    WrongParticipant,
    WrongRide,
    WrongRole,
    GrantExpired,
    /// Issued further ahead of this clock than allowed.
    GrantNotYetValid,
    /// Valid for longer than allowed, or for no time at all.
    GrantLifetime,
    /// Issued before revocations were lost, so it can no longer be trusted. Ask for a new one.
    GrantTooOld,
    /// This epoch was revoked for this ride.
    Revoked,
    /// A newer epoch is in use for this ride.
    StaleEpoch,
    /// Same epoch, but another revision or other parties.
    SessionMismatch,
    AtCapacity,
    /// Sequence or observation time already used, whether duplicated or late.
    OutOfOrder,
    /// The frame belongs to another epoch.
    WrongEpoch,
    /// The frame does not open for this session.
    SealBroken,
    MalformedSample,
    InvalidCoordinates,
    /// The sender's clock is ahead by more than allowed.
    ClockAhead,
    /// All sequence numbers are used up. Needs a new epoch.
    SequenceExhausted,
    /// No connection now. It may come back.
    Disconnected,
    /// This handle is finished. It never comes back.
    Ended(EndReason),
}

impl std::fmt::Display for TransportError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for TransportError {}

/// Why a session finished. It says nothing about the ride, such as completed or disputed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum EndReason {
    Expired,
    Revoked,
    /// A newer epoch, or a newer connection of the same party, took over.
    Superseded,
}

/// Both clocks at one moment.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Now {
    /// Never goes back, such as time since process start. Measures every age.
    pub monotonic_ms: u64,
    /// Unix time. Only compared with times another machine claims, such as a grant's expiry.
    pub unix_ms: u64,
}

pub trait Clock: Send + Sync {
    fn now(&self) -> Now;
}

/// The maintainer has not approved real values.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrackingLimits {
    /// A position this old is shown as stale.
    pub stale_ms: u64,
    /// A position this old is erased.
    pub hide_ms: u64,
    pub max_grant_ms: u64,
    /// Furthest another machine's clock may be ahead of this one.
    pub max_ahead_ms: u64,
    /// Rides one transport holds, including revoked ones it must still remember.
    pub max_rides: usize,
}

impl TrackingLimits {
    /// Stale and hidden times are proposed in the RT-01 specification and the grant life in
    /// R05B section 8.1. The other two are guesses. Not production policy.
    pub fn provisional() -> Self {
        Self {
            stale_ms: 10_000,
            hide_ms: 30_000,
            max_grant_ms: 300_000,
            max_ahead_ms: 5_000,
            max_rides: 10_000,
        }
    }

    pub fn check(self) -> Result<Self, TransportError> {
        let valid = self.stale_ms > 0
            && self.stale_ms < self.hide_ms
            && self.max_grant_ms > 0
            && self.max_rides > 0;
        valid.then_some(self).ok_or(TransportError::InvalidLimits)
    }
}

pub(crate) fn ensure(ok: bool, error: TransportError) -> Result<(), TransportError> {
    ok.then_some(()).ok_or(error)
}
