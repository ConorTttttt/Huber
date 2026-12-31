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

## WP2 — transactional relational storage

Stacked on the explicitly approved WP1 revision `133a767cf3caf7d62c0c45f2c6a9f768b5cb7f59` while PR #14 was still open. Parallel rules were read from PR #13. No shared participant, frontend, runtime, DNA, protocol or dependency files changed.

### Original behaviour and changes

WP1 used an immediate SQLite transaction but deserialized one head.state JSON object and rewrote it on change. The pin lived in a separate table. Outcomes retained the command and response. SQLite could not independently reject two held rides for one party.

[Format 2](AUTH01_STORAGE.md) stores authority metadata, five bound participant slots, individual rides, derived active holds and immutable command outcomes. Only changed rows are written. The Rust adapter reconstructs the Market without restoring presence, validates bindings and the hold projection and stages commands using typed clones. An additional persisted shift check prevents a stale local cache from advertising a driver withdrawn by another writer. No settlement or signature rules changed.

The transaction retains the original command result on exact replay and rejects different input under the same ID. It retains durable rejections and leaves rejected Retain commands retryable. Responses and local cache updates follow commit. See [ADR-011](../architecture/decisions/ADR-011-booking-holds.md) for the decision and [the schema guide](AUTH01_STORAGE.md#starting-and-recovering-a-development-market) for incompatible database recovery.

### Fault and concurrency evidence

Run `cargo test --locked -p int01 persistence`. The [file-backed tests](../../crates/int01/src/tests/persistence.rs) use disposable stores and deterministic service times. Separate test executables open independent connections to the same database, synchronize before submission and exercise the real handler. Scheduling can choose either winner. Assertions check legal histories.

- Competing offers to one passenger, competing acceptances for one driver and duplicate deliveries serialize. Two confirmation ticks advance once. A cancellation racing the confirmation deadline either wins before commit or leaves confirmation intact.
- A parent forcibly kills a writer at test-only barriers after SQL mutations before commit and just after commit before reply. Reopening recovers either the original offer without an outcome or the pending reservation and exact durable reply. Retrying permits one confirmation.
- A competing write lock blocks BEGIN. A reader can also block COMMIT. An aborting temporary trigger interrupts hold insertion after the ride and outcome writes. No failed operation publishes a success or leaves partial durable state.
- Direct SQL bypassing Rust encounters independent UNIQUE failures for driver and passenger, and a foreign key failure on a mismatched passenger. Missing holds and altered roster bindings fail closed. Legacy, incomplete and unknown schema samples remain byte-identical after refused startup.
- Recovery-required and disputed holds survive reopen with suspension policy supplied by the caller. Expiry can free a higher request ID and admit a lower one atomically. Stale commands remain rejected. The WP1 late-dispute and seeded schedule checks remain in the workspace.

### Rollback negative control and WP3

The test `complete_database_restore_can_fork_history` saves a closed pending database, confirms the ride, observes cancellation rejection, and restores the entire earlier file. The same cancellation then succeeds in the restored history. This reproduces the HC-03 and HC-04 limitation in application storage. Process restart with the latest file and restoration of an old file have different guarantees.

WP3 should introduce the in-process RetainedAuthority head, submit and outcome contract, bind the expected head to the same transaction as the domain transition and outcome, and test signed continuity, stale heads, replay and v2 compatibility. Use a separate signature domain. An in-process head alone still shares the rollback domain. Witness isolation, client floors, key rotation, encryption and outcome retention remain later work.

### WP2 verification and storage measurements

All runs used synthetic data. The locked WP1 baseline passed 36 Rust tests including all six WP1 additions, 20 TypeScript tests, formatting, Clippy, type checking and the production build. WP2 passed the same checks with **50 Rust tests** (13 core, 31 authority, 5 spatial and 1 protocol), counting child processes only through their parent tests. The seeded exclusivity schedules passed. The existing Vite native config and chunk warnings remain.

INT-01 and GEO-01 Chromium journeys passed against the real Rust service. Nested int02 formatting, release WASM Clippy, the v2 exact-byte vector, both Python vault/recovery checks and three Node session tests passed. Genuine local Holochain 0.7.2 INT-02 normal and delayed discovery passed with five conductors. Rootless Docker SEC-01 passed the initial and repeat runs with the lease wait and synthetic vault rotation. Both verified suspension, unpaid completion, device replacement and historical evidence.

After stopping the suites, run `cargo test --locked -p int01 --bin int01 storage_sample -- --nocapture` on the local development host. Each debug-profile sample used a fresh FULL-synchronous file, one driver online and 50 sequential request/cancel pairs. Timing spans handler entry through committed response, excluding command construction, transport and setup. Reopen includes validation. Values are milliseconds.

| Run | Command p50 | Command p95 | Reopen | Closed file bytes |
|---|---:|---:|---:|---:|
| 1 | 11.443 | 19.743 | 1.616 | 2,064,384 |
| 2 | 11.686 | 20.941 | 2.354 | 2,064,384 |
| 3 | 19.523 | 35.806 | 2.476 | 2,064,384 |

These small samples describe one workload on a shared host. They establish neither a throughput target nor a speedup over WP1. Reads still scale with total rides, and retained outcomes include historical trip lists.

## WP3 — retained authority interface and signed history

[Interface, signed bytes, storage and WP4 handoff](AUTH01_RETAINED.md) · [ADR-013](../architecture/decisions/ADR-013-signed-authority-head.md)

The `RetainedAuthority` operations `head`, `submit` and `outcome` run in process over the WP2 rows. Each commit writes the booking rows, the outcome and one signed head in one transaction. **No running mode uses it yet**, and existing modes keep format 2 unchanged. It does not detect a restored store. `restored_store_still_forks_with_valid_signatures` shows the fork.
