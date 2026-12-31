use crate::{Caller, EndReason, Frame, PresentedGrant, RideId, TrackingEpoch, TransportError};

/// Carries frames between the two parties of one ride. Implementations hold at most one
/// frame per ride in each place they buffer, and never write one to disk or a log.
///
/// Every call returns at once. A network adapter does its work in the background: it sends
/// from a single slot that `publish` overwrites, and reads continuously into a single slot
/// that `latest` copies.
///
/// To renew, open again with the new grant. The new handle takes over from the old one.
pub trait RealtimeTransport {
    type Publisher: LocationPublisher;
    type Subscriber: LocationSubscriber;

    /// `ride` is the one the caller means to share, so that a mixed-up grant is refused.
    fn open_publisher(
        &self,
        caller: &Caller,
        ride: RideId,
        grant: &PresentedGrant,
    ) -> Result<Self::Publisher, TransportError>;

    fn open_subscriber(
        &self,
        caller: &Caller,
        ride: RideId,
        grant: &PresentedGrant,
    ) -> Result<Self::Subscriber, TransportError>;
}

pub trait LocationPublisher {
    /// Replaces any frame not sent yet. `Ok` does not mean that anyone received it. After an
    /// error send a newer position, never the same one again.
    fn publish(&mut self, frame: Frame) -> Result<(), TransportError>;
    /// Stops sharing and erases the held frame.
    fn close(self);
}

pub trait LocationSubscriber {
    /// The newest frame, if any. Repeated calls may return the same one.
    fn latest(&mut self) -> Reading;
    fn close(self);
}

/// The booking side's control. Never hand it to a participant.
pub trait SessionControl {
    /// Ends every session of this ride up to and including `through`, erases its frame, and
    /// refuses its grants from now on. Cannot fail. Safe to repeat.
    fn revoke(&self, ride: RideId, through: TrackingEpoch);
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Link {
    /// Opened, but the far end has not accepted the grant yet.
    Connecting,
    Connected,
    /// May come back without a new grant.
    Disconnected,
    Ended(EndReason),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Received {
    pub frame: Frame,
    /// Time since the transport took the frame in, as far as this end can tell. The position
    /// itself is at least this old.
    pub held_ms: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reading {
    pub link: Link,
    pub latest: Option<Received>,
}
