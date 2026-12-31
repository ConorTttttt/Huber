//! What a passenger can infer from coarse supply. Synthetic drivers in Valencia.
//! These tests describe specific attacks. They do not establish anonymity.
mod common;
use common::*;
use h3o::{CellIndex, LatLng, Resolution};
use huber_presence::*;
use serde_json::json;

fn center(cell: CellIndex) -> Position {
    let ll = LatLng::from(cell);
    place(((ll.lat() * 1e7) as i32, (ll.lng() * 1e7) as i32))
}
/// The cell of the station and four rings around it, about 10 km each way.
fn sweep() -> Vec<CellIndex> {
    place(STATION).cell(Resolution::Seven).grid_disk(4)
}
fn board(r: &PresenceRegistry, ms: u64, eta: Option<u32>) -> SupplyBoard {
    let mut b = SupplyBoard::new(SupplyRules::provisional()).unwrap();
    assert!(b.refresh(r, ms, &all, &|_| eta));
    b
}
fn answers(b: &SupplyBoard, ms: u64) -> Vec<CoarseSupplySummary> {
    sweep()
        .into_iter()
        .map(|c| b.summary(center(c), ms))
        .collect()
}
fn crowd(places: &[(i32, i32)]) -> PresenceRegistry {
    let mut r = registry();
    for (id, &p) in (1..).zip(places) {
        park(&mut r, id, 0, p);
    }
    r
}

#[test]
fn the_wire_form_has_only_coarse_fields() {
    let r = crowd(&[STATION; 3]);
    let summary = board(&r, 0, Some(299)).summary(place(STATION), 0);
    let area = place(STATION).cell(Resolution::Seven).to_string();
    assert_eq!(
        serde_json::to_value(&summary).unwrap(),
        json!({"area": area, "supply": "available", "eta": {"from_minutes": 4, "to_minutes": 6}})
    );
    // More drivers do not change it, so the count does not show.
    let more = crowd(&[STATION; 9]);
    assert_eq!(
        board(&more, 0, Some(299)).summary(place(STATION), 0),
        summary
    );
}

#[test]
fn zero_one_and_two_drivers_look_the_same_everywhere() {
    let empty = answers(&board(&registry(), 0, Some(60)), 0);
    for places in [
        &[STATION][..],
        &[STATION; 2],
        &[STATION, ARTS, PORT, AIRPORT],
    ] {
        assert_eq!(answers(&board(&crowd(places), 0, Some(60)), 0), empty);
    }
    assert!(
        empty
            .iter()
            .all(|s| s.supply() == SupplyTier::Limited && s.eta().is_none())
    );
}

#[test]
fn moving_inside_a_cell_changes_no_answer() {
    let home = place(STATION).cell(Resolution::Seven);
    let still = answers(&board(&crowd(&[STATION; 3]), 0, Some(300)), 0);
    // Every resolution 9 position in the cell, tens of metres to kilometres apart.
    let mut tried = 0;
    for child in home.children(Resolution::Nine) {
        let p = center(child);
        if p.cell(Resolution::Seven) != home {
            continue;
        }
        let (lat, lon) = p.degrees();
        let moved = ((lat * 1e7).round() as i32, (lon * 1e7).round() as i32);
        assert_eq!(
            answers(&board(&crowd(&[STATION, STATION, moved]), 0, Some(300)), 0),
            still
        );
        tried += 1;
    }
    assert!(tried >= 40);
}

#[test]
fn repeated_queries_in_one_period_reveal_one_table() {
    let mut r = registry();
    let epochs: Vec<_> = (1..=3).map(|id| park(&mut r, id, 0, STATION)).collect();
    let mut b = board(&r, 0, Some(60));
    let first = answers(&b, 0);
    // Drivers drive off and leave while someone polls every second.
    for ms in (1_000..60_000).step_by(1_000) {
        if ms == 20_000 {
            send(
                &mut r,
                1,
                fix(1, epochs[0], 2, ms, (STATION.0 - 70_000, STATION.1)),
                ms,
            )
            .unwrap();
            r.stop(&driver(2), session(2), epochs[1].get(), at(ms))
                .unwrap();
        }
        assert!(!b.refresh(&r, ms, &all, &|_| Some(600)));
        assert_eq!(answers(&b, ms), first);
    }
    // Without a new table the old one is withheld. Going back in time does not rebuild it.
    assert!(b.summary(place(STATION), 60_000).supply() == SupplyTier::Limited);
    assert!(b.refresh(&r, 60_000, &all, &|_| None));
    assert!(!b.refresh(&r, 59_999, &all, &|_| None));
}

