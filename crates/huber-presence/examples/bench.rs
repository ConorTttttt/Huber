//! One population per process: `bench <drivers>`. Synthetic positions near Valencia.
use huber_presence::*;
use std::time::Instant;

fn rss_kib() -> u64 {
    let status = std::fs::read_to_string("/proc/self/status").unwrap();
    let line = status.lines().find(|l| l.starts_with("VmRSS:")).unwrap();
    line.split_whitespace().nth(1).unwrap().parse().unwrap()
}
fn at(ms: u64) -> ServerTime {
    ServerTime {
        monotonic_ms: ms,
        utc_ms: ms,
    }
}
fn caller(driver: u64) -> Caller {
    Caller {
        market: 1,
        driver,
        device: [1; 32],
    }
}
/// The message a phone would send. Decoding it is part of the measured work.
fn message(driver: u64, epoch: u64, sequence: u64) -> Vec<u8> {
    let mixed = driver.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    let lat = 393_900_000 + (mixed >> 32) % 1_500_000 + sequence * 900;
    let lon = -(3_200_000 + (mixed as u32 as i64) % 1_700_000);
    let ms = sequence * 15_000;
    format!(
        r#"{{"schema_version":1,"session":"{}","shift_epoch":{epoch},"sequence":{sequence},"observed_at_ms":{ms},"device_monotonic_ms":{ms},"lat_e7":{lat},"lon_e7":{lon},"speed_cm_s":900,"heading_deg_x10":0,"quality":{{"horizontal_accuracy_m":8,"approximate":false,"mock_reported":false}}}}"#,
        SessionId::from_random([1; 16]).to_hex()
    )
    .into_bytes()
}
fn main() {
    let n: u64 = std::env::args().nth(1).unwrap().parse().unwrap();
    let rules = PresenceRules {
        max_sessions: n as usize,
        ..PresenceRules::provisional()
    };
    let mut registry = PresenceRegistry::new(1, rules, 0).unwrap();
    let base = rss_kib();
    let id = SessionId::from_random([1; 16]);
    let mut epochs = Vec::with_capacity(n as usize);
    for driver in 0..n {
        let (yes, refuse) = (DriverEligibility::Eligible, OnConflict::Refuse);
        let started = registry.start(&caller(driver), yes, id, refuse, at(0));
        epochs.push(started.unwrap().epoch.get());
    }
    let mut times = Vec::new();
    for sequence in 1..=2 {
        for driver in 0..n {
            let bytes = message(driver, epochs[driver as usize], sequence);
            let start = Instant::now();
            let seen = LocationObservation::decode(&bytes).unwrap();
            registry
                .observe(&caller(driver), &seen, at(sequence * 15_000))
                .unwrap();
            if times.len() < 100_000 {
                times.push(start.elapsed().as_nanos());
            }
        }
    }
    let memory = rss_kib().saturating_sub(base);
    times.sort_unstable();
    let rank = |percent: usize| times[(times.len() * percent).div_ceil(100) - 1];

    let eligible = |_| DriverEligibility::Eligible;
    let mut board = SupplyBoard::new(SupplyRules::provisional()).unwrap();
    let start = Instant::now();
    assert!(board.refresh(&registry, 30_000, &eligible, &|_| None));
    let refresh = start.elapsed();
    let start = Instant::now();
    assert_eq!(registry.prune(700_000), n as usize);
    println!(
        "{n} drivers: observe p50 {} ns p95 {} ns, supply table {refresh:?}, prune {:?}, rss +{memory} KiB, {} B per session",
        rank(50),
        rank(95),
        start.elapsed(),
        size_of::<DriverSession>()
    );
}
