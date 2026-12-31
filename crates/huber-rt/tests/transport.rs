//! Grants, sessions and the one-frame rule of the in-memory transport.
mod common;
use common::*;
use huber_rt::{TransportError::*, synthetic::*, *};

#[test]
fn a_frame_reaches_only_the_other_party_of_its_ride() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    let mut s = w.subscriber(session(1, 1)).unwrap();
    let mut other = w.subscriber(session(2, 1)).unwrap();
    assert_eq!(s.latest().link, Link::Connected);
    assert_eq!(s.latest().latest, None);
    p.publish(frame(1, 1)).unwrap();
    assert_eq!(s.latest().latest.unwrap().frame, frame(1, 1));
    assert_eq!(other.latest().latest, None);
    assert_eq!(
        w.control.sweep(),
        Held {
            rides: 2,
            frames: 1
        }
    );
}

#[test]
fn late_and_repeated_sequences_are_refused_even_after_a_reconnect() {
    let w = World::new();
    let mut s = w.subscriber(session(1, 1)).unwrap();
    let mut p = w.publisher(session(1, 1)).unwrap();
    p.publish(frame(1, 5)).unwrap();
    for old in [0, 1, 4, 5] {
        assert_eq!(p.publish(frame(1, old)), Err(OutOfOrder));
    }
    let mut p = w.publisher(session(1, 1)).unwrap();
    assert_eq!(p.publish(frame(1, 5)), Err(OutOfOrder));
    assert_eq!(p.publish(frame(2, 6)), Err(WrongEpoch));
    p.publish(frame(1, 9)).unwrap();
    assert_eq!(sequence(s.latest()), Some(9));
}

#[test]
fn a_late_or_stalled_subscriber_gets_the_newest_frame_only() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    let mut stalled = w.subscriber(session(1, 1)).unwrap();
    for n in 1..=50 {
        w.clock.advance(1_000);
        p.publish(frame(1, n)).unwrap();
        assert_eq!(w.control.sweep().frames, 1);
    }
    // Reading again gives the same frame, never an earlier one.
    for _ in 0..3 {
        assert_eq!(sequence(stalled.latest()), Some(50));
    }
    let mut late = w.subscriber(session(1, 1)).unwrap();
    for _ in 0..3 {
        assert_eq!(sequence(late.latest()), Some(50));
    }
}

#[test]
fn an_old_frame_is_erased_even_if_nobody_reads() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    p.publish(frame(1, 1)).unwrap();
    w.clock.advance(w.limits.hide_ms - 1);
    assert_eq!(w.control.sweep().frames, 1);
    w.clock.advance(1);
    assert_eq!(w.control.sweep().frames, 0);
    let mut late = w.subscriber(session(1, 1)).unwrap();
    assert_eq!(late.latest().latest, None);
}

#[test]
fn wrong_ride_role_or_participant_is_refused() {
    let w = World::new();
    let (driver, passenger) = (
        Caller::authenticated(DRIVER),
        Caller::authenticated(PASSENGER),
    );
    let publish = w.grant(session(1, 1), Publisher);
    let subscribe = w.grant(session(1, 1), Subscriber);
    let t = &w.transport;
    let publisher = |c: &Caller, r, g: &PresentedGrant| t.open_publisher(c, r, g).err();
    let subscriber = |c: &Caller, r, g: &PresentedGrant| t.open_subscriber(c, r, g).err();

    assert_eq!(publisher(&driver, ride(2), &publish), Some(WrongRide));
    assert_eq!(subscriber(&passenger, ride(2), &subscribe), Some(WrongRide));
    assert_eq!(publisher(&passenger, ride(1), &subscribe), Some(WrongRole));
    assert_eq!(subscriber(&driver, ride(1), &publish), Some(WrongRole));
    // A copied grant is useless to anyone else, including the other party.
    for thief in [STRANGER, PASSENGER] {
        let thief = Caller::authenticated(thief);
        assert_eq!(publisher(&thief, ride(1), &publish), Some(WrongParticipant));
    }
    for thief in [STRANGER, DRIVER] {
        let thief = Caller::authenticated(thief);
        assert_eq!(
            subscriber(&thief, ride(1), &subscribe),
            Some(WrongParticipant)
        );
    }
    assert_eq!(w.control.sweep().rides, 0);
    assert_eq!(publisher(&driver, ride(1), &publish), None);
    assert_eq!(subscriber(&passenger, ride(1), &subscribe), None);
}

