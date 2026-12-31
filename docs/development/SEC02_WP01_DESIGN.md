# SEC-02 package 1: security design

Written 2026-12-31 against `main` at `fe96dfc`. **Documentation only.** No authentication, recovery or booking code changed, and only the [enrolment rules](../architecture/decisions/ADR-015-enrolment-rules.md) are approved.

## Documents

| Read for | Document |
|---|---|
| Threats, trust boundaries, findings in the code | [Custody threat model](../architecture/INDEPENDENT_CUSTODY_THREAT_MODEL.md) |
| Joining, renewing, revoking | [Enrolment](../architecture/PARTICIPANT_ENROLMENT.md) |
| Lost devices and keys, vault recovery | [Succession](../architecture/IDENTITY_SUCCESSION.md) |
| Releasing a stuck booking | [Adjudication](../architecture/ADJUDICATION_POLICY.md) |
| Outcome for every phase and event | [Recovery matrix](../architecture/RECOVERY_MATRIX.md) |
| Proposed bytes | [Message formats](../architecture/SEC02_MESSAGE_FORMATS.md) |
| Acceptance and adversarial tests | [Test plan](SEC02_TEST_PLAN.md) |
| **What the maintainer must decide** | [Open decisions](../architecture/SEC02_OPEN_DECISIONS.md) |
| Decision record | [ADR-014](../architecture/decisions/ADR-014-independent-custody.md) |

## Relationship to AUTH-01

There is one booking authority. Succession, standing and resolution are **new command types for AUTH-01's `submit`**, committed in the same transaction as rides, holds, outcome and head. The approval service collects signatures and has no booking state.

