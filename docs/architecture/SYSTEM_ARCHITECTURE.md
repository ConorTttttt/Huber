# Huber system architecture

**Status:** the first section describes what runs today. Everything after it is the proposed target, synthesised from R01–R04. R05 arrived later and is [reviewed separately](../development/GEO02_R05_REVIEW.md). R06 onward is not available.

## Implemented today

```mermaid
flowchart LR
    UI["React app"] -->|"default URL"| SIM["Browser simulation"]
    UI -->|"int01, geo01"| MKT["Rust Market<br/>huber-core + SQLite + H3"]
    UI -->|"int02"| BR["Shared local bridge"]
    UI -->|"sec01, one-use pairing"| PS["One participant service each"]
    BR --> HC1["Five conductors, vaults"]
    BR -->|"signed commands, private pipe"| WIT["Witness<br/>same Rust rules, own store and keys"]
    PS --> HC2["Own conductor and vault"]
    PS -->|"signed commands, mutual TLS"| GW["Market relay, no store or signing key"]
    GW -->|"mutual TLS"| WIT
```

| Concern | Where it lives | Limit |
|---|---|---|
| Booking decisions, exclusivity, expiry, outcomes | INT-01 and GEO-01: one Rust Market process and its SQLite file, with unsigned commands. INT-02 and SEC-01: the [separate witness](../development/AUTH01_WITNESS.md), which checks each participant's signature | One honest writer. Restoring an old file is undetected |
| Driver presence | Market memory, 30-second lifetime, three fixed synthetic places | No real GPS, no distribution |
| Consent and verification | Each participant's Holochain cell signs and checks canonical terms | Booking terms only, not route, fulfilment or payment |
| Private evidence | SQLCipher vault per participant, salted digest on the private source chain | The booking store (Market or witness) keeps its own plaintext copy |
| DHT | Agent activity and hashes only | Never used to decide a booking |
| Settlement | None. Rides end **Completed · Unpaid** | |

A booking has four separate facts: the booking authority reserved it, both parties signed, the witness sealed it, and both parties retained the evidence. Travel starts only after all four in the Holochain modes. Details: [agreement protocol](RIDE_AGREEMENT_PROTOCOL.md), [service boundaries](AGENT_KEY_CUSTODY.md), [recovery](AGREEMENT_RECOVERY.md), [discovery](GEOSPATIAL_DISCOVERY.md).

**Experimental, not in the application:** [Valhalla and Photon adapters](../development/GEO02_WP04A_ADAPTERS.md), epoch fencing, etcd failover ([HC-01 to HC-04](../../experiments/README.md)). **Unverified research:** mobile runtime, MoQ transport, partial DHT arcs. **Future production infrastructure:** everything below that is not in the table above.

## Proposed target

## Goals and MVP boundary

One local service area, immediate single-passenger point-to-point requests, driver online/offline, destination and quote, offer/accept/confirm, arrival, pickup verification, trip start, live tracking, transfer of completion evidence and a clearly simulated payment receipt. Establish correctness and graceful degradation before scaling. Scheduled rides, multi-stop, pooled matching, cash/fiat/credit production settlement, promotions, multi-city roaming and emergency-service integrations are later work. Existing prototype screens can remain, marked experimental when not wired.

## Logical components

```mermaid
flowchart TB
    UI["Existing web prototype; future native rider/driver"]
    CORE["Shared ride domain and state machine"]
    VAULT["Private vault + event journal/outbox"]
    HC["Holochain port: minimal shared proofs / policy"]
    BOOK["Booking authority: atomic fenced decisions"]
    GEO["Ephemeral discovery and matching"]
    MAP["Map, geocoding and routing"]
    LIVE["Private realtime transport"]
    PUSH["OS push / bounded encrypted message fallback"]
    PAY["Payment/settlement port"]
    UI --> CORE
    CORE <--> VAULT
    CORE <--> HC
    CORE <--> BOOK
    CORE <--> GEO
    CORE <--> MAP
    CORE <--> LIVE
    CORE <--> PUSH
    CORE <--> PAY
```

