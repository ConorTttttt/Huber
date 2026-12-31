//! Synthetic, encrypted position samples and the two transports that carry them.
pub mod moq;
pub mod sample;
pub mod ws;

use std::time::{Instant, SystemTime, UNIX_EPOCH};

/// Milliseconds since this process started. Both ends run in one process, so ages need no clock sync.
pub fn now_ms() -> u64 {
    static START: std::sync::LazyLock<Instant> = std::sync::LazyLock::new(Instant::now);
    START.elapsed().as_millis() as u64
}

pub fn unix_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).expect("clock after 1970").as_millis() as u64
}

pub fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("system randomness");
    bytes
}
