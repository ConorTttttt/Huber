mod common;
use common::*;
use huber_core::{fare::*, simulation::*};
use huber_presence::{PresenceError::*, *};

/// Same journey, `metres` further north.
fn north(p: (i32, i32), metres: i32) -> (i32, i32) {
    (p.0 + metres * 90, p.1)
}
fn begin(
    r: &mut PresenceRegistry,
    caller: &Caller,
    id: u8,
    c: OnConflict,
    ms: u64,
) -> Result<Started, PresenceError> {
    r.start(caller, DriverEligibility::Eligible, session(id), c, at(ms))
}

#[test]
fn a_synthetic_valencia_shift_is_accepted_end_to_end() {
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let stops = [AIRPORT, STATION, ARTS, PORT];
    let (mut ms, mut sequence) = (0, 0);
    for leg in stops.windows(2) {
        // 15-second fixes at about 14 m/s.
        let steps = (place(leg[0]).metres(place(leg[1])) / 210.0).ceil() as i64;
        for step in 0..steps {
            let mix = |a: i32, b: i32| (i64::from(a) + i64::from(b - a) * step / steps) as i32;
            let p = (mix(leg[0].0, leg[1].0), mix(leg[0].1, leg[1].1));
            sequence += 1;
            ms += 15_000;
            // Delivery takes between 0 and 4 seconds.
            let arrival = ms + sequence * 1_700 % 4_000;
            let update = send(&mut r, 1, fix(1, epoch, sequence, ms, p), arrival).unwrap();
            assert_eq!(update.position, place(p));
            assert_eq!(visible(&r, arrival), [1]);
        }
    }
    assert!(sequence > 60);
}

#[test]
fn replayed_and_reordered_observations_are_refused() {
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let first = fix(1, epoch, 5, 1_000, STATION);
    send(&mut r, 1, first.clone(), 1_000).unwrap();
    assert_eq!(send(&mut r, 1, first.clone(), 1_001), Err(Replayed));
    // A new fix under an old number, then gaps, which are fine.
    assert_eq!(
        send(&mut r, 1, fix(1, epoch, 4, 2_000, STATION), 2_000),
        Err(Replayed)
    );
    send(&mut r, 1, fix(1, epoch, 9, 3_000, STATION), 3_000).unwrap();
    assert_eq!(
        send(&mut r, 1, fix(1, epoch, 8, 4_000, STATION), 4_000),
        Err(Replayed)
    );
    // The same fix renumbered would keep an old position alive.
    let cached = RawObservation {
        sequence: 10,
        observed_at_ms: UTC + 5_000,
        ..fix(1, epoch, 9, 3_000, STATION)
    };
    assert_eq!(send(&mut r, 1, cached, 5_000), Err(NotNewer));
    assert_eq!(visible(&r, 32_999), [1]);
    assert!(visible(&r, 33_000).is_empty());
}

#[test]
fn a_refused_sequence_is_used_up() {
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    // About 2.8 km in one second is refused, and stays refused once it would be reachable.
    let jump = fix(1, epoch, 2, 1_000, ARTS);
    assert_eq!(
        send(&mut r, 1, jump.clone(), 1_000),
        Err(ImplausibleMovement)
    );
    assert_eq!(send(&mut r, 1, jump, 29_000), Err(Replayed));
}

#[test]
fn a_second_device_is_refused_or_fences_the_first() {
    let mut r = registry();
    let old_epoch = park(&mut r, 1, 0, STATION);
    let old = driver(1);
    let new = Caller {
        device: [0xBB; 32],
        ..old
    };
    assert_eq!(
        begin(&mut r, &new, 2, OnConflict::Refuse, 1_000),
        Err(ActiveElsewhere)
    );
    assert_eq!(visible(&r, 1_000), [1]);

    let started = begin(&mut r, &new, 2, OnConflict::Replace, 1_000).unwrap();
    assert_eq!(started.fenced, Some(old_epoch));
    assert!(started.epoch > old_epoch);
    // The old position went with the old shift.
    assert!(visible(&r, 1_000).is_empty());
    assert_eq!(r.len(), 1);

    // The old device can neither publish into the new shift nor stop it.
    assert_eq!(
        send(&mut r, 1, fix(1, old_epoch, 2, 2_000, STATION), 2_000),
        Err(StaleEpoch)
    );
    assert_eq!(
        r.stop(&old, session(1), old_epoch.get(), at(2_000)),
        Err(StaleEpoch)
    );
    // Even if it learns the new epoch and session.
    let stolen = fix(2, started.epoch, 1, 2_000, STATION);
    assert_eq!(send(&mut r, 1, stolen.clone(), 2_000), Err(WrongSession));
    assert_eq!(
        r.stop(&old, session(2), started.epoch.get(), at(2_000)),
        Err(WrongSession)
    );
    r.observe(&new, &stolen.try_into().unwrap(), at(2_000))
        .unwrap();
    assert_eq!(visible(&r, 2_000), [1]);
}

