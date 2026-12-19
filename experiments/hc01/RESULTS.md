# HC-01 experimental results · 2026-12-19

**Finding.** Independent passenger and driver conductors can agree on a typed digest, verify both signatures and a separately signed reservation reference, retain private evidence and recover it from the same local store. Another conductor can see both authors' activity. This rules out assuming that private source-chain entries conceal a ride's timing. The experiment establishes neither booking exclusivity nor a production privacy guarantee.

Branch base [Phase 1](https://github.com/ConorTttttt/Huber/pull/1) at 0083bb7f06776160724815146b45edfc4871be13. Only experiments/hc01 changed. [Reproduction](README.md) · [Decision and next integration](ADR-HC01.md).

## Tested compatibility

| Component | Evidence |
|---|---|
| Environment | Linux x86_64, two CPU quota, 8 GiB memory. Node 24.22.3 and npm 11.19.1. Development host only |
| [Holochain release](https://github.com/holochain/holochain/releases/tag/holochain-0.7.2) | Official stable conductor and hc CLI 0.7.2, local kitsune2-bootstrap-srv-iroh-relay 0.5.4. GitHub asset digests checked. Conductor build-info lists revision 257e49d5c5cb9b413f76dba2fe657e39e6c60449, Rust 1.96.1, HDK 0.7.2, HDI 0.8.2 and Lair requirement 0.9.0. Embedded Lair exercised, no standalone Lair version inferred |
| WASM | rustc and cargo 1.100.1, wasm32-unknown-unknown, HDK 0.7.2, HDI 0.8.2, holochain_serialized_bytes 0.0.57. Cargo.lock and target-specific getrandom configuration. Release compilation, format check and strict WASM Clippy passed. HDI's inline entry enum has a documented size lint allowance |
| Packaging | hc dna pack and hc app pack with manifest version 0. All three installs enabled fresh cells with distinct agent keys on one DNA hash. Each run deliberately changes the seed and authority property |
| App and admin APIs | @holochain/client 0.21.2. Admin API creates or installs agent keys, grants app signing access, issues tokens, exchanges peer info and inspects dumps. Authenticated app connections sign zome calls. Three separate data roots and processes with full target arcs, request timeout 5 s, loopback bootstrap and plaintext test relay. No public bootstrap selected |
| Sweettest | 0.7.2 registry metadata exposes sweettest and wasmer-sys-cranelift. The related MoQ test workspace pins 0.7.0. No Sweettest build or compatibility claim here. Release conductors were exercised directly |
| Application regression | Root cargo test --locked passed 9/9. bun run lint, bun run test (20/20) and bun run build passed. Existing Vite warnings remain |

The [reuse assessment](../../docs/architecture/REUSE_ASSESSMENT.md) pins HoloHomes 54ff31d and holochain-moq fba4ccf. Reviewed HoloHomes rentals tests/common.rs, flat-op checks and packaging, plus MoQ's separate DNA workspace, hdk-bridge and holochain-e2e/tests/holochain_to_moq.rs. Used independent code and package definitions. No source copied from either project. HoloHomes rental code lacks a confirmed redistribution grant. MoQ declares MIT OR Apache-2.0 at workspace level. Holochain's release license text, HDK, HDI and JS client identify CAL-1.0. Serialized bytes declares Apache-2.0. Review corresponding source, user data access, notices, combination terms and transitive licenses before distribution. No change to Huber licensing. No binary or keystore checked in.

## Protocol and assertions

1. The harness pins the synthetic authority key in DNA properties before genesis. The authority publishes a version-1 policy marker. Passenger and driver retrieve it by action hash. Integrity checks policy author and version on record and entry creation. App updates and deletes are rejected in validation. Policy updates were tested, deletes were not exercised.
2. The passenger proposes request 42 with two roles, a policy action, version 1, synthetic fare 1295 minor units and a bounded canary note. Each zome decodes a typed struct, checks roles, requires its local policy and computes HDK hash_entry over the typed bytes. A reversed JS field order yielded the same digest. This only establishes agreement under the pinned serializer. No language-independent canonical encoding is claimed.
3. Both participants separately sign the domain-labelled consent digest with their local agent keys. The authority fixture signs a different domain containing digest, epoch and expiry in Unix milliseconds. It signs test vectors on demand, including expired ones. It never allocates capacity. The single test controller passes signatures and receipt to each side over app WebSockets. Only the proposal, acknowledgement and delivery probes traverse remote signals. The controller is trusted and sees both sides.
4. Each side checks actor, policy, signatures, receipt epoch and initial expiry before private retention. Identical sequential retries return the same action. Another signed epoch for the same retained request conflicts. Expiry gates admission, not reading or completing an already retained agreement. No distributed fencing, simultaneous writer proof, bilateral atomicity or service attestation is established.
5. Only the driver can issue a completion statement over the retained agreement. Both independently verify and store it. A repeated command returns the existing completion hash. Substituting a consent signature fails. Completion proves a driver statement only. No payment or passenger confirmation of completion is inferred.
6. The driver process stops. A send while unavailable yields no observed application delivery before expiry. Restart with the same store and passphrase, a new app socket and refreshed discovery restores two identical records and the initial retain result. A new signal arrives after retry. This tests a process restart, not loss of disk, both clients, signing credentials, network partitions or a crash mid-write.

checks.mjs requires 16 specific rejections including third-party publish and update attempts, wrong schema, invalid roles, missing signatures, swapped signer, changed fare, invalid epoch binding, expired reservation and premature completion. A third-party update can fail at mandatory record lookup before reaching integrity validation. The original author update must independently fail with the immutable rule. Further assertions cover duplicate commands, conflicting receipt, wrong signal route, driver-only completion and invalid completion signatures. Private evidence verification is a coordinator convention. Remote validators cannot enforce hidden semantics against a modified coordinator.

## Communication and privacy inventory

| Surface | Observed data and limits |
|---|---|
| Public policy | One app body on the authority chain, version only. Authority key and network context are known to participants. No fare, terms, participant list or itinerary in the policy |
| Private evidence | Two app records per participant, retained agreement and completion. Terms and both consents, signed reservation and optional driver completion are private. HDK random salt per local agreement prevents equal entry hashes across copies in this run. Four distinct evidence hashes observed. Participant keys remain in private terms to bind roles |
| Header visibility | Authority read all four private evidence headers and four capability headers by known action hashes. Body was Hidden. Header author, timestamp, sequence, entry type and hash matched local records. Adjacent actions and correlated timing can associate parties. This probe supplied the hashes, so it does not measure passive enumeration |
| Capability grants | Two private grants per participant in these runs, app signing and a listed unrestricted recv_remote_signal grant. The latter checks provenance, role, signed envelope, policy and expiry before emitting to the local app. This is a test inbox, not a confidential membership or denial-of-service boundary. The app controller has broad local privileges |
| Delivery | Signed application acknowledgement, duplicate and reordered arrivals tested. The client accepts increasing sequences [1,3,5] after sending 1,3,3,2, expired 4 and 5. Expired callbacks logged a stale rejection. Session high-water state is in memory and gaps are allowed. No durable queue or exactly-once transport |
| Inspection | Each local participant dump contained markers for synthetic passenger, driver, pickup, destination, GPS, payment and chat. No marker found in the three sampled integration dumps, including limbo, or in the authority chain and peer responses. No authored links or inbox tag in sampled DHT data. Tests search decoded strings and embedded bytes. This is not a proof about every encoding or future gossip |
| Outside the DHT | Controller, local logs, grant secrets, peer directory, relay endpoints, traffic size, timing, backups and caches can reveal data. No packet capture, traffic analysis, secure erasure, mobile backgrounding or production key custody was tested. A failed signal decode during development printed synthetic payload bytes to verbose runtime logs. Never use private inputs here |

## Measured runs

Two consecutive invocations of `time ./run.sh` after bootstrap and dependency warm-up, fresh seeds and stores each time. Wall time includes build, packaging, setup, assertions, restart and cleanup. A/P/D means authority, passenger and driver.

| Run | Exit | Wall time | Authored A/P/D | Integrated ops A/P/D | SQLite lock log matches | Stale signal / connection closed matches |
|---|---|---|---|---|---|---|
| 1 | 0 | 48.279 s | 7/8/8 | 44/48/53 | 11 | 1/2 |
| 2 | 0 | 45.465 s | 7/8/8 | 41/54/54 | 7 | 1/1 |

These are asynchronous snapshots. Integration counts differed and full convergence was not asserted. Holochain reported database-is-locked errors in its integration consumer (SQLite 5 and 517 observed during development). Results show successful reads and completed checks despite those messages. They do not establish recovery of every affected operation. Connection closures occurred around deliberately stopping the driver. Diagnostic counts are text matches, not independent incident counts or performance guarantees.

During bring-up the HDK documentation's ExternIO receive example produced a deserialization failure. A typed packet/signature callback worked with 0.7.2. Initial Clippy without the WASM-specific getrandom setting failed. The scoped Cargo configuration now supplies it to build and lint. Existing unit tests, live process checks and printed counts can be reproduced without committing unredacted runtime logs.

## Remaining risks in priority order

1. **P0 · Privacy and access.** Compare against vault-only evidence, minimise observable chain activity, restrict the inbox and app signing scope, suppress sensitive diagnostics and test unwanted callers. No public ride identifiers.
2. **P0 · Authority and recovery.** Replace the fixture with a read-only interface to actual fenced outcomes. Verify authority rotation, split commits, concurrent retries, replay after restore, clock uncertainty and journal durability before making promises to passengers.
3. **P0 · Storage reliability.** Reproduce the SQLite contention on dedicated hosts, track op IDs through limbo to integration, measure convergence under shutdown and restart, and escalate a minimal reproduction upstream if persistent.
4. **P1 · Protocol.** Add cross-language canonical fixtures, migration and epoch tests, durable idempotency keys, bounded inboxes and expiry-aware acknowledgements. Require separate passenger completion or dispute handling. Full source-chain scans are unsuitable at scale.
5. **P1 · Transport and runtime.** Compare the signal path with scoped MoQ via RealtimePort for transient updates only. Measure real NAT, relay trust, reconnection, zero-arc availability and physical handset lifecycle. No mobile inference follows from these desktop runs.
