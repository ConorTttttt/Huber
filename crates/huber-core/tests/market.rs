use huber_core::{
    fare::*,
    simulation::{Phase::*, *},
};

fn fixture() -> FareQuote {
    serde_json::from_str(include_str!("../../../fixtures/lancaster.json")).unwrap()
}
fn sheet() -> PriceSheet {
    fixture().sheet
}

#[test]
fn web_quote_parity() {
    let q = fixture();
    assert_eq!(q.sheet.quote(q.estimate), Ok(q));
}

const SERVICE: MeteredService = MeteredService {
    metres: 5000,
    travel_seconds: 600,
    billable_wait_seconds: 0,
};
fn terms(request: u64, passenger: u64, driver: u64) -> RideAgreement {
    RideAgreement {
        request,
        passenger,
        driver,
        quote: sheet().quote(SERVICE).unwrap(),
        deadline: 20,
    }
}
fn sample(seq: u64) -> Sample {
    Sample {
        seq,
        lat: 90.,
        lon: -180.,
        at: 0,
    }
}
fn market() -> Market {
    let mut m = Market::new(sheet());
    for driver in [1, 2] {
        m.publish(driver, sample(1)).unwrap();
    }
    m
}
fn steps(m: &mut Market, id: u64, states: &[Phase]) {
    for &s in states {
        m.transition(id, m.ride(id).unwrap().revision, s).unwrap();
    }
}
fn accepted(m: &mut Market, t: RideAgreement) {
    m.request(t).unwrap();
    steps(m, t.request, &[Searching, Offered, Accepted]);
}

#[test]
fn amounts_and_units() {
    let s = sheet();
    assert_eq!(
        s.quote(SERVICE).unwrap().fare,
        FareBreakdown {
            driver: 1155,
            cooperative: 23,
            total: 1178
        }
    );
    let short = MeteredService {
        metres: 0,
        travel_seconds: 0,
        billable_wait_seconds: 0,
    };
    assert_eq!(s.quote(short).unwrap().fare.total, 459);
    let wait = MeteredService {
        billable_wait_seconds: 1,
        ..SERVICE
    };
    assert_eq!(s.quote(wait).unwrap().fare.driver, 1156);
    for (decimals, value) in [(0, "7"), (2, "0.07"), (3, "0.007")] {
        assert_eq!(
            PaymentUnit { index: 9, decimals }.unit_map(7).unwrap()["9"],
            value
        );
    }
    assert_eq!(s.payment.unit_map(1178).unwrap()["0"], "11.78");
    assert_eq!(
        PaymentUnit {
            index: 0,
            decimals: 19
        }
        .unit_map(1),
        Err(FareError::InvalidSheet)
    );
    let mut extreme = s;
    extreme.distance.size = 1;
    extreme.distance.rate = u32::MAX;
    assert_eq!(
        extreme.quote(MeteredService {
            metres: u32::MAX,
            ..SERVICE
        }),
        Err(FareError::Overflow)
    );
}

#[test]
fn immutable_market_quote() {
    let mut m = market();
    let mut t = terms(1, 1, 1);
    t.quote.sheet.market = 2;
    assert_eq!(m.request(t), Err(Error::Invalid));
    t.quote.sheet = sheet();
    t.quote.fare.total -= 1;
    assert_eq!(m.request(t), Err(Error::Invalid));
    let valid = terms(1, 1, 1);
    m.request(valid).unwrap();
    m.request(valid).unwrap();
    assert_eq!(m.request(terms(1, 1, 2)), Err(Error::Conflict));
}

#[test]
fn competing_acceptances_in_both_delivery_orders() {
    for contender in [terms(2, 2, 1), terms(2, 1, 2)] {
        for (winner, loser) in [(1, 2), (2, 1)] {
            let mut m = market();
            accepted(&mut m, terms(1, 1, 1));
            accepted(&mut m, contender);
            assert_eq!(m.transition(winner, 3, Confirmed), Err(Error::Invalid));
            steps(&mut m, winner, &[ReservationPending]);
            assert_eq!(m.transition(loser, 3, ReservationPending), Err(Error::Busy));
            steps(&mut m, winner, &[Confirmed]);
            assert_eq!(m.transition(loser, 3, ReservationPending), Err(Error::Busy));
        }
    }
}

