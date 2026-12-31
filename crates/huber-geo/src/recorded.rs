//! Deterministic adapters for tests and offline development. They must be selected
//! explicitly and never stand in for a live provider that failed.
use crate::{Area, ErrorCode, Geocoder, Point, ReverseResult, Route, Router, SearchResult};

/// Replays outcomes for exact endpoint pairs, in the recorded direction only.
#[derive(Clone, Debug, Default)]
pub struct RecordedRouter(Vec<(Point, Point, Result<Route, ErrorCode>)>);

impl RecordedRouter {
    pub fn record(mut self, from: Point, to: Point, outcome: Result<Route, ErrorCode>) -> Self {
        self.0.push((from, to, outcome));
        self
    }
}

/// A missing recording says nothing about roads, so it is not `NoRoute`.
const NOT_RECORDED: ErrorCode = ErrorCode::ProviderUnavailable;

impl Router for RecordedRouter {
    fn route(&self, from: Point, to: Point) -> Result<Route, ErrorCode> {
        self.0
            .iter()
            .find(|(a, b, _)| (*a, *b) == (from, to))
            .map_or(Err(NOT_RECORDED), |(_, _, outcome)| outcome.clone())
    }
}

/// Replays outcomes for an exact search or point.
#[derive(Clone, Debug, Default)]
pub struct RecordedGeocoder {
    searches: Vec<(String, Area, Result<SearchResult, ErrorCode>)>,
    reverses: Vec<(Point, Result<ReverseResult, ErrorCode>)>,
}

impl RecordedGeocoder {
    pub fn record_search(
        mut self,
        text: &str,
        area: Area,
        outcome: Result<SearchResult, ErrorCode>,
    ) -> Self {
        self.searches.push((text.into(), area, outcome));
        self
    }

    pub fn record_reverse(
        mut self,
        point: Point,
        outcome: Result<ReverseResult, ErrorCode>,
    ) -> Self {
        self.reverses.push((point, outcome));
        self
    }
}

impl Geocoder for RecordedGeocoder {
    fn search(&self, text: &str, area: Area) -> Result<SearchResult, ErrorCode> {
        self.searches
            .iter()
            .find(|(t, a, _)| t == text && *a == area)
            .map_or(Err(NOT_RECORDED), |(_, _, outcome)| outcome.clone())
    }

    fn reverse(&self, point: Point) -> Result<ReverseResult, ErrorCode> {
        self.reverses
            .iter()
            .find(|(p, _)| *p == point)
            .map_or(Err(NOT_RECORDED), |(_, outcome)| outcome.clone())
    }
}
