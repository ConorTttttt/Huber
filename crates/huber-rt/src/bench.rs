//! One measurement for every transport. An adapter supplies a [`Harness`], and [`run`] drives
//! it with the same samples, polling and faults. Results from the synthetic adapter describe
//! this model only. They are not network measurements.
use crate::*;

/// One transport with both parties of one ride, set up for a run.
pub trait Harness {
    type Transport: RealtimeTransport;
    type Sealer: FrameSealer;

    fn transport(&self) -> &Self::Transport;
    fn control(&self) -> &dyn SessionControl;
    fn session(&self) -> TrackingSession;
    /// Both sealers must share a key.
    fn sealer(&self, role: TrackingRole) -> Self::Sealer;
    /// A fresh grant that outlives the run, and the party it is for.
    fn grant(&self, role: TrackingRole) -> (Caller, PresentedGrant);
    fn sample(&mut self) -> Sample;
    /// Both ends of a run share one clock, so an age has no clock error.
    fn now(&self) -> Now;
    /// Lets this much time pass: a manual clock moves, a real harness waits.
    fn advance(&mut self, ms: u64);
    /// Cuts or restores the network under the transport.
    fn set_link(&mut self, up: bool);
}

/// Times are measured from the start of the run.
#[derive(Clone, Copy, Debug)]
pub struct Scenario {
    pub publish_every_ms: u64,
    /// How often the passenger's end reads. Also the resolution of every result.
    pub poll_every_ms: u64,
    pub duration_ms: u64,
    /// The link is down from the first time until the second.
    pub outage_ms: Option<(u64, u64)>,
    /// The passenger's app does not read during this period.
    pub stall_ms: Option<(u64, u64)>,
    pub revoke_at_ms: Option<u64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Report {
    pub published: u64,
    /// Publishing attempts that failed.
    pub refused: u64,
    /// Different samples shown.
    pub shown: u64,
    /// Age of the shown sample over all polls that showed one.
    pub p50_age_ms: Option<u64>,
    pub p95_age_ms: Option<u64>,
    pub max_age_ms: Option<u64>,
    /// Longest time without a new sample on screen, counting the start and, unless revoked,
    /// the end of the run.
    pub longest_gap_ms: u64,
    /// From the end of the outage to the next new sample.
    pub recovery_ms: Option<u64>,
    /// Same, from the end of the stall.
    pub catch_up_ms: Option<u64>,
    /// New samples that were already stale when first shown.
    pub first_shown_stale: u64,
    /// Frames the receiving end refused. Anything but zero needs an explanation.
    pub receiver_refused: u64,
    /// Polls that still showed a sample after the revocation. Must be zero.
    pub shown_after_revoke: u64,
}

/// Adapters reconnect on their own while a grant is valid, so this never opens twice.
pub fn run<H: Harness>(
    h: &mut H,
    limits: TrackingLimits,
    scenario: Scenario,
) -> Result<Report, TransportError> {
    let s = scenario;
    let valid = s.publish_every_ms > 0 && s.poll_every_ms > 0;
    ensure(valid, TransportError::InvalidLimits)?;
    let ride = h.session().ride();
    let (driver, grant) = h.grant(TrackingRole::Publisher);
    let mut publisher = h.transport().open_publisher(&driver, ride, &grant)?;
    let (passenger, grant) = h.grant(TrackingRole::Subscriber);
    let mut subscriber = h.transport().open_subscriber(&passenger, ride, &grant)?;
    let mut sender = TrackSender::new(h.session(), h.sealer(TrackingRole::Publisher));
    let sealer = h.sealer(TrackingRole::Subscriber);
    let mut receiver = TrackReceiver::new(h.session(), sealer, limits)?;

    let mut report = Report {
        published: 0,
        refused: 0,
        shown: 0,
        p50_age_ms: None,
        p95_age_ms: None,
        max_age_ms: None,
        longest_gap_ms: 0,
        recovery_ms: None,
        catch_up_ms: None,
        first_shown_stale: 0,
        receiver_refused: 0,
        shown_after_revoke: 0,
    };
    let start = h.now().monotonic_ms;
    let within = |period: Option<(u64, u64)>, t| period.is_some_and(|(a, b)| (a..b).contains(&t));
    let (mut publish_at, mut last_new, mut last_sample) = (0, 0, None);
    let (mut link_up, mut revoked, mut ages) = (true, false, vec![]);
    loop {
        // Measured, not counted, because a real harness may wait too long.
        let t = h.now().monotonic_ms - start;
        if t >= s.duration_ms {
            break;
        }
        if link_up == within(s.outage_ms, t) {
            link_up = !link_up;
            h.set_link(link_up);
        }
        if !revoked && s.revoke_at_ms.is_some_and(|at| t >= at) {
            revoked = true;
            h.control().revoke(ride, h.session().epoch());
        }
        if t >= publish_at {
            publish_at = t + s.publish_every_ms;
            let frame = sender.frame(&h.sample())?;
            match publisher.publish(frame) {
                Ok(()) => report.published += 1,
                Err(_) => report.refused += 1,
            }
        }
        if !within(s.stall_ms, t) {
            let reading = subscriber.latest();
            let now = h.now();
            report.receiver_refused += u64::from(receiver.accept(&reading, now).is_err());
            let view = receiver.view(now);
            if let (Some(sample), Some(age)) = (view.sample, view.age_ms) {
                ages.push(age);
                report.shown_after_revoke += u64::from(revoked);
                if last_sample != Some(sample) {
                    last_sample = Some(sample);
                    report.shown += 1;
                    report.first_shown_stale += u64::from(age >= limits.stale_ms);
                    report.longest_gap_ms = report.longest_gap_ms.max(t - last_new);
                    last_new = t;
                    let since =
                        |period: Option<(u64, u64)>| period.and_then(|(_, end)| t.checked_sub(end));
                    report.recovery_ms = report.recovery_ms.or(since(s.outage_ms));
                    report.catch_up_ms = report.catch_up_ms.or(since(s.stall_ms));
                }
            }
        }
        h.advance(s.poll_every_ms);
    }
    if !revoked {
        // Without this a transport that stopped delivering would report a short gap.
        report.longest_gap_ms = report.longest_gap_ms.max(s.duration_ms - last_new);
    }
    if !link_up {
        h.set_link(true);
    }
    publisher.close();
    subscriber.close();
    ages.sort_unstable();
    // Nearest rank.
    let percentile = |p: usize| ages.get((ages.len() * p).div_ceil(100).max(1) - 1).copied();
    report.p50_age_ms = percentile(50);
    report.p95_age_ms = percentile(95);
    report.max_age_ms = percentile(100);
    Ok(report)
}
