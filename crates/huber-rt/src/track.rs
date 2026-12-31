use crate::{
    EndReason, Frame, FrameSealer, Link, Now, Reading, Sample, TrackingLimits, TrackingSession,
    TransportError, ensure,
};

/// The driver's end. Numbers and seals samples for one epoch.
///
/// Keep one sender for the whole epoch, across reconnects and renewals. If its state is
/// lost, the epoch is over: a new sender would repeat sequence numbers.
pub struct TrackSender<S> {
    session: TrackingSession,
    sealer: S,
    last: u64,
}

impl<S: FrameSealer> TrackSender<S> {
    pub fn new(session: TrackingSession, sealer: S) -> Self {
        Self {
            session,
            sealer,
            last: 0,
        }
    }

    pub fn frame(&mut self, sample: &Sample) -> Result<Frame, TransportError> {
        let next = self.last.checked_add(1);
        // Used up even if sealing fails.
        self.last = next.ok_or(TransportError::SequenceExhausted)?;
        let sealed = self
            .sealer
            .seal(&self.session, self.last, &sample.encode())?;
        Ok(Frame {
            epoch: self.session.epoch(),
            sequence: self.last,
            sealed,
        })
    }
}

/// What the passenger's map may say.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TrackingState {
    /// Connected or connecting, with no position yet.
    Waiting,
    Fresh,
    /// Show the position with its age. Never move the car by guessing.
    Stale,
    /// The last position became too old and was erased.
    Unavailable,
    /// No connection. The last position may still be shown with its age until it is erased.
    Disconnected,
    /// The session finished and nothing is kept. Only a renewed grant can continue the epoch,
    /// and after a revocation nothing can.
    Terminated(EndReason),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrackingView {
    pub state: TrackingState,
    pub sample: Option<Sample>,
    pub age_ms: Option<u64>,
}

struct Shown {
    sample: Sample,
    age_at_receipt_ms: u64,
    received_ms: u64,
}

/// The passenger's end. Opens frames, refuses old ones and holds at most one position.
///
/// It repeats the ordering checks of the transport because a relay may be faulty or hostile.
pub struct TrackReceiver<S> {
    session: TrackingSession,
    sealer: S,
    limits: TrackingLimits,
    link: Link,
    last_sequence: u64,
    last_observed_ms: u64,
    shown: Option<Shown>,
}

impl<S: FrameSealer> TrackReceiver<S> {
    pub fn new(
        session: TrackingSession,
        sealer: S,
        limits: TrackingLimits,
    ) -> Result<Self, TransportError> {
        Ok(Self {
            session,
            sealer,
            limits: limits.check()?,
            link: Link::Connecting,
            last_sequence: 0,
            last_observed_ms: 0,
            shown: None,
        })
    }

    /// Takes in one reading. An error means only that its frame was refused: the link state
    /// still counts, and [`TrackReceiver::view`] stays usable.
    pub fn accept(&mut self, reading: &Reading, now: Now) -> Result<(), TransportError> {
        // Superseded and expired handles are followed by a renewed one, so only a revocation
        // is final here.
        if self.link == Link::Ended(EndReason::Revoked) {
            let ended = TransportError::Ended(EndReason::Revoked);
            return ensure(reading.latest.is_none(), ended);
        }
        self.link = reading.link;
        if let Link::Ended(_) = self.link {
            self.shown = None;
            return Ok(());
        }
        let Some(received) = reading.latest else {
            return Ok(());
        };
        let frame = received.frame;
        ensure(
            frame.epoch == self.session.epoch(),
            TransportError::WrongEpoch,
        )?;
        if frame.sequence == self.last_sequence && frame.sequence > 0 {
            return Ok(());
        }
        ensure(
            frame.sequence > self.last_sequence,
            TransportError::OutOfOrder,
        )?;
        let bytes = self
            .sealer
            .open(&self.session, frame.sequence, &frame.sealed)?;
        // Only a frame that opened may use up its sequence. Otherwise a relay could block
        // every later one with a forged high number.
        self.last_sequence = frame.sequence;
        let sample = Sample::decode(&bytes)?;
        let observed = sample.observed_at_ms();
        ensure(
            observed <= now.unix_ms.saturating_add(self.limits.max_ahead_ms),
            TransportError::ClockAhead,
        )?;
        ensure(observed > self.last_observed_ms, TransportError::OutOfOrder)?;
        self.last_observed_ms = observed;
        self.shown = Some(Shown {
            sample,
            // Time in transit counts. A sender's fast clock cannot make a position younger
            // than the time the transport held it.
            age_at_receipt_ms: now.unix_ms.saturating_sub(observed).max(received.held_ms),
            received_ms: now.monotonic_ms,
        });
        Ok(())
    }

    /// Call it on a timer too. It erases a position that became too old.
    pub fn view(&mut self, now: Now) -> TrackingView {
        let age = |s: &Shown| {
            now.monotonic_ms
                .saturating_sub(s.received_ms)
                .saturating_add(s.age_at_receipt_ms)
        };
        if self
            .shown
            .as_ref()
            .is_some_and(|s| age(s) >= self.limits.hide_ms)
        {
            self.shown = None;
        }
        let age_ms = self.shown.as_ref().map(age);
        let state = match (self.link, age_ms) {
            (Link::Ended(reason), _) => TrackingState::Terminated(reason),
            (Link::Disconnected, _) => TrackingState::Disconnected,
            (_, Some(ms)) if ms < self.limits.stale_ms => TrackingState::Fresh,
            (_, Some(_)) => TrackingState::Stale,
            (_, None) if self.last_sequence == 0 => TrackingState::Waiting,
            (_, None) => TrackingState::Unavailable,
        };
        TrackingView {
            state,
            sample: self.shown.as_ref().map(|s| s.sample),
            age_ms,
        }
    }
}
