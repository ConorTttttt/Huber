//! Check provider routes, exported in contract form, against the rules the Market will use.
//!
//! Reads JSON lines from `tools/geo-benchmark/export-contract.py` on stdin. The area and
//! snap limit are experimental arguments, not approved policy. Output has no coordinates.
//!
//! `check_routes WEST SOUTH EAST NORTH MAX_SNAP_METRES < routes.jsonl`
use huber_core::fare::PriceSheet;
use huber_geo::{
    Area, ErrorCode, Point, QuoteError, Route, Router, ServiceRules, decode_route_response,
    quote_route,
};
use serde::Deserialize;
use std::{collections::BTreeMap, error::Error, io};

#[derive(Deserialize)]
struct Line {
    from: Point,
    to: Point,
    response: serde_json::Value,
}

struct Answer(Result<Route, ErrorCode>);

impl Router for Answer {
    fn route(&self, _: Point, _: Point) -> Result<Route, ErrorCode> {
        self.0.clone()
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let args = std::env::args()
        .skip(1)
        .map(|a| a.parse())
        .collect::<Result<Vec<f64>, _>>()?;
    let [west, south, east, north, snap] = args[..] else {
        return Err("expected WEST SOUTH EAST NORTH MAX_SNAP_METRES".into());
    };
    if !(0.0..=f64::from(u32::MAX)).contains(&snap) || snap.fract() != 0.0 {
        return Err("the snap limit is a whole number of metres".into());
    }
    let corner = |lat, lon| Point::new(lat, lon).map_err(|_| "coordinate outside WGS84");
    let area = Area::new(corner(south, west)?, corner(north, east)?)
        .map_err(|_| "area is empty, inverted or wraps")?;
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("../../../fixtures/lancaster.json"))?;
    let sheet: PriceSheet = serde_json::from_value(fixture["sheet"].clone())?;
    let rules = ServiceRules {
        market: sheet.market,
        area,
        max_snap_metres: snap as u32,
    };

    let mut outcomes = BTreeMap::<String, usize>::new();
    for line in io::stdin().lines() {
        // A parse error can quote its input, so report only that it failed.
        let line: Line = serde_json::from_str(&line?).map_err(|_| "unreadable input line")?;
        let answer = Answer(decode_route_response(&line.response.to_string()));
        let outcome = match quote_route(&answer, &rules, sheet, line.from, line.to) {
            Ok(_) => "quoted".into(),
            Err(QuoteError::Route(code)) => format!("{code:?}"),
            Err(error) => format!("{error:?}"),
        };
        *outcomes.entry(outcome).or_default() += 1;
    }
    if outcomes.is_empty() {
        return Err("no routes to check".into());
    }
    println!("{}", serde_json::to_string_pretty(&outcomes)?);
    Ok(())
}
