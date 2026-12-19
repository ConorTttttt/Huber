# ADR HC-03 · transactional authority outcomes and evidence recovery

Proposed for experiments. [Results](RESULTS.md) · [operational details](README.md)

## Decision

Keep Market responsible for reservation, expiry, cancellation, trip transitions and both exclusive holds. Use a private Rust worker for one candidate transition. Python verifies a bounded actor envelope and supplies only committed state and trusted time. A rejected candidate cannot leak a partially advanced Market into the next command. SQLite stores the signed body's exact text, immutable response bytes and post-command snapshot together. One writer owns an advisory lock and BEGIN IMMEDIATE. The ledger uses schema version 1, synchronous FULL, default rollback journal, unique actor/command and sequence keys, and update/delete rejection triggers for outcomes. The guard carries the authority key, epoch, committed head and at most one prepared successor.

HC-02's fsync and rename snapshot is smaller and survives straightforward restart. It lacks a durable history for arbitrary duplicate commands and a separate rollback reference. SQLite makes the command, outcome and reservation update atomic. Full snapshots and whole-prefix checks intentionally trade performance for auditability in this tiny lab. No throughput comparison or large-history suitability is claimed. A signed result is derived only after commit. Deterministic Ed25519 lets a lost reply be reproduced without a second transition.

## Recovery and trust

1. Verify schema, SQLite quick check, pinned key consistency, row counts and the SHA-256 chain of exact commands, outcomes and checkpoints.
2. The guard persists a prospective digest before ledger commit. On restart accept only the previous or prepared digest and finalize whichever actually committed. An unexpected head stops processing. Investigate or restore a matching trusted backup. Never auto-reset identity.
3. Commit the ledger, finalize the guard, then sign. The operator must preserve the guard separately to detect ledger-only rollback. Both files reside on the same host here. Restoring both or forking a writable copy defeats the scheme. File locks coordinate only cooperating instances on one filesystem. Checkpoint hashes provide no independent root of trust.
4. Rotation changes the key and epoch atomically within the guard. A participant must acquire the new pin independently. Old commands cannot mutate the new epoch. A surviving trusted clock and monotonically increasing checkpoint time are assumed. Clock rollback below the latest committed command time fails closed. An incorrect forward jump can still expire a valid reservation. No quorum, secure time or Byzantine protection.

The lab trusts process executables, operator arguments, enrollment and pairing, OS permissions and time. The scheduler has no programmatic need for either actor's private key, but the same OS user can read files or change binaries. Actor signatures use the HC-02 terms format with separate software credentials, outside Lair. The standalone runtime experiment does not bind these credentials to a Holochain device. The authority can correlate both keys and holds plaintext command data and its local seed. Only synthetic data is acceptable.

## Completion

Passenger start advances the simulator through pickup. A driver's report requires InProgress and alone records an unacknowledged claim. It cannot free a driver, create eligibility or prove physical travel. A passenger agreement or dispute acknowledges that the trip has ended. Market advances to Completed, then Disputed where appropriate. Either branch releases holds for new journeys. Only agreement creates eligibility. No payment is executed. A passenger who disappears can strand a driver. HC-04 must distinguish a dispute about the end of travel from a fare dispute and provide authenticated timeout adjudication. Do not unlock from a driver statement alone.

## Priorities for HC-04

1. Independently protect the epoch, head and key custody. Test restored and split writers with an external trust source, crash recovery during rotation and operator recovery without silent reinitialization.
2. Replace the local spool and shared account with authenticated independent hosts. Implement automatic redelivery, fresh status challenges per action, cross-device identity recovery, credential revocation and recovery from backup without a surviving trusted controller.
3. Test bounded hold release, passenger unavailability, contradictory reports and adjudication. Separate physical safety from financial disputes.
4. Trace transaction failure and retry identities in a provisioned Holochain build. Repeat with real partial arcs, packet partitions and isolated CPU quotas. Compare grant gossip and direct publication. Queue writes per author.
5. Evaluate hardware-backed wrapping via Android Keystore and iOS Keychain, backup exclusion, rotation interrupts, process death and cold-start costs on physical devices.

Rollback removes experiments/hc03 and its documentation links. No changes to the product or previous experiment data formats.
