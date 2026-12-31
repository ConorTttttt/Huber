use crate::{Area, ErrorCode, Point, Provider, ServiceRules, wire::is_label, wire::marketplace_id};
use huber_core::fare::MarketplaceId;
use serde::Deserialize;

const MAX_RESULTS: usize = 20;

/// Port for address lookup. The adapter owns transport and deadlines.
pub trait Geocoder {
    fn search(&self, text: &str, area: Area) -> Result<SearchResult, ErrorCode>;
    fn reverse(&self, point: Point) -> Result<ReverseResult, ErrorCode>;
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LabelledPoint {
    pub point: Point,
    pub label: String,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SearchResult {
    #[serde(deserialize_with = "marketplace_id")]
    pub marketplace_id: MarketplaceId,
    /// In provider rank order. Empty means no match, which is not a failure.
    pub results: Vec<LabelledPoint>,
    pub provider: Provider,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReverseResult {
    #[serde(deserialize_with = "marketplace_id")]
    pub marketplace_id: MarketplaceId,
    /// `null` means no label. The key itself is required.
    #[serde(deserialize_with = "Option::deserialize")]
    pub result: Option<LabelledPoint>,
    pub provider: Provider,
}

fn check<'a>(
    rules: &ServiceRules,
    market: MarketplaceId,
    area: &Area,
    places: impl IntoIterator<Item = &'a LabelledPoint>,
) -> Result<(), ErrorCode> {
    let valid = market == rules.market
        && places
            .into_iter()
            .all(|p| is_label(&p.label, 512) && area.contains(p.point));
    valid.then_some(()).ok_or(ErrorCode::MalformedResponse)
}

/// Find labelled points by text. The search area must lie inside the service area.
pub fn search(
    geocoder: &impl Geocoder,
    rules: &ServiceRules,
    text: &str,
    area: Area,
) -> Result<SearchResult, ErrorCode> {
    if !is_label(text, 256) {
        return Err(ErrorCode::InvalidRequest);
    }
    if !rules.area.contains_area(&area) {
        return Err(ErrorCode::OutsideServiceArea);
    }
    let found = geocoder.search(text.trim(), area)?;
    if found.results.len() > MAX_RESULTS {
        return Err(ErrorCode::MalformedResponse);
    }
    check(rules, found.marketplace_id, &area, &found.results)?;
    Ok(found)
}

/// Label one point inside the service area.
pub fn reverse(
    geocoder: &impl Geocoder,
    rules: &ServiceRules,
    point: Point,
) -> Result<ReverseResult, ErrorCode> {
    if !rules.area.contains(point) {
        return Err(ErrorCode::OutsideServiceArea);
    }
    let found = geocoder.reverse(point)?;
    check(rules, found.marketplace_id, &rules.area, &found.result)?;
    Ok(found)
}
