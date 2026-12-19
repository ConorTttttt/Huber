// Run one population per process so RSS does not inherit earlier datasets.
use int01::*;
use std::time::Instant;
fn rss() -> u64 {
    std::fs::read_to_string("/proc/self/status")
        .unwrap()
        .lines()
        .find(|l| l.starts_with("VmRSS:"))
        .unwrap()
        .split_whitespace()
        .nth(1)
        .unwrap()
        .parse()
        .unwrap()
}
fn sample(id: u64, at: u64) -> Presence {
    let mut state = id + at * 100000;
    let mut uniform = || {
        state = state
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (state >> 11) as f64 / 9007199254740992.0
    };
    Presence {
        market: 1,
        driver: id,
        available: true,
        point: Point::new(53.9 + uniform() * 0.3, -3.05 + uniform() * 0.5).unwrap(),
        at,
        seq: at,
        accuracy_m: None,
    }
}
fn stats(mut times: Vec<u128>) -> (u128, u128) {
    times.sort_unstable();
    (
        times[times.len().div_ceil(2) - 1],
        times[(times.len() * 95).div_ceil(100) - 1],
    )
}
fn main() {
    let n: u64 = std::env::args().nth(1).unwrap().parse().unwrap();
    let mut index = Spatial::default();
    let base = rss();
    let start = Instant::now();
    for id in 1..=n {
        index.publish(sample(id, 1), 1).unwrap();
    }
    let build = start.elapsed();
    let mem = rss().saturating_sub(base);
    let mut updates = Vec::new();
    for id in 1..=n.min(1000) {
        let p = sample(id, 2);
        let start = Instant::now();
        index.publish(p, 2).unwrap();
        updates.push(start.elapsed().as_nanos());
    }
    let mut queries = Vec::new();
    let mut total = 0;
    for i in 1..=100 {
        let q = Search {
            market: 1,
            center: sample(i, 3).point,
            initial_m: 1500,
            limit_m: 1500,
            minimum: 1,
        };
        let start = Instant::now();
        let found = index.discover(&q, 3, &|_| true, &Nearest).unwrap();
        queries.push(start.elapsed().as_nanos());
        let mut expected: Vec<_> = (1..=n)
            .filter(|&id| {
                let point = sample(id, if id <= 1000 { 2 } else { 1 }).point;
                q.center.metres(point) <= 1500.
            })
            .collect();
        let mut actual: Vec<_> = found.iter().map(|c| c.driver).collect();
        actual.sort_unstable();
        expected.sort_unstable();
        assert_eq!(actual, expected);
        total += found.len();
    }
    let start = Instant::now();
    let expired = index.expire(32);
    let elapsed = start.elapsed();
    assert_eq!(expired, n as usize);
    println!(
        "{n} build {build:?} rss_kib {mem} update_ns {:?} query_ns {:?} hits {total} expired {expired} in {elapsed:?}",
        stats(updates),
        stats(queries)
    );
}
