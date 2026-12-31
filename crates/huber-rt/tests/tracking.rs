//! Samples, frames and what the passenger's end shows. No transport is needed here: the
//! tests play a relay that may be slow, faulty or hostile.
mod common;
use common::*;
use huber_rt::{TransportError::*, synthetic::*, *};

fn receiver(s: TrackingSession) -> TrackReceiver<PlaintextSealer> {
    TrackReceiver::new(s, PlaintextSealer, TrackingLimits::provisional()).unwrap()
}
fn at(ms: u64) -> Now {
    Now {
        monotonic_ms: START.monotonic_ms + ms,
        unix_ms: START.unix_ms + ms,
    }
}
fn holds(frame: Frame, held_ms: u64) -> Reading {
    Reading {
        link: Link::Connected,
        latest: Some(Received { frame, held_ms }),
    }
}
fn link(link: Link) -> Reading {
    Reading { link, latest: None }
}
/// Frames 1 to 9, fixed one second apart from time zero.
fn frames(s: TrackingSession) -> (Vec<Sample>, Vec<Frame>) {
    let (mut track, mut sender) = (SyntheticTrack::new(), TrackSender::new(s, PlaintextSealer));
    (0..9)
        .map(|n| {
            let sample = track.next(at(n * 1_000).unix_ms);
            (sample, sender.frame(&sample).unwrap())
        })
        .unzip()
}

#[test]
fn state_follows_the_age_of_the_position() {
    let (samples, f) = frames(session(1, 1));
    let mut r = receiver(session(1, 1));
    let state = |r: &mut TrackReceiver<_>, ms| {
        let v = r.view(at(ms));
        (v.state, v.sample, v.age_ms)
    };
    assert_eq!(state(&mut r, 0), (TrackingState::Waiting, None, None));
    r.accept(&holds(f[0], 0), at(200)).unwrap();
    let shown = Some(samples[0]);
    use TrackingState::*;
    for (ms, expected) in [
        (200, (Fresh, shown, Some(200))),
        (9_999, (Fresh, shown, Some(9_999))),
        (10_000, (Stale, shown, Some(10_000))),
        (29_999, (Stale, shown, Some(29_999))),
        (30_000, (Unavailable, None, None)),
        // Erased, not hidden: an earlier time does not bring it back.
        (5_000, (Unavailable, None, None)),
    ] {
        assert_eq!(state(&mut r, ms), expected);
    }
    // The transport still holding the same frame changes nothing.
    r.accept(&holds(f[0], 0), at(30_000)).unwrap();
    assert_eq!(state(&mut r, 30_000), (Unavailable, None, None));
}

#[test]
fn time_in_transit_counts_towards_the_age() {
    let (_, f) = frames(session(1, 1));
    // Held back for 12 seconds by the relay, which does not admit it.
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[0], 0), at(12_000)).unwrap();
    assert_eq!(r.view(at(12_000)).state, TrackingState::Stale);
    // The driver's clock is 4 seconds fast, but the relay held the frame for 11.
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[4], 11_000), at(0)).unwrap();
    assert_eq!(r.view(at(0)).age_ms, Some(11_000));
    // Later changes of the passenger's wall clock do not matter.
    let mut jumped = at(1_000);
    jumped.unix_ms = 0;
    assert_eq!(r.view(jumped).age_ms, Some(12_000));
    // Too old already on arrival.
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[0], 0), at(30_000)).unwrap();
    assert_eq!(r.view(at(30_000)).state, TrackingState::Unavailable);
}

#[test]
fn a_clock_too_far_ahead_is_refused() {
    let (_, f) = frames(session(1, 1));
    let mut r = receiver(session(1, 1));
    assert_eq!(r.accept(&holds(f[6], 0), at(0)), Err(ClockAhead));
    assert_eq!(r.view(at(0)).sample, None);
    r.accept(&holds(f[7], 0), at(2_000)).unwrap();
    assert_eq!(r.view(at(2_000)).age_ms, Some(0));
}

#[test]
fn a_relay_cannot_replay_reorder_or_relabel_frames() {
    let (samples, f) = frames(session(1, 1));
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[3], 0), at(3_000)).unwrap();
    assert_eq!(r.accept(&holds(f[1], 0), at(3_000)), Err(OutOfOrder));
    let zero = Frame {
        sequence: 0,
        ..f[1]
    };
    assert_eq!(r.accept(&holds(zero, 0), at(3_000)), Err(OutOfOrder));
    // An old position under a new number, and a huge number to block later frames.
    for sequence in [5, u64::MAX] {
        let forged = Frame { sequence, ..f[1] };
        assert_eq!(r.accept(&holds(forged, 0), at(3_000)), Err(SealBroken));
    }
    let relabelled = Frame {
        epoch: TrackingEpoch(2),
        ..f[4]
    };
    assert_eq!(r.accept(&holds(relabelled, 0), at(4_000)), Err(WrongEpoch));
    // Another ride's frame, delivered here by mistake.
    let (_, other) = frames(session(2, 1));
    assert_eq!(r.accept(&holds(other[4], 0), at(4_000)), Err(SealBroken));
    // None of that disturbed the shown position or the next real frame.
    assert_eq!(r.view(at(4_000)).sample, Some(samples[3]));
    r.accept(&holds(f[4], 0), at(4_000)).unwrap();
    assert_eq!(r.view(at(4_000)).sample, Some(samples[4]));
}