The boxes are logical dependencies, not a mandate to create one microservice per box. Start with a local simulation and a minimal executable boundary. Services are operator-replaceable, but booking authority is singular per managed resource scope. A change of operator must not create competing authorities for the same driver.

| Plane | Authority / storage | Candidate components | Never assume |
|---|---|---|---|
| Client presentation | View models, projections | React + existing adapter, later Compose/SwiftUI | UI state is booking or financial truth |
| Protocol/domain | Pure Rust, deterministic messages and rules | huber-proto, huber-core | Dependencies on HDK, OS or network in pure code |
| Local private | Authorised device vault, durable journal/outbox | SQLCipher candidate, local signer | A private DHT record provides erasure or backup |
| Discovery | Expiring working set, availability hint | H3/h3o, memory, Valkey candidate | Presence grants exclusive booking |
| Matching | Eligible candidates, ETA ranking | Simple sequential baseline; route/ETA port | Nearest distance = fastest pickup |
| Coordination | Linearizable joint reservation, fenced commit and terminal decisions | In-process test store first, OpenRaft/etcd/transactional alternatives | DHT, pub/sub, or TTL cache is a lock authority |
| Holochain | Integrity validation and shared durable records | One regional DNA candidate, edge peers, adapter | Eventual consistency prevents all concurrent conflicts |
| Realtime | Ephemeral scoped stream, latest state | Direct Signals where supported, WS fallback, optional MoQ experiment | GPS messages are durable booking events |
| Durable delivery | Persisted pending events and acknowledgements | Local outbox, candidate bounded encrypted mailbox | Push notification guarantees delivery/commit |
| Routing/maps | Road graph, tiles, search, ETA | MapLibre, Protomaps, Valhalla and Photon, accepted [for experiments only](decisions/ADR-005-geospatial-stack.md) | Tile rendering provides turn-by-turn or traffic |
| Payments | Ledger/rail-specific outcome | Simulator first, future Unyt or fiat port | Generated hashes or local receipt prove settlement |

## Booking and trip sequence

1. Driver opts online; discovery updates coarse location and availability with an expiry. Rider selects endpoints locally and obtains a versioned quote.
2. Rider creates an idempotent request. Matching filters known eligible online drivers, queries adjacent cells and optionally ranks by road-network ETA. Send expiring offers; an offer is not authority.
3. Witness atomically checks driver, request and active-passenger constraints. Issues a scoped reservation/lease with monotonic fence. Driver explicitly accepts; record the intent locally and resolve against witness.
4. Commit is authorised only while the lease and identities/quote/request binding remain valid. Durable signed outcome is retrievable after timeout. Both clients verify it and record the bilateral agreement and acknowledgement under the chosen protocol. Until all required confirmations exist, show pending/uncertain rather than a confirmed trip. Cancellation and release must be explicit, idempotent transitions.
5. Reveal necessary exact pickup and passenger/driver detail to the matched parties only. Use private tracking session with expiry; drivers can navigate using appropriate map service. Arrival and pickup verification are distinct authorised events.
6. Start/end event journal supports offline execution only after confirmation, using monotonic sequence, durable local outbox and idempotent replay. Resynchronise with witness on reconnect. If a party cannot confirm completion, mark dispute/uncertain and follow a defined authoritative termination rule, not time-based silent reassignment.
7. Completion, lock release, and settlement must each be separately tracked; an unpaid or disputed completed trip must not be shown as settled. If eventually eligible, publish only a deliberately designed minimal proof and rating under a reviewed privacy scheme.

### State sketch

