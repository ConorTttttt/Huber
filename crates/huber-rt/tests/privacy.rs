//! What this crate could leak. The checks sample the known ways out. They are not proof.
mod common;
use common::*;
use huber_rt::{synthetic::*, *};
use std::fmt::Debug;

#[test]
fn debug_and_errors_never_show_a_position_ride_or_participant() {
    let ride = RideId {
        market: 1,
        authority_epoch: 7,
        request: 987_654_321,
    };
    let session =
        TrackingSession::new(ride, REVISION, TrackingEpoch(1), DRIVER, PASSENGER).unwrap();
    let w = World::new();
    let grant = w.grant(session, Publisher);
    let mut publisher = w.publisher_with(&grant).unwrap();
    let mut subscriber = w.subscriber(session).unwrap();
    let sample = Sample::new(START.unix_ms, 394_665_001, -3_774_002, 77)
        .and_then(|s| s.with_motion(Some(1_234), Some(2_345)))
        .unwrap();
    let frame = TrackSender::new(session, PlaintextSealer)
        .frame(&sample)
        .unwrap();
    publisher.publish(frame).unwrap();
    let reading = subscriber.latest();
    let mut receiver = TrackReceiver::new(session, PlaintextSealer, w.limits).unwrap();
    receiver.accept(&reading, START).unwrap();
    let view = receiver.view(START);
    assert_eq!(view.sample, Some(sample));

    let forged = Frame {
        sequence: 9,
        ..frame
    };
    let forged = Reading {
        latest: Some(Received {
            frame: forged,
            held_ms: 0,
        }),
        ..reading
    };
    let error = receiver.accept(&forged, START).unwrap_err();
    let caller = Caller::authenticated(DRIVER);
    let all: [&dyn Debug; 11] = [
        &sample,
        &frame,
        &reading,
        &view,
        &session,
        &grant,
        &caller,
        &ride,
        &DRIVER,
        &error,
        &publisher.publish(frame),
    ];
    let mut text = error.to_string();
    for value in all {
        text += &format!("{value:?} {value:#?} ");
    }
    // Decimal, hex and byte-list spellings.
    for secret in [
        "394665001",
        "3774002",
        "39.46",
        "0.377",
        "1234",
        "2345",
        "77",
        "17861c29",
        "987654321",
        "3ade68b1",
        "209",
        "162",
        "d1d1",
        "a2a2",
        "23, 134",
        "SYNTHETIC",
    ] {
        assert!(!text.contains(secret), "found {secret}");
    }
    assert!(text.contains("redacted"));
}

/// The crate has no dependency, so it cannot name a booking type, a conductor or a codec.
/// This also shows that it cannot change a booking.
#[test]
fn nothing_else_is_linked() {
    let lock = include_str!("../Cargo.lock");
    assert_eq!(lock.matches("[[package]]").count(), 1);
}

#[test]
fn the_source_uses_no_disk_network_process_environment_or_log() {
    let sources = [
        include_str!("../src/lib.rs"),
        include_str!("../src/grant.rs"),
        include_str!("../src/port.rs"),
        include_str!("../src/sample.rs"),
        include_str!("../src/track.rs"),
        include_str!("../src/bench.rs"),
        include_str!("../src/synthetic.rs"),
    ];
    let files = std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src")).unwrap();
    assert_eq!(files.count(), sources.len(), "check the new file here too");
    for source in sources {
        for word in [
            "fs::",
            "net::",
            "process::",
            "env::",
            "io::",
            "print!",
            "println!",
            "dbg!",
            "log::",
            "tracing",
            "SystemTime",
            "Instant",
        ] {
            assert!(!source.contains(word), "found {word}");
        }
    }
}
