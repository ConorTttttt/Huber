# Integration round 2, stage 2

2026-12-31. Signed ride commands ([#41](https://github.com/ConorTttttt/Huber/pull/41)) and the Holochain workload ([#30](https://github.com/ConorTttttt/Huber/pull/30)), reviewed, tested together and merged in that order. Synthetic data only. Nothing was deployed or released, and no existing state was migrated. [Stage 1](INTEGRATION_ROUND_2.md) has the plan.

**Huber is still not safe for independent real participants.** B2, B3 and B4 are open. See the [register](SECURITY_BLOCKERS.md).

## Commits

| | Commit |
|---|---|
| `main` at the start | `77f4c1b15063761b10bd1fd45bdddf02dc2b77d0` |
| #41 as first reviewed | `7666ce580705b02707831c5adb3ba7cb2e02bada` |
| #41 with the review's fixes, as merged | `37e47734d8b9c82eefe0aab1ea61c97d994371b0` |
| #30 before the change | `f2e91110e29c6f5ee4fe2a8b66289159aef2840d` |
| **Combined commit tested**: `main`, #41 and #30 | `3a4fd9daf176970dc149c51df505caec8eaea847` |
| #41 merge | `7e1fec8aabd02bbc8228e70bfc6115ee1aee115e`. Its files are identical to `37e4773` |
| #30 merge | `144ab579b85d5b3bebdd31b2d2df3a799425d100` |

## Security review of #41

Read in full by someone other than its author and the Stage 1 reviewer: witness, transaction, statement library, participant service, coordinator, front end, fleet script and tests. This is not an external audit.

| Question | Finding | Evidence |
|---|---|---|
| Can the Market front end commit a booking itself? | No. In SEC-01 it has no store, booking program or signing key, only a TLS connection to the witness | `fleet.sh`, `sec01/market.mjs`, SEC-01 journey |
| Is the signature checked in the transaction that applies the command? | Yes, under the write lock, against keys in the store's own rows | `Retained::write` |
| Can the Market operator fabricate an acknowledgement? | No. Also tried from inside the Market container with its own credentials | `sec02_unsigned.mjs`, SEC-01 journey |
| What does a signature bind? | Marketplace, participant, role, key version, command ID and the digest of the exact command. That command holds the ride, revision, epoch, market number and action | `CommandAuthorship`, `RideCommand` |
| Is the wrong participant's signature refused? | Yes, including another genuine conductor agent signing in the passenger's name | INT-02 journey |
| Can a suspended participant advance a ride? | No, and neither can the other party while the suspension lasts | `nothing_unsigned_moves_or_releases_a_confirmed_ride` |
| Can a forgery use up a genuine command ID? | No. A refused signature stores nothing | `sec02_unsigned.mjs` |
| Are exact retries idempotent? | Yes, also after a restart and after expiry. Changed content is a conflict | Rust tests, `lost-response` |
| Can anything unsigned complete a ride or free a confirmed one? | No, at any stage after confirmation | The test above, added by this review |
| Are agreement v2 and the DNA unchanged? | Yes. No diff in `int02/protocol` or `int02/integrity`. The DNA hash is identical before and after when built at the same path | Built both and compared |

### Found and corrected

| Finding | Correction |
|---|---|
| An older INT-02 directory was refused only after its conductors had opened it | Refused first |
| `fleet.sh init` overwrote pinned files in an older SEC-01 directory, and `found` would create a second store for the same participants. Only the Market refused, at the end | Both refuse before Docker runs |
| The rollback note was unsafe. Older code pointed at a newer directory creates an empty Market that knows none of its rides. Reproduced | [New procedure](AUTH01_WITNESS.md#rollback): always use a new, empty directory |
| No test covered long delays, lapsed shifts, polling and suspension at every stage after confirmation | Rust test added. It passed without a code change |

The first two had failing tests before the fix, in `int02/sec01/fresh.test.mjs`.

### Vulnerabilities that remain

- **B2.** Restoring an old witness store is not detected.
- **B3.** One host administrator controls every container, including the witness and its keys.
- **B4.** No recovery for a lost identity, and no authorised release for a stuck ride. Policy and code are both missing.
- **The Market can delay, drop or misreport.** Participants check the fare and agreement, but not the route, ride stage, other party or currency sign.
- **The Market can choose between two genuine answers.** It can hold a signed `Acknowledge`, report a failure, and deliver it after the passenger signs a `Dispute` at the same revision. Package 5 should let participants verify each reply.
- **INT-01 and GEO-01 accept unsigned commands** by design. They are local simulations.
- **GPS and live-tracking security is not implemented.**

## The workload after #41

It already sent commands through the participant bridge, so each participant's own agent signs them. No fault, assertion or retry was removed. #30 now also:

- expects eight refusals in the browser journeys, because #41's journey makes four more forged attempts;
- audits every command the witness stored, in every run, without the Rust or zome code and with keys read from the conductors;
- requires each step of a completed ride exactly once, signed by the right person;
- has a control in which the wrong real agent signs a completion. The audit catches it;
- uses new result formats, so runs from before signed commands cannot be pooled.

## Tests

| What ran | Commit | Result |
|---|---|---|
| Rust format, Clippy with warnings denied, workspace tests | `37e4773`, `3a4fd9d` | Passed, 114 tests |
| Signed-statement vectors and [workflow](https://github.com/ConorTttttt/Huber/actions/runs/53043531570) | `3a4fd9d` | Passed |
| Forgery and replay, `sec02_unsigned.mjs`: all 16 commands | `37e4773`, `3a4fd9d`, `main` at `7e1fec8` | Passed |
| Web type check, tests and build | `7666ce5`, `3a4fd9d` | Passed |
| INT-01, GEO-01 and Paris journeys in Chromium. Map tiles were blocked by the test network | `37e4773` | Passed |
| Session, fare, migration, diagnostics and workload tests | `3a4fd9d` | Passed, 52 tests |
| Vault, recovery and vault audit | `3a4fd9d` | Passed |
| INT-02 normal and delayed, SEC-01 two rides, [real conductors](https://github.com/ConorTttttt/Huber/actions/runs/53041557510) | `37e4773` | Passed |
| The same on the [combined commit](https://github.com/ConorTttttt/Huber/actions/runs/53043899757) | `3a4fd9d` | Passed |
| [Smoke matrix](https://github.com/ConorTttttt/Huber/actions/runs/53043897649), four runs of each configuration, the smallest the workflow offers | `3a4fd9d` | Passed, 24 of 24. Three planted faults caught |
| [CI on `main`](https://github.com/ConorTttttt/Huber/actions/runs/53045150311) after #41 | `7e1fec8` | Passed |
| Forgery and replay, and the 52 Node tests, on `main` after #30 | `144ab57` | Passed |
| [CI on `main`](https://github.com/ConorTttttt/Huber/actions/runs/53048225346) after #30 | `144ab57` | Running |
| INT-02 and SEC-01 with [real conductors on `main`](https://github.com/ConorTttttt/Huber/actions/runs/53048239417) after #30 | `144ab57` | Running |

### Full campaign

[Run 53045183270](https://github.com/ConorTttttt/Huber/actions/runs/53045183270) at `3a4fd9d`. This is new evidence. The earlier 120 runs are not reused.

| Configuration | Passed | Receipts held | Stored commands verified |
|---|---:|---:|---:|
| normal | 20 of 20 | 40 of 40 | 380 of 380 |
| delayed | 20 of 20 | 40 of 40 | 380 of 380 |
| restart | 20 of 20 | 40 of 40 | 320 of 320 |
| clean-restart | 20 of 20 | 40 of 40 | 320 of 320 |
| conductor-kill | 20 of 20 | 40 of 40 | 320 of 320 |
| lost-response | 20 of 20 | 40 of 40 | 320 of 320 |

All 600 vaults were read. No receipt was lost, duplicated or conflicting, and no confirmation was false. With no failure in 20 runs, one configuration could still fail about 14% of the time (95% confidence).

**Not run:** physical phones, two hosts with separate administrators, long runs, network partition.

## Stage 3

**It may proceed with synthetic data.** The dependency it waited for is on `main`. Start with AUTH-01 package 5, which closes B2 and lets participants check what the Market reports. Real participants, locations, payments and deployment remain unauthorised.
