# Reuse assessment: HoloHomes and holochain-moq

**Status:** proposed reuse plan, based on repository README/source-path inspection, not a fresh build or license audit. Before importing, pin a commit and confirm license, dependencies, ownership, compatibility and test results. Prefer a local experiment over permanent coupling.

## HoloHomes

Repository: [ConorTttttt/HoloHomes](https://github.com/ConorTttttt/HoloHomes). The inspected README calls it HoloAirBNB and describes a Holochain 0.7 rental hApp (HDK 0.7.0, HDI 0.8.0 in its README).

| Component | Useful for Huber | Qualification |
|---|---|---|
| `crates/geo_utils` | H3/geohash neighbourhood and radius search, Haversine ranking and boundary tests | Extract only pure spatial logic; add pentagon/antimeridian, freshness, cell churn, dedup and incomplete coverage tests |
| `crates/identity_attestation` | Flowsta-compatible identity attestation and signature patterns | Assess role-separated credentials and consent; not proof of driver licensing or general trustworthiness |
| `dnas/rentals` zome/tests | DNA packaging, integrity/coordinator patterns, independent conductors and authored records | Rental booking and ride dispatch have different mutual exclusion, privacy and latency constraints |
| Environment/build commands | Holonix and test scaffolding | Check real Huber SDK compatibility first |

HoloHomes indexes persistent listing locations with DHT records and link tags, appropriate only within its own data model. **Do not transfer that design to driver presence or passenger pickup.** Use TTL in ephemeral regional discovery; ranking by distance is a candidate shortlist, not road ETA. HoloHomes' README reports tests around six geographic locations including the antimeridian. Reproduce relevant pure tests and inspect current code before integration.

First experiment: create synthetic drivers around a cell boundary, compare exhaustive distance truth with H3 candidate coverage, expire stale records, reject invalid coordinates, test duplicates and incomplete coverage; no Holochain writes for location.

## holochain-moq

Repository: [ConorTttttt/holochain-moq](https://github.com/ConorTttttt/holochain-moq). README reports native QUIC/MoQT draft-14, pinned transport identity bound to Holochain, a real two-conductor discovery test, generated stream, fan-out/bounded history, media/keyframe recovery and synthetic AV1 tests through phase 6D. It explicitly lists relay, permissions and hardening as not started; physical camera validation not run. README contains some older contradictory phase descriptions; inspect test source and reproduce current status rather than treating the table as certification.

| Component | Candidate Huber use | Do not assume |
|---|---|---|
| `crates/realtime` | Separate ephemeral stream adapter, sequence/freshness, bounded history | Mobile NAT/relay, reconnect, background delivery, compatibility |
| `crates/node` PeerDirectory | Discovery abstraction and mock/real transport contract | Public stream announcements appropriate for precise live location |
| `crates/protocol` / `crates/hdk-bridge` / `dna` | Identity binding and control/data-plane separation | Existing permission rules satisfy per-ride consent/access revocation |
| `crates/holochain-e2e` | Real conductor test patterns | Tests already verify Huber booking or privacy |
| Media modules | Possible future safety feature research | No camera/audio/recording in initial Huber MVP |

Start with synthetic position messages on a single authorised ride stream using an in-process baseline and then optional MoQ. Use latest sample, sequence, expiry, scope and cancellation semantics; no durable location history. Verify subscription authorisation and revocation independently. No session endpoint announcements that associate real riders or trips publicly.

Compare MoQ, Holochain direct messaging, and authenticated WebSocket relay: p50/p95 latency, availability and staleness on reconnect, mobile background constraints, bandwidth, memory, battery, relay cost, access revocation, privacy and operational complexity. Confirm protocol/library versions before selecting. Physical device and degraded connectivity tests are mandatory for a mobile decision.

**Never put booking acceptance, commit certificates, lock release, settlement or safety-critical durable events exclusively on MoQ or any best-effort telemetry stream.** Route them through durable, idempotent protocol interfaces.

## Reuse gate and record

For every module: repo and commit, source/license, selected code or dependency, test command and results, changes required, privacy implications, maintenance owner and rollback plan. Assess whether shared utility code merits a separate versioned library only after resolving licensing and dependency policy. No code imports are part of this documentation pack.