| Object | Candidate states |
|---|---|
| Driver | offline → available → reserved → assigned → on_trip → release_pending → available/offline |
| Request | open → offered → reserved → commit_pending → confirmed → closed; rejected/expired/cancelled are explicit paths |
| Trip | confirmed → en_route → arrived → pickup_verified → in_progress → completed_pending_sync → completed/disputed; cancelled where policy permits |
| Settlement | not_requested → pending → settled / failed / disputed / refunded as rail supports |
| Connection | connected / degraded / offline / reconciling |

These are semantic states, not exact enums. Use a mapping from authoritative domain to the existing `TripPhase` display values; extend UI to exhibit pending, stale, failed and offline states. Do not collapse settlement into completion.

### Must-hold invariants

- At most one active confirmed ride per driver, per request, and per passenger according to one-active-request policy, even with retries, competing requests and two devices.
- Reservation/commit/cancel/release decisions are idempotent and atomic over all affected resources; stale epochs cannot alter newer state.
- No confirmation when authority is unavailable; no reassignment of an active trip on temporary network loss alone. On uncertainty query durable authoritative result rather than invent locally.
- Signed agreements bind protocol version, market, participants, quote, request and fence. Check authorisation, canonical bytes and record ordering; signing does not itself prove external events.
- Trip events accepted only in allowed state transitions, authorised by appropriate party and deduplicated. Replay never produces a second settlement or rating.
- No public exact location, contact information, driver movement histories or passenger trip association. Shared proofs must not expose passenger authorship where anonymity/linkability is under test.
- Monetary amounts are integer minor units plus currency/asset code, rounding and pricing version; no floating-point settlement authority.

## Proposed interfaces (conceptual, not shipped)

| Port | Operations / outputs |
|---|---|
| DiscoveryPort | upsertPresence, removePresence, findCandidates(query, freshness) → shortlist |
| RoutingPort | geocode, reverseGeocode, route, etaMatrix → distance/duration, quality and source |
| BookingPort | createRequest, reserve, accept/commit, getOutcome, cancel, terminate → persisted typed result, fence |
| HolochainPort | readPolicy, validate/publishMinimalProof, queryReputation → evidence/errors |
| VaultPort | transaction, save/readEvent, listOutbox, ack, restore → durable state |
| RealtimePort | openScopedSession, publishLatest, subscribeLatest, close → freshness and connection health |
| NotificationPort | sendOfferHint, sendStatusHint → notification transport status only |
| PaymentPort | quote/preauthorise as supported, settle(idempotency key), getStatus → explicit rail outcome |
| SignerPort | sign/verify with scoped keys; no ability for others to export private keys |

Data model names are starting vocabulary: AgentRef, MarketId, DriverPresence (coarse cell, session alias, freshness, capability class), RideRequest (opaque ID, quote ref, expiry), Offer, Reservation (driver/request/fence/deadline), CommitOutcome, RideAgreement, TripEvent (sequence, event ID, signed payload), TripProof (minimal), Quote, SettlementReceipt. Define versioned canonical formats with test vectors before cross-language signing.

## Privacy, trust and retention

| Data | Proposed location | Lifetime / audience |
|---|---|---|
| Idle driver presence | Ephemeral authorised regional presence service | Short TTL, initially investigate 15 s updates/30 s expiry; no historical logs |
| Exact matched location | Private authorised ride session | Latest-only or bounded transient buffer; end/expire access with ride |
| Contact, addresses, private documents, keys | Protected device storage or explicitly authorised processor | Role-limited; private retention and deletion policy, backups reviewed |
| Signed agreement & trip events | Encrypted local vault, scoped counterparty delivery | Retention to be decided with legitimate operational/legal requirements |
| Public proofs/policy/reputation | Minimal DHT allow-list only after privacy review | Assume irreversible distribution; check metadata, author and links, not just body |
| Booking outcomes | Authority durable record | Minimal data, scoped access, defined audit/retention |
| Payment identifiers | Payment system/private records | No real payment data in prototypes; rail-specific retention |

