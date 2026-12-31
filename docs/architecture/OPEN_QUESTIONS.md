# Open architecture and product questions

All items are open unless recorded as decided in a maintainer-approved ADR. Priority P0 = needed to establish prototype truth, P1 = gate for pilot architecture, P2 = later.

| ID | Priority | Question | Proposed next step / acceptance evidence |
|---|---|---|---|
| Q01 | P0 | Existing UI contract vs new domain states | Audit src flows; preserve original design; map pending/failed/offline states; regression tests |
| Q02 | P0 | Authoritative booking state and resource scope | Model driver/request/passenger invariants, atomic reservation and cancel/commit races; reproduce R03 model |
| Q03 | P0 | Driver and passenger multi-device/recovery policy | Simulate duplicate requests, restart after commit, stale leases; explicit reconcile and release transitions |
| Q04 | P0 | Local development toolchain and tests | Record exact supported Bun/Rust/Holochain versions, run baseline, pin reproducible test commands |
| Q05 | P0 | Minimal DNA and public data allow-list | Review actions, link tags, authors, grants and timing; inspect real public DHT across conductors with synthetic records |
| Q06 | P0 | Repository license | Name decided 2026-12-23: Huber. License still needs a maintainer decision; do not adopt a report's license silently |
| Q07 | P1 | Witness backend (single process → OpenRaft/etcd/transactional alternative) | Race and crash test; operational comparison, linearizable read/write semantics, quorum outage behaviour |
| Q08 | P1 | Witness trust and operator changes | Define trust root, signing-key rotation, revocation, incident/partition response, authority for drivers across markets |
| Q09 | P1 | Holochain runtime and versions | Verify selected release, supported SDK pairing, issues/patch applicability, zero-arc and clone upgrades empirically |
| Q10 | P1 | Geospatial cell resolutions, freshness and edge choice | R05; benchmark memory vs Valkey, radius coverage, boundary churn, no stale ghost drivers |
| Q11 | P1 | Mapping/routing/geocoding/nav and cost | R05 [reviewed](../development/GEO02_R05_REVIEW.md), [measured in Valencia](../development/GEO02_VALENCIA_BENCHMARK.md), Valhalla and Photon accepted for experiments, independent distances outstanding; compare data coverage for pilot, attribution, service usage terms, ETA and server costs, offline routing |
| Q12 | P1 | Real-time tracking transport | R05B or experiment; compare baseline, Direct Signals and MoQ, including reconnect, scoped access and mobile limits |
| Q13 | P1 | Mobile runtime placement, roles, push | R04 physical handset benchmarks, native proof, store requirements, background reliability, key custody fallback |
| Q14 | P1 | Vault/key recovery and deletion | Evaluate encrypted local storage, hardware sealing, lost-device recovery, backup/restore, journal and retention |
| Q15 | P1 | Pickup verification and disputes | Define protected scoped challenge and retry limits, offline authority, operator dispute workflow |
| Q16 | P1 | Identity, licensing, credentials, accessibility and human support | R06/R08; actual vetted drivers, inclusive UX, incident escalation and accountable human capacity |
| Q17 | P1 | Payment rails, fare unit and fee model | R09; Unyt feasibility/API/license, fiat provider alternatives, ledger states, refunds and dispute policy |
| Q18 | P1 | Pilot city, operator/legal regime and economics | Maintainer selects jurisdiction, local partner and runway; obtain qualified transport/financial/privacy review, insurance and break-even evidence |
| Q19 | P1 | Usage consent and privacy retention | Review data flow/endpoints and retention; verify logs, telemetry, backup and shared DHT minimisation |
| Q20 | P2 | Federation and portable reputation | R10; define trust registry, operator interoperability, privacy-safe rating eligibility and cross-market semantics |
| Q21 | P2 | Matching beyond sequential baseline | R07; simulate batching, fairness, ETA and marketplace liquidity; compare under same seeds |
| Q22 | P2 | Scheduled, pooled and shared-fare rides | Separate state/price invariants and accessible UX; defer until simple point-to-point works |

Recommended decisions now: allow docs as working proposals; keep existing web prototype; implement deterministic domain/simulation under fake data; block live service and real payment. Open technology selections should not block those foundational steps.

## Phase 1 follow-up

- Q01/Q02/Q03 — Should delayed driver acceptance survive a lost confirmation reply? Require outcome lookup and a request-specific fence before mapping the web UI. Decide whether a declined offer rotates candidates within one request or requires a new ID. Current simulation requires a new ID.
- Q04/Q09 — [Toolchain candidates](SYSTEM_ARCHITECTURE.md) still need a packaged two-conductor proof. Who can approve HoloHomes geographic code reuse?
- Q10/Q11 — Compare exhaustive synthetic radius search with h3o and in-memory TTL first. Benchmark Valkey only with measured scale pressure. Evaluate OSM coverage and attribution, Protomaps tile licensing, MapLibre display, Valhalla road ETA and Ferrostar device navigation independently after R05.
- Q17 — Which alliance defines accepted service evidence, rounding, maximum variance from quote, fee payer, partial acceptance, reversal and the reconciliation endpoint? See [Unyt gate](UNYT_INTEGRATION.md).

## MAIN-01 status

Partly answered by local evidence. None is closed for real use.

| Question | Evidence so far | Still open |
|---|---|---|
| Q01, Q04 | UI maps pending, offline and recovery states. Toolchain pinned, CI added | Supported Node range |
| Q02, Q03 | One Market enforces exclusivity under seeded schedules, retries and restarts | More than one writer, multi-device participants |
| Q05 | Sampled chains and DHT operations held no ride payload | Metadata linkability, membership proof |
| Q07, Q08 | HC-04 compared retained SQLite and etcd | Choice, custody and rotation: AUTH-01 |
| Q10 | H3 matched exhaustive search, 30-second expiry | Real samples, distribution: GEO-03 |
| Q14 | Vault backup, restore and rotation work offline | Signing identity recovery: SEC-02 |

New questions:

- Q23 (P0) — Which license applies? Nothing can be released or reused safely without one. Extends Q06.
- Q24 (P1) — Who may adjudicate a ride when a participant never returns, and what evidence is enough to release holds? Options are in [SEC-02 open decisions](SEC02_OPEN_DECISIONS.md).
- Q25 (P1) — Should the next agreement version bind the route, and how can it do so without exposing it? GEO-02 package 5, which needs separate approval.
- Q26 (P1) — How long may a Market keep routes, signatures and command outcomes?
- Q27 (P1) — How precisely may a passenger see drivers before booking?