#[test]
fn drivers_who_are_not_eligible_do_not_count() {
    let r = crowd(&[STATION; 3]);
    let mut b = SupplyBoard::new(SupplyRules::provisional()).unwrap();
    let one_busy = |id| {
        if id == 2 {
            DriverEligibility::Engaged
        } else {
            DriverEligibility::Eligible
        }
    };
    b.refresh(&r, 0, &one_busy, &|_| Some(60));
    assert_eq!(b.summary(place(STATION), 0).supply(), SupplyTier::Limited);
}

#[test]
fn arrival_buckets() {
    let bucket = |s| serde_json::to_value(EtaBucket::from_seconds(s)).unwrap();
    for (from, to, first, last) in [(0, 4, 0, 239), (4, 6, 240, 359), (18, 20, 1_080, 1_199)] {
        let expected = json!({"from_minutes": from, "to_minutes": to});
        assert_eq!((bucket(first), bucket(last)), (expected.clone(), expected));
    }
    assert_eq!(EtaBucket::from_seconds(1_200), None);
    assert_eq!(EtaBucket::from_seconds(u32::MAX), None);
}

#[test]
fn weak_supply_rules_are_refused() {
    let ok = SupplyRules::provisional();
    for rules in [
        SupplyRules {
            minimum_drivers: 2,
            ..ok
        },
        SupplyRules {
            release_ms: 0,
            ..ok
        },
    ] {
        assert_eq!(
            SupplyBoard::new(rules).err(),
            Some(PresenceError::InvalidRules)
        );
    }
}

/// KNOWN LIMIT. Two drivers who collude with a passenger learn when a third is in their
/// cell. No minimum count prevents this. A higher one only needs more accomplices.
#[test]
fn colluding_drivers_can_detect_one_more() {
    let alone = board(&crowd(&[STATION; 2]), 0, None).summary(place(STATION), 0);
    let joined = board(&crowd(&[STATION; 3]), 0, None).summary(place(STATION), 0);
    assert_ne!(alone, joined);
}

/// R05B section 7.4 as written: snap to the cell centre, search widening circles by exact
/// distance, tell `none` from `limited`, and give the nearest arrival in 2-minute buckets
/// with ±30 s of jitter. Straight lines at 25 km/h stand in for road times.
fn r05b(origin: Position, driver: Position) -> Option<f64> {
    let metres = origin.metres(driver);
    (metres <= 8_000.0).then_some(metres / (25.0 / 3.6))
}

/// How far a sweep of 61 cells narrows down one lone driver under each design.
#[test]
fn one_sweep_locates_a_lone_driver_under_r05b_but_not_here() {
    const STEP: i32 = 9_000; // About 100 m north, 77 m east.
    let origins: Vec<_> = sweep().into_iter().map(center).collect();
    let truth = place(ARTS);
    let bucket = |s: f64| (s / 120.0).floor() * 120.0;
    let seen: Vec<_> = origins
        .iter()
        .map(|&o| r05b(o, truth).map(bucket))
        .collect();

    let (mut all_places, mut tiers_only, mut with_eta) = (0, 0, 0);
    for y in -80..=80 {
        for x in -100..=100 {
            let guess = place((STATION.0 + y * STEP, STATION.1 + x * STEP));
            all_places += 1;
            let pairs = || origins.iter().map(|&o| r05b(o, guess)).zip(&seen);
            if pairs().all(|(g, s)| g.is_some() == s.is_some()) {
                tiers_only += 1;
                // Allow for the worst jitter on both sides.
                let fits = |g: f64, s: f64| g >= s - 60.0 && g < s + 180.0;
                with_eta += usize::from(pairs().all(|(g, s)| match (g, s) {
                    (Some(g), Some(s)) => fits(g, *s),
                    _ => true,
                }));
            }
        }
    }
    let km2 = |n: usize| n as f64 * 0.1001 * 0.0773;
    println!(
        "searched {:.0} km2, R05B tiers alone {:.2} km2, with arrival buckets {:.2} km2",
        km2(all_places),
        km2(tiers_only),
        km2(with_eta)
    );
    // Both are smaller than the resolution 7 cell that R05B meant to be the finest detail.
    let cell = truth.cell(Resolution::Seven).area_km2();
    println!("cell {cell:.2} km2");
    assert!(with_eta > 0 && km2(tiers_only) < cell && km2(with_eta) < cell);

    // Here the same driver changes nothing, so the sweep rules out no place at all.
    let here = |places: &[_]| answers(&board(&crowd(places), 0, Some(60)), 0);
    assert_eq!(here(&[ARTS]), here(&[]));
}