#[test]
fn a_changed_or_invented_grant_is_refused() {
    let w = World::new();
    let good = w.grant(session(1, 1), Subscriber);
    let edits: [fn(&mut TrackingGrant); 5] = [
        |g| g.expires_at_ms += 1,
        |g| g.issued_at_ms -= 1,
        |g| g.role = Publisher,
        |g| g.session = session(1, 2),
        |g| g.session = session(2, 1),
    ];
    for edit in edits {
        let mut bad = good.clone();
        edit(&mut bad.grant);
        assert_eq!(w.subscriber_with(&bad).err(), Some(GrantRefused));
    }
    let mut unsigned = good.clone();
    unsigned.proof.clear();
    assert_eq!(w.subscriber_with(&unsigned).err(), Some(GrantRefused));
    assert!(w.subscriber_with(&good).is_ok());
}

#[test]
fn the_stub_remembers_a_fixed_number_of_grants() {
    let w = World::new();
    let first = w.grant(session(1, 1), Subscriber);
    for request in 2..=STUB_GRANTS as u64 {
        w.grant(session(request, 1), Subscriber);
    }
    assert!(w.subscriber_with(&first).is_ok());
    w.grant(session(0, 1), Subscriber);
    assert_eq!(w.subscriber_with(&first).err(), Some(GrantRefused));
}

#[test]
fn grant_times_are_checked_at_their_exact_limits() {
    let w = World::new();
    let now = START.unix_ms;
    let (max, ahead) = (w.limits.max_grant_ms, w.limits.max_ahead_ms);
    for (issued, expires, expected) in [
        (now, now + max, None),
        (now, now + max + 1, Some(GrantLifetime)),
        (now, now, Some(GrantLifetime)),
        (now, now - 1, Some(GrantLifetime)),
        (now - 1, now, Some(GrantExpired)),
        (now - 1, now + 1, None),
        (now + ahead, now + ahead + 1, None),
        (now + ahead + 1, now + ahead + 2, Some(GrantNotYetValid)),
        (0, u64::MAX, Some(GrantLifetime)),
    ] {
        let grant = w.issuer.issue(TrackingGrant {
            session: session(1, 1),
            role: Subscriber,
            issued_at_ms: issued,
            expires_at_ms: expires,
        });
        assert_eq!(w.subscriber_with(&grant).err(), expected);
    }
}

#[test]
fn an_open_session_ends_when_its_grant_expires() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    let old = w.grant(session(1, 1), Subscriber);
    let mut s = w.subscriber_with(&old).unwrap();
    w.clock.advance(w.limits.max_grant_ms - 1);
    p.publish(frame(1, 1)).unwrap();
    assert_eq!(sequence(s.latest()), Some(1));
    // Setting the wall clock back does not extend it.
    w.clock.set_unix(START.unix_ms);
    w.clock.advance(1);
    assert_eq!(p.publish(frame(1, 2)), Err(Ended(EndReason::Expired)));
    let ended = Reading {
        link: Link::Ended(EndReason::Expired),
        latest: None,
    };
    assert_eq!(s.latest(), ended);
    assert_eq!(w.subscriber_with(&old).err(), Some(GrantExpired));
}

#[test]
fn a_forward_clock_step_ends_open_and_new_connections_at_the_same_grant_time() {
    // How far the wall clock steps, against a grant of `max` that is 1 second old.
    let max = TrackingLimits::provisional().max_grant_ms;
    for (step, expired) in [(max - 1_001, false), (max - 1_000, true), (max * 9, true)] {
        let w = World::new();
        let grants = [Publisher, Subscriber].map(|r| w.grant(session(1, 1), r));
        let mut p = w.publisher_with(&grants[0]).unwrap();
        let mut s = w.subscriber_with(&grants[1]).unwrap();
        p.publish(frame(1, 1)).unwrap();
        w.clock.advance(1_000);
        w.clock.set_unix(w.clock.now().unix_ms + step);
        // The open handles answer first, so that they cannot depend on a refused open.
        let published = p.publish(frame(1, 2));
        let reading = s.latest();
        let opened = grants.each_ref().map(|g| match g.grant.role {
            Publisher => w.publisher_with(g).err(),
            Subscriber => w.subscriber_with(g).err(),
        });
        if expired {
            assert_eq!(published, Err(Ended(EndReason::Expired)));
            assert_eq!(reading.link, Link::Ended(EndReason::Expired));
            assert_eq!(reading.latest, None);
            assert_eq!(opened, [Some(GrantExpired); 2]);
            // Correcting the clock again revives neither.
            w.clock.set_unix(START.unix_ms + 1_000);
            assert_eq!(s.latest().link, Link::Ended(EndReason::Expired));
            assert_eq!(w.subscriber_with(&grants[1]).err(), Some(GrantExpired));
        } else {
            assert_eq!((published, sequence(reading)), (Ok(()), Some(2)));
            assert_eq!(opened, [None; 2]);
        }
    }
}

