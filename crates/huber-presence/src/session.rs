use crate::{LocationObservation, Position, PresenceError, PresenceRules, ServerTime, SessionId};

/// Fencing number of a shift. A driver's next shift always has a higher one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct ShiftEpoch(pub(crate) u64);

impl ShiftEpoch {
    pub fn get(self) -> u64 {
        self.0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ShiftStatus {
    OffShift,
    /// On shift with no usable position: none yet, expired or withdrawn.
    NoPosition,
    /// On shift with an unexpired position. This does not mean free to book.
    Present,
}

/// A position that passed every check. Internal to the Market, never for a passenger.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PresenceUpdate {
    pub driver: u64,
    pub epoch: ShiftEpoch,
    /// Increases with every update from any driver or shift, unlike the device's
    /// sequence. Suits GEO-01, whose sequence does not restart with a shift.
    pub order: u64,
    pub position: Position,
    pub horizontal_accuracy_m: u32,
    /// Server monotonic time.
    pub received_ms: u64,
    /// Server monotonic time, exclusive.
    pub expires_ms: u64,
}

impl PresenceUpdate {
    fn live(&self, now_ms: u64) -> bool {
        self.received_ms <= now_ms && now_ms < self.expires_ms
    }
}

/// Which device clock a shift uses. Fixed by its first fix.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum DeviceClock {
    Monotonic,
    Wall,
}

#[derive(Clone, Copy, Debug)]
struct ClockTrack {
    clock: DeviceClock,
    /// Device and server times of the first fix, to measure drift.
    first: (u64, u64),
    last_device_ms: u64,
}

/// One driver's open shift on one device. Fixed size, and holds at most one position.
#[derive(Clone, Debug)]
pub struct DriverSession {
    pub(crate) driver: u64,
    pub(crate) device: [u8; 32],
    pub(crate) id: SessionId,
    pub(crate) epoch: ShiftEpoch,
    contact_ms: u64,
    last_sequence: Option<u64>,
    clock: Option<ClockTrack>,
    /// The latest accepted fix and its device time.
    fix: Option<(PresenceUpdate, u64)>,
}

impl DriverSession {
    pub(crate) fn new(
        driver: u64,
        device: [u8; 32],
        id: SessionId,
        epoch: ShiftEpoch,
        now: ServerTime,
    ) -> Self {
        Self {
            driver,
            device,
            id,
            epoch,
            contact_ms: now.monotonic_ms,
            last_sequence: None,
            clock: None,
            fix: None,
        }
    }

    pub fn epoch(&self) -> ShiftEpoch {
        self.epoch
    }

    pub(crate) fn open(&self, rules: &PresenceRules, now_ms: u64) -> bool {
        now_ms < self.contact_ms.saturating_add(rules.idle_ms)
    }

    pub(crate) fn current(&self, now_ms: u64) -> Option<&PresenceUpdate> {
        self.fix
            .as_ref()
            .map(|(update, _)| update)
            .filter(|update| update.live(now_ms))
    }

    /// Forget an expired position, not only hide it.
    pub(crate) fn erase_expired(&mut self, now_ms: u64) {
        if self.current(now_ms).is_none() {
            self.fix = None;
        }
    }

    /// Whether a message names this shift. The device comes from the authenticated caller.
    pub(crate) fn admit(
        &self,
        device: &[u8; 32],
        id: SessionId,
        epoch: u64,
    ) -> Result<(), PresenceError> {
        if epoch < self.epoch.0 {
            Err(PresenceError::StaleEpoch)
        } else if epoch != self.epoch.0 || id != self.id || device != &self.device {
            Err(PresenceError::WrongSession)
        } else {
            Ok(())
        }
    }

    /// Check an admitted observation in order. `order` is used only on success.
    pub(crate) fn observe(
        &mut self,
        seen: &LocationObservation,
        rules: &PresenceRules,
        now: ServerTime,
        order: u64,
    ) -> Result<PresenceUpdate, PresenceError> {
        let now_ms = now.monotonic_ms;
        self.erase_expired(now_ms);
        if self.last_sequence.is_some_and(|last| seen.sequence <= last) {
            return Err(PresenceError::Replayed);
        }
        // Used up even if refused below. A bad fix cannot be sent again once it would pass.
        self.last_sequence = Some(seen.sequence);
        self.contact_ms = now_ms;

        // The device no longer vouches for where it is, so drop the earlier position too.
        if seen.quality.mock_reported == Some(true) {
            self.fix = None;
            return Err(PresenceError::MockLocation);
        }
        if seen.quality.approximate {
            self.fix = None;
            return Err(PresenceError::ApproximateLocation);
        }

        let device_ms = self.check_time(seen, rules, now)?;
        if seen.quality.horizontal_accuracy_m > rules.max_accuracy_m {
            return Err(PresenceError::PoorAccuracy);
        }
        if let Some((last, last_device_ms)) = &self.fix {
            // Time between fixes, not arrivals, so network delay is not read as speed.
            let seconds = (device_ms - last_device_ms) as f64 / 1000.0;
            let slack = f64::from(last.horizontal_accuracy_m)
                + f64::from(seen.quality.horizontal_accuracy_m);
            let reach = seconds * f64::from(rules.max_speed_m_s) + slack;
            if last.position.metres(seen.position) > reach {
                return Err(PresenceError::ImplausibleMovement);
            }
        }
        // The device's clock can shorten a position's life but never extend it. The time
        // check keeps `age` below `ttl_ms`.
        let age = now.utc_ms.saturating_sub(seen.observed_at_ms);
        let update = PresenceUpdate {
            driver: self.driver,
            epoch: self.epoch,
            order,
            position: seen.position,
            horizontal_accuracy_m: seen.quality.horizontal_accuracy_m,
            received_ms: now_ms,
            expires_ms: now_ms.saturating_add(rules.ttl_ms - age),
        };
        self.fix = Some((update, device_ms));
        Ok(update)
    }

    /// Check freshness and order. Returns the device time used to compare fixes.
    fn check_time(
        &mut self,
        seen: &LocationObservation,
        rules: &PresenceRules,
        now: ServerTime,
    ) -> Result<u64, PresenceError> {
        if seen.observed_at_ms > now.utc_ms.saturating_add(rules.max_ahead_ms) {
            return Err(PresenceError::DeviceClock);
        }
        if seen.observed_at_ms.saturating_add(rules.max_age_ms) <= now.utc_ms {
            return Err(PresenceError::Stale);
        }
        let (clock, device_ms) = match seen.device_monotonic_ms {
            Some(ms) => (DeviceClock::Monotonic, ms),
            None => (DeviceClock::Wall, seen.observed_at_ms),
        };
        let Some(track) = &mut self.clock else {
            self.clock = Some(ClockTrack {
                clock,
                first: (device_ms, now.monotonic_ms),
                last_device_ms: device_ms,
            });
            return Ok(device_ms);
        };
        // Dropping the monotonic field mid-shift would skip the drift check.
        if track.clock != clock {
            return Err(PresenceError::DeviceClock);
        }
        if device_ms <= track.last_device_ms {
            return Err(PresenceError::NotNewer);
        }
        // Wall time needs no drift check: the two limits above already bound it.
        if clock == DeviceClock::Monotonic {
            let device = device_ms - track.first.0;
            let server = now.monotonic_ms - track.first.1;
            if device > server.saturating_add(rules.max_age_ms) {
                return Err(PresenceError::DeviceClock);
            }
            if server > device.saturating_add(rules.max_age_ms) {
                return Err(PresenceError::Stale);
            }
        }
        track.last_device_ms = device_ms;
        Ok(device_ms)
    }
}