#[test]
fn wrong_session_epoch_driver_and_market_are_refused() {
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    park(&mut r, 2, 0, ARTS);
    let good = || fix(1, epoch, 2, 1_000, STATION);
    let wrong_id = RawObservation {
        session: session(9),
        ..good()
    };
    assert_eq!(send(&mut r, 1, wrong_id, 1_000), Err(WrongSession));
    let future = RawObservation {
        shift_epoch: 99,
        ..good()
    };
    assert_eq!(send(&mut r, 1, future, 1_000), Err(WrongSession));
    // Driver 2 cannot move driver 1, and driver 3 has no shift.
    assert_eq!(send(&mut r, 2, good(), 1_000), Err(StaleEpoch));
    assert_eq!(send(&mut r, 3, good(), 1_000), Err(NoActiveShift));
    let elsewhere = Caller {
        market: 2,
        ..driver(1)
    };
    let seen = good().try_into().unwrap();
    assert_eq!(r.observe(&elsewhere, &seen, at(1_000)), Err(WrongMarket));
    // None of that used up driver 1's sequence.
    send(&mut r, 1, good(), 1_000).unwrap();
}

#[test]
fn stopping_erases_everything_and_a_restart_is_a_new_shift() {
    let mut r = registry();
    let first = park(&mut r, 1, 0, STATION);
    r.stop(&driver(1), session(1), first.get(), at(1_000))
        .unwrap();
    assert!(r.is_empty());
    assert_eq!(r.status(1, 1_000), ShiftStatus::OffShift);
    assert_eq!(
        r.stop(&driver(1), session(1), first.get(), at(1_000)),
        Err(NoActiveShift)
    );
    let late = fix(1, first, 2, 1_500, STATION);
    assert_eq!(send(&mut r, 1, late.clone(), 1_500), Err(NoActiveShift));

    // Even a reused session ID cannot revive the old shift. Sequences start again.
    let second = start(&mut r, 1, 2_000);
    assert!(second > first);
    assert_eq!(r.status(1, 2_000), ShiftStatus::NoPosition);
    assert_eq!(send(&mut r, 1, late, 2_000), Err(StaleEpoch));
    send(&mut r, 1, fix(1, second, 1, 2_500, STATION), 2_500).unwrap();
    assert_eq!(r.status(1, 2_500), ShiftStatus::Present);

    // The same device starting again needs no takeover but still fences its past self.
    let third = begin(&mut r, &driver(1), 3, OnConflict::Refuse, 3_000).unwrap();
    assert_eq!(third.fenced, Some(second));
    assert_eq!(
        send(&mut r, 1, fix(1, second, 2, 3_500, STATION), 3_500),
        Err(StaleEpoch)
    );
}

#[test]
fn a_process_restart_continues_above_the_epoch_floor() {
    let mut before = registry();
    let old = park(&mut before, 1, 0, STATION);
    let mut after =
        PresenceRegistry::new(MARKET, PresenceRules::provisional(), before.last_epoch()).unwrap();
    assert_eq!(
        send(&mut after, 1, fix(1, old, 2, 1_000, STATION), 1_000),
        Err(NoActiveShift)
    );
    assert!(start(&mut after, 1, 1_000) > old);
    // If the floor is lost, the random session still refuses the old shift.
    let mut lost = registry();
    let reused = begin(&mut lost, &driver(1), 7, OnConflict::Refuse, 1_000).unwrap();
    assert_eq!(reused.epoch, old);
    assert_eq!(
        send(&mut lost, 1, fix(1, old, 2, 1_000, STATION), 1_000),
        Err(WrongSession)
    );
    // An exhausted counter refuses new shifts and never wraps.
    let mut full = PresenceRegistry::new(MARKET, PresenceRules::provisional(), u64::MAX).unwrap();
    assert_eq!(
        begin(&mut full, &driver(1), 1, OnConflict::Refuse, 0),
        Err(AtCapacity)
    );
}