Status at writing: AUTH-01 packages 1 and 2 are on `main`. Package 3 is **unmerged** in [PR #27](https://github.com/ConorTttttt/Huber/pull/27). This section was checked against its interface at `e0a15e6`, so check it again if that changes. Its heads share a file with the bookings, so it does not detect a restore. SEC-02 therefore waits for packages 4 and 5, not 3.

| Operation | Input beyond the AUTH-01 envelope | Checked against | Outcome |
|---|---|---|---|
| Enrol | Request, 2 or 3 possession proofs, admission | Challenge, roster, key uniqueness | New binding, version 1 |
| Renew or replace device | Statement, proofs, approval for replace | Challenge, standing, key version | Certificate set changed. Rides unchanged |
| Suspend or reinstate | Statement and signature | Next standing sequence | Standing changed. Offers and pending reservations cancel as today |
| Succeed | Statement, claim, approvals | `from_version`, obligations, observed head, roster | Old key ended at this sequence, new key current. Holds unchanged |
| Resolve | Statement and approvals | Epoch, request, agreement, revision, phase, observed head, roster | Terminal phase, revision +1, holds released, settlement blocked |
| Change roster | New roster, approvals from the current one | Sequence and previous digest | New current roster |
| Ride command | Agent signature | Key version, then existing rules | As today |

The AUTH-01 envelope is `Submission`: command ID, digest, expected head and canonical command. **Expected head** is supplied by whoever submits, and is refreshed on retry. **Observed head** is what the approvers signed, possibly hours earlier, and only has to be an ancestor. Treating them as one field would make human approval unusable or replayable.

### What SEC-02 needs from AUTH-01

These are requests to its owner. This work changes none of its code or specification.

| # | Need | Package | In PR #27 | Without it |
|---|---|---|---|---|
| R1 | The witness verifies participant and approver signatures itself | 4 | No. Its handoff asks for actor evidence | A front end can acknowledge for a passenger |
| R2 | Bindings by participant number and key version, with start and end sequence. The pin covers genesis, not the current keys | 4 | No. The old pin remains | The store refuses to open after any succession |
| R3 | Standing, roster, challenges and certificates are part of the retained state digest | 4 | No. Suspension still comes from the caller | A restore reinstates a stolen device |
| R4 | Resolution, succession, standing and roster records are never pruned | 6 | Nothing is pruned yet | A resolved ride counts as finished, so its evidence would be deleted |
| R5 | An ancestor check for a given head digest | 4 | Data exists in `history`. No operation | Approvals go stale whenever any ride moves |
| R6 | Refused statements return `Rejected`, not a stored outcome | 4 | Only `Retain` does. Other refusals are stored | A valid case can be blocked forever |
| R7 | Both parties can fetch a signed resolution with proof that it is in the current history, without seeing each other's snapshot or other rides | 4 | `outcome` gives the proof. Callers are not authenticated, and results hold one actor's snapshot | The Market can hide or invent a release |
| R8 | Rotating the head key does not touch the v2 receipt key, which is a DNA property | 5 | Yes, separate keys. Rotation is not built, and a head cannot follow one with another key version | An accidental DNA change |

PR #27 also warns that heads hold unsalted digests of outcomes and rows. Approvers and archives here keep only a head **digest**. Sharing full heads with approvers needs the privacy review it asks for.

One more request came from review:

| # | Need | Package | In PR #27 | Without it |
|---|---|---|---|---|
| R9 | The witness accepts signed resolutions, and serves outcomes to the parties, by a route that does not pass through the Market | 4 | No. There is no network service yet | The Market can hide a decision |

### What waits for what

**Decide later:** [operator suspension and device replacement](../architecture/SEC02_OPEN_DECISIONS.md#decide-later-suspension-and-device-replacement) were deferred by the maintainer. They block package 5 and the replacement half of package 3.

| SEC-02 package | Build | Merge | Enable |
|---|---|---|---|
| 2a statement library | Now, after format review | Now | Not applicable |
| 2b enrolment, two hosts | Now, under [ADR-015](../architecture/decisions/ADR-015-enrolment-rules.md) | Before AUTH-01 package 4, if labelled as not rollback-safe | **AUTH-01 package 4** |
| 2c signed ride commands | With AUTH-01's owner | **With AUTH-01 package 4** | AUTH-01 package 4 |
| 3 renewal | After 2b | After 2b | AUTH-01 package 4 for lasting revocation |
| 4a `Resolve`, `NoStart` | **After AUTH-01 package 4** | After AUTH-01 package 4 | **AUTH-01 package 5** |
| 4b `EndedSafely` | After safety policy D3 | After D3 and D11 | AUTH-01 package 5 |
| 5 succession | **After AUTH-01 package 4** and 2b | After AUTH-01 package 4 | **AUTH-01 package 5** |
| 5b signed vault archive | After 2a | After 2a | Needs no AUTH-01 package. The recorded head is informative only |
| 6 membership proof | Needs a separate Lair server, see V1 | Last | New DNA network |

Package 4 of AUTH-01 matters because a restored store could undo a release or revive a stolen key. Package 5 matters because, without client floors, a rolled-back witness could do the same unnoticed.

## Work packages from here

Numbers follow the [specification](specs/SEC-02.md). Letters split large packages. Each is one reviewable pull request.

| Package | Scope | Likely files | Not included |
|---|---|---|---|
| **2a** | Pure Rust crate for statements, digests and verification. No I/O, clock or storage | New crate, not `int02/protocol` | Any caller |
| **2b** | Invitation, request, comparison code, admission. Two-host harness | `int02/sec01/`, coordinator signing function | Succession, membership proof |
| **2c** | Agent signature on every ride command, checked by the authority | `crates/int01`, `int02/participant.mjs`, coordinator | New ride phases |
| **3** | Overlapping certificates for participants and Market | `int02/sec01/` | Agent key change |
| **4a** | `Resolve` with `NoStart`, new terminal phase, roster | `crates/huber-core`, `crates/int01` | `EndedSafely` |
| **4b** | `EndedSafely` | Same | Any automated judgement of safety |
| **5** | Suspension in retained history, succession, restricted successor, verifier for old evidence | `crates/int01`, `int02/sec01/` | Seed restore, see D18 |
| **5b** | Signed vault archive | `int02/sec01/recovery.py` | New backup service |
| **6** | Membership proof | `int02/integrity`, DNA manifest | Any booking entitlement |

**Suggested order:** 2a, 2b, 3, 5b while AUTH-01 continues. Then 2c with AUTH-01 package 4, then 4a, 5 and 6. 4b waits for its policy.

This adds 2c to the specification. Without it, SEC-02 could move every key to another machine and the Market could still complete a passenger's ride.

`crates/huber-core`, `crates/int01` and the Market services belong to AUTH-01 under the [proposed ownership table](https://github.com/ConorTttttt/Huber/pull/13), so 2c, 4a and 5 need its owner's agreement.

## Evidence for this package

| Check | Result |
|---|---|
| Unsigned ride commands accepted | Reproduced. The built worker moved a ride from established to `Completed` through seven unsigned commands, including the passenger's `Verify` and `Acknowledge` |
| Successor acknowledgement refused | Reproduced. `Invalid` |
| Replaced roster key | Reproduced. The store refused to open with `market binding mismatch` |
| Example statements, digests and signatures | Generated in Python, checked independently in Node |
| [Assumptions V1 to V4](../architecture/SEC02_OPEN_DECISIONS.md#technical-assumptions-now-tested) | Run on real local conductors and a minimal TLS server. The older-copy fork and the certificate results were run twice |
| The designed tests, containers, separate hosts, devices | **None run.** No behaviour changed |

The worker check drove the real binary over its private pipe, as the Market host does, with synthetic keys and a disposable database. It did not break TLS or a container. It shows what the Market operator can do, not an outsider.
