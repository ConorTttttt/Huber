use h3o::{LatLng, Resolution};
use int01::*;

fn beacon(driver: u64, point: Point) -> Presence {
    Presence {
        market: 1,
        driver,
        point,
        at: 10,
        seq: 1,
        available: true,
        accuracy_m: Some(5.),
    }
}
fn search(center: Point) -> Search {
    Search {
        center,
        market: 1,
        initial_m: 100,
        limit_m: 100,
        minimum: 1,
    }
}
fn ids(store: &Spatial, q: &Search, now: u64) -> Vec<u64> {
    store
        .discover(q, now, &|_| true, &Nearest)
        .unwrap()
        .into_iter()
        .map(|c| c.driver)
        .collect()
}
#[test]
fn coordinates_and_timestamps() {
    for (lat, lng) in [
        (91., 0.),
        (-91., 0.),
        (0., 181.),
        (0., -181.),
        (f64::NAN, 0.),
        (0., f64::INFINITY),
    ] {
        assert!(Point::new(lat, lng).is_err());
    }
    let p = Point::new(90., -180.).unwrap();
    assert_eq!(p.cell().resolution(), Resolution::Eight);
    let mut index = Spatial::default();
    let mut sample = beacon(1, p);
    assert!(index.publish(sample, 9).is_err());
    assert!(index.publish(sample, 40).is_err());
    sample.accuracy_m = Some(-0.1);
    assert!(index.publish(sample, 10).is_err());
}

#[test]
fn relocation_replay_expiry_and_withdrawal() {
    let a = Point::new(54., -2.8).unwrap();
    let b = Point::new(54.05, -2.8).unwrap();
    let mut index = Spatial::default();
    let first = beacon(1, a);
    index.publish(first, 10).unwrap();
    assert!(index.publish(first, 11).is_err());
    let next = Presence {
        point: b,
        seq: 2,
        at: 12,
        ..first
    };
    index.publish(next, 12).unwrap();
    assert!(index.publish(first, 12).is_err());
    assert!(index.publish(Presence { seq: 3, ..first }, 12).is_err());
    assert!(ids(&index, &search(a), 12).is_empty());
    assert_eq!(ids(&index, &search(b), 41), [1]);
    assert!(ids(&index, &search(b), 42).is_empty());
    assert_eq!(index.expire(42), 1);
    let fresh = Presence {
        at: 43,
        seq: 3,
        ..first
    };
    index.publish(fresh, 43).unwrap();
    index
        .publish(
            Presence {
                available: false,
                seq: 4,
                ..fresh
            },
            43,
        )
        .unwrap();
    assert!(ids(&index, &search(a), 43).is_empty());
    assert!(index.publish(fresh, 43).is_err());
}

#[test]
fn neighbours_and_boundary_filter() {
    let mut index = Spatial::default();
    let center = Point::new(54.0472, -2.7988).unwrap();
    let vertex = center.cell().boundary()[0];
    let left = Point::new(vertex.lat() - 0.00001, vertex.lng()).unwrap();
    let right = Point::new(vertex.lat() + 0.00001, vertex.lng()).unwrap();
    assert_ne!(left.cell(), right.cell());
    index.publish(beacon(1, right), 10).unwrap();
    let mut q = search(left);
    q.initial_m = 1;
    q.limit_m = 1;
    assert!(ids(&index, &q, 10).is_empty());
    q.limit_m = 4;
    assert_eq!(ids(&index, &q, 10), [1]);
}

#[test]
fn dateline_and_pentagons() {
    let mut index = Spatial::default();
    index
        .publish(beacon(7, Point::new(0., -179.9999).unwrap()), 10)
        .unwrap();
    assert_eq!(
        ids(&index, &search(Point::new(0., 179.9999).unwrap()), 10),
        [7]
    );
    for cell in Resolution::Eight.pentagons() {
        let mut store = Spatial::default();
        let point = |c| {
            let ll = LatLng::from(c);
            Point::new(ll.lat(), ll.lng()).unwrap()
        };
        let mut q = search(point(cell));
        q.limit_m = 2000;
        q.minimum = 6;
        for (i, c) in cell.grid_disk::<Vec<_>>(1).into_iter().enumerate() {
            store.publish(beacon(i as u64, point(c)), 10).unwrap();
        }
        assert_eq!(ids(&store, &q, 10).len(), 6);
    }
}

#[test]
fn eligibility_market_freshness_and_id_ties() {
    let center = Point::new(54., -2.8).unwrap();
    let mut index = Spatial::default();
    let q = search(center);
    for id in [3, 2, 1, 4] {
        index
            .publish(
                Presence {
                    market: if id == 4 { 2 } else { 1 },
                    at: if id == 1 { 9 } else { 10 },
                    ..beacon(id, center)
                },
                10,
            )
            .unwrap();
    }
    assert_eq!(ids(&index, &q, 10), [2, 3, 1]);
    assert_eq!(
        index.discover(&q, 10, &|id| id != 2, &Nearest).unwrap()[0].driver,
        3
    );
}