No raw positioning, credentials, private messages or PINs in logs. Relay TLS alone is not an end-to-end privacy proof. Do not claim unlinkability from pseudonyms or encryption alone. Expiry/deletion in one store does not erase replicated or backed-up copies. Design a scoped pickup verification protocol and rate limit; do not expose a short, easily guessable PIN or its commitment publicly. Do not collect real location until user consent and safety/security review.

## Repository evolution (planned, additive)

```text
src/                       existing UI and TS adapter
crates/huber-proto/         canonical types, domain-separated signing formats
crates/huber-core/          pure state machine and business rules
crates/huber-sim/           deterministic world, clock, network and fault simulation
crates/huber-hc-adapter/    actual runtime/client integration
crates/huber-vault/         persistence (when selected)
crates/huber-ffi/           mobile facade (when justified)
dnas/huber_city/           minimal integrity + coordinator zomes, eventual
edge/                      local testbed / witness / discovery (incremental)
android/ and ios/           diagnostic shells then native apps, later
```

Names can evolve in implementation. Reuse existing files and contracts first. Do not create empty crates merely to match this diagram.

## Deployment and testing posture

Desktop simulation → minimal independent real conductors → local edge stack → physical mobile diagnostic → closed controlled pilot only after explicit legal, safety, economic, privacy and operational approval. Test regional isolation and routing failure. No production endpoints, real payments or safety claims based on simulation. See [roadmap](../development/ROADMAP.md), [ADRs](decisions/README.md), [open questions](OPEN_QUESTIONS.md) and [reuse assessment](REUSE_ASSESSMENT.md).

## Phase 1 implementation boundary (historical)

This section and the compatibility check describe Phase 1 only. Later milestones added the DNA, conductors and shared Market shown at the top.

The diagram is a target. App.tsx uses one explicit simulation provider with narrow routing/search, discovery, pricing and wallet views over HolochainRideshareAdapter. Live selection is unsupported. Map rendering remains a separate component. Do not substitute a real provider until the mock-only controls and domain projections are separated.

One Rust workspace member, huber-core, keeps fare logic and simulation in distinct modules with no HDK dependency. Its Market represents one regional writer with deterministic seconds, a fixed sheet and explicit IDs. A request binds one candidate and one quote. The simulator collects acceptance before reservation to keep intent distinct from allocating scarce resources. The offer deadline bounds the reservation. Exclusive mutation checks the request revision, passenger and driver in one step. Committed rides ignore lease timeout. Normal completion releases capacity, offline progress retains it until reconciliation. Reservation or confirmation also requires fresh synthetic availability. RealtimePort keeps a single sample per driver with a 30-second test TTL. No location survives a checkpoint.

This is a serial reference model. Request IDs are never reused and revisions fence stale commands within a request. No cross-writer epoch, authenticated actor, hard crash guarantee, protected outbox, location consent protocol or automatic production recovery. Tests serialize trusted local snapshots, including pending payments, with no location payload. Do not deserialize untrusted snapshots. The browser shares one fare fixture and does not execute Rust. See [audit](../development/CURRENT_IMPLEMENTATION_AUDIT.md), [plan](../development/IMPLEMENTATION_PLAN.md) and [economic boundary](UNYT_INTEGRATION.md).

### Compatibility check

Linux x86_64 tested with stable Rust 1.100.1 from rustup. Upstream non-yanked stable [Holochain](https://crates.io/crates/holochain/0.7.2) 0.7.2, [HDK](https://crates.io/crates/hdk/0.7.2) 0.7.2 (exact [HDI](https://crates.io/crates/hdi/0.8.2) 0.8.2) and [Rust client](https://crates.io/crates/holochain_client/0.9.2) 0.9.2 were observed in the crates.io index. [JS client](https://www.npmjs.com/package/@holochain/client) latest tag was 0.21.2. These are candidates only. No hc, conductor or Nix installed here. Confirm Holonix main-0.7, wasm target, client protocol and actual lockfile as a set in the policy experiment. No Huber DNA or live conductor tests yet.