#[test]
fn eligibility_gates_starting_and_visibility() {
    let mut r = registry();
    for refused in [DriverEligibility::Suspended, DriverEligibility::NotEnrolled] {
        let result = r.start(&driver(1), refused, session(1), OnConflict::Replace, at(0));
        assert_eq!(result, Err(NotEligible));
    }
    assert!(r.is_empty());
    park(&mut r, 1, 0, STATION);
    for hidden in [
        DriverEligibility::Suspended,
        DriverEligibility::NotEnrolled,
        DriverEligibility::Engaged,
    ] {
        assert_eq!(r.available(0, &|_| hidden).count(), 0);
    }
    assert!(r.revoke(1));
    assert!(!r.revoke(1));
    assert_eq!(r.status(1, 0), ShiftStatus::OffShift);
}

#[test]
fn time_in_transit_shortens_a_position_life() {
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let update = send(&mut r, 1, fix(1, epoch, 1, 1_000, STATION), 21_000).unwrap();
    assert_eq!((update.received_ms, update.expires_ms), (21_000, 31_000));
}

#[test]
fn presence_expires_on_the_server_clock_without_cleanup() {
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    // Taken at 1 s, received at 3 s, by a device whose clock runs 40 s ahead.
    let ahead = RawObservation {
        observed_at_ms: UTC + 41_000,
        ..fix(1, epoch, 1, 1_000, STATION)
    };
    let update = send(&mut r, 1, ahead, 3_000).unwrap();
    assert_eq!((update.received_ms, update.expires_ms), (3_000, 33_000));
    assert_eq!(r.status(1, 32_999), ShiftStatus::Present);
    assert_eq!(r.status(1, 33_000), ShiftStatus::NoPosition);
    assert!(visible(&r, 33_000).is_empty());
    // The shift survives a tunnel, and the next fix restores the position.
    assert_eq!(r.prune(33_000), 0);
    send(&mut r, 1, fix(1, epoch, 2, 90_000, ARTS), 90_000).unwrap();
    assert_eq!(visible(&r, 90_000), [1]);
}

#[test]
fn an_idle_shift_ends_but_contact_without_a_usable_fix_keeps_it_open() {
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    let mut indoors = fix(1, epoch, 2, 599_999, STATION);
    indoors.quality.horizontal_accuracy_m = 900;
    assert_eq!(send(&mut r, 1, indoors, 599_999), Err(PoorAccuracy));
    assert_eq!(r.status(1, 1_199_998), ShiftStatus::NoPosition);
    assert_eq!(r.status(1, 1_199_999), ShiftStatus::OffShift);
    let late = fix(1, epoch, 3, 1_199_999, STATION);
    assert_eq!(send(&mut r, 1, late, 1_199_999), Err(NoActiveShift));
    // An idle shift does not block another device.
    let new = Caller {
        device: [0xBB; 32],
        ..driver(1)
    };
    let started = begin(&mut r, &new, 2, OnConflict::Refuse, 1_199_999).unwrap();
    assert_eq!(started.fenced, None);
    assert_eq!(r.prune(1_799_999), 1);
}

#[test]
fn device_clock_limits() {
    let limits = [
        (0, 29_999, None),
        (0, 30_000, Some(Stale)),
        (90_000, 30_000, None),
        (90_001, 30_000, Some(DeviceClock)),
        (u64::MAX - UTC, 30_000, Some(DeviceClock)),
    ];
    for (observed, received, error) in limits {
        let mut r = registry();
        let epoch = start(&mut r, 1, 0);
        let raw = RawObservation {
            observed_at_ms: UTC + observed,
            ..fix(1, epoch, 1, 0, STATION)
        };
        assert_eq!(
            send(&mut r, 1, raw, received).err(),
            error,
            "{observed} {received}"
        );
    }
}

#[test]
fn device_clock_steps_and_drift() {
    // The wall clock goes back 20 s. The monotonic clock keeps the order.
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    let stepped = RawObservation {
        observed_at_ms: UTC - 10_000,
        ..fix(1, epoch, 2, 10_000, STATION)
    };
    send(&mut r, 1, stepped, 10_000).unwrap();
    // Dropping the monotonic field would avoid the drift check.
    let dropped = RawObservation {
        device_monotonic_ms: None,
        ..fix(1, epoch, 3, 11_000, STATION)
    };
    assert_eq!(send(&mut r, 1, dropped, 11_000), Err(DeviceClock));
    // A reboot restarts that clock, so it needs a new shift.
    let reboot = RawObservation {
        device_monotonic_ms: Some(50),
        ..fix(1, epoch, 4, 12_000, STATION)
    };
    assert_eq!(send(&mut r, 1, reboot, 12_000), Err(NotNewer));
    // Claiming that a minute passed in 3 s would hide a jump.
    let fast = RawObservation {
        device_monotonic_ms: Some(5_072_000),
        ..fix(1, epoch, 5, 15_000, ARTS)
    };
    assert_eq!(send(&mut r, 1, fast, 15_000), Err(DeviceClock));
    // A delayed fix with a wall clock that hides the delay.
    let delayed = RawObservation {
        observed_at_ms: UTC + 60_000,
        ..fix(1, epoch, 6, 20_000, STATION)
    };
    assert_eq!(send(&mut r, 1, delayed, 60_000), Err(Stale));
    send(&mut r, 1, fix(1, epoch, 7, 61_000, STATION), 61_000).unwrap();
}