#[test]
fn a_renewed_grant_continues_the_session() {
    let w = World::new();
    let mut old = w.publisher(session(1, 1)).unwrap();
    let mut s = w.subscriber(session(1, 1)).unwrap();
    old.publish(frame(1, 1)).unwrap();
    w.clock.advance(1_000);
    let mut new = w.publisher(session(1, 1)).unwrap();
    // The held frame survives, the replaced handle does not.
    assert_eq!(sequence(s.latest()), Some(1));
    assert_eq!(old.publish(frame(1, 2)), Err(Ended(EndReason::Superseded)));
    old.close();
    assert_eq!(sequence(s.latest()), Some(1));
    new.publish(frame(1, 2)).unwrap();
    assert_eq!(sequence(s.latest()), Some(2));
}

#[test]
fn a_newer_epoch_replaces_the_older_one_and_its_frame() {
    let w = World::new();
    let mut p1 = w.publisher(session(1, 1)).unwrap();
    let mut s1 = w.subscriber(session(1, 1)).unwrap();
    p1.publish(frame(1, 80)).unwrap();
    let mut s2 = w.subscriber(session(1, 2)).unwrap();
    assert_eq!(s2.latest().latest, None);
    assert_eq!(s1.latest().link, Link::Ended(EndReason::Superseded));
    assert_eq!(p1.publish(frame(1, 81)), Err(Ended(EndReason::Superseded)));
    assert_eq!(w.publisher(session(1, 1)).err(), Some(StaleEpoch));
    let mut p2 = w.publisher(session(1, 2)).unwrap();
    p2.publish(frame(2, 1)).unwrap();
    assert_eq!(sequence(s2.latest()), Some(1));
}

#[test]
fn one_epoch_has_one_revision_and_one_pair() {
    let w = World::new();
    let _p = w.publisher(session(1, 2)).unwrap();
    let make = |revision, epoch, passenger| {
        TrackingSession::new(ride(1), revision, TrackingEpoch(epoch), DRIVER, passenger).unwrap()
    };
    for bad in [
        make(REVISION + 1, 2, PASSENGER),
        make(REVISION - 1, 2, PASSENGER),
        make(REVISION, 2, STRANGER),
        // A new epoch cannot go back to an older booking revision.
        make(REVISION - 1, 3, PASSENGER),
    ] {
        assert_eq!(w.subscriber(bad).err(), Some(SessionMismatch));
    }
    assert!(w.subscriber(make(REVISION, 2, PASSENGER)).is_ok());
    let alone = TrackingSession::new(ride(1), 5, TrackingEpoch(1), DRIVER, DRIVER);
    assert_eq!(alone, Err(InvalidSession));
}

#[test]
fn revocation_is_immediate_and_outlives_every_older_grant() {
    let w = World::new();
    let grants = [Publisher, Subscriber].map(|r| w.grant(session(1, 1), r));
    let mut p = w.publisher_with(&grants[0]).unwrap();
    let mut s = w.subscriber_with(&grants[1]).unwrap();
    let mut other = w.publisher(session(2, 1)).unwrap();
    p.publish(frame(1, 1)).unwrap();
    other.publish(frame(1, 1)).unwrap();

    w.control.revoke(ride(1), TrackingEpoch(1));
    // No time has passed.
    let ended = Reading {
        link: Link::Ended(EndReason::Revoked),
        latest: None,
    };
    assert_eq!(s.latest(), ended);
    assert_eq!(p.publish(frame(1, 2)), Err(Ended(EndReason::Revoked)));
    assert_eq!(w.control.sweep().frames, 1); // The other ride's.
    other.publish(frame(1, 2)).unwrap();

    // Repeating it, or revoking less, changes nothing.
    w.control.revoke(ride(1), TrackingEpoch(1));
    w.control.revoke(ride(1), TrackingEpoch(0));
    for _ in 0..w.limits.max_grant_ms / 1_000 {
        assert_eq!(w.publisher_with(&grants[0]).err(), Some(Revoked));
        assert_eq!(w.subscriber_with(&grants[1]).err(), Some(Revoked));
        w.clock.advance(1_000);
    }
    // Then expiry refuses them, also after the wall clock is set back.
    w.clock.advance(w.limits.max_ahead_ms);
    assert_eq!(w.control.sweep().rides, 0);
    assert_eq!(w.subscriber_with(&grants[1]).err(), Some(GrantExpired));
    w.clock.set_unix(START.unix_ms);
    assert_eq!(w.subscriber_with(&grants[1]).err(), Some(GrantExpired));
}

