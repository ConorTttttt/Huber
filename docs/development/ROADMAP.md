# Huber staged development roadmap

Status: **Proposed**, 2026-12-19, extended 2026-12-23. Stages are exit-gated, not time promises. Implement reversible foundations while research continues. Do not await all reports before starting P1/P2; do not build production-sensitive features ahead of relevant gates.

## Current work

**`main` is the authoritative application baseline**, from merge commit `1a5cf63` onward. Start every new branch from `main`. The earlier milestone branches are evidence and take no new work.

It contains [Phase 1](CURRENT_IMPLEMENTATION_AUDIT.md), [BASE-01](BASE01_INTEGRATION.md), [GEO-01](GEO01_IMPLEMENTATION.md), [INT-02](INT02_IMPLEMENTATION.md) and [SEC-01](SEC01_IMPLEMENTATION.md), consolidated by [MAIN-01](MAIN01_INTEGRATION.md) and verified after merging by [MAIN-02](MAIN02_VERIFICATION.md). [HC-01 to HC-04](../../experiments/README.md) remain separate experiments.

**AUTH-01 WP1 to WP4 are merged.** [WP4](AUTH01_WITNESS.md), with SEC-02 2c, moves booking decisions to a separate witness that refuses any ride command its participant did not sign. **REL-01 WP1 and [WP2](REL01_WORKLOAD.md) are merged.** Next is AUTH-01 WP5, in review in [#45](https://github.com/ConorTttttt/Huber/pull/45): a rolled-back witness store can silently break booking exclusivity, and every later milestone relies on that guarantee. The [next packages plan](NEXT_PACKAGES.md) orders WP5 and GEO-02 WP4b, and assigns store format numbers. REL-01 can run alongside it.

## Next milestones

Six have full [implementation specifications](specs/README.md): AUTH-01, REL-01, GEO-02, SEC-02, RT-01 and MOBILE-01.

```mermaid
flowchart LR
  MAIN01 --> AUTH01 --> SEC02 --> MOBILE01 --> PILOT01
  MAIN01 --> REL01 --> MOBILE01
  MAIN01 --> GEO02 --> MATCH01 --> PILOT01
  SEC02 --> GEO03 --> MATCH01
  REL01 --> RT01
  GEO03 --> RT01 --> NAV01
  GEO02 --> NAV01 --> PILOT01
  AUTH01 --> PAY01
```

PAY-01 is not a prerequisite for PILOT-01. A first pilot can stay unpaid.

### AUTH-01 — retained authority history

[Full specification](specs/AUTH-01.md)

[WP1 matrix and evidence](AUTH01_IMPLEMENTATION.md) cover joint holds and disputes. [WP2](AUTH01_STORAGE.md) adds transactional rows and unique holds. [WP3](AUTH01_RETAINED.md) defines the retained authority interface and a signed history in process, without connecting it to a running mode. [WP4](AUTH01_WITNESS.md) connects it to INT-02 and SEC-01 in a separate witness. Rollback detection remains open until WP5.

- **Scope:** give the Market an independently retained head that detects rollback. Rows instead of one JSON state, encrypted storage, a retention limit, and one shared definition of which phases hold a driver.
- **Depends on:** MAIN-01. **Inputs:** HC-03, HC-04, R02 epoch fencing, R03 witness, [interface notes](../architecture/AGENT_KEY_CUSTODY.md).
- **Accept when:** restoring any older Market store is refused while the witness survives. Two writers cannot both commit at one revision. Exact retries return the original outcome after failover and key rotation. Losing the witness stops new bookings and keeps active holds. Existing agreements still verify.
- **Risks:** restoring every trust root at once stays undetectable. The witness becomes an availability dependency. HC-04's full-image format must not be reused.

### SEC-02 — independent devices, identity recovery, adjudication

[Full specification](specs/SEC-02.md)

- **Scope:** enrol participants administered separately from the Market. Recover or succeed a lost signing identity. Add an authorised, audited transition that can release holds. Add certificate renewal and DNA membership proof.
- **Depends on:** AUTH-01, because a release decision must not be rolled back. **Inputs:** SEC-01, HC-04 review policy, R03, R04. R08 would help but does not exist.
- **Accept when:** the Market administrator cannot read or sign for a participant on a second host. A replacement identity verifies old agreements and cannot erase obligations. Only an adjudicator separate from both parties can release a hold, once, bound to ride and revision. Timeouts never release a ride in progress.
- **Risks:** social engineering of recovery, reviewer availability, passenger safety. Needs human policy as well as code.

### REL-01 — Holochain runtime reliability

[Full specification](specs/REL-01.md)

- **Scope:** explain and reduce SQLite lock errors and closed connections. Test delayed and partitioned networking, long runs and restarts.
- **Depends on:** MAIN-01. Can run alongside AUTH-01. **Inputs:** HC-03 runtime notes, INT-02 and MAIN-01 diagnostics, R02, R03.
- **Accept when:** each error class is traced to a cause or an upstream issue. Retries carry identifiers. A multi-hour run with injected partitions loses no evidence. Publication delay is reported as a distribution. The IPv6-disabled exit is reported upstream.
- **Risks:** causes may lie in Holochain itself. An HDI upgrade can change the DNA and needs its own review.

### GEO-02 — routing, geocoding, pickup and ETA

[Full specification](specs/GEO-02.md)

- **Scope:** real road routes, address search, pickup choice and ETA behind the existing ports. Quotes based on the route. A v3 agreement that commits to the route privately.
- **Depends on:** MAIN-01. **Inputs:** ADR-005, R01, R05. Packages 1 to 4a are merged. The adapters are not connected to the application. The primary test area for new work is [Valencia](VALENCIA_GEOGRAPHY.md). Valhalla and Photon are chosen for experiments only. Next: the [WP4b plan](GEO02_WP04B_PLAN.md), after AUTH-01 WP5.
- **Accept when:** route and ETA error is measured on a stated test set for one area. Provider failure shows no estimate instead of an invented one. Attribution, licences and query privacy are documented. v2 agreements still verify.
- **Risks:** map data quality, hosting cost, sending addresses to a third party.

### GEO-03 — authenticated, distributed driver presence

- **Scope:** signed, short-lived presence from real driver sessions, across more than one Market process. Coarse positions before booking.
- **Depends on:** SEC-02 identities for real sessions. Synthetic packages can start now. **Inputs:** GEO-01, ADR-003, R01, R03, R05, [R05B review](../research/summaries/R05B-Realtime-Networking.md), [dependencies](specs/GEO-03.md).
- **Accept when:** forged, replayed and expired presence is rejected. Passengers see only coarse positions until confirmed. No position reaches disk, logs or the DHT. Losing the presence service cannot confirm or release a ride.
- **Risks:** location inference from repeated queries, clock differences, GPS spoofing.

### MATCH-01 — dispatch and reassignment

- **Scope:** rank by ETA, send offers in turn, reassign after decline or timeout within one request.
- **Depends on:** GEO-02 and GEO-03. **Inputs:** R01, R03, open questions Q02 and Q21. R07 does not exist.
- **Accept when:** the same seed gives the same order. A request never has two live reservations. Seeded schedules cover reassignment races. Wait time and offer distribution are compared with nearest-driver ranking.
- **Risks:** unfair allocation, holding drivers too long, ETA errors.

### RT-01 — private live position

[Full specification](specs/RT-01.md)

- **Scope:** share live position between matched parties for one ride. Start with a WebSocket relay. Holochain signals are a possible comparison. MoQ is deferred.
- **Depends on:** GEO-03 for real sessions, and REL-01 for the Holochain signal comparison. Synthetic packages can start now. **Inputs:** ADR-006, R04, [R05B review](../research/summaries/R05B-Realtime-Networking.md), [holochain-moq review](../architecture/REUSE_ASSESSMENT.md).
- **Accept when:** only the two parties can read the stream, and access ends with the ride. Delay, gaps and reconnects are measured per transport. Buffers are bounded and nothing is stored. Booking still works with the stream down.
- **Risks:** relay metadata, reconnect time and background limits on phones.

### NAV-01 — turn-by-turn navigation

- **Scope:** driver guidance and rerouting.
- **Depends on:** GEO-02 and RT-01. **Inputs:** R04, R05.
- **Accept when:** rerouting works on recorded synthetic traces, signal loss is shown clearly, and guidance never changes booking state.
- **Risks:** driver distraction, stale maps, platform licence terms.

### MOBILE-01 — physical device feasibility

[Full specification](specs/MOBILE-01.md)

- **Scope:** diagnostic Android and iOS apps that run or remotely use a conductor.
- **Depends on:** SEC-02 and REL-01. **Inputs:** ADR-004, R04 benchmark list.
- **Accept when:** cold start, memory, battery, background survival and reconnect are measured on named phones. Keys use hardware-backed storage. A decision between embedded and remote conductor is recorded.
- **Risks:** operating system background limits, store rules, conductor size. The answer may be no.

### PAY-01 — sandboxed Unyt settlement

- **Scope:** settle a completed synthetic ride in an isolated Unyt sandbox behind the payment port.
- **Depends on:** AUTH-01. **Inputs:** [Unyt boundary](../architecture/UNYT_INTEGRATION.md), ADR-007. R09 does not exist.
- **Accept when:** settlement needs an authoritative completion. Retries settle once. Failure leaves the ride completed and unpaid. Disputes block it. No real value moves.
- **Risks:** engine version mismatch, undocumented external API, licence and regulation.

### PILOT-01 — controlled physical journeys

- **Scope:** a few consenting testers on a private route.
- **Depends on:** all of AUTH-01, SEC-02, REL-01, MATCH-01, RT-01, NAV-01 and MOBILE-01, plus legal, insurance, safety and privacy approval **for the place where it runs**. Choosing Valencia for demonstrations is not that approval.
- **Accept when:** a written go decision names the responsible people, the stop conditions and incident contacts. Location data is deleted on schedule. Every ride is reconciled against observers' notes.
- **Risks:** physical harm. No software milestone here establishes readiness on its own.

## Original stage plan

| Milestone | Scope | Exit evidence | Inputs |
|---|---|---|---|
| P0 Documentation | Import docs/reports, establish status and decision discipline | Maintainer reviews proposed ADRs and file layout | R01–R04 |
| P1 Web foundation | Existing UI remains working, clear mock labels, adapters, test runner and baseline audit | Lint/build pass or recorded blockers; reproducible tests and UI walkthrough | Current repo, Q01/Q04 |
| P2 Domain + simulator | Rust protocol/core/state machine, synthetic deterministic ride lifecycle, atomic test witness | Reproducible happy path; races, stale/duplicate, offline, cancel/recovery tests; no invariant failures | R03, ADR-002 |
| P3 Holochain minimal slice | One test DNA, minimal policy and accountability data, real independent agents, adapter, privacy guard | Two independent conductors or equivalent authentic integration, valid/invalid entry tests, metadata review, no public location/PII | R03, Q05/Q09 |
| P4 Geospatial + realtime | Local discovery/ETA service testbed, boundary search, candidate routing and transport comparison | Coverage, expiry, ETA and delivery metrics; compare baseline with MoQ; no public tracking | R05, R05B, ADR-003/005/006 |
| P5 Mobile diagnostic | Android/iOS shells over shared Rust and chosen runtime candidates, vault, push, offline recovery | Physical device benchmark, background/foreground, key custody and recovery, signed artifact build; runtime ADR updated | R04, Q13/Q14 |
| P6 Pilot readiness | End-to-end controlled marketplace, vetting, support, payments and legal/privacy/operational readiness | Explicit go/no-go by maintainer and qualified operators; no unresolved safety, exclusivity, payment or compliance blockers | R06–R09 |
| P7 Federation/scaling | Scale simulation, independent market operators, portable identity/evidence | Interop, authority routing, failure isolation and operating economics tests | R07/R10 |

## Prioritised work items

### P1 — working web foundation (start now)
- [x] P1-01: Inspect source and map existing rider/driver screens, services and mock-only features; inventory commands, dependency versions, existing tests and assets. Record baseline evidence.
- [x] P1-02: Keep current `HolochainRideshareAdapter` consumer API stable. Extract or isolate demo adapter and configurable provider selection; explicit simulation label and no fake “verified” status.
- [x] P1-03: Add runnable automated test command for existing pricing tests and core paths; use dependency lockfile.
- [x] P1-04: Introduce typed domain-facing ports and UI view-model mapping; handle pending/expired/rejected/offline without changing original look and feel.
- [x] P1-05: Document supported demo flows, unimplemented integrations, setup and failed checks.

### P2 — deterministic booking foundation (parallel with research after contracts)
- [ ] P2-01: Create minimal Rust workspace only as needed: pure protocol types, state transitions, deterministic IDs/clock, integer monetary values, explicit errors. Cross-language contract fixtures.
- [ ] P2-02: Define a regional authority contract: jointly reserve driver/request, guard one active passenger request, epoch/fence, expiry, durable commit decision, cancellation/termination. Start with in-process test store and persistence proof.
- [ ] P2-03: Build simulation runner with independent rider/driver actors and injectable latency, duplicate/delayed/out-of-order messages, time and crash/restart; deterministic seed logged.
- [ ] P2-04: Exercise complete synthetic ride; separate GPS, signed agreement intent, trip state and simulated settlement. Use test signing with explicit key custody; never label fabricated hashes as cryptography.
- [ ] P2-05: Reproduce R03 bounded formal analysis, document assumptions and extend passenger policy. Property/race tests (including repeated runs and seeds). Confirm recoverability under uncertain commit, no stale release or rebooking.
- [x] P2-06: Link web demo to deterministic backend adapter or fixture projection without duplicating rules; maintain pure domain package.

### P3 — Holochain and real coordination proofs
- [ ] P3-01: Check upstream compatibility/release, dependency licences, runtime packaging and test toolchain; inspect HoloHomes and holochain-moq source/tests and pin reference commits.
- [ ] P3-02: Create minimal city DNA integrity/coordinator pair(s) for scoped policy and deliberately minimal proof, not GPS or PII. Define schema version and validation. Do not implement entire speculative zome inventory.
- [ ] P3-03: Prove publish/read and validation across independent real conductor agents; include invalid author/data and absent dependencies, record actual results.
- [ ] P3-04: Inspect public actions/links for metadata and passenger linkage; keep sensitive evidence in a private synthetic vault. Verify storage/recovery assumptions.
- [ ] P3-05: Compare durable witness backends; implement a chosen test service and reproduce atomicity during restart/partition/retry. Keep output evidence and decision record.

### P4 — geospatial and live data
- [ ] P4-01: R05 intake; build pure geometry test harness (HoloHomes reuse candidate) and TTL in-memory presence; boundary, invalid GPS, duplicate and expiry tests.
- [ ] P4-02: Compare Valkey or other store, geocoding and router candidates; measure local regional data quality/ETA, routing cost and privacy. Map attribution and offline constraints documented.
- [ ] P4-03: Match eligible candidates using simple road ETA baseline; simulate poor coverage/no supply and stale drivers. Persist no public location.
- [ ] P4-04: Introduce private RealtimePort and synthetic driver sample stream. Compare WebSocket/Direct Signals/MoQ and record latency, staleness, disconnect/reconnect, authorisation and bounded memory. Separate outbox for durable events.
- [ ] P4-05: Assemble one local reproducible demo with geospatial edge/witness adapter/Holochain, measuring bottlenecks before service scaling.

### P5–P7 — gated work
- [ ] P5-01: Kotlin/Swift diagnostic prototypes + Rust FFI; real devices, runtime and licensing checks.
- [ ] P5-02: Encrypted vault, key recovery, foreground/background permission, push notifications, lifecycle and privacy tests.
- [ ] P5-03: Integrate native map/nav only after R05 and physical test gate; preserve web harness.
- [ ] P6-01: R06/R08 product, accessibility, vetted identity and safety requirements; operator incident/dispute workflow.
- [ ] P6-02: R09 payment and pricing; actual integration only when approved with reconciliation and failure tests.
- [ ] P6-03: Legal/insurance/operational and retention review, physical field tests with consent, economics and readiness decision. No commercial service before approval.
- [ ] P7-01: R07 matching simulations; advance beyond baseline only on comparable results.
- [ ] P7-02: R10 federation, portability and multi-operator authority tests; validate trust, governance and isolation.

## Minimum failure matrix

| Case | Required result |
|---|---|
| Two passengers contend for one driver | At most one confirmation |
| One request targets two drivers | At most one confirmation |
| Passenger starts overlapping request IDs / two devices | No two active confirmed rides under one-active policy |
| Cancel races with commit | One authoritative resolved outcome, no conflicting UI promise |
| Lease expires; delayed acceptance | Stale transition rejected |
| Authority commits but response lost | Durable outcome lookup reconciles without duplicate |
| Client process dies during reservation/confirmed trip | Recover state and outbox, no silent release |
| Witness unavailable | New bookings pending/failed, not confirmed |
| GPS expires or transport reconnects | Mark stale, resume latest authorised location, no replay into business state |
| Already-confirmed ride loses network | Allowed offline transitions journalled; reconcile after reconnect |
| Repeated completion/payment/rating | Idempotent, not double credited or rated |
| Routing fails / no candidate | Clear no-service/degraded result, no fabricated ETA |
| Settlement fails after trip completion | Show completed but not settled |
| Public record/log inspection | No raw GPS, private contact, credentials or passenger-linked private trip payload |

## Proposed measurement targets (not verified)

Use quantitative gates with declared conditions and sample sizes, not universal performance promises. R03/R04 propose p95 post-accept confirmation <2 s and zero unresolved double-bookings, R04 physical reconnect/battery/latency and memory gates. Establish baseline first; record p50/p95/p99, sample count, device/network, error/drop rate and state divergence. Averages alone are inadequate. No concurrency or battery claim without actual measurements.

## First review deliverable

Small source diff; preserved UI; test command and outputs; clear simulator vs actual functionality; architecture changes and outstanding questions; next work item. No real passenger identities, payment money, public live GPS or deployment.
