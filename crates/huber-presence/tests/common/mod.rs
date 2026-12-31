//! Synthetic Valencia. Straight lines between public landmarks, not a recorded or road track.
#![allow(dead_code)]
use huber_core::fare::MarketplaceId;
use huber_presence::*;

pub const MARKET: MarketplaceId = 1;
/// Offset between the two server clocks, so mixing them up fails tests.
pub const UTC: u64 = 1_798_700_000_000;

pub const AIRPORT: (i32, i32) = (394_893_000, -4_816_000);
pub const STATION: (i32, i32) = (394_669_000, -3_774_000);
pub const ARTS: (i32, i32) = (394_540_000, -3_500_000);
pub const PORT: (i32, i32) = (394_480_000, -3_250_000);

pub fn at(ms: u64) -> ServerTime {
    ServerTime {
        monotonic_ms: ms,
        utc_ms: UTC + ms,
    }
}
pub fn driver(id: u64) -> Caller {
    Caller {
        market: MARKET,
        driver: id,
        device: [id as u8; 32],
    }
}
pub fn session(n: u8) -> SessionId {
    SessionId::from_random([n; 16])
}
pub fn place((lat, lon): (i32, i32)) -> Position {
    Position::from_e7(lat, lon).unwrap()
}
pub fn registry() -> PresenceRegistry {
    PresenceRegistry::new(MARKET, PresenceRules::provisional(), 0).unwrap()
}
/// A good fix taken at server time `ms`, on a phone that booted 5,000 seconds earlier.
pub fn fix(id: u8, epoch: ShiftEpoch, sequence: u64, ms: u64, p: (i32, i32)) -> RawObservation {
    RawObservation {
        schema_version: SCHEMA_VERSION,
        session: session(id),
        shift_epoch: epoch.get(),
        sequence,
        observed_at_ms: UTC + ms,
        device_monotonic_ms: Some(5_000_000 + ms),
        lat_e7: p.0,
        lon_e7: p.1,
        speed_cm_s: Some(900),
        heading_deg_x10: Some(1_200),
        quality: LocationQuality {
            horizontal_accuracy_m: 8,
            approximate: false,
            mock_reported: Some(false),
        },
    }
}
pub fn start(r: &mut PresenceRegistry, id: u8, ms: u64) -> ShiftEpoch {
    r.start(
        &driver(id.into()),
        DriverEligibility::Eligible,
        session(id),
        OnConflict::Refuse,
        at(ms),
    )
    .unwrap()
    .epoch
}
pub fn send(
    r: &mut PresenceRegistry,
    id: u8,
    raw: RawObservation,
    ms: u64,
) -> Result<PresenceUpdate, PresenceError> {
    r.observe(&driver(id.into()), &raw.try_into()?, at(ms))
}
/// Put a driver on shift at a place.
pub fn park(r: &mut PresenceRegistry, id: u8, ms: u64, p: (i32, i32)) -> ShiftEpoch {
    let epoch = start(r, id, ms);
    send(r, id, fix(id, epoch, 1, ms, p), ms).unwrap();
    epoch
}
pub fn all(_: u64) -> DriverEligibility {
    DriverEligibility::Eligible
}
pub fn visible(r: &PresenceRegistry, ms: u64) -> Vec<u64> {
    let mut ids: Vec<_> = r.available(ms, &all).map(|u| u.driver).collect();
    ids.sort_unstable();
    ids
}
