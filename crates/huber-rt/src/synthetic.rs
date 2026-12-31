//! Test stand-ins. **None of this protects anything.** The verifier checks no signature, the
//! sealer leaves positions readable, and the transport is one process's memory, so it says
//! nothing about networks or about who holds an identity key.
use crate::*;
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex, MutexGuard},
};

/// Both clocks move only when told to.
#[derive(Clone)]
pub struct ManualClock(Arc<Mutex<Now>>);

impl ManualClock {
    pub fn at(now: Now) -> Self {
        Self(Arc::new(Mutex::new(now)))
    }

    pub fn advance(&self, ms: u64) {
        let mut now = self.0.lock().expect("clock lock");
        now.monotonic_ms += ms;
        now.unix_ms += ms;
    }

    /// Steps the wall clock alone, as a time correction does.
    pub fn set_unix(&self, unix_ms: u64) {
        self.0.lock().expect("clock lock").unix_ms = unix_ms;
    }
}

impl Clock for ManualClock {
    fn now(&self) -> Now {
        *self.0.lock().expect("clock lock")
    }
}

/// Accepts the last [`STUB_GRANTS`] grants it issued, by looking them up. Not a signature
/// scheme. A real verifier checks a signature and remembers no grant.
#[derive(Clone, Default)]
pub struct StubVerifier(Arc<Mutex<VecDeque<TrackingGrant>>>);

/// The stub forgets, and so refuses, any grant older than this many.
pub const STUB_GRANTS: usize = 64;

/// Not a signature, and shaped so that no signature check could accept it.
pub const STUB_PROOF: &[u8] = b"SYNTHETIC-NO-SIGNATURE";

impl StubVerifier {
    pub fn issue(&self, grant: TrackingGrant) -> PresentedGrant {
        let mut issued = self.0.lock().expect("stub lock");
        if issued.len() == STUB_GRANTS {
            issued.pop_front();
        }
        issued.push_back(grant);
        PresentedGrant {
            grant,
            proof: STUB_PROOF.to_vec(),
        }
    }
}

impl GrantVerifier for StubVerifier {
    fn verify(&self, presented: &PresentedGrant) -> Result<TrackingGrant, TransportError> {
        let issued = self.0.lock().expect("stub lock");
        issued
            .iter()
            .find(|g| presented.proof == STUB_PROOF && **g == presented.grant)
            .copied()
            .ok_or(TransportError::GrantRefused)
    }
}

/// Stands where the nonce will be, so that a real encrypted frame never opens here.
pub const PLAINTEXT_MARKER: &[u8; 24] = b"SYNTHETIC-NOT-ENCRYPTED!";

/// **Leaves the position readable.** The last 16 bytes repeat the ride's request number and
/// the sequence to catch mix-ups in tests. Anyone can forge them.
#[derive(Clone, Copy, Default)]
pub struct PlaintextSealer;

fn label(session: &TrackingSession, sequence: u64) -> [u8; 16] {
    let label = u128::from(session.ride().request) << 64 | u128::from(sequence);
    label.to_be_bytes()
}

impl FrameSealer for PlaintextSealer {
    fn seal(
        &mut self,
        session: &TrackingSession,
        sequence: u64,
        sample: &[u8; SAMPLE_LEN],
    ) -> Result<[u8; SEALED_LEN], TransportError> {
        let mut out = [0; SEALED_LEN];
        out[..24].copy_from_slice(PLAINTEXT_MARKER);
        out[24..24 + SAMPLE_LEN].copy_from_slice(sample);
        out[24 + SAMPLE_LEN..].copy_from_slice(&label(session, sequence));
        Ok(out)
    }

    fn open(
        &self,
        session: &TrackingSession,
        sequence: u64,
        sealed: &[u8; SEALED_LEN],
    ) -> Result<[u8; SAMPLE_LEN], TransportError> {
        let (marker, rest) = sealed.split_at(24);
        let (sample, end) = rest.split_at(SAMPLE_LEN);
        let ours = marker == PLAINTEXT_MARKER && end == label(session, sequence);
        ensure(ours, TransportError::SealBroken)?;
        sample.try_into().map_err(|_| TransportError::SealBroken)
    }
}