#[test]
fn cancellation_commit_and_delayed_duplicates() {
    for (first, late) in [(Cancelled, Confirmed), (Confirmed, Cancelled)] {
        let mut m = market();
        accepted(&mut m, terms(1, 1, 1));
        steps(&mut m, 1, &[ReservationPending]);
        m.connection(false);
        assert_eq!(m.transition(1, 4, Confirmed), Err(Error::Offline));
        m.connection(true);
        m.transition(1, 4, first).unwrap();
        m.advance(3);
        for msg in [late, first] {
            assert_eq!(m.transition(1, 4, msg), Err(Error::Stale));
        }
        assert_eq!(m.ride(1).unwrap().phase, first);
    }
}

#[test]
fn decline_and_expiry() {
    let mut m = market();
    m.request(terms(1, 1, 1)).unwrap();
    steps(&mut m, 1, &[Searching, Offered, Declined]);
    assert_eq!(m.transition(1, 3, Accepted), Err(Error::Invalid));
    accepted(&mut m, terms(2, 1, 1));
    steps(&mut m, 2, &[ReservationPending]);
    m.advance(20);
    assert_eq!(m.ride(2).unwrap().phase, Expired);
    assert_eq!(m.transition(2, 4, Confirmed), Err(Error::Stale));
}

#[test]
fn latest_only_and_ttl() {
    let mut m = market();
    m.publish(1, sample(3)).unwrap();
    assert_eq!(m.publish(1, sample(2)), Err(Error::Stale));
    for (lat, lon) in [(90.1, 0.), (0., 181.), (f64::NAN, 0.)] {
        assert_eq!(
            m.publish(
                1,
                Sample {
                    lat,
                    lon,
                    ..sample(4)
                }
            ),
            Err(Error::Invalid)
        );
    }
    m.advance(30);
    assert!(m.latest(1).is_none());
    assert_eq!(m.publish(1, sample(4)), Err(Error::Stale));
}

fn restart(m: Market) -> Market {
    let data = serde_json::to_string(&m).unwrap();
    assert!(!data.contains("lat"));
    drop(m);
    serde_json::from_str(&data).unwrap()
}

#[test]
fn offline_completion_recovery_and_payment() {
    let mut m = market();
    accepted(&mut m, terms(1, 1, 1));
    accepted(&mut m, terms(2, 2, 1));
    steps(&mut m, 1, &[ReservationPending, Confirmed]);
    let mut m = restart(m);
    assert!(m.latest(1).is_none());
    assert_eq!(m.ride(1).unwrap().phase, Confirmed);
    m.connection(false);
    steps(
        &mut m,
        1,
        &[
            DriverEnRoute,
            DriverArrived,
            PickupVerified,
            InProgress,
            Completed,
        ],
    );
    let mut m = restart(m);
    let pay = SettlementRequest {
        request: 1,
        measured: MeteredService {
            metres: 6000,
            ..SERVICE
        },
    };
    assert_eq!(m.execute(pay), Err(Error::Offline));
    m.connection(true);
    m.publish(1, sample(2)).unwrap();
    assert_eq!(m.transition(2, 3, ReservationPending), Err(Error::Busy));
    assert_eq!(m.ride(1).unwrap().settlement, None);
    m.reconcile(1, 10).unwrap();
    steps(&mut m, 2, &[ReservationPending, Confirmed]);
    let pending = m.execute(pay).unwrap();
    assert_eq!(m.execute(pay).unwrap(), pending);
    assert_eq!(
        m.execute(SettlementRequest {
            measured: SERVICE,
            ..pay
        }),
        Err(Error::Conflict)
    );
    let mut m = restart(m);
    assert_eq!(m.ride(1).unwrap().phase, SettlementPending);
    let result = m.accept_payment(1).unwrap();
    assert_eq!(m.accept_payment(1).unwrap(), result);
    assert_eq!(m.execute(pay).unwrap(), result);
    assert_eq!(m.ride(1).unwrap().phase, Settled);
}

#[test]
fn restart_after_lost_confirmation_response() {
    // Use a fresh test process and an explicitly flushed synthetic checkpoint.
    const KEY: &str = "HUBER_TEST_CHECKPOINT";
    if let Some(path) = std::env::var_os(KEY) {
        let mut recovered: Market = serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
        recovered.request(terms(1, 1, 1)).unwrap();
        assert_eq!(recovered.ride(1).unwrap().phase, Confirmed);
        assert_eq!(recovered.transition(1, 4, Cancelled), Err(Error::Stale));
        recovered.publish(1, sample(2)).unwrap();
        assert_eq!(
            recovered.transition(2, 3, ReservationPending),
            Err(Error::Busy)
        );
        return;
    }
    let mut m = market();
    accepted(&mut m, terms(1, 1, 1));
    accepted(&mut m, terms(2, 2, 1));
    steps(&mut m, 1, &[ReservationPending, Confirmed]);
    let path = std::env::temp_dir().join(format!("huber-test-{}.json", std::process::id()));
    let file = std::fs::File::create_new(&path).unwrap();
    serde_json::to_writer(&file, &m).unwrap();
    file.sync_all().unwrap();
    drop(file);
    drop(m);
    let status = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "restart_after_lost_confirmation_response"])
        .env(KEY, &path)
        .status()
        .unwrap();
    std::fs::remove_file(path).unwrap();
    assert!(status.success());
}