#[test]
fn a_ride_can_be_revoked_before_anyone_connects_or_for_good() {
    let w = World::new();
    w.control.revoke(ride(1), TrackingEpoch(1));
    assert_eq!(w.publisher(session(1, 1)).err(), Some(Revoked));
    assert!(w.publisher(session(1, 2)).is_ok());
    w.control.revoke(ride(1), TrackingEpoch::LAST);
    assert_eq!(w.publisher(session(1, 2)).err(), Some(Revoked));
    assert_eq!(w.publisher(session(1, u32::MAX)).err(), Some(Revoked));
}

#[test]
fn an_outage_is_not_the_end_but_revocation_still_works_during_it() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    let mut s = w.subscriber(session(1, 1)).unwrap();
    let mut p2 = w.publisher(session(2, 1)).unwrap();
    let mut s2 = w.subscriber(session(2, 1)).unwrap();
    p.publish(frame(1, 1)).unwrap();
    p2.publish(frame(1, 1)).unwrap();
    w.control.set_up(false);
    assert_eq!(p.publish(frame(1, 2)), Err(Disconnected));
    let down = Reading {
        link: Link::Disconnected,
        latest: None,
    };
    assert_eq!(s.latest(), down);
    assert_eq!(w.publisher(session(3, 1)).err(), Some(Disconnected));
    w.control.revoke(ride(1), TrackingEpoch(1));
    p2.close();
    w.control.set_up(true);
    assert_eq!(s.latest().link, Link::Ended(EndReason::Revoked));
    // Closed while offline: nothing is left to read.
    assert_eq!(s2.latest().link, Link::Connected);
    assert_eq!(s2.latest().latest, None);
}

#[test]
fn a_restart_cannot_revive_a_revoked_grant() {
    let w = World::new();
    let revoked = w.grant(session(1, 1), Subscriber);
    let honest = w.grant(session(2, 1), Subscriber);
    let mut open = w.subscriber_with(&honest).unwrap();
    w.control.revoke(ride(1), TrackingEpoch(1));
    w.control.restart();
    // The record of the revocation is gone, so every older grant is refused.
    assert_eq!(
        w.control.sweep(),
        Held {
            rides: 0,
            frames: 0
        }
    );
    assert_eq!(open.latest().link, Link::Disconnected);
    assert_eq!(w.subscriber_with(&revoked).err(), Some(GrantTooOld));
    assert_eq!(w.subscriber_with(&honest).err(), Some(GrantTooOld));
    // An honest party gets a new grant. The issuer gives none for a ride that ended.
    w.clock.advance(w.limits.max_ahead_ms + 1);
    assert!(w.subscriber(session(2, 1)).is_ok());
    assert_eq!(w.subscriber_with(&revoked).err(), Some(GrantTooOld));
}

#[test]
fn a_full_transport_refuses_rides_but_never_loses_a_revocation() {
    let limits = TrackingLimits {
        max_rides: 2,
        ..TrackingLimits::provisional()
    };
    let w = World::with(limits);
    let third = w.grant(session(3, 1), Subscriber);
    let _a = w.publisher(session(1, 1)).unwrap();
    w.control.revoke(ride(2), TrackingEpoch(1));
    assert_eq!(w.subscriber_with(&third).err(), Some(AtCapacity));
    // A known ride still works.
    assert!(w.subscriber(session(1, 1)).is_ok());
    w.control.revoke(ride(3), TrackingEpoch(1));
    assert_eq!(w.control.sweep().rides, 2);
    w.clock.advance(1);
    assert_eq!(w.subscriber_with(&third).err(), Some(GrantTooOld));
}

#[test]
fn closing_ends_only_that_side_and_erases_the_position() {
    let w = World::new();
    let mut p = w.publisher(session(1, 1)).unwrap();
    w.subscriber(session(1, 1)).unwrap().close();
    p.publish(frame(1, 1)).unwrap();
    let mut s = w.subscriber(session(1, 1)).unwrap();
    assert_eq!(sequence(s.latest()), Some(1));
    p.close();
    assert_eq!(s.latest().link, Link::Connected);
    assert_eq!(s.latest().latest, None);
}

#[test]
fn weak_limits_are_refused() {
    let ok = TrackingLimits::provisional();
    for bad in [
        TrackingLimits { stale_ms: 0, ..ok },
        TrackingLimits {
            stale_ms: ok.hide_ms,
            ..ok
        },
        TrackingLimits {
            max_grant_ms: 0,
            ..ok
        },
        TrackingLimits { max_rides: 0, ..ok },
    ] {
        assert_eq!(bad.check(), Err(InvalidLimits));
    }
}
