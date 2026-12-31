use crate::{DriverEligibility, Position, PresenceError, PresenceRegistry};
use h3o::{CellIndex, Resolution};
use serde::Serialize;
use std::collections::HashMap;

/// About 5.2 km² on average. R05B section 7.
const AREA: Resolution = Resolution::Seven;

/// How much supply information to release, and how often.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SupplyRules {
    /// Answers change at most once per period, for everyone at the same time.
    pub release_ms: u64,
    /// Fewest drivers in a cell before it shows as available. At least 3.
    pub minimum_drivers: usize,
}

impl SupplyRules {
    /// R05B's low-count limit and 60-second period. Not approved policy.
    pub fn provisional() -> Self {
        Self {
            release_ms: 60_000,
            minimum_drivers: 3,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SupplyTier {
    /// Too few to say, which includes none. The two are never told apart.
    Limited,
    Available,
}

/// Whole minutes, from inclusive to exclusive: 0 to 4, then steps of two up to 20.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct EtaBucket {
    from_minutes: u32,
    to_minutes: u32,
}

impl EtaBucket {
    /// `None` from 20 minutes.
    pub fn from_seconds(seconds: u32) -> Option<Self> {
        let (from_minutes, to_minutes) = match seconds / 60 {
            // One wide first bucket: "under 2 minutes" would put a driver around the corner.
            0..4 => (0, 4),
            m @ 4..20 => (m - m % 2, m - m % 2 + 2),
            _ => return None,
        };
        Some(Self {
            from_minutes,
            to_minutes,
        })
    }
}

/// What a signed-in passenger may see before booking. Holds no position, count,
/// driver, shift or time.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct CoarseSupplySummary {
    /// H3 resolution 7 cell of the place asked about, in hex.
    area: String,
    supply: SupplyTier,
    /// Only for `Available`.
    eta: Option<EtaBucket>,
}

impl CoarseSupplySummary {
    pub fn supply(&self) -> SupplyTier {
        self.supply
    }

    pub fn eta(&self) -> Option<EtaBucket> {
        self.eta
    }
}

/// One table of coarse answers per period, shared by every passenger. More queries or
/// more accounts reveal nothing beyond that table.
///
/// This limits disclosure. It does not make anyone anonymous. See the leakage tests.
pub struct SupplyBoard {
    rules: SupplyRules,
    period: Option<u64>,
    /// Only cells that reach the minimum. Every other cell gets the same answer.
    cells: HashMap<CellIndex, Option<EtaBucket>>,
}

impl SupplyBoard {
    pub fn new(rules: SupplyRules) -> Result<Self, PresenceError> {
        if rules.release_ms == 0 || rules.minimum_drivers < 3 {
            return Err(PresenceError::InvalidRules);
        }
        Ok(Self {
            rules,
            period: None,
            cells: HashMap::new(),
        })
    }

    /// Rebuild the whole table if a new period has begun. Returns whether it did.
    ///
    /// Each driver counts only in its own cell. Overlapping search circles would let a
    /// passenger subtract one answer from another.
    ///
    /// `eta_seconds` gets a cell, never a driver. A later package supplies road times.
    pub fn refresh(
        &mut self,
        registry: &PresenceRegistry,
        now_ms: u64,
        eligibility: &dyn Fn(u64) -> DriverEligibility,
        eta_seconds: &dyn Fn(CellIndex) -> Option<u32>,
    ) -> bool {
        let period = now_ms / self.rules.release_ms;
        if self.period.is_some_and(|current| period <= current) {
            return false;
        }
        let mut counts: HashMap<CellIndex, usize> = HashMap::new();
        for update in registry.available(now_ms, eligibility) {
            *counts.entry(update.position.cell(AREA)).or_default() += 1;
        }
        self.cells = counts
            .into_iter()
            .filter(|&(_, count)| count >= self.rules.minimum_drivers)
            .map(|(cell, _)| (cell, eta_seconds(cell).and_then(EtaBucket::from_seconds)))
            .collect();
        self.period = Some(period);
        true
    }

    /// Look up a place. Without a table for the current period every place is `Limited`.
    pub fn summary(&self, place: Position, now_ms: u64) -> CoarseSupplySummary {
        let cell = place.cell(AREA);
        let found = (self.period == Some(now_ms / self.rules.release_ms))
            .then(|| self.cells.get(&cell))
            .flatten();
        CoarseSupplySummary {
            area: cell.to_string(),
            supply: match found {
                Some(_) => SupplyTier::Available,
                None => SupplyTier::Limited,
            },
            eta: found.copied().flatten(),
        }
    }
}