struct Slot {
    frame: Frame,
    taken_ms: u64,
}

#[derive(Default)]
struct Channel {
    session: Option<TrackingSession>,
    revoked_through: Option<TrackingEpoch>,
    last_sequence: u64,
    latest: Option<Slot>,
    /// The newest handle of each role. Older ones no longer count.
    publisher: Option<u64>,
    subscriber: Option<u64>,
    /// Monotonic. By then every grant seen or revoked so far has expired.
    forget_ms: u64,
}

impl Channel {
    fn holder(&mut self, role: TrackingRole) -> &mut Option<u64> {
        match role {
            TrackingRole::Publisher => &mut self.publisher,
            TrackingRole::Subscriber => &mut self.subscriber,
        }
    }
}

struct State {
    channels: HashMap<RideId, Channel>,
    /// Grants issued up to this Unix time are refused, because a revocation of them may have
    /// been lost.
    distrust_through_ms: Option<u64>,
    next_handle: u64,
    up: bool,
    last: Now,
}

struct Shared {
    limits: TrackingLimits,
    verifier: Box<dyn GrantVerifier>,
    clock: Box<dyn Clock>,
    state: Mutex<State>,
}

impl Shared {
    /// Every operation starts here, so an aged position never outlives the next call.
    fn enter(&self) -> (MutexGuard<'_, State>, Now) {
        let mut state = self.state.lock().expect("transport lock");
        // Read under the lock, so that time never runs backwards between two calls.
        let mut now = self.clock.now();
        // The one clock for every grant decision. It passes at least as fast as real time and
        // never goes back, so setting the wall clock back revives nothing.
        let passed = now.monotonic_ms.saturating_sub(state.last.monotonic_ms);
        now.unix_ms = now.unix_ms.max(state.last.unix_ms + passed);
        state.last = now;
        let hide_ms = self.limits.hide_ms;
        state.channels.retain(|_, c| {
            let old = |s: &mut Slot| now.monotonic_ms.saturating_sub(s.taken_ms) >= hide_ms;
            c.latest.take_if(old);
            now.monotonic_ms < c.forget_ms
        });
        (state, now)
    }

    /// Longest that a grant issued by now can stay valid, on this machine's clock.
    fn grant_horizon_ms(&self) -> u64 {
        self.limits.max_grant_ms + self.limits.max_ahead_ms
    }

    fn distrust_older_grants(&self, state: &mut State, now: Now) {
        let through = now.unix_ms.saturating_add(self.limits.max_ahead_ms);
        state.distrust_through_ms = state.distrust_through_ms.max(Some(through));
    }
}

/// One frame per ride in this process's memory, behaving like a relay with two clients.
#[derive(Clone)]
pub struct SyntheticTransport(Arc<Shared>);

/// Revocation and fault injection for one [`SyntheticTransport`].
#[derive(Clone)]
pub struct SyntheticControl(Arc<Shared>);

/// What the transport holds. Counts only.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Held {
    pub rides: usize,
    pub frames: usize,
}

impl SyntheticTransport {
    pub fn new(
        limits: TrackingLimits,
        verifier: impl GrantVerifier + 'static,
        clock: impl Clock + 'static,
    ) -> Result<(Self, SyntheticControl), TransportError> {
        let last = clock.now();
        let shared = Arc::new(Shared {
            limits: limits.check()?,
            verifier: Box::new(verifier),
            clock: Box::new(clock),
            state: Mutex::new(State {
                channels: HashMap::new(),
                distrust_through_ms: None,
                next_handle: 0,
                up: true,
                last,
            }),
        });
        Ok((Self(shared.clone()), SyntheticControl(shared)))
    }

