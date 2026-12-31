#![allow(dead_code)] // Each test file uses a part.
use huber_rt::{synthetic::*, *};

pub const START: Now = Now {
    monotonic_ms: 1_000,
    unix_ms: 1_800_000_000_000,
};
pub const DRIVER: ParticipantKey = ParticipantKey([0xd1; 32]);
pub const PASSENGER: ParticipantKey = ParticipantKey([0xa2; 32]);
pub const STRANGER: ParticipantKey = ParticipantKey([0x5e; 32]);
pub const REVISION: u64 = 5;
pub use TrackingRole::{Publisher, Subscriber};

pub fn ride(request: u64) -> RideId {
    RideId {
        market: 1,
        authority_epoch: 7,
        request,
    }
}
pub fn session(request: u64, epoch: u32) -> TrackingSession {
    TrackingSession::new(
        ride(request),
        REVISION,
        TrackingEpoch(epoch),
        DRIVER,
        PASSENGER,
    )
    .unwrap()
}
pub fn frame(epoch: u32, sequence: u64) -> Frame {
    Frame {
        epoch: TrackingEpoch(epoch),
        sequence,
        sealed: [sequence as u8; SEALED_LEN],
    }
}

pub struct World {
    pub clock: ManualClock,
    pub issuer: StubVerifier,
    pub transport: SyntheticTransport,
    pub control: SyntheticControl,
    pub limits: TrackingLimits,
}

impl World {
    pub fn new() -> Self {
        Self::with(TrackingLimits::provisional())
    }
    pub fn with(limits: TrackingLimits) -> Self {
        let (clock, issuer) = (ManualClock::at(START), StubVerifier::default());
        let (transport, control) =
            SyntheticTransport::new(limits, issuer.clone(), clock.clone()).unwrap();
        Self {
            clock,
            issuer,
            transport,
            control,
            limits,
        }
    }
    /// The longest grant allowed, issued now.
    pub fn terms(&self, session: TrackingSession, role: TrackingRole) -> TrackingGrant {
        let now = self.clock.now().unix_ms;
        TrackingGrant {
            session,
            role,
            issued_at_ms: now,
            expires_at_ms: now + self.limits.max_grant_ms,
        }
    }
    pub fn grant(&self, session: TrackingSession, role: TrackingRole) -> PresentedGrant {
        self.issuer.issue(self.terms(session, role))
    }
    pub fn publisher(&self, s: TrackingSession) -> Result<SyntheticPublisher, TransportError> {
        self.publisher_with(&self.grant(s, Publisher))
    }
    pub fn subscriber(&self, s: TrackingSession) -> Result<SyntheticSubscriber, TransportError> {
        self.subscriber_with(&self.grant(s, Subscriber))
    }
    /// Opens for the ride and party that the grant names.
    pub fn publisher_with(&self, g: &PresentedGrant) -> Result<SyntheticPublisher, TransportError> {
        let s = g.grant.session;
        let caller = Caller::authenticated(s.party(Publisher));
        self.transport.open_publisher(&caller, s.ride(), g)
    }
    pub fn subscriber_with(
        &self,
        g: &PresentedGrant,
    ) -> Result<SyntheticSubscriber, TransportError> {
        let s = g.grant.session;
        let caller = Caller::authenticated(s.party(Subscriber));
        self.transport.open_subscriber(&caller, s.ride(), g)
    }
}

pub fn sequence(reading: Reading) -> Option<u64> {
    reading.latest.map(|r| r.frame.sequence)
}
