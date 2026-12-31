use crate::{ErrorCode, Geometry, Point, Provider, ServiceRules, wire::marketplace_id};
use huber_core::fare::{FareError, FareQuote, MarketplaceId, MeteredService, PriceSheet};
use serde::Deserialize;
use std::num::NonZeroU32;

/// Port for a road router. The adapter owns transport, deadlines and unit conversion.
pub trait Router {
    fn route(&self, from: Point, to: Point) -> Result<Route, ErrorCode>;
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RouteRequest {
    #[serde(deserialize_with = "marketplace_id")]
    pub marketplace_id: MarketplaceId,
    pub from: Point,
    pub to: Point,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Snap {
    pub point: Point,
    pub snap_distance_metres: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RoutingProfile {
    Auto,
    Taxi,
}

/// A provider's answer. Well formed, but not checked against a request until
/// [`checked_route`] accepts it.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Route {
    #[serde(deserialize_with = "marketplace_id")]
    pub marketplace_id: MarketplaceId,
    pub road_distance_metres: NonZeroU32,
    pub estimated_duration_seconds: NonZeroU32,
    pub from_snap: Snap,
    pub to_snap: Snap,
    pub geometry: Geometry,
    pub provider: Provider,
    pub routing_profile: RoutingProfile,
}

/// Decode a contract response. Anything that is not exactly a route or a known error
/// envelope is [`ErrorCode::MalformedResponse`].
pub fn decode_route_response(json: &str) -> Result<Route, ErrorCode> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Response {
        Success(Box<Route>),
        Failure(Envelope),
    }
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Envelope {
        error: Body,
    }
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Body {
        code: ErrorCode,
    }
    match serde_json::from_str(json) {
        Ok(Response::Success(route)) => Ok(*route),
        Ok(Response::Failure(envelope)) => Err(envelope.error.code),
        Err(_) => Err(ErrorCode::MalformedResponse),
    }
}

/// Route between two points and check that the answer belongs to them.
pub fn checked_route(
    router: &impl Router,
    rules: &ServiceRules,
    from: Point,
    to: Point,
) -> Result<Route, ErrorCode> {
    if !rules.area.contains(from) || !rules.area.contains(to) {
        return Err(ErrorCode::OutsideServiceArea);
    }
    if from.same_place(to) {
        return Err(ErrorCode::IdenticalEndpoints);
    }
    let route = router.route(from, to)?;
    if route.marketplace_id != rules.market {
        return Err(ErrorCode::MalformedResponse);
    }
    let (first, last) = route.geometry.ends();
    for (requested, snap, end) in [(from, route.from_snap, first), (to, route.to_snap, last)] {
        // Without the second test, a provider could report a small snap for a road
        // somewhere else and the passenger would be charged for that journey. The
        // allowance covers rounding and the sphere's error against the ellipsoid.
        let reported = f64::from(snap.snap_distance_metres);
        if !end.matches(snap.point)
            || requested.straight_line_metres(snap.point) > reported * 1.01 + 1.0
        {
            return Err(ErrorCode::MalformedResponse);
        }
        if snap.snap_distance_metres > rules.max_snap_metres {
            return Err(ErrorCode::ExcessiveSnapDistance);
        }
        if !rules.area.contains(snap.point) {
            return Err(ErrorCode::OutsideServiceArea);
        }
    }
    Ok(route)
}

/// A fare and the route it was calculated from.
#[derive(Clone, Debug, PartialEq)]
pub struct RoutedQuote {
    pub route: Route,
    pub quote: FareQuote,
}

#[derive(Debug, PartialEq)]
pub enum QuoteError {
    /// The price sheet belongs to another market.
    WrongMarket,
    Route(ErrorCode),
    Fare(FareError),
}

/// Quote a road route with the existing fare arithmetic. No route means no quote.
/// Waiting is billed separately, so the estimate has none.
pub fn quote_route(
    router: &impl Router,
    rules: &ServiceRules,
    sheet: PriceSheet,
    from: Point,
    to: Point,
) -> Result<RoutedQuote, QuoteError> {
    if sheet.market != rules.market {
        return Err(QuoteError::WrongMarket);
    }
    let route = checked_route(router, rules, from, to).map_err(QuoteError::Route)?;
    let quote = sheet
        .quote(MeteredService {
            metres: route.road_distance_metres.get(),
            travel_seconds: route.estimated_duration_seconds.get(),
            billable_wait_seconds: 0,
        })
        .map_err(QuoteError::Fare)?;
    Ok(RoutedQuote { route, quote })
}
