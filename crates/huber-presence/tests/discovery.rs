//! Agreement with the merged GEO-01 index, and H3 boundaries.
mod common;
/// The merged GEO-01 source itself, without int01's database and server dependencies.
#[allow(dead_code)]
#[path = "../../int01/src/lib.rs"]
mod geo01;
use common::*;
use geo01::{Nearest, Point, Presence, PresenceStore, Search, Spatial};
use h3o::{LatLng, Resolution};
use huber_presence::*;

fn e7(ll: LatLng) -> (i32, i32) {
    (
        (ll.lat() * 1e7).round() as i32,
        (ll.lng() * 1e7).round() as i32,
    )
}
fn point(p: Position) -> Point {
    let (lat, lon) = p.degrees();
    Point::new(lat, lon).unwrap()
}
/// How WP2 can feed GEO-01. Seconds round down, so it never outlives the source.
fn to_geo01(u: &PresenceUpdate) -> Presence {
    Presence {
        market: MARKET,
        driver: u.driver,
        available: true,
        point: point(u.position),
        at: u.expires_ms.saturating_sub(30_000) / 1000,
        seq: u.order,
        accuracy_m: Some(u.horizontal_accuracy_m.into()),
    }
}
fn search(index: &Spatial, center: Position, limit_m: u32, now: u64) -> Vec<u64> {
    let q = Search {
        market: MARKET,
        center: point(center),
        initial_m: 1000,
        limit_m,
        minimum: 4,
    };
    let found = index.discover(&q, now, &|_| true, &Nearest).unwrap();
    found.into_iter().map(|c| c.driver).collect()
}

#[test]
fn fixed_point_matches_geo01_cells_and_distances() {
    let places = [
        AIRPORT,
        STATION,
        ARTS,
        PORT,
        (0, 1_800_000_000),
        (900_000_000, 0),
    ];
    for a in places.map(place) {
        assert_eq!(a.cell(Resolution::Eight), point(a).cell());
        for b in places.map(place) {
            assert_eq!(a.metres(b), point(a).metres(point(b)));
        }
    }
}

#[test]
fn updates_feed_the_geo01_index_across_moves_and_restarts() {
    let mut r = registry();
    let mut index = Spatial::default();
    let mut feed = |u: PresenceUpdate, ms: u64| index.publish(to_geo01(&u), ms / 1000).unwrap();
    for (id, p) in [(1, AIRPORT), (2, STATION), (3, ARTS), (4, PORT)] {
        let epoch = start(&mut r, id, 0);
        feed(send(&mut r, id, fix(id, epoch, 40, 0, p), 0).unwrap(), 0);
    }
    // Driver 2 restarts. The device sequence falls to 1, but GEO-01 still accepts it.
    let epoch = start(&mut r, 2, 5_000);
    feed(
        send(&mut r, 2, fix(2, epoch, 1, 5_500, ARTS), 5_500).unwrap(),
        5_500,
    );

    let center = place(ARTS);
    let mut expected: Vec<_> = r.available(5_500, &all).collect();
    expected.sort_by(|a, b| {
        let key = |u: &PresenceUpdate| center.metres(u.position);
        key(a)
            .total_cmp(&key(b))
            .then(b.received_ms.cmp(&a.received_ms))
    });
    let expected: Vec<_> = expected.iter().map(|u| u.driver).collect();
    assert_eq!(expected, [2, 3, 4, 1]);
    assert_eq!(search(&index, center, 20_000, 5), expected);
    // Only driver 2 is left at 30 s. At 35 s the index has dropped it, just before 35.5 s.
    assert_eq!(visible(&r, 30_000), [2]);
    assert_eq!(search(&index, center, 20_000, 30), [2]);
    assert!(search(&index, center, 20_000, 35).is_empty());
    assert_eq!(visible(&r, 35_499), [2]);
}

#[test]
fn a_driver_crossing_a_cell_edge_counts_once_on_the_correct_side() {
    let vertex = place(STATION).cell(Resolution::Seven).boundary()[0];
    let (lat, lon) = e7(vertex);
    let sides = [(lat - 200, lon), (lat + 200, lon)];
    assert_ne!(
        place(sides[0]).cell(Resolution::Seven),
        place(sides[1]).cell(Resolution::Seven)
    );

    let mut r = registry();
    let epochs: Vec<_> = (1..=3).map(|id| park(&mut r, id, 0, sides[0])).collect();
    let tiers = |r: &PresenceRegistry, ms| {
        let mut board = SupplyBoard::new(SupplyRules::provisional()).unwrap();
        board.refresh(r, ms, &all, &|_| None);
        sides.map(|p| board.summary(place(p), ms).supply())
    };
    assert_eq!(tiers(&r, 0), [SupplyTier::Available, SupplyTier::Limited]);
    for (id, epoch) in (1..=3).zip(epochs) {
        send(&mut r, id, fix(id, epoch, 2, 1_000, sides[1]), 1_000).unwrap();
        // While they straddle the edge no cell has three.
        let expected = [
            SupplyTier::Limited,
            [SupplyTier::Limited, SupplyTier::Available][usize::from(id == 3)],
        ];
        assert_eq!(tiers(&r, 1_000), expected);
    }
}

#[test]
fn pentagons_poles_and_the_antimeridian_work() {
    let mut places: Vec<_> = Resolution::Seven
        .pentagons()
        .map(|c| e7(c.into()))
        .collect();
    places.extend([
        (900_000_000, 0),
        (-900_000_000, 0),
        (0, 1_800_000_000),
        (0, -1_800_000_000),
    ]);
    for p in places {
        let mut r = registry();
        for id in 1..=3 {
            park(&mut r, id, 0, p);
        }
        let mut board = SupplyBoard::new(SupplyRules::provisional()).unwrap();
        board.refresh(&r, 0, &all, &|_| None);
        assert_eq!(board.summary(place(p), 0).supply(), SupplyTier::Available);
    }
    // One place with two spellings.
    let [east, west] = [(0, 1_800_000_000), (0, -1_800_000_000)].map(place);
    assert_eq!(east.cell(Resolution::Seven), west.cell(Resolution::Seven));
    assert!(east.metres(west) < 0.01);
    // A small step over the line is not a jump around the world.
    let mut r = registry();
    let epoch = park(&mut r, 1, 0, (0, 1_799_999_000));
    send(
        &mut r,
        1,
        fix(1, epoch, 2, 1_000, (0, -1_799_999_000)),
        1_000,
    )
    .unwrap();
}
