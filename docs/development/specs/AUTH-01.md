# AUTH-01 — retained authority history

Status: **Proposed**. Depends on: MAIN-01. Addresses review findings H2, M6 and M7.

## Problem

The Market keeps its state, command outcomes and identity binding in one SQLite file. If an operator restores an older copy, nothing notices. The Market can then confirm a second ride for a driver who is already booked. [HC-03 and HC-04](../../../experiments/README.md) reproduced this.

## Goal

Restoring any older Market store is refused while an independent witness survives.

## Out of scope

Raft or etcd clusters, multiple regions, protection from a malicious witness, releasing stuck holds (SEC-02), and client login.

## Design

1. **Validate where the history is retained.** HC-04 showed that a counter beside a restorable database is not enough. Move the booking transaction into a separate **witness process** with its own storage and key. The Market service becomes a replaceable front end.
2. **One interface, `RetainedAuthority`,** with the three operations in [AGENT_KEY_CUSTODY](../../architecture/AGENT_KEY_CUSTODY.md#retained-authority-interface-for-a-later-review):

   | Operation | Input | Result |
   |---|---|---|
   | `head` | caller nonce | signed head |
   | `submit` | command ID, request digest, command, expected head | committed outcome and new head, or the original outcome for an exact retry |
   | `outcome` | command ID, nonce | outcome with proof that it belongs to the current history |

3. **Signed head:** region, epoch, sequence, previous head digest, state digest, signing-key version, nonce. A new signed domain, `huber.head` version 1. It does not alter v2 agreements.
4. **The witness checks and commits in one SQLite transaction:** expected head, epoch, `huber-core` transition, outcome and new head. No second transaction follows it.
5. **Clients keep a floor.** Each participant service stores the highest head it has verified and refuses an older or forked one. This also helps reveal a rolled-back witness.
6. **Rows replace the JSON state.** Tables: `head`, `ride`, `hold`, `outcome`, `binding`, `key_version`. Unique constraints on active driver and passenger holds back up the Rust checks.
7. **One hold rule.** Move "which phases hold a driver" into `huber-core`, include `Disputed`, and delete the copy in `State::busy`.
8. **Encrypt at rest** with SQLCipher. Keep outcomes for a stated period and only remove those of finished rides. A pruned ID returns "too old", never a fresh execution.

## Decisions needed first

| Question | Recommendation |
|---|---|
| Witness storage | Single-node SQLite. It isolates the rollback problem; etcd adds operations before the rules are settled |
| Where the witness runs | Separate container and volume now, separate host and administrator in SEC-02 |
| Witness unavailable | Refuse new bookings. Keep holds. Allow only the offline steps permitted today |
| Existing databases | Start fresh. State is disposable and HC-04's image format must not be reused |

## Work packages

1. Hold rule in `huber-core`, with tests. No storage change.
2. Row schema behind the current service, with the same external behaviour.
3. `RetainedAuthority` and the signed head, in process.
4. Separate witness process, restart and exact-retry handling.
5. Floors in the participant services, then key rotation.
6. Encryption, retention limit, runbook and ADR.

Each package is its own pull request. Packages 1 and 2 are useful even if the rest changes.

## Acceptance tests

- Snapshot the Market at every step of a ride and restore each one. Every restore is refused or catches up, and none creates a second hold.
- Two front ends submit at one revision. Exactly one commits.
- Kill either process before commit, after commit and before the reply. An exact retry returns the original bytes.
- Rotate the witness key mid-ride. Old outcomes and v2 agreements still verify, and a stale key is rejected.
- Lose the witness. No new bookings, and all holds remain.
- **Negative control:** restore every trust root together, including the floors. The fork must still reproduce, and the documents must say so.
- The seeded exclusivity schedules run against the new storage, plus all INT-01, GEO-01, INT-02 and SEC-01 journeys.

## Risks

The witness is a single point of failure. A front end can still delay or censor. One host administrator can still bypass everything until SEC-02.

## Rollback

Packages 1 to 3 revert cleanly. From package 4 the stored format differs, so reverting means starting with fresh synthetic state.
