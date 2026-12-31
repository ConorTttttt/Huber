# AUTH-01 WP1 — booking holds

Draft for review against main `9e2229e` (MAIN-01 and MAIN-02). PR #13 was open at review time. We followed its [parallel session rules](https://github.com/ConorTttttt/Huber/blob/234e2877895a6bd7ffe30e8a05697c2d99fc4025/docs/development/specs/PARALLEL_SESSIONS.md) directly. No shared participant or REL-01 files changed.

## Findings and decision

[Review M6](INDEPENDENT_CODE_REVIEW.md) identified two driver lists. INT-01 blocked a disputed driver but core allowed a competing reservation. Only core checked offline sync debt. INT-01 separately excluded four phases for passenger admission and recovery display. Core also allowed an old completed or settlement-pending ride to enter dispute after another ride had reserved either participant.

[ADR-011](../architecture/decisions/ADR-011-booking-holds.md) places one exhaustive classification in [huber-core](../../crates/huber-core/src/simulation.rs). INT-01 consults Ride::holds for discovery, acceptance, confirmation, passenger admission and suspension display. Core checks competing joint holds on acquisition and rechecks at confirmation, excluding the current request. A conflicting late dispute returns Busy before changing the phase or revision. INT-01 already handles report → dispute inside one serialized command, so no intermediate release is visible.

## State and transition matrix

The passenger column includes INT-01's one-open-request rule. Pure simulations deliberately allow competing candidates for either role to exercise reservation ordering. Only the authority admits application requests. An exact retry returns its original outcome. Reusing an ID with changed input cannot create a ride.

| Phase | Passenger | Driver | Permitted next state or release |
|---|---|---|---|
| Requested → Searching → Offered → Accepted | Held | Free | Advance in order. Offered may be declined. Accepted may reserve. Any may cancel or expire. |
| ReservationPending | Held | Held | Confirm while eligible, cancel or expire at deadline. |
| Confirmed → DriverEnRoute → DriverArrived → PickupVerified → InProgress | Held | Held | Advance in order. Only InProgress can complete. Deadlines and presence loss cannot release. |
| Completed | Free | Free | Online completion or reconciliation releases. May dispute if both available or enter simulated settlement. |
| SettlementPending | Free | Free | Simulated acceptance → Settled, or dispute if both available. |
| Disputed | Held | Held | No release transition. |
| Settled, Cancelled, Declined, Expired | Free | Free | Terminal. |
| Any phase with needs_sync | Held | Held | Online reconciliation at the current revision clears sync debt. Underlying phase still applies. |

Recording is Confirmed awaiting durable evidence. Reported remains InProgress until passenger acknowledgement or dispute. Recovery required is a suspension overlay. INT-01 cancels suspended offers and pending reservations before confirmation. Once committed, suspension freezes progress and preserves both holds across timeouts. Resume alone cannot release either participant.

## Evidence

Synthetic data only. Baseline and final checks used the frozen Bun lock and Rust 1.100.1. Counts omit the restart test's nested child execution.

| Check | Main | WP1 |
|---|---|---|
| Locked workspace tests (core / authority / spatial / v2) | 9 / 15 / 5 / 1 | 13 / 17 / 5 / 1 |
| Workspace fmt and all-target Clippy with warnings denied | Pass | Pass |
| TypeScript tests, tsc, production build | 20 passed, checks passed | 20 passed, checks passed |

INT-01 and GEO-01 passed in Chromium against the built Rust Market with disposable SQLite databases. Both exercised restart, lost replies, offline replay and unpaid completion. GEO-01 also covered ranked reassignment.

Vite warned about native config loading and large chunks. Nested int02 fmt, release WASM Clippy and the v2 exact-byte test passed. Both Python vault/recovery tests and three SEC-01 Node tests passed.

Before modifying production code, both new dispute regressions in [market.rs](../../crates/huber-core/tests/market.rs) failed with Ok instead of Busy. Run `cargo test --locked -p huber-core --test market disput` to repeat on this branch. Tests cover each participant independently, restart and reconciliation, stale cancellation/confirmation, expiry and reassignment. [Authority tests](../../crates/int01/src/tests.rs) check two drivers for one passenger, replay after cancellation and replacement, suspension of either role and contested offers. Eight seeded schedules independently count offered passengers as active.

Genuine local Holochain 0.7.2 regressions passed using the checksum-verified release binaries and unchanged hApp. Both five-conductor INT-02 runs (normal and --delayed) passed through restart and privacy checks. Rootless Docker SEC-01 passed the initial journey and --repeat after shutdown, lease expiry and synthetic passenger vault rotation. Both covered bilateral consent, suspension, unpaid completion, participant restart, device replacement and historical verification. These local runs used synthetic actors and no physical devices.

## Limits and WP2

This is one serialized writer. [HC-03 and HC-04](../../experiments/README.md) demonstrated incompatible outcomes after restoring all trusted history. H2 and M7 remain open. No independent history, encryption or retention changes. No migration is needed. Reverting restores the old core defects. Use fresh disposable synthetic stores.

[WP2](specs/AUTH-01.md) should replace the JSON snapshot behind the current service with transactional rows. Enforce unique active passenger and driver holds consistent with this matrix. Commit ride revisions, holds, binding and retry outcomes atomically. Preserve command errors, transient retry handling and v2 bytes. Repeat seeded, competing-writer, crash, reopen and browser tests. Defer signed heads and witness isolation to later packages. The approved direction is a single SQLite witness in a separate container and volume, refusing new bookings on outage while retaining committed holds.
