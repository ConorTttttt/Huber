//! Experimental Valhalla and Photon adapters for the `huber-geo` ports.
//!
//! **Nothing uses this crate yet.** On 2026-12-31 the maintainer selected both providers for
//! experimental work and synthetic demonstrations only (ADR-005). Call the adapters only
//! through `huber_geo::checked_route`, `quote_route`, `search` and `reverse`, which hold the
//! service-area and snap rules.
//!
//! Every failure is a fixed code. There is no retry, cache, second provider or straight-line
//! fallback. Calls block for up to the configured deadline.
mod http;
mod photon;
mod valhalla;

pub use http::{Limits, Origin};
pub use photon::PhotonGeocoder;
pub use valhalla::ValhallaRouter;

use huber_core::fare::MarketplaceId;
use huber_geo::{ErrorCode, Provider};

/// Trusted Market configuration for one provider. Never build it from a request.
#[derive(Clone, Debug)]
pub struct ProviderConfig {
    pub origin: Origin,
    pub market: MarketplaceId,
    /// Stamped on every answer. The ID must be the adapter's `ID` and the software version
    /// must be what the provider reports. The map version cannot be checked, see [`Reported`].
    pub provider: Provider,
    pub limits: Limits,
}

/// What the running provider says about itself.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reported {
    pub software_version: String,
    /// When the graph was built (Valhalla, Unix seconds) or the data was exported (Photon,
    /// RFC 3339). Neither names the map file, so an operator has to compare it with the
    /// deployment record.
    pub data_time: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SetupError {
    /// The origin is not a loopback or private address.
    ForbiddenOrigin,
    /// A limit, provider ID or language is outside its accepted range.
    InvalidConfig,
    /// The provider runs a version other than the configured one.
    VersionMismatch,
    Provider(ErrorCode),
}

fn check_version(config: &ProviderConfig, reported: Reported) -> Result<Reported, SetupError> {
    if reported.software_version == config.provider.software_version() {
        Ok(reported)
    } else {
        Err(SetupError::VersionMismatch)
    }
}
