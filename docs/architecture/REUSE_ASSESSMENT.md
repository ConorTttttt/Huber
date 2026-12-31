# Reuse assessment

Reviewed 2026-12-19. Rows inherit the linked revision, license, compatibility and test scope of their section. Observations are from source unless explicitly tested. No third-party implementation copied. Huber licensing remains a maintainer decision. Recheck provenance and transitive licenses before redistribution.

## [HoloHomes](https://github.com/ConorTttttt/HoloHomes/tree/54ff31d8eac20d3beb98bcf0ec2d3d487726342e)

54ff31d8eac20d3beb98bcf0ec2d3d487726342e. No root license or license field found for geo_utils or rentals. Obtain permission before extraction or redistribution. Apache-2.0 is declared separately for identity_attestation and agent_linking. Preserve license and relevant notices, mark modifications and carry applicable NOTICE content. Cargo.lock has Holochain/HDK 0.7.0 and HDI 0.8.0. Avoid mixing the pinned zome graph with current SDK patches.

| Component | Decision and engineering changes |
|---|---|
| crates/geo_utils/src/lib.rs | **Extract reusable utility** subject to permission. Pure coordinate checks, H3 cells/rings, geohash neighborhoods, radius plans, Haversine and local Euclidean distance. h3o =0.11.0 and geohash =0.13.2. Compare against exhaustive candidates at poles, pentagons, cell edges and dateline. Deduplicate and expire off-DHT. Never rank solely by straight-line distance |
| dnas/rentals/zomes/{integrity/rentals/src/geo_index.rs,coordinator/rentals/src/search.rs} | **Reject** durable property indexing for moving vehicles. Cells, author, timestamps and tags leak presence even without raw GPS |
| crates/identity_attestation/src/lib.rs and agent_linking zomes | **Defer**. Flowsta v1.4 pairwise raw sorted-key signature checks ported to HDI. Verify with consented synthetic vectors, restrict linking and add separate issuer, expiry and driver-role checks |
| dnas/rentals/zomes/coordinator/rentals/tests/{common,geo_search,bookings}.rs | **Reference implementation only**. SweetConductorBatch, cell setup and authored records. Use independent Huber agents, adversarial policy cases and inspect public metadata. Rental availability cannot guarantee ride exclusivity |
| flake.nix, package.json, workdir and scripts/launch-happ.sh | **Reference implementation only**. Holonix main-0.7, wasm and recursive hc packaging. Isolate build artifacts, avoid global sandbox cleanup and verify SDK versions before adoption |

Independent run on Linux, Rust 1.100.1, `cargo test --locked -p geo_utils` passed 8/8 including invalid input, radius coverage, reference cells and antimeridian distance. Other HoloHomes tests and reported multi-location hApp searches unverified here.

## [holochain-moq](https://github.com/ConorTttttt/holochain-moq/tree/fba4ccf0e11b9840d1f0fa6636d5450fe56fb1e5)

