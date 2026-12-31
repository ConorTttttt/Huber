# Research-to-engineering integration

Baseline: 2026-12-19. Source summaries refer to the four supplied PDFs. No new report's assertions are independently validated simply by appearing here.

## Status at MAIN-01

This table is the current summary. Later sections keep the history. R01–R04 originals are in [reports/](reports/README.md), unchanged. MAIN-01 relied on their digests and earlier traceability, and did not re-read the long reports in full. R05 arrived on 2026-12-31, after MAIN-01. See [its entry](#r05--geospatial-report-2026-12-31). R05B to R10 are proposed topics, not missing files.

| Recommendation | Source | Status | Evidence or reason |
|---|---|---|---|
| Hybrid: Holochain for accountability, separate booking service | R01, R02, R03 | Implemented (local) | INT-02, SEC-01 |
| One authority reserves driver, request and passenger together | R03 | Implemented (one writer) | Seeded schedules, browser contention |
| Durable outcome lookup after lost replies | R03, R04 | Implemented | INT-01, INT-02 |
| Bilateral signed agreement, private evidence | R01, R03 | Implemented | INT-02, independent signature check |
| Encrypted local vault instead of a second private DNA | R03, R04 | Implemented (software keys) | SQLCipher, restore and rotation |
| Location off the DHT with short expiry | R01, R03 | Implemented (synthetic) | GEO-01 |
| H3 candidate search | R01 | Implemented | Matches exhaustive search |
| Offline progress after confirmation | R03, R04 | Partially implemented | Browser outbox tested in INT-01 and GEO-01, not in the Holochain modes |
| Scoped credentials, revocation | R03, R04 | Partially implemented | SEC-01, one administrator |
| Integer pricing | R01, R02 | Partially implemented | Rust only. The simulation keeps floating point |
| Epoch fencing, retained witness | R02, R03 | Experimentally verified | HC-04. Not in the application |
| Bounded formal model | R03 | Experimentally verified | HC-03 matched state counts. Re-run of the Python model in MAIN-01 |
| ETA-ranked matching | R01 | Deferred | MATCH-01 |
| Live position transport | R04, R05B | WebSocket first, MoQ deferred by the maintainer | RT-01. [R05B checked against the code](summaries/R05B-Realtime-Networking.md), with security gaps to fix first |
| Native mobile shells | R03, R04 | Deferred | MOBILE-01. No device tested |
| Payment rail | R01, R02 | Deferred | PAY-01 |
| Driver-only source-chain lock | R01 | Rejected | One passenger could hold two rides. HC-03 negative control |
| Tauri-first mobile | R01 | Rejected for now | Superseded by R04, keep the web prototype |
| Exclusivity from DHT consistency | — | Rejected | Eventual consistency cannot serialise bookings |
| Road routing, geocoding, map providers | R01, R05 | Partially verified | [Measured in Valencia](../development/GEO02_VALENCIA_BENCHMARK.md). Distance and arrival-time accuracy are not |
| Matching fairness, safety, payments, federation | R07–R10 | Awaiting research | Reports do not exist |

## Evidence vocabulary

- **Observed:** directly inspected repository files or report text. This says nothing about execution.
- **Reported:** a source claims a capability, model-check result, or test. Reproduce before making it a Huber guarantee.
- **Proposed:** a design or hypothesis; not yet agreed, implemented or demonstrated.
- **Implemented:** code exists at a recorded commit; does not imply tested.
- **Verified:** reproducible execution with commands, environment, date, artifact and results.
- **Rejected/superseded:** not the working design; retain historical reasoning.

## Working synthesis and traceability

| Topic | Research evidence | Current working direction | ADR or gate | Status |
|---|---|---|---|---|
| Scope and lifecycle | R01 pp. 15–28, 81–88 | One local market, immediate point-to-point rides; prove happy path plus faults | P1–P3 | Proposed; web demo observed |
| Hybrid architecture | R01 pp. 45–54; R02 pp. 19–24; R03 pp. 1–15 | Holochain trust, local vault, thin replaceable regional services | ADR-001 | Proposed |
| Booking exclusivity | R01 pp. 55–59; R02 proposed D+; R03 pp. 1–6, 16–28 | Witness jointly guards driver, request and one-active-request passenger policy; durable fenced decisions | ADR-002; P2 | Reported bounded model unreproduced. [WP1](../development/AUTH01_IMPLEMENTATION.md) tests shared holds, late disputes and restart under one writer. [WP2](../development/AUTH01_STORAGE.md) tests SQLite uniqueness, competing processes and commit interruption. Full restore still forks history. |
| Public data | R01 pp. 60–67; R03 pp. 3–6, 29–32; R04 pp. 28–37 | Explicit minimal allow-list; no passenger public authorship where unlinkability is required; private vault | ADR-003; P3 | Proposed; privacy design pending |
| Presence/routing | R01 pp. 40–44; R05 pending | TTL edge, eligible candidates across neighbouring cells, ETA port, location minimisation | ADR-003/005; P4 | Proposed |
| Native clients | R01 pp. 68–71; R03 pp. 12–13; R04 pp. 1–21, 62–64 | Keep web simulator, explore native shells with Rust FFI and conditional remote fallback | ADR-004; P5 | Proposed; no mobile measurements |
| Location transport | R04 pp. 30–38; MoQ repo README | Benchmark baseline Direct Signals/relay or WebSocket against optional MoQ, not DHT | ADR-006; P4/P5 | Four native MoQ transport tests reproduced upstream. Huber TTL model tested separately |
| Price/settlement | R01 pp. 72–73; R02 pp. 61–62; R09 pending | Deterministic integer money quote; fake ledger clearly labelled; payment adapter only | ADR-007; P6 | Integer Rust fare and simulated settlement tested. Web still uses mock arithmetic |
| Ratings/identity/safety | R01 pp. 74–80; R03 pp. 13–17; R08 pending | Scoped credentials, private disclosure, authorised trip evidence and human support | P3/P6 | Proposed; no operational sign-off |
| Federation | R03 pp. 14–15; R10 pending | Independent local operator, configurable trust/service registry; no cross-market global dispatch assumption | ADR-001; P7 | Proposed |
| Holochain reliability | R02 pp. 14–18, 61; R03 pp. 33–37; R04 pp. 42–45 | Reproducible toolchain and independent conductors; measure ops and recovery before scaling | P3/P5 | Proposed |

## Conflicts and supersessions

1. **Driver locks:** R01 source-chain mutex alone → R02 epoch fencing → R03 joint driver/request witness; add a passenger active-request invariant. Use R03 as the candidate, with independent model and implementation tests.
2. **Private vault:** R01/R02 second private DNA → R03/R04 single city DNA + encrypted local vault. Verify retention, backup, deletion, migration and recovery before choosing database implementation.
3. **Mobile:** early Tauri default → R04 native candidate. Retain React prototype rather than force a premature port. Physical benchmark decides runtime placement.
4. **Realtime:** R01 direct tracking → R04 hybrid push/direct/fallback; MoQ is an additional experimental option. A reliable durable message journal is separate from GPS delivery.
5. **Reported “Accepted” ADRs:** R02/R04 report authors' labels do not establish a maintainer decision. All initial repo ADRs in this pack are proposed.

## Experiments to reproduce

- R03 VEXP-01–06 (pp. 33–37): formal model, witness fault/race tests, privacy and Holochain behaviour. Extract exact model from original and verify against actual toolchain; record corpus and results.
- R04 MBENCH series (pp. 42–45): cold start, memory, signalling, recovery, lifecycle, vault/key behaviour, field test.
- R05: when received, turn proposed geospatial benchmarks into synthetic boundary/coverage, map/routing accuracy, local deployment and field trials.
- Related-project reuse: see [reuse assessment](../architecture/REUSE_ASSESSMENT.md).

## Evidence record template

For each meaningful test put a dated record in `docs/development/evidence/` (create when needed): task ID, code/commit, report/ADR reference, hypothesis, commands and tool versions, synthetic dataset/seed, measurement methodology, hardware/network conditions, raw result or safe redacted artifact, conclusion/limitations, follow-up. Do not commit PII or live location traces.

Update statuses and links when real results arrive. Preserve the distinction between a successful mock run, a real multi-agent integration test and a physically tested service.

## Phase 1 evidence and deviations

[Web and Rust evidence](../development/CURRENT_IMPLEMENTATION_AUDIT.md) and [pinned reuse tests](../architecture/REUSE_ASSESSMENT.md) cover R01 UX, R03 exclusivity examples and a small payment boundary. The test authority collects acceptance before taking a joint reservation and fixes a single driver per request. This avoids holding capacity before intent but leaves candidate rotation and fairness open. No R03 formal model, R04 phone benchmark or R05 findings are claimed. Keep ADRs proposed.

## HC-02 experimental update

[Measurements](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc02/RESULTS.md) · [proposed decision and HC-03 risks](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc02/ADR-HC02.md)

| Research | Evidence | Implication |
|---|---|---|
| R02 independent review | Single-writer schedules rejected overlap. Ten successful HC-01 runs also logged 73 SQLite lock matches. | Keep separate reliability and distributed-authority gates. |
| R03 coordination | Two conductors checked a Market-backed receipt and signed completion. Vault retention added no source-chain actions. Private archive exposed additional headers. Some DHT operations missed the observation deadline. | Retain separate booking authority and verifiable consent. Reconsider routine private chain retention. Publication and rejection telemetry remain incomplete. |
| R04 mobile | Linux restore succeeded with surviving keys. | Require device key recovery, lifecycle, resource and network tests before adoption. |

## HC-03 evidence update

[Campaigns and model bounds](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc03/RESULTS.md) · [runtime data](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc03/RUNTIME.md) · [decision and HC-04 gates](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc03/ADR-HC03.md)

| Source and question | Independently observed | Remaining gate |
|---|---|---|
| R02 competing holds and recovery | Driver-only negative control admitted a second request for one passenger. Serialized Market regression rejected it. All 13 local authority kill schedules recovered. | Full-store rollback admitted conflicting history. Retain the independent fencing requirement. |
| R03 coordination model | TLC matched all four published state counts for the five named safety predicates present. INV2 counts by request. A separate bounded model checked distinct requests per passenger. | No INV5 definition, liveness replication or proof of distributed implementation. The local counter cannot fence copied writers. |
| R03 Holochain runtime | Signed full arcs and first observation times distinguished 20-second misses from complete samples within 70 seconds. Lock errors persisted. | Keep exclusivity outside gossip. Measure actual retry and publication paths, partial arcs and packet partitions. |
| R04 durable local state | Independent Linux processes reopened encrypted journals and restored with rotated wrapping and SQLCipher keys. | Hardware key custody, revocation, physical-device lifecycle and transport recovery remain unverified. |

## HC-04 · retained witness

| Research | Local evidence | Remaining gate |
|---|---|---|
| R02 epoch fencing | [Restored writers and key rotation](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc04/RESULTS.md) rejected stale publication while the witness survived. | Independent key custody and trusted client refresh. |
| R03 regional coordination | [Joint Market CAS](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc04/README.md) survived tested Raft failover. Bounded safety checks include identity conflicts and lost replies. | Live partitions, independent recovery roots and bounded storage. |
| R04 mobile reliability | [Authenticated loopback redelivery](https://github.com/ConorTttttt/Huber/blob/da83db1329d4464a9108e32259ea0be9259330aa/experiments/hc04/README.md) recovered three dropped replies. | Encrypted sender restart, real devices and partial-arc runtime diagnostics. |

## INT-01 · local booking integration

[Browser and Rust checks](../development/INT01_IMPLEMENTATION.md) exercise R02 passenger and driver exclusivity, R03 pending versus confirmation and R04 restart with provisional offline travel. Evidence covers one trusted SQLite history and synthetic actors. Independent witness custody, authenticated identities, encrypted device recovery and real settlement remain open.

## GEO-01 · ephemeral driver discovery

[Design and provenance](../architecture/GEOSPATIAL_DISCOVERY.md) and [tests and timings](../development/GEO01_IMPLEMENTATION.md) cover R01–R04 separation of volatile presence and booking decisions. H3 lookup matched exhaustive regional scans at four sizes. Browser checks showed decline and reassignment while Market retained confirmation. The R05 report is absent. Keep provider selection, global coverage, real route quality, mobile privacy and deployment capacity open.

## INT-02 · [Local signed bookings](../development/INT02_IMPLEMENTATION.md)

| Input | Integrated evidence | Open gate |
| --- | --- | --- |
| R01 and HC-01 | Distinct persistent agent keys, app challenges and cell signatures in five sessions | Separate operator domains and credential revocation |
| R02 and HC-02 | Dual conditional approvals, sealed Market outcome and SQLCipher replay on each side | Independent key protection, retention and private route binding |
| HC-03 and HC-04 | Reconciliation after one receipt and a killed Market process | Intact SQLite history required. Whole-store rollback remains unsafe |
| GEO-01 | H3 station ranking feeds the exclusive hold | R05 unavailable. No distributed presence or road ETA claims |
| Settlement research | Journey ends unpaid | No settlement or fulfilment attestation |

## SEC-01 · [Custody and recovery evidence](../development/SEC01_IMPLEMENTATION.md)

| Input | Application evidence | Remaining review |
| --- | --- | --- |
| R02 technical review | Deployed versions and native API reviewed. Conductor, browser and Market credentials have different lifetimes. | Grant cleanup, runtime reliability and operator compromise |
| R03 coordination | One Rust Market checks suspension before commit and keeps committed holds through loss. | Independent current-head proof, fenced recovery and adjudication |
| R04 mobile engineering | Software-only isolation, per-service vaults, offline encrypted export and replacement credential | Hardware-backed wrapping, independent device administration and physical-device recovery |
| HC-03 and HC-04 | Reconciliation and explicit retained-history interface | Whole-store rollback remains outside the current trust boundary |

## R05 · geospatial report, 2026-12-31

[Summary and provenance](summaries/R05-Geospatial-Architecture.md) · [Claim-by-claim review](../development/GEO02_R05_REVIEW.md) · [Original](reports/Huber%20R05%20Geospatial%20Architecture%20Research.md)

| R05 recommendation | Status | Evidence or gap |
|---|---|---|
| Rust Market owns quotes. Failure gives no quote | Implemented as rules | `huber-geo`. Not connected to the Market |
| Self-hosted Photon | Verified locally | 18 of 19 lookups. One search ranked the wrong town first |
| Self-hosted Valhalla 3.8.3 | Proposed, version corrected to 3.9.3 | 241 real Valencia trips, no mapped rule broken after a graph fix |
| OSRM and GraphHopper as comparators | Same | Both upgraded. OSRM broke no rule. GraphHopper made 3 banned U-turns |
| No coordinates in provider logs | Verified locally | Engine defaults did log them |
| Service area (now Valencia), 50 m snap, error limits, quote expiry | Awaiting maintainer | Recommendations in the benchmark |
| Distance and arrival-time accuracy | Unexecuted | CartoCiudad was tried and cannot settle distance. No timed drives exist |
| v3 route commitment | Deferred | WP5, needs explicit approval |
| Server size and monthly cost | Unverified | Estimates only |