    fn open(
        &self,
        caller: &Caller,
        ride: RideId,
        presented: &PresentedGrant,
        role: TrackingRole,
    ) -> Result<Handle, TransportError> {
        use TransportError::*;
        let (mut state, now) = self.0.enter();
        let limits = &self.0.limits;
        ensure(state.up, Disconnected)?;
        let grant = self.0.verifier.verify(presented)?;
        grant.check(caller, ride, role, now, limits)?;
        ensure(
            state
                .distrust_through_ms
                .is_none_or(|t| grant.issued_at_ms > t),
            GrantTooOld,
        )?;
        let known = state.channels.contains_key(&ride);
        ensure(known || state.channels.len() < limits.max_rides, AtCapacity)?;

        state.next_handle += 1;
        let id = state.next_handle;
        let channel = state.channels.entry(ride).or_default();
        let (new, epoch) = (grant.session, grant.session.epoch());
        ensure(channel.revoked_through < Some(epoch), Revoked)?;
        if channel.session != Some(new) {
            if let Some(old) = channel.session {
                ensure(epoch >= old.epoch(), StaleEpoch)?;
                let next = epoch > old.epoch() && new.booking_revision() >= old.booking_revision();
                ensure(next, SessionMismatch)?;
            }
            *channel = Channel {
                session: Some(new),
                revoked_through: channel.revoked_through,
                ..Channel::default()
            };
        }
        channel.forget_ms = now.monotonic_ms + self.0.grant_horizon_ms();
        *channel.holder(role) = Some(id);
        Ok(Handle {
            shared: self.0.clone(),
            ride,
            epoch,
            role,
            id,
            expires_at_ms: grant.expires_at_ms,
        })
    }
}

impl RealtimeTransport for SyntheticTransport {
    type Publisher = SyntheticPublisher;
    type Subscriber = SyntheticSubscriber;

    fn open_publisher(
        &self,
        caller: &Caller,
        ride: RideId,
        grant: &PresentedGrant,
    ) -> Result<SyntheticPublisher, TransportError> {
        self.open(caller, ride, grant, TrackingRole::Publisher)
            .map(SyntheticPublisher)
    }

    fn open_subscriber(
        &self,
        caller: &Caller,
        ride: RideId,
        grant: &PresentedGrant,
    ) -> Result<SyntheticSubscriber, TransportError> {
        self.open(caller, ride, grant, TrackingRole::Subscriber)
            .map(SyntheticSubscriber)
    }
}

impl SessionControl for SyntheticControl {
    fn revoke(&self, ride: RideId, through: TrackingEpoch) {
        let (mut state, now) = self.0.enter();
        if !state.channels.contains_key(&ride) && state.channels.len() >= self.0.limits.max_rides {
            // No room to remember this ride, so stop trusting every grant issued so far.
            self.0.distrust_older_grants(&mut state, now);
            return;
        }
        let channel = state.channels.entry(ride).or_default();
        channel.revoked_through = channel.revoked_through.max(Some(through));
        channel.forget_ms = now.monotonic_ms + self.0.grant_horizon_ms();
        if channel.session.is_some_and(|s| s.epoch() <= through) {
            channel.latest = None;
        }
    }
}

impl SyntheticControl {
    /// Cuts or restores every connection. Memory survives. Revocation works meanwhile.
    pub fn set_up(&self, up: bool) {
        self.0.enter().0.up = up;
    }

    /// Loses all memory, revocations included, as a crashed relay does.
    pub fn restart(&self) {
        let (mut state, now) = self.0.enter();
        state.channels.clear();
        self.0.distrust_older_grants(&mut state, now);
    }

    /// Erases what is too old, then counts the rest. A host must call this on a timer, or the
    /// last position of a quiet ride stays in memory until the next call.
    pub fn sweep(&self) -> Held {
        let (state, _) = self.0.enter();
        Held {
            rides: state.channels.len(),
            frames: state
                .channels
                .values()
                .filter(|c| c.latest.is_some())
                .count(),
        }
    }
}