**Newer revision read on 2026-12-31:** [`15d9fd3`](https://github.com/ConorTttttt/holochain-moq/tree/15d9fd39838fb8bc427a2483577719189d71fac6) locks Holochain and HDK 0.7.3 and HDI 0.8.3, and adds admission with live revocation. It has no relay server, and declares a licence without a licence file. See the [R05B review](../research/summaries/R05B-Realtime-Networking.md#holochain-moq). The figures below are for the older commit.

fba4ccf0e11b9840d1f0fa6636d5450fe56fb1e5. Workspace declares MIT OR Apache-2.0. Confirm per-crate inheritance and copyright before importing, retain MIT copyright and permission or comply with Apache terms above. Native workspace separates DNA builds. Lock includes Holochain/HDK 0.7.0, HDI 0.8.0, Rust client 0.9.0. Transport uses moq-transport 0.16.2, moq-native-ietf 0.10 and Quinn 0.11. Verify draft interoperability before selection.

| Component | Decision and engineering changes |
|---|---|
| crates/node/src/{directory,memory,select,reconnect}.rs and crates/hdk-bridge/src/lib.rs | **Adapt after review**. PeerDirectory separates lookups and advertisements from payloads. In-memory and AppWebsocket paths exist despite older comments. Use short-lived scoped aliases, reject stale endpoints and keep rider association out of public announcements |
| crates/protocol, dna/, crates/realtime/src/{identity,certs,admission}.rs | **Reference implementation only**. Pinned transport identity and admission are useful. Bind membership to private ride grants with renewal, expiry, revocation and replay tests. Endpoint authentication alone grants no ride access |
| crates/realtime/src/{transport,live,publish,subscribe,recovery}.rs | **Defer** native MoQ behind RealtimePort. Apply monotonically sequenced latest-only samples, bounded buffers and explicit stop on ride end. Compare against direct signals and authenticated relay for approach tracking, temporary sharing and private subscriptions. Reliable messages need independent acknowledgement |
| crates/node/tests/{nat_relay_e2e,relay_fallback,reconnect_admission}.rs | **Reference implementation only**. Tests model fallback and reconnect beyond the README phase table, including a black-hole UDP path. Verify actual carrier NAT, relay cost, handoff, backoff, OS suspension, memory and battery on devices |
| crates/holochain-e2e/tests/{dna_sweettest,holochain_to_moq}.rs | **Reference implementation only**. Source covers discover-to-stream, wrong identity and ownership. Rebuild DNA and repeat across independent agents before relying on these claims |
| Audio, video and screen modules | **Reject** for Phase 1. No need to collect media or introduce codec and consent dependencies |

Independent run on the same host, `cargo test --locked -j 3 -p holochain-moq-realtime --test retention --test session_lifecycle` passed 1 retention and 3 lifecycle tests. No other transport, relay, conductor or handset results claimed. Never put booking commit, termination, contracts or payment solely on this channel.

## [Unyt sandbox](https://github.com/unytco/unyt-sandbox/tree/51f41c47b174773ce1e45047044f489b0108ecea)

51f41c47b174773ce1e45047044f489b0108ecea. Apache-2.0 wrapper, obligations above. Verify separate app, DNA and release rights. Inspected public wrapper only. No submodule access, installer execution or sandbox tests.

| Component | Decision and engineering changes |
|---|---|
| release_docs/rideshare_v0.42.0.md | **Reference implementation only**. Independent price sheets convert service units to base units via agreements. Revalidate all indexes, rate rules and role assignments. No dispatch or evidence of current compatibility |
| README.md, network.json, releases and CLI | **Defer**. Current packaging, network isolation and CLI lineage discussed in [Unyt integration](UNYT_INTEGRATION.md). Require isolated synthetic accounts, matched DNA and reconciliation proof |

## [Smart Agreement Library](https://github.com/unytco/smart_agreement_library/tree/b1b5b60cf1f917b8871d283f1832897b77ef3e47)

b1b5b60cf1f917b8871d283f1832897b77ef3e47. MIT, retain copyright and permission notice in copies or substantial portions. Reviewed library/*/execution_code.rhai for the following directories and all rideshare schemas and rules. Static inspection only. Every candidate needs matched engine, schema, role, conservation and replay tests. No assumption that a folder is live on any network.

| Directory under library | Decision and changes |
|---|---|
| _lane_proof_of_service_rideshare | **Reference implementation only**. Replace hardcoded prices, unrestricted roles, float equality and executor assertions. See detailed review below in the [integration notes](UNYT_INTEGRATION.md) |
| aggregate_payment | **Adapt after review**. Maps consumed allocations to one receiver. Restrict batch by market, asset and payee. Deduplicate sources and reconcile per trip |
| conditional_forward | **Reference implementation only**. Receiver versus return address depends on condition. Require bound service evidence, timeout and authorised resolution |
| lockbox | **Defer**. Carries locked base from previous execution. Test double release, partial refunds, stuck funds and authorised recovery |
| _lane_proof_of_service | **Reference implementation only**. Forwards spend allocations. Require private evidence checked independently of spender assertions |
| __system_transaction_fee_collection | **Defer**. Adds unit maps and tracks sources. Separate system charges from co-op fees and test combined rounding and leakage across alliances |
| __system_credit_limit_computation_fixed | **Defer**. Outputs configured limit. Require alliance governance, qualification and exposure controls. Never infer creditworthiness from a rating |

## MAIN-01 · shared engineering opportunities

Based on the pinned reviews above. The other repositories were not re-inspected for MAIN-01, and nothing was copied or integrated. Each row needs a fresh source, licence and version check before use. **Huber has no license**, so shared packages cannot be published from here yet.

| Capability | Huber has | Possible partner | Next step |
|---|---|---|---|
| Conductor lifecycle | `int02/runtime.mjs` | HoloHomes, holochain-moq test harnesses | Extract after REL-01. Huber uses 0.7.2, HoloHomes 0.7.0, holochain-moq 0.7.3 at `15d9fd3` |
| Identity and credentials | Pairing, pinned TLS, enrolment | HoloHomes identity_attestation (Apache-2.0) | Assess in SEC-02 |
| Private evidence vault | `vault.py`, `recovery.py` | None reviewed | Strong candidate for a shared package |
| Agreement verification | `int02/protocol` and vector | None reviewed | Generalise terms first. Keep v2 frozen |
| Geospatial discovery | `crates/int01/src/lib.rs` | HoloHomes geo_utils (permission needed) | Compare in GEO-02. No shared durable index |
| Real-time communication | None | holochain-moq (MIT or Apache-2.0) | RT-01 comparison |
| Durable commands | Market outcome journal | None reviewed | Reuse the pattern, after AUTH-01 |
| Recovery and test tooling | Browser journeys, HC-03 crash tests | All | Share test methods before code |
| Settlement boundary | Port and simulation | Unyt sandbox (Apache-2.0 wrapper) | PAY-01 |
