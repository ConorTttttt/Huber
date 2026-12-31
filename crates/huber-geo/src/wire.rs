use huber_core::fare::MarketplaceId;
use serde::{Deserialize, Deserializer, de::Error as _};

/// The complete set of failures that may leave this boundary.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    AuthenticationFailed,
    AuthorisationFailed,
    ExcessiveSnapDistance,
    IdenticalEndpoints,
    InvalidCoordinates,
    InvalidRequest,
    MalformedResponse,
    NoRoute,
    OutsideServiceArea,
    PayloadTooLarge,
    ProviderAuthenticationFailed,
    ProviderAuthorisationFailed,
    ProviderRateLimited,
    ProviderUnavailable,
    RateLimited,
    Timeout,
    UnsupportedMediaType,
}

impl ErrorCode {
    /// Status proposed by the contract for an optional HTTP facade.
    pub fn http_status(self) -> u16 {
        match self {
            Self::InvalidRequest | Self::InvalidCoordinates => 400,
            Self::AuthenticationFailed => 401,
            Self::AuthorisationFailed => 403,
            Self::PayloadTooLarge => 413,
            Self::UnsupportedMediaType => 415,
            Self::OutsideServiceArea
            | Self::IdenticalEndpoints
            | Self::ExcessiveSnapDistance
            | Self::NoRoute => 422,
            Self::RateLimited => 429,
            Self::MalformedResponse
            | Self::ProviderAuthenticationFailed
            | Self::ProviderAuthorisationFailed => 502,
            Self::ProviderUnavailable | Self::ProviderRateLimited => 503,
            Self::Timeout => 504,
        }
    }
}

/// Accept only the canonical decimal form, so one market has one spelling.
pub fn parse_marketplace_id(text: &str) -> Result<MarketplaceId, ErrorCode> {
    let canonical =
        text.bytes().all(|b| b.is_ascii_digit()) && (text == "0" || !text.starts_with('0'));
    text.parse()
        .ok()
        .filter(|_| canonical)
        .ok_or(ErrorCode::InvalidRequest)
}

pub(crate) fn marketplace_id<'de, D: Deserializer<'de>>(d: D) -> Result<MarketplaceId, D::Error> {
    parse_marketplace_id(&String::deserialize(d)?)
        .map_err(|_| D::Error::custom("marketplace_id is not a canonical u64"))
}

/// Round a provider's decimal, already in metres or seconds, up to a whole unit.
///
/// Takes the JSON number's text because an `f64` can lose the fraction that decides
/// the result. Rejects negative, non-finite and out-of-range values without clamping.
pub fn ceil_metric(text: &str, allow_zero: bool) -> Result<u32, ErrorCode> {
    ceil_decimal(text)
        .filter(|&n| allow_zero || n > 0)
        .ok_or(ErrorCode::MalformedResponse)
}

fn ceil_decimal(text: &str) -> Option<u32> {
    // serde_json has the exact number grammar, so use it before splitting by hand.
    // Surrounding whitespace is legal JSON but is not part of a number.
    if text.trim() != text
        || !serde_json::from_str::<serde_json::Value>(text)
            .ok()?
            .is_number()
    {
        return None;
    }
    let (negative, text) = match text.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, text),
    };
    let (mantissa, exponent) = text.split_once(['e', 'E']).unwrap_or((text, "0"));
    let (whole, fraction) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let digits = [whole, fraction].concat();
    let significant = digits.trim_start_matches('0');
    if significant.is_empty() {
        return Some(0);
    }
    if negative {
        return None;
    }
    // Number of significant digits before the decimal point.
    let leading = i64::try_from(digits.len() - significant.len()).ok()?;
    let point = i64::try_from(whole.len())
        .ok()?
        .checked_sub(leading)?
        .checked_add(exponent.parse().ok()?)?;
    if point <= 0 {
        return Some(1);
    }
    if point > 10 {
        return None;
    }
    let point = point as usize;
    let split = point.min(significant.len());
    let integer: u64 = format!("{:0<point$}", &significant[..split]).parse().ok()?;
    let round_up = significant[split..].bytes().any(|b| b != b'0');
    u32::try_from(integer + u64::from(round_up)).ok()
}

/// Identifies the inputs behind a result. Values come from trusted configuration.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(try_from = "RawProvider")]
pub struct Provider {
    id: String,
    software_version: String,
    map_dataset_version: String,
    map_attribution: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawProvider {
    id: String,
    software_version: String,
    map_dataset_version: String,
    map_attribution: String,
}

impl TryFrom<RawProvider> for Provider {
    type Error = &'static str;
    fn try_from(raw: RawProvider) -> Result<Self, Self::Error> {
        let token = |s: &str| {
            s.len() <= 128
                && s.starts_with(|c: char| c.is_ascii_alphanumeric())
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._:+-".contains(&b))
        };
        if ![&raw.id, &raw.software_version, &raw.map_dataset_version]
            .into_iter()
            .all(|s| token(s))
            || !is_label(&raw.map_attribution, 512)
        {
            return Err("invalid provider metadata");
        }
        Ok(Self {
            id: raw.id,
            software_version: raw.software_version,
            map_dataset_version: raw.map_dataset_version,
            map_attribution: raw.map_attribution,
        })
    }
}

impl Provider {
    pub fn id(&self) -> &str {
        &self.id
    }
    pub fn software_version(&self) -> &str {
        &self.software_version
    }
    pub fn map_dataset_version(&self) -> &str {
        &self.map_dataset_version
    }
    /// Must be shown wherever the map data is shown.
    pub fn map_attribution(&self) -> &str {
        &self.map_attribution
    }
}

/// Non-blank text of at most `max` characters.
pub(crate) fn is_label(text: &str, max: usize) -> bool {
    !text.trim().is_empty() && text.chars().count() <= max
}
