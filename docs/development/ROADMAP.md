# Huber staged development roadmap

Status: **Proposed**, 2026-12-19. Stages are exit-gated, not time promises. Implement reversible foundations while research continues. Do not await all reports before starting P1/P2; do not build production-sensitive features ahead of relevant gates.

## Current work

[SEC-01](SEC01_IMPLEMENTATION.md) separates five participant services from Market under one administrator. Next, test independently administered enrollment and recovery, then review the retained authority head and adjudication transitions separately. Keep payment, live location and real users gated.

[INT-02](INT02_IMPLEMENTATION.md) adds local bilateral consent, private receipts and restart tests on GEO-01.

[BASE-01](BASE01_INTEGRATION.md) reproduces the journey without the labs. [GEO-01](GEO01_IMPLEMENTATION.md) adds local H3 discovery and synthetic benchmarks. P4-01 has index and lifecycle evidence. R05 intake is still blocked by the absent report. P4-03 still requires road routing and ETA evidence.

[INT-01](INT01_IMPLEMENTATION.md) connects one immediate ride to a local Rust Market after the [Phase 1 baseline](CURRENT_IMPLEMENTATION_AUDIT.md). P1-04 and P2-06 have local evidence for this path. Remaining gates include independent custody, protected authority storage, independent fencing and dispute resolution. HC-01 through HC-04 remain separate experiments.

## Milestones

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
