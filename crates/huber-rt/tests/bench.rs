//! The comparison harness on the in-memory adapter. These numbers check the harness and the
//! model. They say nothing about any network.
mod common;
use common::*;
use huber_rt::{bench::*, synthetic::*, *};

struct InMemory {
    world: World,
    track: SyntheticTrack,
}

impl Harness for InMemory {
    type Transport = SyntheticTransport;
    type Sealer = PlaintextSealer;

    fn transport(&self) -> &SyntheticTransport {
        &self.world.transport
    }
    fn control(&self) -> &dyn SessionControl {
        &self.world.control
    }
    fn session(&self) -> TrackingSession {
        session(1, 1)
    }
    fn sealer(&self, _: TrackingRole) -> PlaintextSealer {
        PlaintextSealer
    }
    fn grant(&self, role: TrackingRole) -> (Caller, PresentedGrant) {
        let caller = Caller::authenticated(self.session().party(role));
        (caller, self.world.grant(self.session(), role))
    }
    fn sample(&mut self) -> Sample {
        self.track.next(self.now().unix_ms)
    }
    fn now(&self) -> Now {
        self.world.clock.now()
    }
    fn advance(&mut self, ms: u64) {
        self.world.clock.advance(ms);
    }
    fn set_link(&mut self, up: bool) {
        self.world.control.set_up(up);
    }
}

const STEADY: Scenario = Scenario {
    publish_every_ms: 3_000,
    poll_every_ms: 500,
    duration_ms: 120_000,
    outage_ms: None,
    stall_ms: None,
    revoke_at_ms: None,
};

fn report(scenario: Scenario) -> Report {
    let limits = TrackingLimits::provisional();
    let mut h = InMemory {
        world: World::with(limits),
        track: SyntheticTrack::new(),
    };
    let report = run(&mut h, limits, scenario).unwrap();
    println!("{scenario:?}\n  {report:?}");
    assert_eq!(report.receiver_refused, 0);
    assert_eq!(report.shown_after_revoke, 0);
    report
}

#[test]
fn a_steady_stream_repeats_exactly() {
    let r = report(STEADY);
    assert_eq!(r, report(STEADY));
    assert_eq!((r.published, r.refused, r.shown), (40, 0, 40));
    let ages = (r.p50_age_ms, r.p95_age_ms, r.max_age_ms);
    assert_eq!(ages, (Some(1_000), Some(2_500), Some(2_500)));
    assert_eq!(r.longest_gap_ms, 3_000);
}

#[test]
fn an_outage_shows_ageing_then_recovers_without_a_backlog() {
    let r = report(Scenario {
        outage_ms: Some((31_000, 76_000)),
        ..STEADY
    });
    assert_eq!(r.published + r.refused, 40);
    assert_eq!((r.refused, r.shown), (15, 25));
    // The last position, from 30 s, was erased at 60 s.
    assert_eq!(r.max_age_ms, Some(29_500));
    assert_eq!((r.recovery_ms, r.longest_gap_ms), (Some(2_000), 48_000));
    assert_eq!(r.first_shown_stale, 0);
}

#[test]
fn a_stalled_reader_catches_up_in_one_read() {
    let r = report(Scenario {
        stall_ms: Some((10_000, 70_000)),
        ..STEADY
    });
    assert_eq!((r.published, r.catch_up_ms), (40, Some(0)));
    assert_eq!((r.shown, r.first_shown_stale), (21, 0));
}

#[test]
fn nothing_is_shown_after_a_revocation() {
    let r = report(Scenario {
        revoke_at_ms: Some(60_000),
        ..STEADY
    });
    assert_eq!((r.published, r.refused, r.shown), (20, 20, 20));
}