#[test]
fn a_new_number_on_an_older_fix_does_not_move_the_car_back() {
    let mut sender = TrackSender::new(session(1, 1), PlaintextSealer);
    let mut track = SyntheticTrack::new();
    let newer = track.next(at(5_000).unix_ms);
    let first = sender.frame(&newer).unwrap();
    let cached = sender.frame(&track.next(at(4_000).unix_ms)).unwrap();
    let mut r = receiver(session(1, 1));
    r.accept(&holds(first, 0), at(5_000)).unwrap();
    assert_eq!(r.accept(&holds(cached, 0), at(5_000)), Err(OutOfOrder));
    assert_eq!(r.view(at(5_000)).sample, Some(newer));
}

#[test]
fn a_disconnection_keeps_the_last_position_until_it_is_too_old() {
    let (samples, f) = frames(session(1, 1));
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[0], 0), at(0)).unwrap();
    r.accept(&link(Link::Disconnected), at(5_000)).unwrap();
    let v = r.view(at(5_000));
    assert_eq!(
        (v.state, v.sample, v.age_ms),
        (TrackingState::Disconnected, Some(samples[0]), Some(5_000))
    );
    let v = r.view(at(30_000));
    assert_eq!((v.state, v.sample), (TrackingState::Disconnected, None));
    r.accept(&link(Link::Connected), at(31_000)).unwrap();
    assert_eq!(r.view(at(31_000)).state, TrackingState::Unavailable);
}

#[test]
fn an_ended_session_shows_nothing_and_a_revoked_one_never_returns() {
    let (samples, f) = frames(session(1, 1));
    for reason in [EndReason::Expired, EndReason::Superseded] {
        let mut r = receiver(session(1, 1));
        r.accept(&holds(f[0], 0), at(0)).unwrap();
        r.accept(&link(Link::Ended(reason)), at(0)).unwrap();
        let v = r.view(at(0));
        assert_eq!(
            (v.state, v.sample),
            (TrackingState::Terminated(reason), None)
        );
        // A renewed handle of the same epoch continues with newer frames only.
        assert_eq!(r.accept(&holds(f[0], 0), at(1_000)), Ok(()));
        assert_eq!(r.view(at(1_000)).sample, None);
        r.accept(&holds(f[1], 0), at(1_000)).unwrap();
        assert_eq!(r.view(at(1_000)).sample, Some(samples[1]));
    }
    let mut r = receiver(session(1, 1));
    r.accept(&holds(f[0], 0), at(0)).unwrap();
    r.accept(&link(Link::Ended(EndReason::Revoked)), at(0))
        .unwrap();
    let refused = r.accept(&holds(f[1], 0), at(1_000));
    assert_eq!(refused, Err(Ended(EndReason::Revoked)));
    let v = r.view(at(1_000));
    let ended = TrackingState::Terminated(EndReason::Revoked);
    assert_eq!((v.state, v.sample), (ended, None));
}

#[test]
fn a_sample_has_one_fixed_size_encoding() {
    let plain = Sample::new(1_800_000_000_123, 394_665_001, -3_774_002, 8).unwrap();
    let moving = plain.with_motion(Some(0), Some(3_599)).unwrap();
    for s in [plain, moving] {
        assert_eq!(Sample::decode(&s.encode()), Ok(s));
    }
    // The bytes themselves, so that a change of format cannot pass unnoticed.
    let mut expected = [0; SAMPLE_LEN];
    expected[..24].copy_from_slice(&[
        1, 3, 0, 0, 1, 0xa3, 0x18, 0x5c, 0x50, 0x7b, 0x17, 0x86, 0x1c, 0x29, 0xff, 0xc6, 0x69,
        0xce, 0, 8, 0, 0, 0x0e, 0x0f,
    ]);
    assert_eq!(moving.encode(), expected);

    // Changing any unused byte, or using a value without its flag, is refused.
    for i in [0, 1].into_iter().chain(20..SAMPLE_LEN) {
        let mut b = plain.encode();
        b[i] ^= 0x80;
        assert_eq!(Sample::decode(&b), Err(MalformedSample), "byte {i}");
    }
    assert_eq!(Sample::decode(&[0; SAMPLE_LEN]), Err(MalformedSample));
}

#[test]
fn impossible_samples_are_refused() {
    for (lat, lon) in [
        (900_000_001, 0),
        (-900_000_001, 0),
        (0, 1_800_000_001),
        (i32::MIN, 0),
    ] {
        assert_eq!(Sample::new(1, lat, lon, 8), Err(InvalidCoordinates));
    }
    assert_eq!(Sample::new(1, 0, 0, 0), Err(MalformedSample));
    let ok = Sample::new(1, 900_000_000, -1_800_000_000, 1).unwrap();
    assert_eq!(ok.with_motion(None, Some(3_600)), Err(MalformedSample));
}
