//! Ask real local providers through the adapters and the Market's own rules.
//!
//! `smoke routes ADDRESS WEST SOUTH EAST NORTH MAX_SNAP_METRES < routes.jsonl`
//! `smoke places ADDRESS LANGUAGE < geocoding-lookups.json`
//!
//! `routes.jsonl` comes from `tools/geo-benchmark/export-contract.py`: the same provider's
//! answers, read by separate Python code. Every accepted route must be identical to them.
//! `geocoding-lookups.json` is in `fixtures/geo-02/valencia`. The area and snap limit are
//! experimental arguments, not policy. Output has no coordinate, address or search text.
use huber_core::fare::PriceSheet;
use huber_geo::*;
use huber_geo_providers::{Limits, Origin, PhotonGeocoder, ProviderConfig, ValhallaRouter};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    error::Error,
    io::{self, Read},
    time::{Duration, Instant},
};

type Outcome<T> = Result<T, Box<dyn Error>>;

#[derive(Deserialize)]
struct Line {
    from: Point,
    to: Point,
    response: Value,
}

#[derive(Deserialize)]
struct Lookups {
    search_area: Area,
    search: Vec<Lookup>,
    reverse: Vec<Lookup>,
}

/// Positions are `[longitude, latitude]`.
#[derive(Deserialize)]
struct Lookup {
    id: String,
    text: Option<String>,
    near: Option<[f64; 2]>,
    point: Option<[f64; 2]>,
    within_m: Option<f64>,
}

#[derive(Default)]
struct Report {
    counts: BTreeMap<String, usize>,
    millis: Vec<f64>,
}

impl Report {
    fn timed<T>(&mut self, call: impl FnOnce() -> T) -> T {
        let started = Instant::now();
        let result = call();
        self.millis.push(started.elapsed().as_secs_f64() * 1e3);
        result
    }

    fn count(&mut self, name: impl Into<String>) {
        *self.counts.entry(name.into()).or_default() += 1;
    }

    fn print(mut self) {
        self.millis.sort_by(f64::total_cmp);
        let at = |p: usize| self.millis[(self.millis.len() * p).div_ceil(100) - 1];
        println!(
            "{}",
            json!({"counts": self.counts, "latency_ms": {"p50": at(50), "p95": at(95), "max": at(100)}})
        );
    }
}

fn config(id: &str, version: &str, address: &str) -> Outcome<ProviderConfig> {
    Ok(ProviderConfig {
        origin: Origin::loopback(address.parse()?).map_err(|e| format!("{e:?}"))?,
        market: 1,
        provider: serde_json::from_value(json!({
            "id": id, "software_version": version, "map_dataset_version": "smoke-test",
            "map_attribution": "© OpenStreetMap contributors",
        }))?,
        limits: Limits {
            deadline: Duration::from_secs(5),
            max_in_flight: 1,
            max_per_second: 1000,
        },
    })
}