#[test]
fn without_a_monotonic_clock_the_wall_clock_must_advance() {
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let wall = |seq, ms| RawObservation {
        device_monotonic_ms: None,
        ..fix(1, epoch, seq, ms, STATION)
    };
    send(&mut r, 1, wall(1, 1_000), 1_000).unwrap();
    assert_eq!(send(&mut r, 1, wall(2, 1_000), 1_000), Err(NotNewer));
    assert_eq!(send(&mut r, 1, wall(3, 500), 2_000), Err(NotNewer));
    send(&mut r, 1, wall(4, 2_500), 2_500).unwrap();
}

#[test]
fn server_clock_anomalies_fail_closed() {
    let mut r = registry();
    let epoch = park(&mut r, 1, 100_000, STATION);
    // Backwards monotonic time is a caller bug. Nothing is written or shown.
    assert_eq!(
        send(&mut r, 1, fix(1, epoch, 2, 99_000, STATION), 99_000),
        Err(ServerClock)
    );
    assert!(visible(&r, 99_999).is_empty());
    // The server's Unix time steps back an hour. Expiry does not move.
    let stepped = ServerTime {
        monotonic_ms: 105_000,
        utc_ms: UTC + 105_000 - 3_600_000,
    };
    let seen = fix(1, epoch, 2, 105_000, STATION).try_into().unwrap();
    assert_eq!(r.observe(&driver(1), &seen, stepped), Err(DeviceClock));
    assert_eq!(visible(&r, 129_999), [1]);
    assert!(visible(&r, 130_000).is_empty());
    // A leap forward expires everything.
    assert!(visible(&r, u64::MAX).is_empty());
}

#[test]
fn untrusted_fixes_withdraw_the_position_and_poor_ones_let_it_expire() {
    type Change = fn(&mut LocationQuality);
    let cases: [(Change, PresenceError, usize); 3] = [
        (|q| q.mock_reported = Some(true), MockLocation, 0),
        (|q| q.approximate = true, ApproximateLocation, 0),
        (|q| q.horizontal_accuracy_m = 41, PoorAccuracy, 1),
    ];
    for (change, error, left) in cases {
        let mut r = registry();
        let epoch = park(&mut r, 1, 0, STATION);
        let mut raw = fix(1, epoch, 2, 1_000, STATION);
        change(&mut raw.quality);
        assert_eq!(send(&mut r, 1, raw, 1_000), Err(error));
        assert_eq!(visible(&r, 1_000).len(), left);
        assert!(visible(&r, 30_000).is_empty());
    }
    let mut r = registry();
    let epoch = start(&mut r, 1, 0);
    let mut limit = fix(1, epoch, 1, 0, STATION);
    limit.quality.horizontal_accuracy_m = 40;
    limit.quality.mock_reported = None;
    send(&mut r, 1, limit, 0).unwrap();
}

#[test]
fn movement_limit_uses_time_between_fixes_and_accuracy() {
    // 10 s at 45 m/s plus two 8 m radii is 466 m.
    for (metres, error) in [(455, None), (475, Some(ImplausibleMovement))] {
        let mut r = registry();
        let epoch = park(&mut r, 1, 0, STATION);
        let p = north(STATION, metres);
        // One second between arrivals makes no difference.
        let mut r2 = registry();
        let late = start(&mut r2, 1, 0);
        send(&mut r2, 1, fix(1, late, 1, 0, STATION), 9_000).unwrap();
        assert_eq!(
            send(&mut r2, 1, fix(1, late, 2, 10_000, p), 10_000).err(),
            error
        );
        assert_eq!(
            send(&mut r, 1, fix(1, epoch, 2, 10_000, p), 10_000).err(),
            error
        );
    }
}

#[test]
fn a_refused_jump_keeps_the_old_position_and_recovers() {
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    assert_eq!(
        send(&mut r, 1, fix(1, epoch, 2, 1_000, PORT), 1_000),
        Err(ImplausibleMovement)
    );
    let kept = r.available(1_000, &all).next().unwrap();
    assert_eq!(kept.position, place(STATION));
    // KNOWN LIMIT: positions are not kept past 30 s, so neither is the check.
    send(&mut r, 1, fix(1, epoch, 3, 30_000, PORT), 30_000).unwrap();
}

