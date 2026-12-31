use crate::{ProviderConfig, Reported, SetupError, check_version, http::Client};
use huber_geo::{
    ErrorCode, Geometry, Point, Polyline6, Route, Router, RoutingProfile, Snap, ceil_metric,
};
use serde::Deserialize;
use serde_json::{json, value::RawValue};
use std::num::NonZeroU32;

const EARTH_RADIUS_METRES: f64 = 6_371_008.8;
/// Valhalla cannot model a speed above 255 km/h, so a faster average means wrong units.
const MAX_METRES_PER_SECOND: f64 = 71.0;

/// Road routes from Valhalla's `/route`, with its `auto` costing.
pub struct ValhallaRouter {
    client: Client,
    config: ProviderConfig,
}

#[derive(Deserialize)]
struct Status {
    version: String,
    tileset_last_modified: u64,
}

#[derive(Deserialize)]
struct Success {
    trip: Trip,
}

#[derive(Deserialize)]
struct Trip {
    status: u32,
    units: String,
    summary: Summary,
    legs: Vec<Leg>,
}

/// The original number text, because rounding up needs the exact decimal.
#[derive(Deserialize)]
struct Summary {
    length: Box<RawValue>,
    time: Box<RawValue>,
}

#[derive(Deserialize)]
struct Leg {
    shape: String,
}

#[derive(Deserialize)]
struct Failure {
    error_code: u32,
}

impl ValhallaRouter {
    /// The `Provider` ID this adapter answers for.
    pub const ID: &str = "valhalla";

    /// Fails unless the provider answers now and runs the configured version.
    pub fn connect(config: ProviderConfig) -> Result<Self, SetupError> {
        if config.provider.id() != Self::ID {
            return Err(SetupError::InvalidConfig);
        }
        let client = Client::new(config.origin, config.limits)?;
        let router = Self { client, config };
        router.check()?;
        Ok(router)
    }

    /// Ask the provider for its version again, for example after it restarts.
    pub fn check(&self) -> Result<Reported, SetupError> {
        let status: Status = self.client.status().map_err(SetupError::Provider)?;
        let reported = Reported {
            software_version: status.version,
            data_time: status.tileset_last_modified.to_string(),
        };
        check_version(&self.config, reported)
    }
}

impl Router for ValhallaRouter {
    fn route(&self, from: Point, to: Point) -> Result<Route, ErrorCode> {
        let stop = |p: Point| json!({"lat": p.lat(), "lon": p.lon(), "type": "break"});
        // POST, because Valhalla logs the URL of a GET.
        let reply = self.client.post(
            "/route",
            &json!({
                "locations": [stop(from), stop(to)],
                "costing": "auto",
                "units": "kilometers",
                "shape_format": "polyline6",
                "directions_type": "none",
            }),
        )?;
        if !reply.ok {
            return Err(match reply.json::<Failure>()?.error_code {
                // Unconnected regions, no road near a point, no path.
                170 | 171 | 442 => ErrorCode::NoRoute,
                _ => ErrorCode::MalformedResponse,
            });
        }
        let Trip {
            status: 0,
            units,
            summary,
            legs,
        } = reply.json::<Success>()?.trip
        else {
            return Err(ErrorCode::MalformedResponse);
        };
        let Ok([leg]) = <[Leg; 1]>::try_from(legs) else {
            return Err(ErrorCode::MalformedResponse);
        };
        if units != "kilometers" {
            return Err(ErrorCode::MalformedResponse);
        }
        let road_distance_metres = positive(&kilometres_as_metres(summary.length.get())?)?;
        let estimated_duration_seconds = positive(summary.time.get())?;
        let line = Polyline6::try_from(leg.shape).map_err(|_| ErrorCode::MalformedResponse)?;
        let geometry = Geometry::Polyline6(line);
        let points = geometry.points();
        if !plausible(points, road_distance_metres, estimated_duration_seconds) {
            return Err(ErrorCode::MalformedResponse);
        }
        // `trip.locations` repeats the request. The road starts and ends where the shape does.
        let snap = |requested: Point, point: Point| Snap {
            point,
            snap_distance_metres: metres_between(requested, point).ceil() as u32,
        };
        Ok(Route {
            marketplace_id: self.config.market,
            road_distance_metres,
            estimated_duration_seconds,
            from_snap: snap(from, points[0]),
            to_snap: snap(to, points[points.len() - 1]),
            geometry,
            provider: self.config.provider.clone(),
            routing_profile: RoutingProfile::Auto,
        })
    }
}

fn positive(text: &str) -> Result<NonZeroU32, ErrorCode> {
    NonZeroU32::new(ceil_metric(text, false)?).ok_or(ErrorCode::MalformedResponse)
}

/// Multiply by 1,000 in the exponent, so no digit is lost before rounding up.
fn kilometres_as_metres(text: &str) -> Result<String, ErrorCode> {
    let (mantissa, exponent) = text.split_once(['e', 'E']).unwrap_or((text, "0"));
    exponent
        .parse::<i64>()
        .ok()
        .and_then(|e| e.checked_add(3))
        .map(|e| format!("{mantissa}e{e}"))
        .ok_or(ErrorCode::MalformedResponse)
}

/// The three parts of an answer must describe one journey. Otherwise a wrong distance could be
/// priced beside a correct-looking line.
fn plausible(points: &[Point], distance: NonZeroU32, duration: NonZeroU32) -> bool {
    let distance = f64::from(distance.get());
    let drawn: f64 = points.windows(2).map(|p| metres_between(p[0], p[1])).sum();
    (distance - drawn).abs() <= 25.0 + 0.05 * drawn
        && distance <= MAX_METRES_PER_SECOND * f64::from(duration.get())
}

/// Great-circle distance for checks and snaps. Never returned as a road distance.
fn metres_between(a: Point, b: Point) -> f64 {
    let (lat_a, lat_b) = (a.lat().to_radians(), b.lat().to_radians());
    let half_lat = ((lat_b - lat_a) / 2.0).sin();
    let half_lon = ((b.lon() - a.lon()).to_radians() / 2.0).sin();
    let h = half_lat * half_lat + lat_a.cos() * lat_b.cos() * half_lon * half_lon;
    2.0 * EARTH_RADIUS_METRES * h.sqrt().min(1.0).asin()
}
