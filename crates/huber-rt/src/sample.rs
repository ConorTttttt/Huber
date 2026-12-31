use crate::{TrackingEpoch, TrackingSession, TransportError, ensure};
use std::fmt;

pub const SAMPLE_VERSION: u8 = 1;
/// Every sample has this size, so its length does not show which optional fields are set.
pub const SAMPLE_LEN: usize = 128;
/// Room for a 24-byte nonce and a 16-byte tag around the sample. Package 2 may change it.
pub const SEALED_LEN: usize = 24 + SAMPLE_LEN + 16;

const HAS_SPEED: u8 = 1;
const HAS_HEADING: u8 = 2;

/// One position of the car. No `Display`, and `Debug` hides every value.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Sample {
    observed_at_ms: u64,
    lat_e7: i32,
    lon_e7: i32,
    accuracy_m: u16,
    speed_cm_s: Option<u16>,
    heading_deg_x10: Option<u16>,
}

impl fmt::Debug for Sample {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Sample([redacted])")
    }
}

impl Sample {
    /// `observed_at_ms` is the Unix time of the fix, not of sending. Coordinates are WGS84 in
    /// units of 1e-7 degrees.
    pub fn new(
        observed_at_ms: u64,
        lat_e7: i32,
        lon_e7: i32,
        accuracy_m: u16,
    ) -> Result<Self, TransportError> {
        let valid = (-900_000_000..=900_000_000).contains(&lat_e7)
            && (-1_800_000_000..=1_800_000_000).contains(&lon_e7);
        ensure(valid, TransportError::InvalidCoordinates)?;
        ensure(accuracy_m > 0, TransportError::MalformedSample)?;
        Ok(Self {
            observed_at_ms,
            lat_e7,
            lon_e7,
            accuracy_m,
            speed_cm_s: None,
            heading_deg_x10: None,
        })
    }

    /// Heading is in tenths of a degree clockwise from north, 0 to 3599.
    pub fn with_motion(
        mut self,
        speed_cm_s: Option<u16>,
        heading_deg_x10: Option<u16>,
    ) -> Result<Self, TransportError> {
        ensure(
            heading_deg_x10.is_none_or(|h| h < 3600),
            TransportError::MalformedSample,
        )?;
        self.speed_cm_s = speed_cm_s;
        self.heading_deg_x10 = heading_deg_x10;
        Ok(self)
    }

    pub fn observed_at_ms(&self) -> u64 {
        self.observed_at_ms
    }
    /// The caller becomes responsible for keeping these out of logs.
    pub fn position_e7(&self) -> (i32, i32) {
        (self.lat_e7, self.lon_e7)
    }
    pub fn accuracy_m(&self) -> u16 {
        self.accuracy_m
    }
    pub fn speed_cm_s(&self) -> Option<u16> {
        self.speed_cm_s
    }
    pub fn heading_deg_x10(&self) -> Option<u16> {
        self.heading_deg_x10
    }

    /// Version 1, big-endian: version(1) flags(1) observed(8) lat(4) lon(4) accuracy(2)
    /// speed(2) heading(2) zeros(104). An absent field is zero with its flag off.
    pub fn encode(&self) -> [u8; SAMPLE_LEN] {
        let mut b = [0; SAMPLE_LEN];
        b[0] = SAMPLE_VERSION;
        b[1] = self.speed_cm_s.map_or(0, |_| HAS_SPEED)
            | self.heading_deg_x10.map_or(0, |_| HAS_HEADING);
        b[2..10].copy_from_slice(&self.observed_at_ms.to_be_bytes());
        b[10..14].copy_from_slice(&self.lat_e7.to_be_bytes());
        b[14..18].copy_from_slice(&self.lon_e7.to_be_bytes());
        b[18..20].copy_from_slice(&self.accuracy_m.to_be_bytes());
        b[20..22].copy_from_slice(&self.speed_cm_s.unwrap_or(0).to_be_bytes());
        b[22..24].copy_from_slice(&self.heading_deg_x10.unwrap_or(0).to_be_bytes());
        b
    }

    /// Accepts only the one encoding that [`Sample::encode`] produces.
    pub fn decode(b: &[u8; SAMPLE_LEN]) -> Result<Self, TransportError> {
        let u16_at = |i: usize| u16::from_be_bytes([b[i], b[i + 1]]);
        let i32_at = |i: usize| i32::from_be_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let observed = b[2..10].iter().fold(0, |n, &x| n << 8 | u64::from(x));
        let sample = Self::new(observed, i32_at(10), i32_at(14), u16_at(18))?.with_motion(
            (b[1] & HAS_SPEED != 0).then(|| u16_at(20)),
            (b[1] & HAS_HEADING != 0).then(|| u16_at(22)),
        )?;
        ensure(sample.encode() == *b, TransportError::MalformedSample)?;
        Ok(sample)
    }
}

/// What a transport carries: two counters and bytes it cannot interpret. It names no ride.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Frame {
    pub epoch: TrackingEpoch,
    /// Starts at 1 and only rises within an epoch. Gaps are normal.
    pub sequence: u64,
    pub sealed: [u8; SEALED_LEN],
}

impl fmt::Debug for Frame {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Frame")
            .field("epoch", &self.epoch)
            .field("sequence", &self.sequence)
            .finish_non_exhaustive()
    }
}

/// Protects a sample between the two phones. One value serves one session.
///
/// A real one must bind the whole [`TrackingSession`] and the sequence to the bytes, so that
/// [`FrameSealer::open`] fails if any of them differ.
pub trait FrameSealer {
    fn seal(
        &mut self,
        session: &TrackingSession,
        sequence: u64,
        sample: &[u8; SAMPLE_LEN],
    ) -> Result<[u8; SEALED_LEN], TransportError>;

    fn open(
        &self,
        session: &TrackingSession,
        sequence: u64,
        sealed: &[u8; SEALED_LEN],
    ) -> Result<[u8; SAMPLE_LEN], TransportError>;
}