fn completed_market(contender: RideAgreement) -> Market {
    let mut m = market();
    accepted(&mut m, terms(1, 1, 1));
    accepted(&mut m, contender);
    steps(
        &mut m,
        1,
        &[
            ReservationPending,
            Confirmed,
            DriverEnRoute,
            DriverArrived,
            PickupVerified,
            InProgress,
            Completed,
        ],
    );
    m
}

#[test]
fn disputed_holds_survive_restart_and_reconciliation() {
    for contender in [terms(2, 2, 1), terms(2, 1, 2)] {
        let mut m = completed_market(contender);
        steps(&mut m, 1, &[Disputed]);
        let mut m = restart(m);
        m.publish(contender.driver, sample(2)).unwrap();
        m.reconcile(1, 11).unwrap();
        assert_eq!(m.transition(2, 3, ReservationPending), Err(Error::Busy));
        assert_eq!(m.ride(2).unwrap().phase, Accepted);
        assert_eq!(m.transition(1, 11, Cancelled), Err(Error::Invalid));
    }
}

#[test]
fn late_dispute_cannot_reclaim_rebooked_participants() {
    for contender in [terms(2, 2, 1), terms(2, 1, 2)] {
        for pending in [false, true] {
            let mut m = completed_market(contender);
            if pending {
                m.execute(SettlementRequest {
                    request: 1,
                    measured: SERVICE,
                })
                .unwrap();
            }
            steps(&mut m, 2, &[ReservationPending, Confirmed]);
            let r = m.ride(1).unwrap();
            let (phase, rev) = (r.phase, r.revision);
            assert_eq!(m.transition(1, rev, Disputed), Err(Error::Busy));
            assert_eq!(m.ride(1).unwrap().phase, phase);
            assert_eq!(m.ride(1).unwrap().revision, rev);
        }
    }
}

#[test]
fn hold_matrix_and_unsynced_override() {
    for (expected, phases) in [
        (
            Holds::Passenger,
            &[Requested, Searching, Offered, Accepted][..],
        ),
        (
            Holds::Both,
            &[
                ReservationPending,
                Confirmed,
                DriverEnRoute,
                DriverArrived,
                PickupVerified,
                InProgress,
                Disputed,
            ],
        ),
        (
            Holds::Released,
            &[
                Completed,
                SettlementPending,
                Settled,
                Cancelled,
                Declined,
                Expired,
            ],
        ),
    ] {
        for &phase in phases {
            let mut ride = Ride {
                terms: terms(1, 1, 1),
                phase,
                revision: 0,
                settlement: None,
                needs_sync: false,
            };
            assert_eq!(ride.holds(), expected, "{phase:?}");
            ride.needs_sync = true;
            assert_eq!(ride.holds(), Holds::Both, "{phase:?} awaiting sync");
        }
    }
}

#[test]
fn only_successful_precommit_release_allows_reassignment() {
    for outcome in [Cancelled, Expired, Confirmed] {
        let mut m = market();
        accepted(&mut m, terms(1, 1, 1));
        accepted(
            &mut m,
            RideAgreement {
                deadline: 25,
                ..terms(2, 2, 1)
            },
        );
        steps(&mut m, 1, &[ReservationPending]);
        if outcome != Expired {
            steps(&mut m, 1, &[outcome]);
        }
        m.advance(20);
        assert_eq!(m.ride(1).unwrap().phase, outcome);
        for delayed in [Cancelled, Confirmed] {
            assert_eq!(m.transition(1, 4, delayed), Err(Error::Stale));
        }
        if outcome == Confirmed {
            assert_eq!(m.transition(1, 5, Cancelled), Err(Error::Invalid));
            assert_eq!(m.transition(2, 3, ReservationPending), Err(Error::Busy));
        } else {
            steps(&mut m, 2, &[ReservationPending, Confirmed]);
        }
    }
}
