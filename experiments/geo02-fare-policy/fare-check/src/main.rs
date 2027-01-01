//! Repeats the Python results with the application's own `PriceSheet::quote` and a second,
//! separately written selection of policies A, C, D, E and H. Exits with a panic on any difference.
use huber_core::fare::{FareQuote, MeteredService, PriceSheet};
use std::{collections::BTreeMap, fs, path::Path};

type Route = (u32, u32, String); // metres, seconds, line

fn total(sheet: PriceSheet, metres: u32, seconds: u32) -> u64 {
    let estimate = MeteredService {
        metres,
        travel_seconds: seconds,
        billable_wait_seconds: 0,
    };
    sheet.quote(estimate).expect("fare").fare.total
}

/// Sort first, then scan, so this shares no structure with policy.py.
fn select(sheet: PriceSheet, routes: &[Route], percent: u64, by_fare: bool) -> Option<&Route> {
    let limit = u64::from(routes.iter().map(|r| r.1).min()?) * (100 + percent);
    let mut allowed: Vec<_> = routes
        .iter()
        .filter(|r| u64::from(r.1) * 100 <= limit)
        .collect();
    allowed.sort_by(|a, b| {
        let price = |r: &Route| {
            if by_fare {
                total(sheet, r.0, r.1)
            } else {
                u64::from(r.0)
            }
        };
        let other = |r: &Route| if by_fare { r.0 } else { 0 };
        (price(a), a.1, other(a), &a.2).cmp(&(price(b), b.1, other(b), &b.2))
    });
    allowed.first().copied()
}

fn main() {
    let here = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let read = |p: &str| fs::read_to_string(here.join(p)).unwrap_or_else(|e| panic!("{p}: {e}"));
    let fixture: FareQuote =
        serde_json::from_str(&read("../../fixtures/lancaster.json")).expect("fixture");
    let sheet = fixture.sheet;

    let vectors: serde_json::Value = serde_json::from_str(&read("vectors.json")).expect("vectors");
    let cases = vectors["cases"].as_array().expect("cases");
    for case in cases {
        let routes: Vec<Route> = serde_json::from_value(case["routes"].clone()).expect("routes");
        let chosen = select(sheet, &routes, 15, true);
        assert_eq!(
            chosen.map(|r| r.2.as_str()),
            case["chosen"].as_str(),
            "{case}"
        );
        let price = chosen.map(|r| total(sheet, r.0, r.1));
        assert_eq!(price, case["total"].as_u64(), "{case}");
    }

    let mut trips: BTreeMap<String, Vec<Route>> = BTreeMap::new();
    for line in read("data/valencia-candidates.txt").lines() {
        let f: Vec<&str> = line.split(' ').collect();
        let (metres, seconds) = (f[4].parse().unwrap(), f[5].parse().unwrap());
        if f[7] == "0" && ["alternates", "shortest"].contains(&f[2]) {
            trips
                .entry(f[1].into())
                .or_default()
                .push((metres, seconds, String::new()));
        }
    }

    let table = read("results/valencia-by-trip.csv");
    let mut rows = table.lines().map(|l| l.split(',').collect::<Vec<_>>());
    let head = rows.next().expect("header");
    let column = |name: &str| head.iter().position(|h| *h == name).expect("column");
    let mut compared = 0;
    for row in rows {
        let routes = &trips[row[0]];
        let number = |name: String| row[column(&name)].parse::<u64>().expect("number");
        let fastest = select(sheet, routes, 0, false).unwrap();
        let cap = total(sheet, fastest.0, fastest.1);
        for (policy, percent, by_fare) in [
            ("A", 0, false),
            ("C", 15, false),
            ("D", 15, true),
            ("E", 10, true),
            ("H", 15, false),
        ] {
            let r = select(sheet, routes, percent, by_fare).unwrap();
            let mut price = total(sheet, r.0, r.1);
            if policy == "H" {
                price = price.min(cap);
            }
            let python = ["metres", "seconds", "fare"].map(|f| number(format!("{policy}_{f}")));
            assert_eq!(
                [r.0.into(), r.1.into(), price],
                python,
                "{policy} {}",
                row[0]
            );
            compared += 1;
        }
    }

    // Python's fare function on random sheets, written by fare_cases.py.
    let random: Vec<[u64; 8]> = serde_json::from_str(&read("data/fare-cases.json")).expect("cases");
    for [base, km, minute, minimum, bps, metres, seconds, expected] in &random {
        let mut s = sheet;
        s.base = *base as u32;
        s.distance.rate = *km as u32;
        s.travel.rate = *minute as u32;
        s.minimum = *minimum as u32;
        s.fee_bps = *bps as u16;
        assert_eq!(total(s, *metres as u32, *seconds as u32), *expected);
    }
    println!(
        "Rust agrees: {} shared cases, {compared} choices on {} trips, {} random fares",
        cases.len(),
        trips.len(),
        random.len()
    );
}
