use crate::{Now, TrackingLimits, TransportError, ensure};
use std::fmt;

/// One ride, named as in the ride agreement. `Debug` hides it, since it links two people.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct RideId {
    pub market: u64,
    /// The booking authority's epoch, unrelated to [`TrackingEpoch`].
    pub authority_epoch: u64,
    pub request: u64,
}

impl fmt::Debug for RideId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RideId([redacted])")
    }
}

/// A participant's public agent key.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct ParticipantKey(pub [u8; 32]);

impl fmt::Debug for ParticipantKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("ParticipantKey([redacted])")
    }
}

/// The participant at the other end of a connection, as proven by that connection. Never
/// build one from a grant: a copied grant would then work for whoever holds it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Caller(ParticipantKey);

impl Caller {
    /// The adapter must already have checked that the caller holds this key.
    pub fn authenticated(key: ParticipantKey) -> Self {
        Self(key)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TrackingRole {
    /// The driver, who sends positions.
    Publisher,
    /// The passenger, who reads the newest one.
    Subscriber,
}

/// Counts fresh starts of tracking within one ride. The issuer raises it for a new key, a
/// replaced device or a new grant after a revocation, and never reuses a value.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct TrackingEpoch(pub u32);

impl TrackingEpoch {
    /// Revoking through this value ends tracking for the ride for good.
    pub const LAST: Self = Self(u32::MAX);
}

/// Everything both parties must agree on. Two grants belong together only if these match.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrackingSession {
    ride: RideId,
    booking_revision: u64,
    epoch: TrackingEpoch,
    driver: ParticipantKey,
    passenger: ParticipantKey,
}

impl TrackingSession {
    /// `booking_revision` is the committed revision in the ride agreement. It stays the same
    /// while the car approaches, although the Market's own counter moves on.
    pub fn new(
        ride: RideId,
        booking_revision: u64,
        epoch: TrackingEpoch,
        driver: ParticipantKey,
        passenger: ParticipantKey,
    ) -> Result<Self, TransportError> {
        ensure(driver != passenger, TransportError::InvalidSession)?;
        Ok(Self {
            ride,
            booking_revision,
            epoch,
            driver,
            passenger,
        })
    }

    pub fn ride(&self) -> RideId {
        self.ride
    }
    pub fn booking_revision(&self) -> u64 {
        self.booking_revision
    }
    pub fn epoch(&self) -> TrackingEpoch {
        self.epoch
    }
    pub fn party(&self, role: TrackingRole) -> ParticipantKey {
        match role {
            TrackingRole::Publisher => self.driver,
            TrackingRole::Subscriber => self.passenger,
        }
    }
}

/// Permission for one party of one session, for a short time. A plain value: it proves
/// nothing until a [`GrantVerifier`] has accepted it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrackingGrant {
    pub session: TrackingSession,
    pub role: TrackingRole,
    pub issued_at_ms: u64,
    /// Exclusive.
    pub expires_at_ms: u64,
}

impl TrackingGrant {
    /// The rules every adapter applies after verification. Revocation and epochs need the
    /// adapter's own state and come on top.
    pub fn check(
        &self,
        caller: &Caller,
        ride: RideId,
        role: TrackingRole,
        now: Now,
        limits: &TrackingLimits,
    ) -> Result<(), TransportError> {
        use TransportError::*;
        ensure(self.session.ride == ride, WrongRide)?;
        ensure(self.role == role, WrongRole)?;
        ensure(self.session.party(role) == caller.0, WrongParticipant)?;
        let life = self.expires_at_ms.checked_sub(self.issued_at_ms);
        ensure(
            life.is_some_and(|ms| (1..=limits.max_grant_ms).contains(&ms)),
            GrantLifetime,
        )?;
        ensure(now.unix_ms < self.expires_at_ms, GrantExpired)?;
        ensure(
            self.issued_at_ms <= now.unix_ms.saturating_add(limits.max_ahead_ms),
            GrantNotYetValid,
        )
    }
}

/// A grant as received, with whatever proves it. The proof's format belongs to the verifier.
#[derive(Clone, PartialEq, Eq)]
pub struct PresentedGrant {
    pub grant: TrackingGrant,
    pub proof: Vec<u8>,
}

impl fmt::Debug for PresentedGrant {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PresentedGrant")
            .field("grant", &self.grant)
            .finish_non_exhaustive()
    }
}

/// Decides whether the booking authority issued a grant. This crate has no production
/// implementation. The only one is `synthetic::StubVerifier`.
pub trait GrantVerifier: Send + Sync {
    /// Returns the terms to rely on. Callers must ignore the presented ones after this.
    fn verify(&self, presented: &PresentedGrant) -> Result<TrackingGrant, TransportError>;
}