#[test]
fn memory_is_bounded_by_open_shifts() {
    let rules = PresenceRules {
        max_sessions: 3,
        ..PresenceRules::provisional()
    };
    let mut r = PresenceRegistry::new(MARKET, rules, 0).unwrap();
    // Many past shifts leave nothing behind.
    for ms in 0..1_000 {
        let epoch = park(&mut r, 9, ms, STATION);
        r.stop(&driver(9), session(9), epoch.get(), at(ms)).unwrap();
    }
    assert!(r.is_empty());
    for id in 1..=3 {
        park(&mut r, id, 1_000, STATION);
    }
    assert_eq!(
        begin(&mut r, &driver(4), 4, OnConflict::Replace, 1_000),
        Err(AtCapacity)
    );
    assert_eq!(r.len(), 3);
    // A driver already counted can restart, and idle shifts make room.
    begin(&mut r, &driver(1), 1, OnConflict::Refuse, 2_000).unwrap();
    begin(&mut r, &driver(4), 4, OnConflict::Refuse, 601_000).unwrap();
    // Any number of observations uses one fixed-size record.
    assert!(
        size_of::<DriverSession>() <= 256,
        "{}",
        size_of::<DriverSession>()
    );
}

#[test]
fn unsafe_rules_are_refused() {
    let ok = PresenceRules::provisional();
    for rules in [
        PresenceRules { ttl_ms: 0, ..ok },
        PresenceRules {
            max_age_ms: 0,
            ..ok
        },
        PresenceRules {
            max_age_ms: ok.ttl_ms + 1,
            ..ok
        },
        PresenceRules {
            max_accuracy_m: 0,
            ..ok
        },
        PresenceRules {
            max_speed_m_s: 0,
            ..ok
        },
        PresenceRules {
            idle_ms: ok.ttl_ms - 1,
            ..ok
        },
        PresenceRules {
            max_sessions: 0,
            ..ok
        },
    ] {
        assert_eq!(
            PresenceRegistry::new(MARKET, rules, 0).err(),
            Some(InvalidRules)
        );
    }
}

/// Uses the real booking rules in huber-core.
#[test]
fn losing_presence_never_releases_a_confirmed_booking() {
    let quote: FareQuote =
        serde_json::from_str(include_str!("../../../fixtures/lancaster.json")).unwrap();
    let terms = |request, passenger| RideAgreement {
        request,
        passenger,
        driver: 1,
        quote,
        deadline: 20,
    };
    let mut market = Market::new(quote.sheet);
    market
        .publish(
            1,
            Sample {
                seq: 1,
                at: 0,
                lat: 39.4669,
                lon: -0.3774,
            },
        )
        .unwrap();
    market.request(terms(1, 1)).unwrap();
    let steps = [
        Phase::Searching,
        Phase::Offered,
        Phase::Accepted,
        Phase::ReservationPending,
        Phase::Confirmed,
    ];
    for phase in steps {
        market
            .transition(1, market.ride(1).unwrap().revision, phase)
            .unwrap();
    }
    let engaged = |market: &Market| match market.ride(1).unwrap().holds() {
        Holds::Both => DriverEligibility::Engaged,
        _ => DriverEligibility::Eligible,
    };

    let mut r = registry();
    let epoch = park(&mut r, 1, 0, STATION);
    assert_eq!(r.available(0, &|_| engaged(&market)).count(), 0);
    let before = market.ride(1).unwrap().clone();

    // Expiry, replacement by another phone, stop, revocation and a new shift.
    market.advance(3_600);
    assert_eq!(r.status(1, 30_000), ShiftStatus::NoPosition);
    let phone = Caller {
        device: [0xBB; 32],
        ..driver(1)
    };
    let moved = r
        .start(
            &phone,
            engaged(&market),
            session(2),
            OnConflict::Replace,
            at(31_000),
        )
        .unwrap();
    assert_eq!(moved.fenced, Some(epoch));
    r.stop(&phone, session(2), moved.epoch.get(), at(32_000))
        .unwrap();
    r.revoke(1);
    park(&mut r, 1, 33_000, STATION);

    assert_eq!(market.ride(1).unwrap(), &before);
    assert_eq!(before.phase, Phase::Confirmed);
    assert_eq!(engaged(&market), DriverEligibility::Engaged);
    assert_eq!(r.available(33_000, &|_| engaged(&market)).count(), 0);
}