struct Handle {
    shared: Arc<Shared>,
    ride: RideId,
    epoch: TrackingEpoch,
    role: TrackingRole,
    id: u64,
    /// The grant's own expiry, so that this handle and a new one end at the same moment.
    expires_at_ms: u64,
}

impl Handle {
    /// This handle's channel, if the handle still counts.
    fn channel<'a>(
        &self,
        state: &'a mut State,
        now: Now,
    ) -> Result<&'a mut Channel, TransportError> {
        let ended = |reason| Err(TransportError::Ended(reason));
        let up = state.up;
        let channel = state.channels.get_mut(&self.ride);
        if let Some(c) = &channel
            && c.revoked_through >= Some(self.epoch)
        {
            return ended(EndReason::Revoked);
        }
        if now.unix_ms >= self.expires_at_ms {
            return ended(EndReason::Expired);
        }
        // A restart forgot this handle. The client may open again.
        let channel = channel.ok_or(TransportError::Disconnected)?;
        if *channel.holder(self.role) != Some(self.id) {
            return ended(EndReason::Superseded);
        }
        ensure(up, TransportError::Disconnected)?;
        Ok(channel)
    }

    fn close(self) {
        let (mut state, now) = self.shared.enter();
        // Closing works while the relay is unreachable, since this end stops anyway.
        let up = std::mem::replace(&mut state.up, true);
        if let Ok(channel) = self.channel(&mut state, now) {
            *channel.holder(self.role) = None;
            if self.role == TrackingRole::Publisher {
                channel.latest = None;
            }
        }
        state.up = up;
    }
}

pub struct SyntheticPublisher(Handle);
pub struct SyntheticSubscriber(Handle);

impl LocationPublisher for SyntheticPublisher {
    fn publish(&mut self, frame: Frame) -> Result<(), TransportError> {
        let (mut state, now) = self.0.shared.enter();
        let channel = self.0.channel(&mut state, now)?;
        ensure(frame.epoch == self.0.epoch, TransportError::WrongEpoch)?;
        ensure(
            frame.sequence > channel.last_sequence,
            TransportError::OutOfOrder,
        )?;
        channel.last_sequence = frame.sequence;
        channel.latest = Some(Slot {
            frame,
            taken_ms: now.monotonic_ms,
        });
        Ok(())
    }

    fn close(self) {
        self.0.close();
    }
}

impl LocationSubscriber for SyntheticSubscriber {
    fn latest(&mut self) -> Reading {
        let (mut state, now) = self.0.shared.enter();
        let (link, latest) = match self.0.channel(&mut state, now) {
            Ok(channel) => (
                Link::Connected,
                channel.latest.as_ref().map(|slot| Received {
                    frame: slot.frame,
                    held_ms: now.monotonic_ms.saturating_sub(slot.taken_ms),
                }),
            ),
            Err(TransportError::Ended(reason)) => (Link::Ended(reason), None),
            Err(_) => (Link::Disconnected, None),
        };
        Reading { link, latest }
    }

    fn close(self) {
        self.0.close();
    }
}

/// A made-up drive towards Valencia's Estació del Nord, one sample per call. Straight lines,
/// not roads, and not a recording of anyone.
pub struct SyntheticTrack {
    step: i32,
}

impl SyntheticTrack {
    pub fn new() -> Self {
        Self { step: 0 }
    }

    pub fn next(&mut self, observed_at_ms: u64) -> Sample {
        // Back and forth, so that a long run stays in the city.
        let along = (self.step % 400 - 200).abs();
        self.step = (self.step + 1) % 400;
        Sample::new(
            observed_at_ms,
            394_665_000 + along * 1_700,
            -3_774_000 + along * 1_900,
            8,
        )
        .and_then(|s| s.with_motion(Some(830), Some(2_250)))
        .expect("inside the valid range")
    }
}

impl Default for SyntheticTrack {
    fn default() -> Self {
        Self::new()
    }
}
