//! GEO-02 routing and geocoding rules. Pure logic: no network, clock or logging.
//!
//! Nothing uses this crate yet. The Market will own the selected adapter and call
//! [`quote_route`] and the lookup functions. Every failure is a fixed [`ErrorCode`],
//! which cannot carry a distance, duration, fare, coordinate or provider message.
//!
//! The contract is the draft in `contracts/geo-02` and may still change.
mod geometry;
mod places;
mod recorded;
mod route;
mod wire;

pub use geometry::{Area, Geometry, LineString, Point, Polyline6};
pub use places::{Geocoder, LabelledPoint, ReverseResult, SearchResult, reverse, search};
pub use recorded::{RecordedGeocoder, RecordedRouter};
pub use route::{
    QuoteError, Route, RouteRequest, RoutedQuote, Router, RoutingProfile, Snap, checked_route,
    decode_route_response, quote_route,
};
pub use wire::{ErrorCode, Provider, ceil_metric, parse_marketplace_id};

use huber_core::fare::MarketplaceId;

/// Market configuration. The maintainer has not approved real values yet.
#[derive(Clone, Copy, Debug)]
pub struct ServiceRules {
    pub market: MarketplaceId,
    pub area: Area,
    /// Greatest accepted distance from a requested point to the road, inclusive.
    pub max_snap_metres: u32,
}
