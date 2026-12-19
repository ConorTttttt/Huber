//! Ephemeral spatial hints only. This module has no booking or persistence API.
use h3o::{CellIndex, LatLng, Resolution};
use serde::Serialize;
use std::collections::{BTreeSet, HashMap};

pub const TTL: u64 = 30;
const LEVEL: Resolution = Resolution::Eight;
type Key = (u64, u64);

#[derive(Clone, Copy, Debug)]
pub struct Point(LatLng);
impl Point {
    pub fn new(lat: f64, lng: f64) -> Result<Self, Invalid> {
        if !(-90.0..=90.).contains(&lat) || !(-180.0..=180.).contains(&lng) {
            return Err(Invalid);
        }
        LatLng::new(lat, lng).map(Self).map_err(|_| Invalid)
    }
    pub fn cell(self) -> CellIndex {
        self.0.to_cell(LEVEL)
    }
    pub fn metres(self, other: Self) -> f64 {
        self.0.distance_m(other.0)
    }
    pub fn coords(self) -> (f64, f64) {
        (self.0.lat(), self.0.lng())
    }
}

#[derive(Debug)]
pub struct Invalid;

#[derive(Clone, Copy, Debug)]
pub struct Presence {
    pub market: u64,
    pub driver: u64,
    pub available: bool,
    pub point: Point,
    pub at: u64,
    pub seq: u64,
    pub accuracy_m: Option<f64>,
}
impl Presence {
    pub fn expires(self) -> u64 {
        self.at.saturating_add(TTL)
    }
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Candidate {
    pub driver: u64,
    pub metres: f64,
    pub sampled: u64,
    pub expires: u64,
    pub lat: f64,
    pub lng: f64,
}

pub trait Ranking {
    fn rank(&self, rows: &mut [Candidate]);
}
pub struct Nearest;
impl Ranking for Nearest {
    fn rank(&self, rows: &mut [Candidate]) {
        rows.sort_unstable_by(|a, b| {
            a.metres
                .total_cmp(&b.metres)
                .then(b.sampled.cmp(&a.sampled))
                .then(a.driver.cmp(&b.driver))
        });
    }
}

pub struct Search {
    pub market: u64,
    pub center: Point,
    pub initial_m: u32,
    pub limit_m: u32,
    pub minimum: usize,
}

pub trait PresenceStore {
    fn publish(&mut self, p: Presence, now: u64) -> Result<(), Invalid>;
    fn expire(&mut self, now: u64) -> usize;
    fn latest(&self, market: u64, driver: u64, now: u64) -> Option<Presence>;
    fn discover(
        &self,
        q: &Search,
        now: u64,
        eligible: &dyn Fn(u64) -> bool,
        ranking: &dyn Ranking,
    ) -> Result<Vec<Candidate>, Invalid>;
}

#[derive(Default, Clone)]
pub struct Spatial {
    samples: HashMap<Key, Presence>,
    cells: HashMap<(u64, CellIndex), BTreeSet<u64>>,
    deadlines: BTreeSet<(u64, Key)>,
    // Keep sequence and time only, so late packets cannot resurrect a withdrawn driver.
    watermark: HashMap<Key, (u64, u64)>,
}
impl Spatial {
    fn remove(&mut self, key: Key) {
        if let Some(old) = self.samples.remove(&key) {
            self.deadlines.remove(&(old.expires(), key));
            let bucket = (key.0, old.point.cell());
            let ids = self.cells.get_mut(&bucket).unwrap();
            ids.remove(&key.1);
            if ids.is_empty() {
                self.cells.remove(&bucket);
            }
        }
    }
}
impl PresenceStore for Spatial {
    fn publish(&mut self, p: Presence, now: u64) -> Result<(), Invalid> {
        let key = (p.market, p.driver);
        if p.at > now
            || p.expires() <= now
            || p.accuracy_m.is_some_and(|v| !v.is_finite() || v < 0.)
            || self
                .watermark
                .get(&key)
                .is_some_and(|&(seq, at)| seq >= p.seq || at > p.at)
        {
            return Err(Invalid);
        }
        self.remove(key);
        self.watermark.insert(key, (p.seq, p.at));
        if p.available {
            self.cells
                .entry((p.market, p.point.cell()))
                .or_default()
                .insert(p.driver);
            self.deadlines.insert((p.expires(), key));
            self.samples.insert(key, p);
        }
        Ok(())
    }
    fn expire(&mut self, now: u64) -> usize {
        let mut count = 0;
        while let Some(&(deadline, key)) = self.deadlines.first() {
            if deadline > now {
                break;
            }
            self.remove(key);
            count += 1;
        }
        count
    }
    fn latest(&self, market: u64, driver: u64, now: u64) -> Option<Presence> {
        self.samples
            .get(&(market, driver))
            .copied()
            .filter(|p| p.at <= now && now < p.expires())
    }
    fn discover(
        &self,
        q: &Search,
        now: u64,
        eligible: &dyn Fn(u64) -> bool,
        ranking: &dyn Ranking,
    ) -> Result<Vec<Candidate>, Invalid> {
        if q.initial_m == 0 || q.initial_m > q.limit_m || q.limit_m > 20000 {
            return Err(Invalid);
        }
        let mut radius = q.initial_m;
        loop {
            // Overfetch neighbours, then use the point distance, never a centroid or grid distance.
            let rings = 2 + radius.div_ceil(400);
            let mut rows = Vec::new();
            for cell in q.center.cell().grid_disk::<Vec<_>>(rings) {
                let Some(ids) = self.cells.get(&(q.market, cell)) else {
                    continue;
                };
                for &driver in ids {
                    let Some(p) = self.latest(q.market, driver, now) else {
                        continue;
                    };
                    let metres = q.center.metres(p.point);
                    if metres <= f64::from(radius) && eligible(driver) {
                        let (lat, lng) = p.point.coords();
                        rows.push(Candidate {
                            driver,
                            metres,
                            sampled: p.at,
                            expires: p.expires(),
                            lat,
                            lng,
                        });
                    }
                }
            }
            if rows.len() >= q.minimum || radius == q.limit_m {
                ranking.rank(&mut rows);
                return Ok(rows);
            }
            radius = (2 * radius).min(q.limit_m);
        }
    }
}