fn routes(address: &str, limits: &[String]) -> Outcome<bool> {
    let numbers = limits
        .iter()
        .map(|a| a.parse())
        .collect::<Result<Vec<f64>, _>>()?;
    let [west, south, east, north, snap] = numbers[..] else {
        return Err("expected WEST SOUTH EAST NORTH MAX_SNAP_METRES".into());
    };
    let rules = ServiceRules {
        market: 1,
        area: serde_json::from_value(
            json!({"west": west, "south": south, "east": east, "north": north}),
        )?,
        max_snap_metres: snap as u32,
    };
    let lancaster: Value = serde_json::from_str(include_str!("../../../fixtures/lancaster.json"))?;
    let sheet: PriceSheet = serde_json::from_value(lancaster["sheet"].clone())?;
    let router = ValhallaRouter::connect(config(ValhallaRouter::ID, "3.9.3", address)?)
        .map_err(|e| format!("{e:?}"))?;
    let reported = router.check().map_err(|e| format!("{e:?}"))?;
    println!(
        "valhalla {} graph built {}",
        reported.software_version, reported.data_time
    );

    let mut report = Report::default();
    let mut agreed = 0;
    let mut different = 0;
    for line in io::stdin().lines() {
        // A parse error can quote its input, so report only that it failed.
        let line: Line = serde_json::from_str(&line?).map_err(|_| "unreadable input line")?;
        let expected = decode_route_response(&line.response.to_string())
            .map_err(|_| "unreadable expected route")?;
        match report.timed(|| quote_route(&router, &rules, sheet, line.from, line.to)) {
            Ok(RoutedQuote { route, .. }) => {
                report.count("quoted");
                let same = route.road_distance_metres == expected.road_distance_metres
                    && route.estimated_duration_seconds == expected.estimated_duration_seconds
                    && route.geometry.points() == expected.geometry.points()
                    && route.from_snap == expected.from_snap
                    && route.to_snap == expected.to_snap;
                if same { agreed += 1 } else { different += 1 }
            }
            Err(QuoteError::Route(code)) => {
                report.count(format!("{code:?}"));
                // The harness got a usable answer, so these would be adapter faults.
                if matches!(
                    code,
                    ErrorCode::MalformedResponse
                        | ErrorCode::ProviderUnavailable
                        | ErrorCode::Timeout
                        | ErrorCode::NoRoute
                ) {
                    different += 1;
                }
            }
            Err(error) => return Err(format!("{error:?}").into()),
        }
    }
    println!("identical to the harness: {agreed}, different: {different}");
    report.print();
    Ok(agreed > 0 && different == 0)
}

fn places(address: &str, language: &str) -> Outcome<bool> {
    let mut text = String::new();
    io::stdin().read_to_string(&mut text)?;
    let lookups: Lookups = serde_json::from_str(&text)?;
    let rules = ServiceRules {
        market: 1,
        area: lookups.search_area,
        max_snap_metres: 0,
    };
    let geocoder = PhotonGeocoder::connect(config(PhotonGeocoder::ID, "1.3.0", address)?, language)
        .map_err(|e| format!("{e:?}"))?;
    let reported = geocoder.check().map_err(|e| format!("{e:?}"))?;
    println!(
        "photon {} data from {}",
        reported.software_version, reported.data_time
    );

    let mut report = Report::default();
    let mut failed = false;
    for lookup in &lookups.search {
        let text = lookup.text.as_deref().unwrap_or_default();
        match report.timed(|| search(&geocoder, &rules, text, rules.area)) {
            Err(code) => {
                failed = true;
                report.count(format!("search {code:?}"));
            }
            Ok(found) => {
                report.count("search answered");
                let (Some(near), Some(limit)) = (lookup.near, lookup.within_m) else {
                    continue;
                };
                let close = |p: &LabelledPoint| metres(near, p.point) <= limit;
                if found.results.first().is_some_and(close) {
                    report.count("search right place first");
                } else {
                    let later = found.results.iter().any(close);
                    println!(
                        "{}: right place {}",
                        lookup.id,
                        if later { "listed later" } else { "missing" }
                    );
                }
            }
        }
    }
    for lookup in &lookups.reverse {
        let [lon, lat] = lookup.point.ok_or("reverse lookup without a point")?;
        let point = Point::new(lat, lon).map_err(|_| "invalid reverse point")?;
        match report.timed(|| reverse(&geocoder, &rules, point)) {
            Ok(found) => report.count(if found.result.is_some() {
                "reverse labelled"
            } else {
                "reverse empty"
            }),
            Err(code) => {
                failed = true;
                report.count(format!("reverse {code:?}"));
            }
        }
    }
    report.print();
    Ok(!failed)
}

/// Flat-map distance, good enough for a tolerance of hundreds of metres.
fn metres([lon, lat]: [f64; 2], p: Point) -> f64 {
    let east = (p.lon() - lon) * lat.to_radians().cos();
    111_195.0 * east.hypot(p.lat() - lat)
}

fn main() -> Outcome<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let passed = match &args[..] {
        [mode, address, limits @ ..] if mode == "routes" => routes(address, limits)?,
        [mode, address, language] if mode == "places" => places(address, language)?,
        _ => return Err("expected `routes` or `places`, see the top of this file".into()),
    };
    if passed {
        Ok(())
    } else {
        Err("the smoke test failed".into())
    }
}
