use crate::PresenceError;
use h3o::{CellIndex, LatLng, Resolution};
use serde::{Deserialize, Deserializer};
use std::fmt;

pub const SCHEMA_VERSION: u16 = 1;
/// A version 1 observation needs well under half of this.
pub const MAX_OBSERVATION_BYTES: usize = 1024;

const E7: f64 = 1e7;
const HIDDEN: &str = "[redacted]";

/// WGS84 position in units of 1e-7 degrees. No `Serialize` or `Display`, and `Debug`
/// hides the value.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Position {
    lat_e7: i32,
    lon_e7: i32,
}

impl fmt::Debug for Position {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(HIDDEN)
    }
}

impl Position {
    pub fn from_e7(lat_e7: i32, lon_e7: i32) -> Result<Self, PresenceError> {
        let valid = (-900_000_000..=900_000_000).contains(&lat_e7)
            && (-1_800_000_000..=1_800_000_000).contains(&lon_e7);
        valid
            .then_some(Self { lat_e7, lon_e7 })
            .ok_or(PresenceError::InvalidCoordinates)
    }

    /// Degrees. The caller becomes responsible for keeping them out of logs.
    pub fn degrees(self) -> (f64, f64) {
        (f64::from(self.lat_e7) / E7, f64::from(self.lon_e7) / E7)
    }

    fn lat_lng(self) -> LatLng {
        let (lat, lon) = self.degrees();
        LatLng::new(lat, lon).expect("range checked at construction")
    }

    pub fn cell(self, resolution: Resolution) -> CellIndex {
        self.lat_lng().to_cell(resolution)
    }

    /// Great-circle metres, the same measure as GEO-01. Never a road distance.
    pub fn metres(self, other: Self) -> f64 {
        self.lat_lng().distance_m(other.lat_lng())
    }
}

/// A random 128-bit name for one shift, written as 32 lowercase hex characters. It ties
/// messages to a shift. It is not a credential.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct SessionId(u128);

impl fmt::Debug for SessionId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(HIDDEN)
    }
}

impl SessionId {
    /// The caller supplies bytes from a cryptographic random source.
    pub fn from_random(bytes: [u8; 16]) -> Self {
        Self(u128::from_be_bytes(bytes))
    }

    pub fn to_hex(self) -> String {
        format!("{:032x}", self.0)
    }
}

impl<'de> Deserialize<'de> for SessionId {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let text = String::deserialize(d)?;
        let hex = |b| matches!(b, b'0'..=b'9' | b'a'..=b'f');
        (text.len() == 32 && text.bytes().all(hex))
            .then(|| u128::from_str_radix(&text, 16).ok())
            .flatten()
            .map(Self)
            .ok_or_else(|| serde::de::Error::custom("invalid session"))
    }
}

/// What the device says about the fix. Useful hints, never proof of a real position.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LocationQuality {
    /// Accuracy radius in whole metres, rounded up. Zero means unknown and is refused.
    pub horizontal_accuracy_m: u32,
    /// The driver granted only approximate location.
    pub approximate: bool,
    /// The system marked the fix as simulated. `null` if it cannot tell.
    #[serde(deserialize_with = "Option::deserialize")]
    pub mock_reported: Option<bool>,
}

/// Unchecked version 1 message. Read untrusted bytes with [`LocationObservation::decode`]:
/// a serde error made from this type directly can quote a coordinate.
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RawObservation {
    pub schema_version: u16,
    pub session: SessionId,
    pub shift_epoch: u64,
    /// Strictly increasing within a shift. Never reused, even after a refusal.
    pub sequence: u64,
    /// Device Unix time of the fix, not of sending.
    pub observed_at_ms: u64,
    /// Device time of the fix since boot, on a clock that keeps running during sleep.
    #[serde(deserialize_with = "Option::deserialize")]
    pub device_monotonic_ms: Option<u64>,
    pub lat_e7: i32,
    pub lon_e7: i32,
    #[serde(deserialize_with = "Option::deserialize")]
    pub speed_cm_s: Option<u16>,
    /// Tenths of a degree clockwise from north, 0 to 3600.
    #[serde(deserialize_with = "Option::deserialize")]
    pub heading_deg_x10: Option<u16>,
    pub quality: LocationQuality,
}

impl fmt::Debug for RawObservation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RawObservation([redacted])")
    }
}

/// A well-formed observation. Not yet authenticated, ordered or fresh.
#[derive(Clone, PartialEq, Eq)]
pub struct LocationObservation {
    pub(crate) session: SessionId,
    pub(crate) epoch: u64,
    pub(crate) sequence: u64,
    pub(crate) observed_at_ms: u64,
    pub(crate) device_monotonic_ms: Option<u64>,
    pub(crate) position: Position,
    speed_cm_s: Option<u16>,
    heading_deg_x10: Option<u16>,
    pub(crate) quality: LocationQuality,
}

/// Motion and device times are left out too, since a series of them can describe a trip.
impl fmt::Debug for LocationObservation {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LocationObservation")
            .field("epoch", &self.epoch)
            .field("sequence", &self.sequence)
            .field("position", &self.position)
            .field("quality", &self.quality)
            .finish_non_exhaustive()
    }
}

impl LocationObservation {
    pub fn decode(bytes: &[u8]) -> Result<Self, PresenceError> {
        if bytes.len() > MAX_OBSERVATION_BYTES {
            return Err(PresenceError::Malformed);
        }
        serde_json::from_slice::<RawObservation>(bytes)
            .map_err(|_| PresenceError::Malformed)?
            .try_into()
    }

    pub fn position(&self) -> Position {
        self.position
    }

    pub fn speed_cm_s(&self) -> Option<u16> {
        self.speed_cm_s
    }

    pub fn heading_deg_x10(&self) -> Option<u16> {
        self.heading_deg_x10
    }
}

impl TryFrom<RawObservation> for LocationObservation {
    type Error = PresenceError;
    fn try_from(raw: RawObservation) -> Result<Self, PresenceError> {
        if raw.schema_version != SCHEMA_VERSION {
            return Err(PresenceError::UnsupportedVersion);
        }
        let position = Position::from_e7(raw.lat_e7, raw.lon_e7)?;
        if raw.quality.horizontal_accuracy_m == 0 {
            return Err(PresenceError::InvalidAccuracy);
        }
        if raw.heading_deg_x10.is_some_and(|h| h > 3600) {
            return Err(PresenceError::InvalidMotion);
        }
        Ok(Self {
            session: raw.session,
            epoch: raw.shift_epoch,
            sequence: raw.sequence,
            observed_at_ms: raw.observed_at_ms,
            device_monotonic_ms: raw.device_monotonic_ms,
            position,
            speed_cm_s: raw.speed_cm_s,
            heading_deg_x10: raw.heading_deg_x10,
            quality: raw.quality,
        })
    }
}
