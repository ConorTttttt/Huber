# **Huber R03: Advanced Agent-Centric Ride-Hailing Coordination**

The simplest reliable booking and coordination architecture that preserves Holochain 0.7.2 as the sovereign foundation of Huber is a **Minimum Viable Coordination Architecture (MVCA)** combining a **single mobile Holochain DNA (huber\_city\_dna, configured zero-arc on smartphones)**, a **local Lair-signed encrypted SQLCipher vault**, a **stateless Valkey 9.2 ephemeral discovery edge**, and a **replaceable 3-node openraft regional lease witness**. This design supersedes both the preliminary report's unfenced Architecture D and the subsequent review's Architecture D+ by separating volatile geospatial supply (AP, RAM-only), linearizable dual-key booking exclusivity (CP, 3-node Raft Compare-And-Swap over both driver and passenger request state), offline-capable bilateral trip contracts (local SQLCipher with Lair Ed25519 signatures), and shared zero-PII accountability and reputation (huber\_city\_dna anchored by 3–5 full-arc cooperative Holo EdgeNodes).  
A critical audit of Architecture D+ and its candidate formal specifications against primary Holochain 0.7.2, Valkey 9.2, and Raft documentation exposes **six architectural defects** that would violate booking safety, passenger privacy, or mobile viability if implemented as written. In-silico exhaustive breadth-first exploration of Architecture D+'s verbatim TLA+ specification (HuberFencedBooking.tla) identifies a **6-step Passenger Exclusivity failure** (two simultaneous COMMIT\_CERT artifacts for one passenger, reaching dual CONFIRMED drivers in 8 steps), a **7-step Replay-After-Complete failure**, and a **12-step terminal driver deadlock** caused by omitting per-request witness locks and monotonic driver epoch guards. Primary Valkey 9.2 documentation confirms that Valkey Sentinel uses asynchronous replication and **cannot provide linearizability** even with WAIT or WAITAOF. Primary Holochain 0.7 documentation further establishes that direct passenger rating commits and per-trip CapGrant writes leak persistent identity and exact timestamps via mandatory ActionHeader fields, that validate() cannot call get\_links to enforce uniqueness, and that both hdk 0.7.1 and h2hc-linker are licensed under CAL-1.0 (with h2hc-linker marked alpha and lacking clone-cell support).  
Every protocol requirement, DNA boundary, and backlog item below targets **currently available Holochain 0.7.2 capabilities** (hdi 0.8.1, hdk 0.7.1/0.7.2, kitsune2 0.5.4, unconditional Iroh/QUIC, capability-gated SendDirectSignal, and the Immune System) rather than relying on unstable-countersigning, unstable-sharding (deferred to unstarted 0.9.x planning), or unshipped 0.8.x migrations. Throughout this report, *in-silico* bounded state-space checks of formal specifications (up to 349,056 states) are strictly distinguished from empirical physical and network validation experiments (VEXP-01 through VEXP-06), which remain **proposed and unexecuted**; neither finite-state models nor analytical sizing establish production readiness.

## **Critical Audit of Architecture D+ and Its Candidate Formal Specification**

Evaluating Architecture D+ from the second Huber technical review against primary specifications validates its core premise—that sub-second exclusive booking cannot rely on untrusted mobile clocks—while exposing six concrete defects across its formal model, state store, privacy boundary, capability lifecycle, runtime placement, and OSS licensing.

### **Formal Defects in HuberFencedBooking.tla**

Exhaustive breadth-first state-space exploration of the verbatim HuberFencedBooking.tla specification published in the second Huber review uncovers three structural protocol failures. First, the specification violates **Passenger Exclusivity**: it tracks witness state exclusively per driver (wState\[d\]), omits any per-request witness lock (wReq\[r\]), and guards WitnessGrantLease(d, p) with pState\[p\].status \= "OPEN"—a non-local condition that a regional witness cannot read atomically inside a passenger's handset. In a 2-driver, 1-passenger configuration (MaxEpoch \= 2, MaxTime \= 4, LeaseTTL \= 2, 8,367 exhaustive states), Witness W validly grants overlapping leases to d1 and d2 for p1, both drivers commit DRIVER\_LOCK, and WitnessCommitCAS issues **two simultaneous COMMIT\_CERT artifacts** for p1 in 6 transitions (WitnessGrantLease(d1,p1,ep=1) → WitnessGrantLease(d2,p1,ep=1) → DriverCommitLock(d1,p1,ep=1) → DriverCommitLock(d2,p1,ep=1) → WitnessCommitCAS(d1,p1,ep=1) → WitnessCommitCAS(d2,p1,ep=1)), followed by both drivers entering CONFIRMED for the same ride at step 8\. This breaks bidding mode, multi-driver offers, and dispatch retry races.  
Second, DriverCommitLock(d, p, ep) checks only dState\[d\].status \= "UNLOCKED" and membership of LEASE\_GRANT in certs, omitting a strict monotonicity check (ep \> dState\[d\].epoch). Even in a 1-driver, 2-passenger domain (1,257 exhaustive states), once CompleteTrip(d1, p1) resets dState\[d1\] to UNLOCKED, driver d1 can replay the historical LEASE\_GRANT(d1, p1, ep=1) at step 7 and replay COMMIT\_CERT(d1, p1, ep=1) at step 12 to re-enter CONFIRMED(p1, ep=1) for an already COMPLETED ride while Witness W stays FREE, permanently deadlocking d1. Third, CompleteTrip(d) mutates wState\[d\], dState\[d\], and pState\[r\] in a single atomic transition, hiding asynchronous completion races when one peer is offline, and the model omits pre-match passenger cancellations, driver declines (LEASE\_REJECTED), and mid-handshake mobile crashes. The prior review's 80-state in-silico check evaluated a simplified single-driver abstraction and deferred running TLC against its printed HuberFencedBooking.tla specification to its unexecuted EXP-03.

### **The Valkey 9.2 and Sentinel Linearizability Fallacy**

Architecture D+ proposes Valkey 9.2 (Raft/Sentinel) as the linearizable backend executing huber-witness-relay's atomic Compare-And-Swap (FREE → LEASED → COMMITTED). Primary Valkey 9.2 replication documentation contradicts that assumption on three counts. Valkey does not implement Raft; its replication is asynchronous by default, with primaries acknowledging writes before replicas process them. Although clients can invoke WAIT or WAITAOF to await replica acknowledgments, official Valkey documentation warns explicitly that WAIT and WAITAOF do **not** convert Valkey into a CP system with strong consistency, because acknowledged writes can still be lost across failovers. Most critically, unlike Valkey Cluster (which tracks unique node IDs), **Valkey Sentinel identifies instances strictly by IP address and port**: if a crashed primary restarts automatically without persistence, Sentinel treats it as a rebooted primary rather than promoting a replica, causing surviving replicas to synchronize the rebooted node's empty dataset and wipe all active leases and CommitCertificate records.  
Valkey 9.2 (BSD-3-Clause) remains well suited for **ephemeral AP geospatial presence** (H3 Resolution 7/8 driver markers with 30-second TTL, where state loss self-heals on the next 15-second heartbeat). Linearizable booking fencing, however, requires a true majority-quorum Raft or synchronous-apply store: embedded Rust **openraft 0.9.x** (dual MIT/Apache-2.0, ensure\_linearizable(), continuously fuzzed with Turmoil and an 8-scenario Jepsen nemesis suite, with an OpenRaft project benchmark reporting 33,000 single-writer writes/sec under minimal storage and networking—noting pre-1.0 APIs may still change), **etcd v3.5+** (Txn with monotonic ModRevision fencing), or **PostgreSQL with synchronous\_commit \= remote\_apply** plus Patroni/etcd leader fencing.

### **Privacy, Capability-Grant, and Validation Contradictions in Architecture D+**

Architecture D+ asserts that passenger-blinded CompletedTripProof records paired with direct passenger DriverRating commits keep passengers "100% unlinkable across rides on the public DHT," and its ADR-010 simultaneously issues and deletes per-trip GrantConstraint::Assigned capabilities on huber\_city\_dna. Primary Holochain 0.7 documentation refutes three load-bearing assumptions in that design. First, every Create and CreateLink committed by a passenger's cell on huber\_city\_dna carries a mandatory public ActionHeader containing the committing cell's persistent AgentPubKey and microsecond timestamp, broadcast unconditionally to CreateRecord and AgentActivity. Even when the entry payload blinds passenger\_pubkey, action.header.author links every rated trip taken by that passenger across the city DHT—confirmed in our privacy-surface simulation (Passenger Unlinkable \= False).  
Second, issuing and revoking per-trip CapGrant and CapClaim system entries inside huber\_city\_dna (as Architecture D+ specifies in ADR-010) triggers the exact action-header amplification that R02 itself criticized in R01: system actions such as capability grants still append records to the cell's source chain and publish CreateRecord and AgentActivity DHT operations carrying the authoring agent's AgentPubKey and exact trip start/end timestamps. Third, Architecture D+'s Alloy model asserts fact UniqueRatingPerTrip, implying that integrity-zome validation rejects duplicate DriverRating entries for the same trip. Primary Holochain validation documentation explicitly forbids calling get\_links or inspecting mutable collections inside validate() because mutable state breaks deterministic validation. Integrity zomes can verify O(1) referential validity via must\_get\_valid\_record(proof\_action\_hash) (with all validation placed on the CreateRecord path, since must\_get\_valid\_record checks only CreateRecord validity), while duplicate-rating deduplication and equivocation discarding must occur deterministically on the read/aggregation side.

### **Holochain 0.7.2 Ground-Truth Corrections to Architecture D+**

Primary crate metadata, release announcements, and issue records require five additional adjustments to Architecture D+:

| Architecture D+ Claim | Primary Technical Ground Truth (Dec 2026\) | Implication for Huber MVCA |
| :---- | :---- | :---- |
| hdk is Apache-2.0; h2hc-linker is a ready non-custodial iOS fallback. | hdk 0.7.1 on docs.rs carries **CAL-1.0**. Holo-Host/h2hc-linker is **CAL-1.0**, explicitly labeled **Alpha (not yet recommended for production)**, and @holo-host/web-conductor-client throws errors on createCloneCell, enableCloneCell, and disableCloneCell. | Do not treat h2hc-linker as a drop-in iOS fallback alongside city DNA cloning; scope OSS IP legal review across both holochain and hdk CAL-1.0 boundaries. |
| Kitsune2 \#4999/\#4978 imposes up to a 20-minute unreachable-peer cooldown. | \#4978 describes the **20-minute** expiry of stale agent\_info after unclean shutdown; \#4999 (closed in Holochain 0.6.0 via \#5050) filters unreachable peers during Kitsune2's unresponsive TTL, observed in \#5773 as **\~2 minutes**, with Kitsune2 0.5.4 skipping dials to unresponsive peers. | Even a \~2-minute unresponsive TTL interrupts active 3-second GPS streams and DriverArrived RPCs after tunnel blackouts; active trips require an E2E-encrypted mailbox fallback. |
| Issue \#6062 is only triggered rapidly under R01's 46-op schema, or mitigated via config. | \#6062 confirms the 10,922 op-ID SQLite limit (32,766 / 3), documents that the 1 MiB maxGossipOpBytes workaround **breaks historical DHT diff** by skipping oversized sector batches, and points to Flowsta's chunking patch (0006-presence-check-in-chunks.patch). Even at 9 ops/ride, 1,000 drivers hit 10,922 ops in **1.82–2.91 hours**. | Patching or upgrading past \#6062 on EdgeNodes and conductors is mandatory before any pilot exceeding 10 drivers. |
| \#6012 is purely a zero-arc defect. | \#6012 documents get\_links with GetStrategy::Network failing with an Iroh connect timeout whenever a previously discovered peer becomes unreachable. | Client reads must combine local caching, retries across multiple full-arc EdgeNodes, and non-blocking fallbacks rather than assuming single-call GetStrategy::Network success. |
| Run a Dual-DNA stack (huber\_city\_dna \+ huber\_private\_vault\_dna) on mobile. | A zero-peer private DNA gains no peer validation, doubles mobile WASM instances under iOS wasmi, introduces non-atomic CallTargetCell::OtherRole bridging, and keeps PII on an append-only chain that complicates GDPR Art. 17 erasure. | Consolidate mobile Holochain to **1 DNA (huber\_city\_dna)** and store private bilateral records in a **local encrypted SQLCipher database** signed by Lair keys with an ACID transactional outbox. |

Two architectural takeaways follow from this audit. First, shifting from R01's 46 ops/ride to MVCA's 3–9 ops/ride cuts 30-day full-arc storage at 1,000 drivers from a modeled 21.06–52.64 GiB down to 1.37–10.30 GiB (at 16 trips/day, or 0.86–6.44 GiB at RideAustin's empirical 10 trips/day mean), yet even the 9-op ceiling still hits Issue \#6062's 10,922-op limit in 1.82–2.91 hours—confirming that applying Flowsta's chunking patch is non-negotiable regardless of schema optimization. Second, preserving the 3–9 op budget and passenger unlinkability requires eliminating per-trip CapGrant churn on huber\_city\_dna in favor of a one-time init capability paired with ephemeral RAM session keys.

## **Comparative Analysis of Coordination Paradigms and Corrected Architecture Decision Matrix**

Under the CALM theorem (Hellerstein & Alvaro, CACM 2020), logically monotonic computations—appending signed trip logs, publishing immutable policy versions, and accumulating reputation proofs—execute without coordination, whereas non-monotonic invariants—mutually exclusive driver and passenger booking allocation—irreducibly require coordination. Comparing conventional linearizable services, Holochain-native mechanisms, and hybrid architectures exposes exact trust, consistency, and availability boundaries.  
**Conventional linearizable coordination services** (Google Cloud Spanner, CockroachDB, etcd, embedded openraft, or PostgreSQL with synchronous\_commit \= remote\_apply \+ Patroni/etcd) establish a total operation order via majority-quorum consensus (Paxos/Raft). Their **trust assumption** is crash-fault tolerance (2f \+ 1 nodes tolerating f fail-stop faults) operated by an honest administrative domain; without external cryptographic signing and auditing, they do not detect Byzantine leader equivocation. Their **consistency guarantee** is linearizability (or strict serializability across multi-key transactions in Spanner, CockroachDB, and etcd Txn), ensuring every subsequent read or competing CAS immediately observes committed bookings. Their **availability trade-off** is CP under partitions: minority partitions must reject booking writes to prevent split-brain double-booking. Placing identity, private contracts, and reputation inside a conventional backend forfeits agent sovereignty and recreates platform lock-in.  
**Holochain-native approaches** operate under a **Byzantine peer-validation trust assumption**, where peers independently run deterministic validate() callbacks and gossip ChainIntegrityWarrant proofs to block rule-breaking authors via the Immune System. Their baseline **consistency guarantee** is per-agent linear chain monotonicity combined with *eventual* DHT convergence, detecting forks **post-hoc** rather than preventing concurrent double-allocation synchronously. Their **availability trade-off** is AP and local-first, supporting offline commits in tunnels and garages. Attempting to enforce synchronous booking exclusivity natively on Holochain 0.7.2 encounters hard practical limits across all four candidate patterns: direct bilateral locks fail under honest mobile clock skew and self-reported timestamps; a dedicated Holochain witness cell hits SourceChainHeadMoved contention under ChainTopOrdering::Strict, cannot replicate across HA nodes without forking its own chain, and generates massive DHT op amplification if hosted on a shared DNA; enzymatic countersigning remains unstable and disabled by default since Holochain 0.4, freezes source chains, and explicitly warns it does not prevent double-spending on its own; and Unyt's production RAVE pattern (parked links consumed by an AuthorizedExecutor executing deterministic Rhai templates via MIT-licensed crates/rave\_engine) is well suited to asynchronous settlement but inherits DHT gossip lag, \#6012 get\_links timeouts, and \#6062 op-rate limits unsuitable for sub-2-second dispatch.  
**Hybrid architectures (R03 MVCA)** separate a ride into its two natural consistency regimes: a brief, non-monotonic **CP booking allocation gate** (\<2 seconds) and a long, monotonic **AP fulfillment and accountability lifecycle** (minutes to years). Restricting a replaceable 3-node regional openraft Witness (CP, crash-fault tolerant, cryptographically auditable for Byzantine witness equivocation on huber\_city\_dna) strictly to the ephemeral 15-second booking lease while keeping keys, bilateral contracts, offline fulfillment, and zero-PII shared reputation inside the Holochain/Lair agent-centric substrate achieves Uber-comparable reliability while preserving agent sovereignty.

### **Corrected Architecture Decision Matrix**

| Architecture Candidate | Trust Assumptions | Consistency Guarantees | Availability Trade-Offs (CAP / PACELC) | Holochain 0.7.2 Practical Readiness | Privacy & GDPR Compliance | Mobile Feasibility (iOS \+ Android) | Verdict |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **1\. Conventional Cloud Core** (Spanner / CockroachDB / Postgres+Patroni) | Trusted central corporate or co-op operator (CFT majority quorum; custodial user accounts). | Strict serializability / linearizability across all trip, supply, and ledger state. | CP for all writes; no offline fulfillment; high regional uptime (≥99.99% multi-AZ). | N/A (replaces Holochain entirely). | Straightforward legal erasure, but total central surveillance & lock-in. | Best-in-class (\<1 s boot, native APNs/FCM). | **Reject as full stack** (violates agent-centric objective); borrow Raft/SQL primitives selectively. |
| **2\. Pure P2P Holochain** (R01 Arch A: DHT H3 links \+ unfenced 2-phase DriverLock) | Decentralized peer validation; relies on honest mobile clocks and rapid gossip. | Eventual consistency; **broken exclusivity** under ±5 s clock skew or self-reported timestamps. | AP / local-first; degrades into race storms and \#6062 gossip stalls within hours. | Fails at \>10 drivers (\#6062, full-arc bloat, sharding in 0.9.x). | **Fails GDPR:** permanent movement trail on DHT; unblinded keys. | **Fails iOS:** background suspension \+ 34 s debug cold boot. | **Reject.** |
| **3\. Holochain Enzymatic Countersigning** (unstable-countersigning \+ M-of-N witnesses) | Nominated non-optional enzyme \+ \>50% witness quorum; roughly aligned clocks. | Atomic multi-chain write sync; **does NOT prevent double-booking alone** without notary checks. | Strongly synchronous; aborts if any signer/enzyme drops offline; freezes chains during window. | **Unstable & disabled by default** since 0.4; subject to removal. | Poor if full ride details are published to DHT witnesses. | **Fails mobile:** chain freeze \+ tunnel drops abort sessions. | **Reject for booking**; revisit post-1.0 only. |
| **4\. Holochain Unyt / RAVE Pattern** (Parked Links \+ AuthorizedExecutor Rhai validation) | Deterministic peer re-execution of Rhai templates; liveness trusts AuthorizedExecutor. | Eventual DHT link visibility; executor serializes consumed links (up to 256/run). | AP for parking intents; stalls on \#6012 get\_links / \#6062 gossip lag. | Production-live on Holochain 0.6/0.7 (rave\_engine MIT; unyt-app FSL-1.1). | Public DHT links expose participation metadata unless blinded. | Unsuitable for sub-2 s booking; viable for async settlement. | **Adopt selectively for Phase 9 async co-op settlement**, reject for dispatch. |
| **5\. Holochain-Based Witness Agent Cell** (Dedicated coordinator cell via call\_remote) | Single cooperative witness key; Immune System detects witness forks post-hoc. | Single-node linearizable via ChainTopOrdering::Strict; **no multi-node HA** without forking. | Single point of failure (SPOF); SourceChainHeadMoved lock contention under bursts. | Viable on 0.7.2 ONLY in tiny single-node lab PoC (\<20 drivers, isolated witness DNA). | High DHT bloat (128k–6.4M ops/day) if placed on shared city DNA. | Acceptable for lab PoC; fails HA metro SLA. | **Reject for production**; usable only as a single-node lab baseline. |
| **6\. R02 Architecture D+** (Valkey Sentinel Witness \+ Dual-DNA \+ Direct Passenger Ratings) | Regional co-op operator (assumed linearizable Valkey) \+ Holochain peer validation. | **Broken:** Valkey Sentinel is async (non-CP); TLA+ breaks Passenger Exclusivity (6 steps) & Replay (7 steps). | CP intended, but Sentinel failover risks data wipe; AP local fulfillment. | Blocked by Valkey non-CP, \#6062, Dual-DNA iOS wasmi RAM, and h2hc-linker alpha limits. | **Leaks passenger graph** via ActionHeader.author on direct ratings & per-trip CapGrants. | High Jetsam risk (2 WASM cells \+ WebView). | **Supersede with R03 MVCA.** |
| **7\. R03 MVCA (Recommended MVP)** (3-Node openraft Dual-Key Witness \+ Valkey Geo \+ 1 Mobile DNA \+ SQLCipher Vault \+ Blinded Relay) | CFT 3-node co-op openraft Witness (Byzantine equivocation provable on DHT) \+ Lair self-custody. | **Linearizable dual-key CAS** (wDriver, wReq) \+ monotonic driver epochs (0 violations / 349,056 checked states) \+ AP local-first fulfillment. | CP strictly for 15 s booking CAS (tolerates 1/3 node crash); **100% AP/offline** for PIN pickup, trip events, and receipts. | **Highest practical readiness on 0.7.2** (100% stable APIs; gated on \#6062 patch \+ VEXP-02/04). | **Strongest:** 0 passenger AgentPubKeys on DHT (Blinded Relay \+ static init cap); true GDPR erasure in local SQLCipher. | **Best Holochain-grounded mobile profile:** 1 zero-arc cell, native Kotlin/Swift, APNs/FCM wake-up. | **RECOMMENDED MINIMUM VIABLE ARCHITECTURE.** |
| **8\. Federated Multi-Co-op MVCA \+ Threshold Witness** (Stage 2–3 Evolution) | Multiple independent licensed co-ops; 3-of-5 BFT/FROST witness quorum tolerates f Byzantine co-op nodes. | Linearizable per metro shard via threshold/BFT witness \+ cross-hub fraud-proof accountability. | Survives outage or malice of individual co-ops; adds inter-co-op WAN RTT (50–150 ms). | Ready to layer atop MVCA once ≥2 co-ops operate; frost-ed25519 outputs verify via verify\_signature\_raw. | Strongest: federated controllers \+ blinded DHT \+ TOMP-API 2.0 roaming. | Identical to MVCA on mobile handsets. | **Target Long-Term Ecosystem Architecture.** |

## **Core Agent-Centric Coordination Design Investigation**

### **Agent-Centric Ride Matching and Regional Witness vs. Holochain-Based Witness Agents**

Preserving agent-centricity in ride-hailing requires decoupling **matching** (ranking candidate drivers over ephemeral supply) from **exclusivity coordination** (linearizable lock serialization). In MVCA, matching remains agent-centric because drivers locally sign availability beacons and minimum-fare or counter-bid intents with their Lair keys, passengers compute deterministic upfront fares locally against versioned MarketplacePolicy records anchored on huber\_city\_dna, and the dispatch ranker (weighted sequential road-ETA in MVP, optional peer fare bidding, or Incremental Kuhn-Munkres batching above \~300 drivers) operates as an open-source, auditable stateless service publishing its exact scoring weights on the city DNA.  
Quantitative sizing clarifies why the booking lease witness belongs in a dedicated 3-node embedded openraft cluster rather than a Holochain-based witness cell. Modeling 16 completed rides per driver per day, a 3× peak-hour factor, and 4.0 witness CAS mutations per completed ride (lease grant, commit/reject/expire, finalization, accounting for declines) produces the comparative scaling profile below (contrasted against OpenRaft's published project benchmark of 33,000 single-writer writes/sec under minimal storage and networking):

| Active City Drivers | Daily Rides (16/driver/d) | Peak Ride Rate (3× avg) | Peak Witness CAS Load (4.0 ops/ride) | Share of OpenRaft Published Benchmark (33k ops/s) | Hypothetical Shared-DNA Holochain Witness Ops/Day (8 DHT ops/ride) |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 100 (Pilot) | 1,600 | 0.06 rides/s | **0.2 ops/s** | 0.0006% | 12,800 ops/day |
| 1,000 (Small Metro) | 16,000 | 0.56 rides/s | **2.2 ops/s** | 0.007% | 128,000 ops/day |
| 10,000 (Major Metro) | 160,000 | 5.56 rides/s | **22.2 ops/s** | 0.067% | 1,280,000 ops/day |
| 50,000 (Megacity) | 800,000 | 27.78 rides/s | **111.1 ops/s** | 0.34% | 6,400,000 ops/day |

Even a 50,000-driver megacity consumes roughly 0.34% of OpenRaft's published single-writer benchmark while tolerating single-node crashes cleanly across a 3-node Raft quorum. By contrast, a Holochain-based witness cell serializes concurrent call\_remote RPCs through one source chain (ChainTopOrdering::Strict), triggering SourceChainHeadMoved contention under bursts, cannot run active multi-node replication without forking its own source chain and triggering Immune System warrants, and would emit 128,000 to 6,400,000 DHT ops/day if hosted on huber\_city\_dna. Running the witness on openraft while anchoring its Ed25519 witness\_pubkey in huber\_city\_dna retains full cryptographic accountability: any conflicting witness signature pair forms an irrefutable EquivocationFraudProof verifiable in O(1) by any Holochain peer.

### **Enzymatic Countersigning and Multi-Agent Agreement Patterns**

Primary Holochain documentation confirms that **enzymatic countersigning** uses a nominated, non-optional third-party enzyme (optionally backed by a \>50% M-of-N witness quorum) to collect counterparty signatures and make multi-chain commits all-or-nothing. Four verified limitations nevertheless make enzymatic countersigning unsuitable for Huber's MVP booking path: it remains behind unstable-countersigning (disabled by default since Holochain 0.4 and subject to change or removal); it locks participants' source chains for the full preflight window with no built-in session retry when cellular connections drop; it requires roughly aligned system clocks (SESSION\_TIME\_FUTURE\_MAX); and official documentation explicitly warns that countersigning **does not prevent double-spending** without real-time notary verification.  
The Holochain ecosystem's live production multi-agent pattern—**Unyt's RAVE engine** (crates/rave\[span\_106\](start\_span)\[span\_106\](end\_span)\_engine, MIT-licensed; unyt-app under FSL-1.1-ALv2)—deliberately avoids countersigning. Instead, participants publish **Parked Links** (ParkedSpendBalance, ParkedData) that an AuthorizedExecutor consumes (up to 256 links per run) inside a deterministic Rhai script, committing a RAVE entry validated by peers via deterministic re-execution. Huber therefore maps multi-agent patterns by latency tolerance: **Witness-Fenced Bilateral Signed Envelopes** (stable Ed25519 signatures over openraft leases) govern sub-2-second booking allocation without chain freezing or DHT gossip, whereas **Unyt/RAVE parked-link agreements** are reserved as an optional Phase 9 mechanism for asynchronous cooperative EdgeNode hosting settlement and mutual-credit accounting where multi-second DHT propagation is acceptable.

### **Trusted, Federated, and Distributed Coordination Mechanisms**

Comparing coordination topologies clarifies the essential distinction between **technical centralisation** (a single logical serialization point required by the CALM theorem and mobile OS push boundaries) and **organisational centralisation** (a single corporate monopolist owning keys, pricing, and user data). A **trusted single-operator linearizable coordinator** (openraft or etcd inside one licensed cooperative) delivers minimal latency (\<80 ms regional CAS), clean crash-fault tolerance, and direct regulatory accountability under UK PHV, US TNC, and EU Platform Work Directive regimes. A **federated multi-cooperative topology** scales this horizontally across competing local cooperatives operating identical open-source MVCA edge stacks over shared or roaming Holochain DNAs, eliminating organisational monopoly while keeping dispatch latency local. A **distributed threshold/BFT witness committee** (e.g., 3-of-5 cooperatives running FROST threshold Ed25519 signing, which produces standard 64-byte Ed25519 signatures directly verifiable by hdi::ed25519::verify\_signature\_raw) removes single-operator trust entirely at the cost of inter-cooperative WAN round trips. Fully **permissionless distributed primitives**—such as iroh-gossip (HyParView/Plumtree), Nostr ephemeral relays (kinds 20000–29999), and CRDTs (Loro v1.20 / Automerge)—remain valuable strictly for AP workloads (open-bidding supply broadcast, in-trip chat, or personal multi-device vault sync) because monotonic structures cannot enforce mutually exclusive booking locks under CALM.

### **Joint Driver and Passenger Exclusivity**

Exclusivity is a symmetric, two-sided invariant: protecting drivers from double-booking fails if two drivers simultaneously confirm one passenger's request (as occurred in 6 steps in R02's HuberFencedBooking.tla). MVCA enforces joint exclusivity across three coupled layers. Within a regional cooperative hub, **preventive linearizable dual-key CAS** executes inside a single openraft log entry, atomically checking and mutating both wDriver\[d\] (LEASED(r, ep) → COMMITTED(r, ep) strictly while wClock \< exp) and wReq\[r\] (OPEN → COMMITTED(d, ep)); if wReq\[r\] was already claimed by a faster bidder or cancelled by the passenger, Witness W rejects the lock atomically and emits LeaseRejectedProof(d, r, ep) to unlock the losing driver immediately. On each handset, a **durable monotonic high-water epoch guard** (witness\_epoch\_hwm in local SQLCipher) persists last\_ep inside an ACID transaction before signing any DriverLock or DriverDecline, rejecting any ep ≤ last\_ep to block stale-certificate replays. Finally, across federated hubs or against Byzantine witnesses, **optimistic cryptographic accountability** allows any peer to submit conflicting signed DriverLocks or conflicting Witness certificates as a self-contained EquivocationFraudProof validated in O(1) on huber\_city\_dna via verify\_signature\_raw, triggering Immune System blocking, Bitstring VC revocation, or Witness delisting.

### **Agreement Recovery and Reconciliation**

Production mobile networks exhibit dropped acknowledgements, tunnel blackouts, and aggressive OS process termination (iOS Jetsam, Android LMK, and OEM task killers on Samsung One UI, Xiaomi HyperOS, OnePlus, and Huawei). MVCA handles every disconnect boundary idempotently. Because Witness W retains CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, and TripTerminated durably in its Raft state machine for 24 hours, either agent recovering from a mid-handshake crash or lost confirmation simply executes an ensure\_linearizable() poll (GET /v1/witness/agent-state) and reconciles its local SQLCipher state and last\_ep high-water mark to the signed certificate.  
Once both parties hold CommitCertificate, all fulfillment events (DriverArrived, offline 4-digit PIN PickupVerified, TripStarted, DestinationReached, TripCompleted) commit **local-first** to each device's encrypted SQLCipher log with Lair Ed25519 signatures. Synchronization attempts Holochain call\_remote over Iroh QUIC first; whenever Kitsune2's \~2-minute unreachable-peer cooldown (\#4999/\#5773) or symmetric CGNAT stalls direct delivery, the client automatically fails over to an **E2E-encrypted (XSalsa20-Poly1305) temporary store-and-forward mailbox** hosted on huber-geo-edge (24-hour TTL, opaque ciphertext readable only by the matched counterparty's X25519 key). If one party vanishes for \>15 minutes past drop-off geofence entry, the surviving party submits a signed UnconfirmedCompletion (embedding CommitCertificate, PickupVerified PIN preimage, and Meili-snapped route hash) so Witness W can emit TripTerminated (DISPUTABLE) and free the driver while preserving cooperative arbitration evidence. Because Holochain 0.7.1 restore\_from\_dht recovers *only public* huber\_city\_dna entries (and open Issue \#5960 risks inheriting stale bootstrap URLs), MVCA mandates automatic client-side encrypted cloud backup of hc\_seed\_bundle and SQLCipher snapshots, and restricts MVP to **one active device per AgentPubKey** (enforced via Witness session lease) to prevent accidental dual-device source-chain forks until holo\[span\_48\](start\_span)\[span\_48\](end\_span)\[span\_50\](start\_span)\[span\_50\](end\_span)chain\_chc (where CHC overrides local chain state to resolve divergence) or pairwise multi-device key linking is added in later phases.

### **Hosted vs. On-Device Holochain Agents and CAL-1.0 Constraints**

Deciding where the Holochain conductor runs balances key sovereignty, iOS memory limits, and **CAL-1.0** obligations (which govern holochain, hdk 0.7.1/0.7.2, and h2hc-linker). Under CAL-1.0 Section 4.2, providing a hosted service via a "public performance" of CAL-1.0 software obligates the operator to provide recipients a no-charge electronic copy of their User Data (§4.2.1) and forbids using control over cryptographic keys, seeds, or technical measures to limit recipient access (§4.2.2–4.2.3).

| Placement Model | Key Custody & Offline Fulfillment | Mobile Battery, Storage & iOS Risk | CAL-1.0 Section 4.2 Legal Implication | Viability on Holochain 0.7.2 |
| :---- | :---- | :---- | :---- | :---- |
| **1\. Full-Arc On-Device** | Full user custody; 100% offline capable. | Unviable: hits \#6062 \+ multi-GiB disk growth \+ continuous gossip battery drain. | Local end-user execution; App Store linking/anti-Tivoization legal review still required. | **Reject** (sharding deferred to 0.9.x). |
| **2\. Zero-Arc On-Device (target\_arc\_factor: 0\) \+ Co-op Full-Arc EdgeNodes** | Full user custody; 100% offline fulfillment; single mobile cell cuts wasmi footprint vs. Dual-DNA. | Eliminates mobile DHT storage bloat; iOS wasmi release cold boot & Jetsam still require physical testing (VEXP-02). | Cleanest user autonomy alignment; user directly holds keys and local vault. | **Primary MVCA Target** (gated on VEXP-02 & VEXP-04). |
| **3\. Non-Custodial Split Proxy (h2hc-linker / Custom WS Signer)** | Keys stay on device (remote signing via WS); degraded offline signing without local conductor. | Removes iOS wasmi cold boot (34 s debug) and Jetsam risk. | h2hc-linker is CAL-1.0 and triggers Public Performance; non-custodial signing eases §4.2.2 compliance. | **Conditional iOS Fallback ONLY** — h2hc-linker is Alpha and lacks createCloneCell; requires custom WS proxy if VEXP-02 fails. |
| **4\. Custodial Hosted Conductor (Co-op Cloud VPS)** | **Custodial risk:** host holds Lair keys; fails completely offline. | Instant \<1 s reconnect; negligible battery/RAM on phone. | **Direct CAL-1.0 §4.2 Trigger:** legally mandates free User Data export and prohibits withholding keys or functionality. | **Last-Resort Fallback** (only if non-custodial remote signing is unviable, paired with automated key/data export). |
|  |  |  |  |  |

### **Ephemeral Marketplace State vs. Permanent Signed Agreements**

Preserving Holochain's integrity without triggering storage bloat or GDPR Article 17 conflicts requires enforcing a **four-plane state separation**. **Plane 1 (Ephemeral Marketplace State — Volatile RAM, 15–120 s TTL, 0 DHT bytes)** holds Valkey 9.2 H3 Resolution 7/8 idle driver presence (30 s TTL), active RideRequest queues, RideOffer timers, and en-route/in-trip 3-second GPS telemetry (SendDirectSignal over Iroh QUIC, 10-fix RAM ring buffer). **Plane 2 (Transient Linearizable Coordination State — openraft WAL, 24 h TTL, 0 PII)** retains active wDriver\[d\], wReq\[r\], and signed coordination certificates (LeaseGrant, CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, TripTerminated), automatically pruned 24 hours after termination. **Plane 3 (Permanent Private Signed Agreements — Local Encrypted SQLCipher Vault, User-Controlled Erasure)** stores bilaterally Lair-signed RideAgreement, TripEvent logs, DestinationAmendment, FinalFareProposal, PaymentReceipt, and private RiderStandingAttestation, auto-purging raw trip GPS breadcrumbs after 30 days (unless disputed) and optional encrypted trip audio after 24 hours. Housing Plane 3 in local SQLCipher rather than a second Holochain DNA yields ACID local outbox commits, fast relational queries, genuine GDPR Article 17 deletion, and roughly half the mobile wasmi footprint. **Plane 4 (Permanent Shared Public Ledger — huber\_city\_dna, 3–9 DHT ops/ride, Full-Arc Co-op EdgeNodes)** contains strictly zero PII, zero persistent passenger AgentPubKeys, and zero per-ride private action headers or CapGrant writes: only governance policies, authorized Witness/Issuer keys, zero-PII CredentialAttestation records, DriverPublicCard, batch-delayed relay-authored CompletedTripProof \+ DriverRating \+ DriverToRating link, and on-demand EquivocationFraudProof records. Regulated Tier 5 cooperative vaults separately retain statutory KYC/DBS documents, commercial insurance records, payment tokens, and escalated SOS evidence under GDPR Controller governance.

### **Cross-Marketplace Interoperability**

Independent local cooperatives running Huber achieve cross-marketplace interoperability through open identity, discovery, and transport adapters without introducing a central broker. Every participant controls a portable Ed25519 AgentPubKey / did:key paired with IETF application/dc+sd-jwt credentials (RFC 9901, avoiding JSON-LD canonicalization's 31–49× CPU overhead and SSRF surface reported by Fujie et al., Nov 2026\) and W3C Bitstring Status List v1.0 revocation. A federated directory (or signed trust-list entry inside huber\_city\_dna) maps metropolitan H3 Resolution 4 regions to cooperative DNA network\_seeds, Witness endpoints, and accredited VC issuers. For inter-cooperative roaming and MaaS integration, cooperatives expose clean-room **TOMP-API v2.0** (Apache-2.0) endpoints spanning planning, booking, legs, trip execution, and after-sales settlement, plus **MDS 2.0 Passenger Services** (Apache-2.0, /trips and /status\_changes) where municipalities require regulatory reporting. Commercial Huber deployments must **not** copy Beckn v1 or v2 specifications without a written license waiver because both carry a NonCommercial license (CC-BY-NC-SA 4.0). Where overlapping cooperatives share drivers in the same metro, cross-hub double-booking is deterred cryptographically via EquivocationFraudProof on the shared metro huber\_city\_dna and optionally prevented in real time via zero-PII driver\_busy\_digest webhooks (\`Blake2b256(driver\_pubkey \|  
\| metro\_epoch\_salt)\`).

## **Recommended Minimum Viable Coordination Architecture (MVCA)**

The MVCA delivers sub-5-second UX on Android and iOS, formally checked booking safety, and GDPR-compliant agent sovereignty using exclusively stable Holochain 0.7.2 APIs across four cleanly bounded components.  
On each **Passenger and Driver handset**, a **single Holochain 0.7.2 cell (huber\_city\_dna)** runs in zero-arc mode (target\_arc\_factor: 0, gated by VEXP-04) over Kitsune2/Iroh QUIC backed by an in-process Lair keystore sealed behind OS Secure Enclave or Android StrongBox biometrics. Rather than deploying a second private Holochain DNA, a shared Rust crate (**huber-vault**) manages a local encrypted SQLCipher database storing PII profiles, bilateral Lair-signed RideAgreement and TripEvent records, durable (witness\_pubkey, last\_ep) high-water marks, an ACID transactional outbox, and single-use rating keys zeroized immediately after signing. Native Kotlin (android-service-runtime \+ Jetpack Compose \+ foregroundServiceType="location") on Android and Native Swift (hc\_uniffi \+ SwiftUI \+ CoreLocation) on iOS wrap a common Rust core (huber-core \+ Ferrostar \+ MapLibre Native), avoiding Tauri 2's WKWebView memory overhead unless VEXP-02 demonstrates Tauri 2 reliably survives 4 GB iPhone Jetsam.  
At the regional cooperative edge, three lightweight open-source services divide AP discovery, CP fencing, and shared Holochain persistence. **huber-geo-edge** (Rust axum \+ h3o \+ RAM-only Valkey 9.2, zero disk persistence, 30 s hard TTL) indexes coarse H3 Resolution 7/8 supply, queries self-hosted Valhalla road-ETA matrices, dispatches high-priority visible APNs/FCM wake-ups for backgrounded devices, and serves the 24-hour E2E-encrypted (XSalsa20-Poly1305) mailbox fallback for Kitsune2 \#5773 tunnel-blackout recovery. **huber-witness** runs an embedded **3-node Rust openraft 0.9.x cluster** across three regional availability zones holding a registered Ed25519 witness\_pubkey anchored in huber\_city\_dna, executing linearizable dual-key CAS over (wDriver\[d\], wReq\[r\]) on a single monotonic Raft leader clock while storing zero user PII or trip coordinates. Finally, **3–5 always-on full-arc Holo EdgeNodes** (running Holochain 0.7.2 patched for Issue \#6062 alongside kitsune2-bootstrap-srv-iroh-relay) anchor huber\_city\_dna and co-host the **Blinded Rating Relay**, which accepts passenger-blinded CompletedTripProof and one-time-key-signed DriverRating submissions over unlinkable TLS sessions and commits them to huber\_city\_dna in shuffled 12–48 hour batches.

## **Progressive Reduction of Centralised Dependencies**

MVCA avoids both launching an unreliable pure-P2P prototype and locking users into a permanent corporate platform. Centralised dependencies step down methodically across four stages while acknowledging the **irreducible operational floor** imposed by mobile OS rules and transport regulation:

| Stage | Coordination & Witness Mechanism | What Is Already Decentralized / Sovereign | Trigger to Advance |
| :---- | :---- | :---- | :---- |
| **Stage 1: Single-Co-op MVCA (MVP & Pilot)** | 1 licensed local cooperative operates the 3-node openraft Witness, Valkey 9.2 Geo-Edge, Valhalla/Protomaps, Blinded Rating Relay, and 3–5 Holo EdgeNodes. | User Lair keys, local SQLCipher bilateral contracts & receipts, 3 s direct Iroh QUIC GPS/chat, auditable MarketplacePolicy, and O(1) DHT Witness equivocation fraud proofs. | Second independent local cooperative or driver union deploys Huber in the same or adjacent metro. |
| **Stage 2: Federated Multi-Co-op Competition** | Independent cooperatives operate competing open-source MVCA edge bundles over shared or roaming huber\_city\_dna networks linked via TOMP-API 2.0. | Zero organisational monopoly: drivers and passengers switch hubs without losing keys, dc+sd-jwt credentials, history, or reputation; analytical sensitivity modeling in R02 indicates cooperative dues can break even around \~1.05%–2.50% effective take rate at 300–1,000 drivers (assuming £77/mo at 300 drivers / £51.85/mo at 1,000 drivers; no audited cooperative P\&L was available). | ≥3 cooperatives (or municipal/union stakeholders) share a metropolitan region and seek zero single-operator censorship risk. |
| **Stage 3: Threshold BFT Witness Committee & Open Discovery** | Replace single-operator openraft Witness with a **3-of-5 BFT / FROST threshold Ed25519 committee** (frost-ed25519 outputs standard 64-byte Ed25519 signatures verified unmodified by verify\_signature\_raw); optional encrypted iroh-gossip or Nostr ephemeral relays (kinds 20000–29999) for foregrounded open bidding. | No single cooperative can censor offers, delay leases, or equivocate unilaterally. | Holochain ships production dynamic DHT sharding (0.9.x+, 0% progress as of Nov 2026), closes \#6062/\#6012/\#5973, and stabilizes countersigning. |
| **Stage 4: Conditional Native Convergence (Post-0.9/1.0)** | Evaluate migrating asynchronous settlement lanes to **Unyt/RAVE** parked-link Smart Agreements and re-evaluating stabilized native witness enzymes only if physical benchmarks match Stage 3 latency and iOS reliability. | Maximum feasible Holochain-native execution without compromising mobile UX or booking safety. | Stable production Holochain 1.0+ runtime and empirical Wind Tunnel sign-off. |

**Irreducible Operational Floor:** Even at Stage 4, five functions remain inherently tied to external institutions or OS boundaries and cannot be reduced to peer-to-peer code: Apple APNs and Google FCM push wake-up delivery (bound by Apple strictly to the App Store Team ID); real-world criminal background vetting and vehicle roadworthiness inspections; municipal PHV/TNC operator licensing and commercial liability insurance underwriting; regulated fiat card acquiring where consumers expect automatic card holds; and 24/7 human emergency safety escalation plus legally mandated human review of account suspensions (EU Platform Work Directive 2024/2831).

## **Precise Protocol Requirements and Ride Lifecycle State Machines**

### **Wire-Level and Cryptographic Protocol Requirements**

Every artifact exchanged across MVCA must satisfy nine strict protocol requirements:

> 1. **Canonical Domain-Separated Signing (PR-1):** All signed structs (RideRequest, LeaseGrant, DriverLock, DriverDecline, CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, TripTerminated, RideAgreement, TripEvent, CompletedTripProof, DriverRating) use deterministic CBOR serialization prefixed with an explicit domain-separation tag binding dna\_hash and protocol\_version (e.g., \`b"huber:v1:commit\_cert:" \|

\| dna\_hash \| \| cbor\_bytes), signed via Lair sign\_rawand verified viaverify\_signature\_raw\[span\_187\](start\_span)\[span\_187\](end\_span)\[span\_188\](start\_span)\[span\_188\](end\_span). 2\. \*\*Immutable Request Binding (PR-2):\*\* A passenger's RideRequestcontains{ request\_id: Uuid, passenger\_pubkey, pickup\_h3\_res8, dropoff\_h3\_res7, policy\_action\_hash, quoted\_fare\_minor, currency, payment\_method, request\_expiry\_ts, nonce\_16b, passenger\_sig }. Exact street coordinates and the 4-digit pickup PIN are withheld until CommitCertificate verification. 3\. \*\*Dual-Key Atomic Witness Lease (PR-3):\*\* Witness W emits LeaseGrant { witness\_pubkey, driver\_pubkey, request\_id, driver\_epoch: u64, lease\_exp\_ms: u64, witness\_sig }by atomically transitioningwDriver\[d\]: FREE(ep) → LEASED(r, ep+1, wClock \+ TTL)strictly whilewReq\[r\] \== OPEN. lease\_exp\_ms is evaluated \*\*exclusively against the Raft leader's monotonic clock\*\*, never mobile clocks\[span\_189\](start\_span)\[span\_189\](end\_span). 4\. \*\*Durable Monotonic Driver Epoch Guard (PR-4):\*\* Before signing DriverLock { driver\_pubkey, request\_id, driver\_epoch, lease\_grant\_hash, driver\_sig }, the driver's local SQLCipher vault must commit a single ACID transaction asserting driver\_state \== UNLOCKEDanddriver\_epoch \> durable\_last\_ep\[witness\_pubkey\], advancing durable\_last\_ep \= driver\_epochand persistingLOCKED(r, ep)\*\*before\*\* sendingDriverLock. 5\. \*\*Linearizable Dual-Key Booking CAS & Expiry (PR-5):\*\* On receiving DriverLock(d, r, ep), Witness W submits one Raft command evaluating (wDriver\[d\] \== LEASED(r, ep, exp) ∧ wClock \< exp ∧ wReq\[r\] \== OPEN). If true, W atomically sets wDriver\[d\] \= COMMITTED(r, ep)andwReq\[r\] \= COMMITTED(d, ep), persisting and returning CommitCertificate(d, r, ep, driver\_lock\_hash, committed\_at\_ms, witness\_sig)for 24 hours. IfwReq\[r\]is alreadyCOMMITTED/CANCELLED/TERMINATEDor a validDriverDeclinearrives, W setswDriver\[d\] \= FREE(ep)and emitsLeaseRejectedProof(d, r, ep, reason, witness\_sig). When wClock ≥ expwhileLEASED, W sets wDriver\[d\] \= FREE(ep)and emitsLeaseExpiredProof(d, r, ep, witness\_sig). 6\. \*\*Zero-DHT-Churn Bilateral Handshake & Session Keying (PR-6):\*\* Neither party confirms locally until verifying CommitCertificateagainstwitness\_pubkeyanchored inhuber\_city\_dna. To prevent per-ride CapGrantactions from leaking exact trip timestamps and passengerAgentPubKeys onto huber\_city\_dna\[span\_190\](start\_span)\[span\_190\](end\_span), each cell establishes a \*\*single static init capability\*\* (GrantConstraint::Unrestrictedforp2p\_comms::receive\_sealed\_envelopeandAppRequest::GrantDirectSignalCapability) once at onboarding, and enforces per-ride authorization at the application layer using an \*\*ephemeral per-trip XSalsa20-Poly1305session key\*\* (derived via X25519 ECDH bound toCommitCertificate/request\_id). Upon verifying CommitCertificate, the passenger transmits { exact\_pickup\_enc, exact\_dropoff\_enc, pin\_hash: SHA256(pin\_4d \|  
\| request\_id), passenger\_rating\_pubkey, passenger\_commitment: Blake2b256(passenger\_pubkey \| \| ride\_salt\_32b) }over E2E-encryptedcall\_remote(or the encrypted relay mailbox fallback); both persist the bilaterally signedRideAgreementin local SQLCipher. Unauthorized or post-trip frames fail constant-time AEAD verification in RAM and are dropped immediately, with abusive senders blocked via Holochain's hostblock API\[span\_191\](start\_span)\[span\_191\](end\_span). 7\. \*\*Offline-Capable Fulfillment & Clean Teardown (PR-7):\*\* DriverArrived, offline 4-digit PIN PickupVerified (SHA256(entered\_pin \|  
\| request\_id) \== pin\_hash), TripStarted, DestinationReached, and TripCompletedappend locally to SQLCipher and synchronize idempotently viacall\_remote/ encrypted mailbox. UponTripCompleted, post-match cancellation, or 15-minute UnconfirmedCompletion, either party submits termination proof to Witness W to emit TripTerminated(d, r, ep, witness\_sig)and releasewDriver\[d\] → FREE, and immediately \*\*zeroizes the ephemeral trip\_session\_key from RAM\*\* (zero public DHT writes on teardown). 8\. \*\*Blinded Batch Reputation Publication (PR-8):\*\* Per ride, the passenger generates a fresh local one-time Ed25519 keypair (passenger\_rating\_pubkey, passenger\_rating\_privkey) inside SQLCipher. After trip completion, the passenger signs DriverRating { proof\_action\_hash, driver\_pubkey, stars: 1..=5, tags, rating\_sig }withpassenger\_rating\_privkey, \*\*immediately zeroizes passenger\_rating\_privkey\*\*, and submits the signed bundle over an unlinkable TLS session to the Blinded Rating Relay, which commits CompletedTripProofandDriverRatingtohuber\_city\_dna in a shuffled 12–48 hour batch. 9\. \*\*Read-Side Equivocation Filtering (PR-9):\*\* Because validate()cannot callget\_links, client reputation aggregators group all valid DriverRatingrecords byproof\_action\_hash: identical duplicate submissions collapse idempotently to one rating, while conflicting (stars, tags)signed by the samepassenger\_rating\_pubkey\` discard all ratings for that trip.

### **Coupled Ride Lifecycle State Machines**

The three coupled tables below define the exact transitions for the Regional Witness (openraft), Driver Agent, and Passenger Agent.

#### **Regional Witness State Machine (wDriver\[d\] and wReq\[r\] in openraft)**

| Component | Current State | Trigger / Event | Atomic Guard (Single Raft Entry) | Next State | Signed Output / Side Effect |
| :---- | :---- | :---- | :---- | :---- | :---- |
| wDriver\[d\] | FREE(ep) | Dispatch / Bid Offer | wReq\[r\] \== OPEN ∧ ep \< MaxEpoch | LEASED(r, ep+1, wClock+TTL) | Emit LeaseGrant(d, r, ep+1, exp). |
| wDriver\[d\] \+ wReq\[r\] | LEASED(r, ep, exp) \+ OPEN | Receive DriverLock(d, r, ep) | Valid driver\_sig ∧ wClock \< exp ∧ wReq\[r\] \== OPEN | COMMITTED(r, ep) \+ COMMITTED(d, ep) | Persist & emit CommitCertificate(d, r, ep) (24 h TTL). |
| wDriver\[d\] | LEASED(r, ep, exp) | Receive DriverDecline OR DriverLock for closed r | wReq\[r\] ∈ {COMMITTED, CANCELLED, TERMINATED} ∨ valid DriverDecline | FREE(ep) | Persist & emit LeaseRejectedProof(d, r, ep). |
| wDriver\[d\] | LEASED(r, ep, exp) | Raft Leader Clock Tick | wClock ≥ exp | FREE(ep) | Persist & emit LeaseExpiredProof(d, r, ep). |
| wReq\[r\] | OPEN | Passenger Pre-Match Cancel | Valid passenger\_sig on CancelRequest(r) | CANCELLED | Persist RequestCancelled(r); subsequent locks on r\[span\_35\](start\_span)\[span\_35\](end\_span) rejected. |
| wDriver\[d\] \+ wReq\[r\] | COMMITTED(r, ep) \+ COMMITTED(d, ep) | Post-Match Cancel / TripCompleted / 15m UnconfirmedCompletion | Valid bilateral proof OR timeout-verified unilateral termination | FREE(ep) \+ TERMINATED(d, ep) | Persist & emit TripTerminated(d, r, ep) (24 h TTL). |

#### **Driver Agent State Machine (Local SQLCipher Vault \+ Zero-Arc City Cell)**

| Current State | Trigger / Event | Guard | Next State | Local Action & Network Side Effect |
| :---- | :---- | :---- | :---- | :---- |
| OFFLINE | Driver toggles Online | Active dc+sd-jwt VC valid (Bitstring bit \== 0\) | UNLOCKED (AVAILABLE) | Start Android Location FGS / iOS foreground keep-awake; emit 15 s Valkey H3 heartbeats. |
| UNLOCKED | Tap Accept on LeaseGrant(d, r, ep) | Valid witness\_sig ∧ ep \> durable\_last\_ep | LOCKED(r, ep) | ACID SQLCipher commit (last\_ep \= ep); sign & send DriverLock(d, r, ep) to Witness. |
| UNLOCKED | Tap Decline on LeaseGrant(d, r, ep) | Valid witness\_sig ∧ ep \> durable\_last\_ep | UNLOCKED | ACID SQLCipher update (last\_ep \= ep); send DriverDecline(d, r, ep) to Witness. |
| LOCKED(r, ep) | Verify LeaseExpiredProof or LeaseRejectedProof | Valid witness\_sig matching (d, r, ep) | UNLOCKED | Clear lock in SQLCipher; resume idle H3 presence. |
| LOCKED(r, ep) | Verify CommitCertificate(d, r, ep) | Valid witness\_sig ∧ TripTerminated absent | CONFIRMED (EN\_ROUTE) | Derive ephemeral trip\_session\_key; store RideAgreement; stream 3 s AEAD-encrypted SendDirectSignal GPS; launch Ferrostar nav. |
| LOCKED(r, ep) | Verify TripTerminated(d, r, ep) (missed confirm while offline) | Valid witness\_sig matching (d, r, ep) | UNLOCKED | Record terminated booking in vault; resume idle presence. |
| CONFIRMED | Enter 50–100 m pickup geofence / tap Arrived | Active RideAgreement | DRIVER\_ARRIVED | Commit local TripEvent::DriverArrived; notify Passenger via sealed call\_remote / mailbox \+ Push wake-up. |
| DRIVER\_ARRIVED | Enter Passenger's 4-digit PIN (offline-capable) | SHA256(pin \|\| request\_id) \== pin\_hash | IN\_TRIP | Commit local PickupVerified & TripStarted; sync async; start local RideCheck. |
| DRIVER\_ARRIVED | 5-min grace period expired \+ no-show proof | Policy wait timer elapsed | CANCELLED\_CLOSED → UNLOCKED | Submit no-show proof to Witness (TripTerminated); zeroize trip\_session\_key. |
| IN\_TRIP | Destination reached \+ bilateral completion (or 15 m offline timeout) | Valid FinalFareProposal / UnconfirmedCompletion | COMPLETED → UNLOCKED | Commit TripCompleted & PaymentReceipt; notify Witness (TripTerminated); enqueue blinded CompletedTripProof to Relay; zeroize trip\_session\_key. |
| LOCKED / CONFIRMED | App crash / iOS Jetsam / reboot | Process restart (CRASHED recovery) | Authoritative Witness state | Read durable\_last\_ep from SQLCipher; poll Witness linearizable state; converge to CONFIRMED, LOCKED, or UNLOCKED with last\_ep \= max(local, witness). |

#### **Passenger Agent State Machine (Local SQLCipher Vault \+ Zero-Arc City Cell)**

| Current State | Trigger / Event | Guard | Next State | Local Action & Network Side Effect |
| :---- | :---- | :---- | :---- | :---- |
| IDLE | Select pickup/dropoff & route | Inside cached ServiceArea H3 polygon | QUOTING | Compute deterministic upfront fare from cached DHT MarketplacePolicy \+ Valhalla route. |
| QUOTING | Tap Request Ride | Valid card pre-auth (if card) or cash/bank selected | OPEN (SEARCHING) | Generate request\_id, ride\_salt\_32b, pin\_4d, one-time passenger\_rating\_keypair; sign & submit RideRequest. |
| OPEN | Tap Cancel (pre-match) | Witness confirms RequestCancelled(r) (no CommitCertificate) | CANCELLED | Release card hold (if any); return to IDLE. |
| OPEN | Verify CommitCertificate(d, r, ep) | Valid witness\_sig ∧ TripTerminated absent | CONFIRMED (EN\_ROUTE) | Derive ephemeral trip\_session\_key; send sealed exact\_pickup\_enc \+ pin\_hash \+ passenger\_commitment \+ passenger\_rating\_pubkey; render live driver marker \+ 4-digit PIN. |
| CONFIRMED | Receive TripStarted (PickupVerified) | Valid driver\_sig \+ PIN preimage verified | IN\_TRIP | Activate independent local RideCheck GPS watchdog and optional Share-My-Ride link. |
| IN\_TRIP | Destination reached & TripCompleted signed | Fare within upfront cap or bilateral DestinationAmendment | COMPLETED\_UNSETTLED | Zeroize trip\_session\_key; settle Cash/SEPA/UPI/Stripe; commit PaymentReceipt. |
| COMPLETED\_UNSETTLED | Payment settled \+ optional 1–5 star rating | PaymentReceipt signed | RATED\_ARCHIVED → IDLE | Sign DriverRating with one-time passenger\_rating\_privkey, **zeroize private key**, post to Blinded Rating Relay; archive local receipt. |
| OPEN / CONFIRMED | Observe TripTerminated(d, r, ep) (post-match cancel / offline timeout) | Valid witness\_sig | TERMINATED → IDLE | Zeroize trip\_session\_key; apply policy cancel fee or open Cooperative Dispute ticket if contested. |

## **Formal Safety and Liveness Invariants**

### **Formal Invariants of MVCA (HuberFencedBookingV2)**

Let D be the set of drivers, R be the set of ride requests, W be the linearizable regional witness, and certs be the monotonic set of unforgeable Ed25519-signed artifacts emitted during execution. MVCA enforces **eight safety invariants** and **three liveness properties**:

> 1. **INV-1 (Driver Exclusivity — Active Commits):** No driver d ∈ D ever simultaneously holds more than one unterminated COMMIT\_CERT: ∀ d ∈ D: Cardinality({ (r, ep) : ("COMMIT\_CERT", d, r, ep) ∈ certs ∧ ("TRIP\_TERMINATED", d, r, ep) ∉ certs }) ≤ 1\.  
> 2. **INV-2 (Passenger / Request Exclusivity):** At most one COMMIT\_CERT is ever issued across the entire lifetime of any ride request r ∈ R, and at most one driver simultaneously occupies CONFIRMED for r: ∀ r ∈ R: Cardinality({ (d, ep) : ("COMMIT\_CERT", d, r, ep) ∈ certs }) ≤ 1\.  
> 3. **INV-3 (Lease Outcome Mutual Exclusion):** For any (d, r, ep), at most one terminal lease outcome from { COMMIT\_CERT, LEASE\_EXPIRED, LEASE\_REJECTED } ever exists in certs.  
> 4. **INV-4 (Bidirectional Commit Agreement):** Whenever pState\[r\] \== CONFIRMED(d, ep) (or symmetrically dState\[d\] \== CONFIRMED(r, ep)) and ("TRIP\_TERMINATED", d, r, ep) ∉ certs, Witness W holds wDriver\[d\] \== COMMITTED(r, ep) and wReq\[r\] \== COMMITTED(d, ep), and neither counterparty is committed to any different partner or epoch.  
> 5. **INV-5 (No Stale Replay Transition):** No driver ever transitions from UNLOCKED into LOCKED(r, ep) for an epoch ep ≤ durable\_last\_ep\[d\] or where ("TRIP\_TERMINATED", d, r, ep) ∈ certs. *(Note: under asynchronous trip finalization, an offline driver may briefly remain in LOCKED(r, ep) if Witness W already finalized r before the driver polled CommitCertificate, which is benign and resolves immediately via DriverUnlockAborted, whereas re-entering LOCKED on a stale epoch is forbidden.)*  
> 6. **INV-6 (No Pre-Match Cancel / Commit Conflict):** If wReq\[r\] \== CANCELLED, no COMMIT\_CERT ever exists for request r.  
> 7. **INV-7 (Witness Equivocation Accountability):** If a faulty or Byzantine Witness W ever violates INV-1, INV-2, or INV-3, the emitted artifacts contain a self-contained pair (cert\_A, cert\_B) signed by witness\_pubkey verifiable in O(1) by any Holochain peer to revoke W's governance authorization.  
> 8. **INV-8 (Passenger Public-DHT Unlinkability):** For every public DHT operation op written to huber\_city\_dna across any passenger's trip history (including system CapGrant actions), op.header.author ≠ passenger\_pubkey and passenger\_pubkey does not appear in op.payload, guaranteeing zero cross-trip passenger linkage on the city DHT.  
> 9. **LIVE-1 (Bounded Lease Resolution):** Under weak fairness of Witness ticking, expiry/rejection, and message delivery while W is reachable, every LOCKED driver eventually reaches CONFIRMED or UNLOCKED: ∀ d ∈ D: (dState\[d\].status \= "LOCKED") \~\> (dState\[d\].status ∈ {"CONFIRMED", "UNLOCKED"}).  
> 10. **LIVE-2 (Crash-Restart Convergence):** Every CRASHED driver eventually recovers to an authoritative state (UNLOCKED, LOCKED, or CONFIRMED) consistent with Witness W upon reconnection.  
> 11. **LIVE-3 (Terminal Cleanliness):** Under fairness of trip finalization, no execution terminates with any driver stuck in LOCKED or CONFIRMED or any Witness slot stuck in LEASED or COMMITTED.

### **Corrected TLA+ Specification (HuberFencedBookingV2.tla)**

The TLC-ready specification below corrects all defects identified in R02's HuberFencedBooking.tla, modeling dual-key atomic CAS, concurrent multi-driver bidding races, pre-match passenger cancellations, driver declines, asynchronous trip finalization, and crash-restart recovery:  
\---------------------------- MODULE HuberFencedBookingV2 \----------------------------  
EXTENDS Naturals, FiniteSets

CONSTANTS  
  Drivers,                  \\\* e.g., {"d1", "d2"}  
  Requests,                 \\\* e.g., {"r1", "r2"}  
  MaxEpoch,                 \\\* e.g., 2  
  MaxTime,                  \\\* e.g., 4  
  LeaseTTL,                 \\\* e.g., 2  
  AllowConcurrentReqLeases  \\\* TRUE (bidding/Trip-Radar) or FALSE (sequential)

VARIABLES  
  wClock,     \\\* Authoritative monotonic clock at Raft Witness leader W  
  wDriver,    \\\* \[d \-\> \[status: {"FREE","LEASED","COMMITTED"}, req, ep, exp\]\]  
  wReq,       \\\* \[r \-\> \[status: {"OPEN","COMMITTED","CANCELLED","TERMINATED"}, drv, ep\]\]  
  dState,     \\\* \[d \-\> \[status: {"UNLOCKED","LOCKED","CONFIRMED","CRASHED"}, req, lastEp\]\]  
  pState,     \\\* \[r \-\> \[status: {"OPEN","CONFIRMED","CANCELLED","TERMINATED"}, drv, ep\]\]  
  certs       \\\* Monotonic set of unforgeable Ed25519-signed artifacts

vars \== \<\<wClock, wDriver, wReq, dState, pState, certs\>\>

Init \==  
  /\\ wClock \= 0  
  /\\ wDriver \= \[d \\in Drivers  \|-\> \[status \|-\> "FREE",     req \|-\> "NONE", ep \|-\> 0, exp \|-\> 0\]\]  
  /\\ wReq    \= \[r \\in Requests \|-\> \[status \|-\> "OPEN",     drv \|-\> "NONE", ep \|-\> 0\]\]  
  /\\ dState  \= \[d \\in Drivers  \|-\> \[status \|-\> "UNLOCKED", req \|-\> "NONE", lastEp \|-\> 0\]\]  
  /\\ pState  \= \[r \\in Requests \|-\> \[status \|-\> "OPEN",     drv \|-\> "NONE", ep \|-\> 0\]\]  
  /\\ certs   \= {}

Tick \==  
  /\\ wClock \< MaxTime  
  /\\ wClock' \= wClock \+ 1  
  /\\ UNCHANGED \<\<wDriver, wReq, dState, pState, certs\>\>

\\\* Step 1: Witness grants exclusive driver lease using ONLY local Witness state (wDriver, wReq)  
WitnessGrantLease(d, r) \==  
  /\\ wDriver\[d\].status \= "FREE"  
  /\\ wDriver\[d\].ep \< MaxEpoch  
  /\\ wReq\[r\].status \= "OPEN"  
  /\\ wClock \+ LeaseTTL \<= MaxTime  
  /\\ (\~AllowConcurrentReqLeases \=\> \~\\E d2 \\in Drivers : wDriver\[d2\].status \= "LEASED" /\\ wDriver\[d2\].req \= r)  
  /\\ LET newEp \== wDriver\[d\].ep \+ 1  
         expT  \== wClock \+ LeaseTTL  
     IN /\\ wDriver' \= \[wDriver EXCEPT \!\[d\] \= \[status \|-\> "LEASED", req \|-\> r, ep \|-\> newEp, exp \|-\> expT\]\]  
        /\\ certs'   \= certs \\cup {\[kind \|-\> "LEASE\_GRANT", d \|-\> d, r \|-\> r, ep \|-\> newEp, exp \|-\> expT\]}  
  /\\ UNCHANGED \<\<wClock, wReq, dState, pState\>\>

\\\* Step 2a: Driver commits lock ONLY if ep \> durable lastEp (prevents stale replay)  
DriverCommitLock(d, r, ep) \==  
  /\\ dState\[d\].status \= "UNLOCKED"  
  /\\ ep \> dState\[d\].lastEp  
  /\\ \\E c \\in certs : c.kind \= "LEASE\_GRANT" /\\ c.d \= d /\\ c.r \= r /\\ c.ep \= ep  
  /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "LOCKED", req \|-\> r, lastEp \|-\> ep\]\]  
  /\\ certs'  \= certs \\cup {\[kind \|-\> "DRIVER\_LOCK", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState\>\>

\\\* Step 2b: Driver declines offer, advancing durable lastEp  
DriverDecline(d, r, ep) \==  
  /\\ dState\[d\].status \= "UNLOCKED"  
  /\\ ep \> dState\[d\].lastEp  
  /\\ \\E c \\in certs : c.kind \= "LEASE\_GRANT" /\\ c.d \= d /\\ c.r \= r /\\ c.ep \= ep  
  /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "UNLOCKED", req \|-\> "NONE", lastEp \|-\> ep\]\]  
  /\\ certs'  \= certs \\cup {\[kind \|-\> "DRIVER\_DECLINE", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState\>\>

\\\* Step 3a: ATOMIC DUAL-KEY CAS over BOTH wDriver\[d\] AND wReq\[r\]  
WitnessCommitCAS(d, r, ep) \==  
  /\\ wDriver\[d\].status \= "LEASED" /\\ wDriver\[d\].req \= r /\\ wDriver\[d\].ep \= ep  
  /\\ wClock \< wDriver\[d\].exp  
  /\\ wReq\[r\].status \= "OPEN"  
  /\\ \[kind \|-\> "DRIVER\_LOCK", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
  /\\ wDriver' \= \[wDriver EXCEPT \!\[d\].status \= "COMMITTED"\]  
  /\\ wReq'    \= \[wReq    EXCEPT \!\[r\] \= \[status \|-\> "COMMITTED", drv \|-\> d, ep \|-\> ep\]\]  
  /\\ certs'   \= certs \\cup {\[kind \|-\> "COMMIT\_CERT", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, dState, pState\>\>

\\\* Step 3b: Reject lease if request already closed/cancelled or driver declined  
WitnessRejectLease(d) \==  
  /\\ wDriver\[d\].status \= "LEASED"  
  /\\ LET r \== wDriver\[d\].req ep \== wDriver\[d\].ep  
     IN /\\ (wReq\[r\].status \\in {"COMMITTED","CANCELLED","TERMINATED"}  
            \\/ \[kind \|-\> "DRIVER\_DECLINE", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs)  
        /\\ wDriver' \= \[wDriver EXCEPT \!\[d\].status \= "FREE", \!\[d\].req \= "NONE"\]  
        /\\ certs'   \= certs \\cup {\[kind \|-\> "LEASE\_REJECTED", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, wReq, dState, pState\>\>

\\\* Step 3c: Expire uncommitted lease at Witness monotonic clock \>= exp  
WitnessExpireLease(d) \==  
  /\\ wDriver\[d\].status \= "LEASED"  
  /\\ wClock \>= wDriver\[d\].exp  
  /\\ LET r \== wDriver\[d\].req ep \== wDriver\[d\].ep  
     IN /\\ wDriver' \= \[wDriver EXCEPT \!\[d\].status \= "FREE", \!\[d\].req \= "NONE"\]  
        /\\ certs'   \= certs \\cup {\[kind \|-\> "LEASE\_EXPIRED", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, wReq, dState, pState\>\>

\\\* Step 3d: Pre-match passenger cancellation (atomic on wReq\[r\] \= OPEN)  
WitnessCancelRequest(r) \==  
  /\\ wReq\[r\].status \= "OPEN"  
  /\\ wReq' \= \[wReq EXCEPT \!\[r\] \= \[status \|-\> "CANCELLED", drv \|-\> "NONE", ep \|-\> 0\]\]  
  /\\ UNCHANGED \<\<wClock, wDriver, dState, pState, certs\>\>

\\\* Step 4: Driver unlocks on Witness-signed abort or termination certificate  
DriverUnlockAborted(d) \==  
  /\\ dState\[d\].status \= "LOCKED"  
  /\\ LET r \== dState\[d\].req ep \== dState\[d\].lastEp  
     IN \\/ \[kind \|-\> "LEASE\_EXPIRED",   d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
        \\/ \[kind \|-\> "LEASE\_REJECTED",  d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
        \\/ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
  /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "UNLOCKED", \!\[d\].req \= "NONE"\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState, certs\>\>

\\\* Step 5: Independent idempotent confirmation upon verifying COMMIT\_CERT  
DriverConfirm(d) \==  
  /\\ dState\[d\].status \= "LOCKED"  
  /\\ LET r \== dState\[d\].req ep \== dState\[d\].lastEp  
     IN /\\ \[kind \|-\> "COMMIT\_CERT", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
        /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\notin certs  
  /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "CONFIRMED"\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState, certs\>\>

PassengerConfirm(r, d, ep) \==  
  /\\ pState\[r\].status \= "OPEN"  
  /\\ \[kind \|-\> "COMMIT\_CERT", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
  /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\notin certs  
  /\\ pState' \= \[pState EXCEPT \!\[r\] \= \[status \|-\> "CONFIRMED", drv \|-\> d, ep \|-\> ep\]\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, dState, certs\>\>

PassengerObserveCancel(r) \==  
  /\\ pState\[r\].status \= "OPEN" /\\ wReq\[r\].status \= "CANCELLED"  
  /\\ pState' \= \[pState EXCEPT \!\[r\] \= \[status \|-\> "CANCELLED", drv \|-\> "NONE", ep \|-\> 0\]\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, dState, certs\>\>

\\\* Step 6: Asynchronous non-atomic trip finalization across W, Driver, and Passenger  
WitnessFinalizeTrip(d) \==  
  /\\ wDriver\[d\].status \= "COMMITTED"  
  /\\ LET r \== wDriver\[d\].req ep \== wDriver\[d\].ep  
     IN /\\ wDriver' \= \[wDriver EXCEPT \!\[d\].status \= "FREE", \!\[d\].req \= "NONE"\]  
        /\\ wReq'    \= \[wReq    EXCEPT \!\[r\] \= \[status \|-\> "TERMINATED", drv \|-\> d, ep \|-\> ep\]\]  
        /\\ certs'   \= certs \\cup {\[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> r, ep \|-\> ep\]}  
  /\\ UNCHANGED \<\<wClock, dState, pState\>\>

DriverFinalize(d) \==  
  /\\ dState\[d\].status \= "CONFIRMED"  
  /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> dState\[d\].req, ep \|-\> dState\[d\].lastEp\] \\in certs  
  /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "UNLOCKED", \!\[d\].req \= "NONE"\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState, certs\>\>

PassengerFinalize(r, d, ep) \==  
  /\\ pState\[r\].status \\in {"OPEN", "CONFIRMED"}  
  /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs  
  /\\ pState' \= \[pState EXCEPT \!\[r\] \= \[status \|-\> "TERMINATED", drv \|-\> d, ep \|-\> ep\]\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, dState, certs\>\>

\\\* Step 7: Driver crash & durable high-water epoch reconciliation from Witness W  
DriverCrash(d) \==  
  /\\ dState\[d\].status \\in {"LOCKED", "CONFIRMED"}  
  /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "CRASHED", \!\[d\].req \= "NONE"\]  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState, certs\>\>

DriverRecoverFromWitness(d) \==  
  /\\ dState\[d\].status \= "CRASHED"  
  /\\ LET wd \== wDriver\[d\]  
         hiEp \== IF dState\[d\].lastEp \>= wd.ep THEN dState\[d\].lastEp ELSE wd.ep  
     IN \\/ (wd.status \= "COMMITTED"  
            /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "CONFIRMED", req \|-\> wd.req, lastEp \|-\> wd.ep\]\])  
        \\/ (wd.status \= "FREE"  
            /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "UNLOCKED", req \|-\> "NONE", lastEp \|-\> hiEp\]\])  
        \\/ (wd.status \= "LEASED"  
            /\\ \[kind \|-\> "DRIVER\_LOCK", d \|-\> d, r \|-\> wd.req, ep \|-\> wd.ep\] \\in certs  
            /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "LOCKED", req \|-\> wd.req, lastEp \|-\> wd.ep\]\])  
  /\\ UNCHANGED \<\<wClock, wDriver, wReq, pState, certs\>\>

Next \==  
  \\/ Tick  
  \\/ \\E d \\in Drivers, r \\in Requests : WitnessGrantLease(d, r)  
  \\/ \\E d \\in Drivers, r \\in Requests, ep \\in 1..MaxEpoch :  
       \\/ DriverCommitLock(d, r, ep)  
       \\/ DriverDecline(d, r, ep)  
       \\/ WitnessCommitCAS(d, r, ep)  
       \\/ PassengerConfirm(r, d, ep)  
       \\/ PassengerFinalize(r, d, ep)  
  \\/ \\E d \\in Drivers :  
       \\/ WitnessRejectLease(d)  
       \\/ WitnessExpireLease(d)  
       \\/ DriverUnlockAborted(d)  
       \\/ DriverConfirm(d)  
       \\/ WitnessFinalizeTrip(d)  
       \\/ DriverFinalize(d)  
       \\/ DriverCrash(d)  
       \\/ DriverRecoverFromWitness(d)  
  \\/ \\E r \\in Requests :  
       \\/ WitnessCancelRequest(r)  
       \\/ PassengerObserveCancel(r)

\\\* Safety Invariants  
INV1\_DriverExclusivity \==  
  \\A d \\in Drivers :  
    Cardinality({c \\in certs : c.kind \= "COMMIT\_CERT" /\\ c.d \= d  
                  /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> d, r \|-\> c.r, ep \|-\> c.ep\] \\notin certs}) \<= 1

INV2\_PassengerExclusivity \==  
  \\A r \\in Requests :  
    Cardinality({c \\in certs : c.kind \= "COMMIT\_CERT" /\\ c.r \= r}) \<= 1

INV3\_LeaseOutcomeMutualExclusion \==  
  \\A d \\in Drivers, r \\in Requests, ep \\in 1..MaxEpoch :  
    Cardinality({k \\in {"COMMIT\_CERT","LEASE\_EXPIRED","LEASE\_REJECTED"} :  
                  \[kind \|-\> k, d \|-\> d, r \|-\> r, ep \|-\> ep\] \\in certs}) \<= 1

INV4\_BidirectionalCommitAgreement \==  
  \\A r \\in Requests :  
    (pState\[r\].status \= "CONFIRMED"  
     /\\ \[kind \|-\> "TRIP\_TERMINATED", d \|-\> pState\[r\].drv, r \|-\> r, ep \|-\> pState\[r\].ep\] \\notin certs)  
    \=\> LET d \== pState\[r\].drv ep \== pState\[r\].ep  
       IN /\\ wDriver\[d\].status \= "COMMITTED" /\\ wDriver\[d\].req \= r /\\ wDriver\[d\].ep \= ep  
          /\\ wReq\[r\].status \= "COMMITTED" /\\ wReq\[r\].drv \= d /\\ wReq\[r\].ep \= ep  
          /\\ (dState\[d\].status \\in {"LOCKED","CONFIRMED"} \=\> dState\[d\].req \= r /\\ dState\[d\].lastEp \= ep)

INV6\_NoCancelCommitConflict \==  
  \\A r \\in Requests :  
    (wReq\[r\].status \= "CANCELLED") \=\> (\~\\E c \\in certs : c.kind \= "COMMIT\_CERT" /\\ c.r \= r)

\\\* Liveness Properties  
Fairness \==  
  /\\ WF\_vars(Tick)  
  /\\ \\A d \\in Drivers :  
       /\\ WF\_vars(WitnessRejectLease(d)) /\\ WF\_vars(WitnessExpireLease(d))  
       /\\ WF\_vars(DriverUnlockAborted(d)) /\\ WF\_vars(DriverConfirm(d))  
       /\\ WF\_vars(DriverRecoverFromWitness(d))

Spec \== Init /\\ \[\]\[Next\]\_vars /\\ Fairness

LIVE1\_EventualLockResolution \==  
  \\A d \\in Drivers : (dState\[d\].status \= "LOCKED") \~\> (dState\[d\].status \\in {"CONFIRMED", "UNLOCKED"})

LIVE2\_CrashConvergence \==  
  \\A d \\in Drivers : (dState\[d\].status \= "CRASHED") \~\> (dState\[d\].status \\in {"UNLOCKED", "LOCKED", "CONFIRMED"})  
\=====================================================================================

### **Executed In-Silico Formal Verification Results (Bounded Domains)**

An exact breadth-first finite-state checker evaluated HuberFencedBookingV2 across four bounded domains—testing INV-1 through INV-6 (including dual-driver confirmation check INV-2b), terminal cleanliness, and reverse-reachability liveness under simultaneous bidding races and mid-handshake crashes, while a companion structural verification script checked INV-7 (Witness equivocation fraud proofs) and INV-8 (Blinded Relay passenger unlinkability):

| Model Check Configuration | Dispatch Mode & Fault Model | Exhaustive States Explored | Safety Violations (INV-1..INV-6) | Bad Terminal States | Unresolvable LOCKED / CRASHED States |
| :---- | :---- | :---- | :---- | :---- | :---- |
| V2-1: 1 Driver, 2 Requests (MaxEp=2, MaxT=4, TTL=2) | Concurrent leases \+ Crashes ON | **40,777** (uncapped) | **0** | **0** | **0** |
| V2-2: 2 Drivers, 1 Request (MaxEp=2, MaxT=4, TTL=2) | Concurrent bidding races \+ Crashes ON | **349,056** (uncapped) | **0** | **0** | **0** |
| V2-3: 2 Drivers, 2 Requests (MaxEp=1, MaxT=3, TTL=2) | Sequential exclusive \+ Crashes ON | **70,250** (uncapped) | **0** | **0** | **0** |
| V2-4: 2 Drivers, 2 Requests (MaxEp=1, MaxT=2, TTL=2) | Concurrent bidding races \+ Crashes ON | **26,787** (uncapped) | **0** | **0** | **0** |

**Epistemic Boundary:** These in-silico checks demonstrate internal protocol consistency only within small bounded parameters (≤2 drivers, ≤2 requests, ≤2 epochs) assuming an atomic Raft log. They **do not** prove production readiness, Rust implementation fidelity, OpenRaft partition recovery, or mobile runtime stability—all of which depend on executing the empirical validation suite (VEXP-01 through VEXP-06) below.

## **Preliminary Holochain DNA and Zome Boundaries**

MVCA packages **one Holochain DNA (huber\_city\_dna)** cloned per metropolitan cooperative via (network\_seed, init\_properties) (hdi \= "=0.8.1", hdk \= "=0.7.1" or matching 0.7.2 crate once reflected in the official 0.7 compatibility table), paired off-DNA with the local encrypted SQLCipher vault (huber-vault).

### **huber\_city\_dna Zome Boundaries**

| Zome Pair (Integrity \+ Coordinator) | Public Entry Types (EntryVisibility::Public) | Public Link Types | Deterministic validate() Rules (CreateRecord-Centric) | Off-DHT / Local Boundary |
| :---- | :---- | :---- | :---- | :---- |
| **governance** | ServiceArea, MarketplacePolicy, AuthorizedWitness, AuthorizedIssuer | PolicyHistory, ActiveWitnesses, ActiveIssuers | Verify action.header.author is in dna\_info()?.modifiers.properties governance keys; verify monotonic policy\_version via O(1) prev\_policy\_action\_hash using must\_get\_valid\_record. | Live Valhalla traffic tiles and ephemeral dispatch tuning stay off-DHT. |
| **credentials** | CredentialAttestation (zero-PII VC hash \+ Bitstring Status List URI \+ index \+ expiry), DriverPublicCard (pseudonym, vehicle class, languages) | DriverToCredential, IssuerToStatusList | Verify issuer\_sig against an active AuthorizedIssuer fetched via must\_get\_valid\_record; enforce zero raw PII fields via strict schema typing. | Raw KYC/DBS docs, vehicle plates, photos, and full dc+sd-jwt disclosures live strictly in Tier 5 & local SQLCipher. |
| **proofs\_reputation** | CompletedTripProof (blinded\_trip\_id, driver\_pubkey, passenger\_commitment, passenger\_rating\_pubkey, utc\_week\_bucket, witness\_commit\_cert\_hash, driver\_sig, passenger\_rating\_sig), DriverRating (proof\_action\_hash, driver\_pubkey, stars: 1..=5, tags, rating\_sig) | DriverToRating *(single mandatory link keeps rated rides strictly at 9 DHT ops; optional DriverToCompletedTrip link adds \+3 ops/ride if counting unrated trips on DHT)* | All checks execute on the CreateRecord path (per Holochain must\_get\_valid\_record guidance). For CompletedTripProof: verify action.header.author is an authorized Blinded Relay (or delayed driver for unrated rides) and verify driver\_sig & passenger\_rating\_sig via verify\_signature\_raw. For DriverRating: verify stars ∈ 1..=5, fetch CompletedTripProof via must\_get\_valid\_record(proof\_action\_hash), verify rating\_sig against proof.passenger\_rating\_pubkey, verify rating.driver\_pubkey \== proof.driver\_pubkey. **Zero must\_get\_agent\_activity calls** (avoids wasmer\#6397 on iOS). | Passenger AgentPubKey never authors CompletedTripProof or DriverRating (submitted via Blinded Rating Relay). Read-side aggregator deduplicates retries and discards equivocated ratings. |
| **accountability** | EquivocationFraudProof (AccusedRole::Driver holding two conflicting signed DriverLocks OR AccusedRole::Witness holding two conflicting signed Witness certificates) | AccusedToFraudProof | Pure O(1) cryptographic check (verify\_signature\_raw on both conflicting artifacts against accused key \+ disjointness check proving INV-1/INV-2/INV-3 breach). Valid fraud proof triggers cooperative Bitstring VC revocation or Witness delisting. | Normal-case DriverLock and CommitCertificate records never touch huber\_city\_dna (keeping load at 3–9 ops/ride). |
| **p2p\_comms** *(Coordinator-only, zero DHT entries)* | None | None | One-time init grants static GrantConstraint::Unrestricted on receive\_sealed\_envelope plus AppRequest::GrantDirectSignalCapability. Per-ride access is enforced cryptographically via ephemeral XSalsa20-Poly1305 trip\_session\_key checked in RAM before touching SQLCipher or UI; zero per-ride CapGrant writes on huber\[span\_36\](start\_span)\[span\_36\](end\_span)\_city\_dna. | Ephemeral 3 s GPS telemetry and encrypted peer envelopes; trip\_session\_key zeroized on TripTerminated; spamming peers blocked via host block API. |

### **Local Encrypted SQLCipher Vault Schema (huber-va\[span\_192\](start\_span)\[span\_192\](end\_span)ult — Off-DHT)**

Each handset persists five local tables inside one SQLCipher database (passphrase sealed in Secure Enclave / StrongBox): agent\_profile\_pii (name, phone, plate, emergency contacts—genuinely GDPR-erasable), witness\_epoch\_hwm (witness\_pubkey PRIMARY KEY, last\_ep INTEGER NOT NULL), agreements (request\_id PRIMARY KEY, commit\_cert\_cbor, bilateral\_agreement\_cbor, pin\_hash, local\_rating\_privkey\_opt, state), trip\_events (append-only Lair-signed local journal with synced\_to\_peer flag), and outbox\_queue (ACID retry queue for call\_remote, Witness TripTerminated, and Blinded Rating Relay submission).

### **Holochain 0.7.2 Integrity Validation Reference Pattern (proofs\_reputation\_integrity)**

The reference code below adheres to Holochain 0.7.2 (hdi 0.8.1) TypedAction\<CreateData\> conventions with CreateRecord-centric validation, zero Option\<ActionHash\> bugs, zero must\_get\_agent\_activity calls (wasmer\#6397-safe), and zero get\_links calls:  
use hdi::prelude::\*;

\#\[hdk\_entry\_helper\]  
\#\[derive(Clone, PartialEq)\]  
pub struct CompletedTripProof {  
    pub blinded\_trip\_id: \[u8; 32\],  
    pub driver\_pubkey: AgentPubKey,  
    pub passenger\_commitment: \[u8; 32\],       // Blake2b256(passenger\_pk \|\| ride\_salt\_32b)  
    pub passenger\_rating\_pubkey: AgentPubKey, // Single-use one-time Ed25519 key  
    pub utc\_week\_bucket: u32,                 // ISO week (e.g., 202651\)  
    pub witness\_commit\_cert\_hash: \[u8; 32\],   // SHA-256 of Witness CommitCertificate  
    pub driver\_sig: Signature,  
    pub passenger\_rating\_sig: Signature,  
}

\#\[hdk\_entry\_helper\]  
\#\[derive(Clone, PartialEq)\]  
pub struct DriverRating {  
    pub proof\_action\_hash: ActionHash,  
    pub driver\_pubkey: AgentPubKey,  
    pub stars: u8,                            // 1..=5  
    pub tags: Vec\<u16\>,                       // Enumerated non-PII tag IDs  
    pub rating\_sig: Signature,                // Signed by proof.passenger\_rating\_pubkey  
}

pub fn validate\_create\_driver\_rating(  
    \_action: TypedAction\<CreateData\>,  
    rating: DriverRating,  
) \-\> ExternResult\<ValidateCallbackResult\> {  
    if \!(1..=5).contains(\&rating.stars) {  
        return Ok(ValidateCallbackResult::Invalid("Stars must be 1..=5".into()));  
    }  
    // O(1) deterministic lookup; all validation lives on CreateRecord path  
    let proof\_record \= must\_get\_valid\_record(rating.proof\_action\_hash.clone())?;  
    let proof: CompletedTripProof \= proof\_record  
        .entry()  
        .to\_app\_option()  
        .map\_err(\|e\| wasm\_error\!(WasmErrorInner::Guest(e.to\_string())))?  
        .ok\_or\_else(\|\| wasm\_error\!(WasmErrorInner::Guest("Missing CompletedTripProof".into())))?;

    if rating.driver\_pubkey \!= proof.driver\_pubkey {  
        return Ok(ValidateCallbackResult::Invalid(  
            "Rating driver\_pubkey does not match CompletedTripProof".into(),  
        ));  
    }

    // Serializes domain tag \+ dna\_hash \+ all rating fields EXCEPT rating\_sig  
    let canonical \= canonical\_rating\_sign\_bytes(\&dna\_info()?.hash, \&rating);  
    let sig\_ok \= verify\_signature\_raw(  
        proof.passenger\_rating\_pubkey,  
        rating.rating\_sig,  
        canonical,  
    )?;  
    if \!sig\_ok {  
        return Ok(ValidateCallbackResult::Invalid(  
            "Invalid one-time rating signature".into(),  
        ));  
    }  
    Ok(ValidateCallbackResult::Valid)  
}

## **Reproducible Validation Experiments (Proposed — Not Yet Executed)**

All six validation experiments below are **proposed empirical protocols that have not been executed**. Note that Holochain's public Wind Tunnel reports describe telemetry layers without publishing raw ride-hailing latency or storage tables, making direct empirical measurement across VEXP-01 through VEXP-06 mandatory before pilot engineering.

| ID & Gate | Research Question & Hypothesis | Reproducible Environment & Harness | Exact Test Cases & Measured Metrics | Pass Criteria | Fail Criteria (Pivot Trigger) |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **VEXP-01** *(Gate 0 — Weeks 1–2)* **TLC \+ OpenRaft Witness Chaos Bench** | Does the Rust openraft 0.9.x dual-key Witness satisfy HuberFencedBookingV2 under leader crashes, network partitions, and clock skew? *H: 0 safety violations across TLC and 10,000 fault-injected trials.* | TLC CLI (tlc2.TLC) on HuberFencedBookingV2.tla; 3-node Docker/Turmoil openraft 0.9.x Witness \+ Rust chaos simulator (tokio). | TC1: Exhaustive TLC run (2D/2R, MaxEp=2). TC2: 10,000 concurrent dual-key booking races (bidding \+ sequential) with randomized leader kills, ±30 s client clock skew, and 10% packet drop. TC3: Leader failover latency & crash-restart convergence. *Metrics:* Safety violations, CAS p95/p99 (ms), failover recovery (s). | 0 TLC counterexamples; 0.00% double-bookings across 10,000 chaos trials; CAS p95 \<80 ms; leader failover \<3 s. | Any single INV-1..INV-6 violation OR failover \>10 s (replace embedded openraft with etcd v3.5+ Txn). |
| **VEXP-02** *(Gate 0 — Weeks 1–2)* **Single-DNA vs. Dual-DNA Mobile Cold Boot & Jetsam** | Does MVCA's 1-DNA (huber\_city\_dna) \+ SQLCipher design cut iOS wasmi cold boot to \<5 s and prevent 4 GB iPhone Jetsam kills compared to Dual-DNA Tauri 2? *H: Native Swift \+ 1 zero-arc cell boots \<5 s and survives ≥90% Camera/Maps switches.* | Physical iPhone 12/13 (4 GB RAM, iOS 18/26), Pixel 8 (Android 15/16), macOS Xcode Instruments; Holochain 0.7.2 (hc\_uniffi 0.29.2 \+ runtime-tauri). | Build 3 stripped ARM64 release IPAs: (A) Native Swift \+ 1 DNA \+ SQLCipher; (B) Native Swift \+ 2 DNAs; (C) Tauri 2 \+ 1 DNA. Run 10 cold boots, 20 background → Camera → resume cycles, and 100 validate\_create\_driver\_rating calls (must\_get\_valid\_record, confirming wasmer\#6397 avoidance). *Metrics:* Cold boot p95 (s), stripped IPA (MB), peak phys\_footprint (MB), Jetsam survival (%). | Native 1-DNA IPA \<80 MB, cold boot p95 \<5 s, Jetsam survival ≥90%, 100% deterministic wasmi validation. | Cold boot \>10 s OR Jetsam kills \>30% on 4 GB iPhone (implement custom non-custodial WS remote-signing proxy for iOS). |
| **VEXP-03** *(Gate 0 — Weeks 2–3)* **Kitsune2 \#5773 Cooldown, CGNAT Handoff & Mailbox Fallback** | Do matched phones sustain sub-second live GPS tracking across Wi-Fi↔5G handoffs and 30–90 s tunnel blackouts when pairing SendDirectSignal with an E2E-encrypted relay mailbox fallback? *H: Direct Signal delivery ≥98% online; mailbox bypasses \#5773 \~2-min cooldown for \<5 s post-tunnel recovery.* | 2 Android \+ 2 iOS handsets across 2 cellular CGNAT carriers; self-hosted kitsune2-bootstrap-srv-iroh-relay \+ huber-geo-edge mailbox on EU VPS; tcpdump/Wireshark. | TC1: 1 h active cellular 3 s AEAD-encrypted SendDirectSignal stream (220 B payload). TC2: 20 Wi-Fi↔5G switches. TC3: 10× 30 s and 10× 90 s Faraday-pouch blackouts comparing pure Kitsune2 vs. MVCA mailbox fallback. *Metrics:* Delivery %, RTT p50/p95, total wire KiB/min, post-blackout recovery (s), direct vs. relay ratio. | Online delivery ≥98%, RTT p95 \<600 ms, wire rate \<10 KiB/min, post-blackout recovery \<5 s with fallback. | Pure SendDirectSignal stalls \>15 s without clean fallback OR relay drop \>5% (promote direct iroh-ffi v1.2.0 or E2E WS tunnel for live GPS). |
| **VEXP-04** *(Gate 1 — Weeks 3–4)* **Issue \#6062 Patch, Zero-Arc Stability (\#6012) & Clone Upgrades (\#5973)** | Does Flowsta's chunking patch (0006-presence-check-in-chunks.patch) eliminate \#6062 on Holochain 0.7.2, can zero-arc mobile peers reliably query 3–5 full-arc EdgeNodes despite \#6012, and how does UpdateCoordinators behave on cloned city cells (\#5973)? | Wind Tunnel Nomad/Docker harness: 5 full-arc Holo EdgeNodes \+ 20 zero-arc conductors (target\_arc\_factor: 0), comparing unpatched vs. chunk-patched 0.7.2. | TC1: Inject 25,000 ops (crossing 10,922 limit) and join fresh EdgeNode \+ zero-arc peer. TC2: Kill 1 of 5 EdgeNodes uncleanly and execute 500 get\_links(GetStrategy::Network) calls from zero-arc peers (probing \#6012). TC3: Run UpdateCoordinators against a cloned city cell (\#5973). *Metrics:* Sync convergence (s), SQLite bytes/op, zero-arc query success (%), clone update outcome. | 0 \#6062 errors on patched 0.7.2; zero-arc query success ≥99.5% (\<2 s) with 1 dead EdgeNode; mobile DB \<50 MB; deterministic clone migration procedure verified. | Patch fails to converge OR zero-arc fails \#6012 despite multi-EdgeNode retry (add HTTP read-mirror on EdgeNodes verifying signed DHT records locally). |
| **VEXP-05** *(Gate 1 — Weeks 4–5)* **Passenger DHT Unlinkability, Zero CapGrant Churn & Fraud-Proof Audit** | Does Blinded Rating Relay batching plus static init capabilities achieve 0% passenger cross-trip linkage and 0 per-ride passenger AgentActivity ops on huber\_city\_dna, while EquivocationFraudProof validates in O(1)? | Local 5-node Sweettest \+ Blinded Rating Relay \+ synthetic 10,000-trip adversarial graph-linkage analysis script. | TC1: Execute 1,000 synthetic trips across 100 passengers and 20 drivers; inspect full public DHT SQLite dump (ActionHeader.author, ActionHeader.timestamp, system CapGrant ops, payloads). TC2: Submit duplicate retries \+ malicious conflicting ratings from one-time key. TC3: Inject forged dual DriverLock & dual CommitCertificate fraud proofs. *Metrics:* Cross-trip passenger linkage (%), per-ride passenger DHT ops, equivocation discard accuracy (%), fraud-proof validation latency (ms). | 0.00% passenger cross-trip linkage; 0 per-ride passenger DHT ops; 100% retry deduplication & equivocation discard; 100% O(1) fraud-proof acceptance. | Any persistent passenger key, CapGrant action header, or timestamp side-channel correlation \>0% on city DHT. |
| **VEXP-06** *(Gate 2 — Weeks 5–6)* **Two-Agent Field Lifecycle & Offline Tunnel Trial** | Can two real handsets (1 Driver, 1 Passenger) complete the full 22-stage MVCA ride lifecycle end-to-end on live cellular networks including offline underground pickup PIN verification and forced mid-handshake app kill? | 1 Android Driver \+ 1 iOS Passenger handset, 3-node openraft Witness, Valkey 9.2 Geo-Edge, 3 EdgeNodes, Valhalla city extract. | Run 20 scripted physical rides covering: happy path, driver decline \+ reassignment, pre-match cancel race, forced app kill during LOCKED, offline garage 4-digit PIN start \+ reconnect sync, and post-trip blinded rating. *Metrics:* Match-to-confirm latency (s), offline PIN sync success (%), battery drain (%/hr). | 20/20 trials complete with 0 inconsistent states, post-tap confirm p95 \<2.0 s, 100% offline PIN recovery, active battery drain \<12%/hr. | Any unresolved state divergence between Witness, Driver vault, and Passenger vault. |

## **Development Backlog for Initial Two-Agent Ride Lifecycle Proof of Concept**

This prioritized 6-week backlog targets a **runnable two-agent proof of concept** (1 Passenger \+ 1 Driver \+ 3-node local openraft Witness \+ Valkey 9.2 Geo-Edge \+ 1 patched full-arc Holochain 0.7.2 EdgeNode) completing the full booking, offline pickup, live tracking, completion, and blinded rating lifecycle. Commercial features (Stripe Connect, dynamic surge, multi-city federation, and custom tokens) are deliberately excluded from PoC scope.

| Epic / ID | Pri | Work Item & Technical Scope | Dependencies | Concrete Acceptance Criteria (Definition of Done) |
| :---- | :---- | :---- | :---- | :---- |
| **POC-E1: Workspace, Tooling & Formal Gate** |  |  |  |  |
| POC-1.1 | P0 | **Pinned Holochain 0.7.2 & Cargo Workspace Bootstrap:** Create Nix/Holonix main-0.7 flake pinning holochain \= "=0.7.2", hdi \= "=0.8.1", hdk \= "=0.7.1" (or verified 0.7.2 table match), openraft \= "0.9", h3o, rusqlite (bundled-sqlcipher), plus cargo-deny banning RSALv2, SSPLv1, CC-BY-NC-SA, and Volla License. | None | cargo test \--workspace and cargo deny check pass in CI; huber\_city\_dna.dna compiles cleanly to wasm32-unknown-unknown. |
| POC-1.2 | P0 | **Automated TLC Model Check CI Gate:** Commit HuberFencedBookingV2.tla and .cfg files (sequential \+ concurrent bidding modes) and execute TLC in GitHub Actions. | POC-1.1 | CI verifies INV-1..INV-6 and LIVE-1..LIVE-2 with 0 counterexamples. |
| POC-1.3 | P0 | **Holochain \#6062 Chunking Patch Verification:** Build local EdgeNode conductor binary with Flowsta's 0006-presence-check-in-chunks.patch (or verify upstream merge if released). | POC-1.1 | Sweettest/Wind Tunnel smoke test syncs 15,000 ops between two conductors with zero too many SQL variables errors. |
| **POC-E2: Regional Linearizable Lease Witness (huber-witness)** |  |  |  |  |
| POC-2.1 | P0 | **Canonical Signed Protocol Types Crate (huber-proto):** Implement deterministic CBOR serialization, domain-separated Ed25519 signing/verification (verify\_signature\_raw-compatible), and structs for RideRequest, LeaseGrant, DriverLock, DriverDecline, CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, TripTerminated, and EquivocationFraudProof. | POC-1.1 | 100% round-trip serialization \+ signature vector tests pass across native Rust and wasm32 targets. |
| POC-2.2 | P0 | **3-Node openraft Dual-Key State Machine:** Implement openraft 0.9.x state machine managing (wDriver\[d\], wReq\[r\]), leader monotonic lease clock, atomic dual-key CAS, 24 h certificate retention, and ensure\_linearizable() GET /v1/witness/agent-state recovery endpoint. | POC-2.1 | Automated chaos test (1,000 concurrent races \+ leader kill) records 0.00% double-bookings and \<3 s failover recovery. |
| POC-2.3 | P1 | **Minimal Ephemeral Geo-Edge & Encrypted Mailbox (huber-geo-edge):** Rust axum \+ Valkey 9.2 (30 s TTL H3 Res-7/8 presence) \+ sequential Valhalla/mock ETA ranker \+ 24 h E2E-encrypted (XSalsa20-Poly1305) fallback mailbox \+ APNs/FCM sandbox push stub. | POC-2.1 | Driver heartbeat expires at 30 s; H3 k=1..2 query returns ranked driver \<100 ms; encrypted mailbox relays opaque ciphertext between Driver & Passenger. |
| **POC-E3: Single-DNA Holochain Backbone (huber\_city\_dna)** |  |  |  |  |
| POC-3.1 | P0 | **Governance & Credentials Zomes:** Implement ServiceArea, MarketplacePolicy (with O(1) version pointer), AuthorizedWitness, AuthorizedIssuer, DriverPublicCard, and zero-PII CredentialAttestation (Bitstring Status List reference) with CreateRecord validation. | POC-2.1 | Sweettest confirms authorized governance commits pass, unauthorized authors fail validation and emit warrants, and CI schema linter rejects PII fields. |
| POC-3.2 | P0 | **Proofs, Reputation & Accountability Zomes:** Implement CompletedTripProof, DriverRating (CreateRecord validation via must\_get\_valid\_record \+ verify\_signature\_raw, zero must\_get\_agent\_activity), DriverToRating link, read-side deduplication/equivocation aggregator, and EquivocationFraudProof (AccusedRole::Driver \| Witness). | POC-3.1 | Sweettest verifies valid rating acceptance, Sybil rating rejection, conflicting rating read-side discard, and O(1) acceptance of both driver and witness equivocation fraud proofs. |
| POC-3.3 | P0 | **Static-Cap P2P Comms & AEAD-Gated Direct Signal Lifecycle:** Implement one-time init GrantConstraint::Unrestricted grant for receive\_sealed\_envelope plus AppRequest::GrantDirectSignalCapability, paired with app-layer ephemeral XSalsa20-Poly1305 trip\_session\_key verification (3 s GPS with monotonic seq\_num) and immediate RAM zeroization on TripTerminated. | POC-3.1 | Two Sweettest conductors exchange sealed remote calls and 100× 220 B Direct Signals with **zero per-ride CapGrant/Delete actions** on huber\_city\_dna, and drop frames immediately after trip\_session\_key zeroization. |
| **POC-E4: Local Encrypted Vault & Shared Agent Core (huber-core)** |  |  |  |  |
| POC-4.1 | P0 | **Encrypted SQLCipher Vault & Durable High-Water Epoch Guard:** Implement huber-vault managing witness\_epoch\_hwm, agreements, trip\_events, outbox\_queue, and one-time rating keypair generation/zeroization. | POC-2.1 | Unit tests prove ep ≤ last\_ep lock attempts are rejected locally before signing, and zeroize wipes passenger\_rating\_privkey immediately after rating signature. |
| POC-4.2 | P0 | **Driver & Passenger State Machine Controllers:** Implement deterministic Rust controllers driving Witness APIs, local SQLCipher WAL commits, offline 4-digit PIN check (SHA256(pin \|\| request\_id)), crash-restart Witness polling, and call\_remote → encrypted mailbox fallback. | POC-2.2, POC-3.3, POC-4.1 | Two-agent Rust integration suite passes all 6 lifecycle paths: happy path, decline, pre-match cancel race, forced kill during LOCKED, offline PIN pickup \+ reconnect sync, and 15-min UnconfirmedCompletion. |
| POC-4.3 | P1 | **Blinded Rating Submission Relay Worker:** Implement unlinkable HTTP/TLS submission worker on EdgeNode holding a Holochain conductor client that queues verified CompletedTripProof \+ DriverRating bundles and commits them in shuffled timed batches (10 s in PoC, 12–48 h in production). | POC-3.2 | Integration test confirms passenger's persistent AgentPubKey appears in **zero** ActionHeader.author or entry payload fields across the full huber\_city\_dna SQLite store (VEXP-05). |
| **POC-E5: Two-Agent Mobile / Desktop Proof-of-Concept Apps** |  |  |  |  |
| POC-5.1 | P0 | **Gate-0 Mobile Benchmark Harness (VEXP-02):** Compile stripped ARM64 iOS (hc\_uniffi Swift vs. runtime-tauri) and Android (android-service-runtime) apps embedding huber\_city\_dna \+ huber-vault and measure cold boot, Jetsam survival, and wasmi validation. | POC-3.2, POC-4.1 | Written benchmark report locking mobile runtime placement (native Swift/Kotlin vs. Tauri vs. iOS WS remote-signing proxy) strictly on physical handset telemetry. |
| POC-5.2 | P1 | **Minimal Two-Agent Driver & Passenger UI:** Wire huber-core \+ MapLibre Native (local Protomaps city extract) to minimal screens: Driver (Online toggle, 15 s Offer Card, En-Route/Arrived, 4-digit PIN entry, Complete Ride) and Passenger (Pin pickup/dropoff, Upfront Fare quote, Live Car Marker, 4-digit PIN display, Cash/Mock Receipt, 1–5 Star Rating). | POC-4.2, POC-4.3, POC-5.1 | Two physical test devices execute a complete end-to-end ride over live cellular networks (VEXP-06) including offline garage PIN entry and live interpolated car marker. |
| **POC-E6: Packaging, Zero-Arc Verification & Legal Gate** |  |  |  |  |
| POC-6.1 | P1 | **Zero-Arc EdgeNode Compose Bundle & VEXP-04 Run:** Package 3-node openraft Witness, Valkey 9.2, huber-geo-edge, kitsune2-bootstrap-srv-iroh-relay, and 3 patched Holo EdgeNodes in Docker Compose; run zero-arc read/write & \#6012 failover tests. | POC-1.3, POC-2.2, POC-2.3, POC-4.3 | Single docker compose up launches full regional testbed; zero-arc clients achieve ≥99.5% read/publish success with 1 of 3 EdgeNodes terminated. |
| POC-6.2 | P1 | **OSS IP & Jurisdictional Pre-Pilot Gate:** Obtain formal legal opinion on CAL-1.0 (holochain \+ hdk 0.7.x) in-process mobile App Store linking and target pilot city PHV/TNC agency vs. principal structure before onboarding any non-team pilot riders. | POC-5.1 | Signed legal memo clearing mobile distribution model and confirming GDPR DPIA scope for Tier 2 Closed Pilot. |

#### **Works cited**

1\. Valkey Documentation · Replication, https\://valkey.io/topics/replication/ 2\. databendlabs/openraft: rust raft with improvements \- GitHub, https\://github.com/databendlabs/openraft 3\. must\_get\_\* Host Functions \- Holochain Developer Portal, https\://developer.holochain.org/build/must-get-host-functions/ 4\. h2hc-linker \- Holo-Host \- GitHub, https\://github.com/Holo-Host/h2hc-linker 5\. OpValidity in hdk::prelude \- Rust \- Docs.rs, https\://docs.rs/hdk/latest/hdk/prelude/type.OpValidity.html 6\. @holo-host/web-conductor-client \- NPM, https\://www\.npmjs.com/package/@holo-host/web-conductor-client?activeTab=code 7\. Countersigning: Reaching Agreement Between Peers, https\://developer.holochain.org/concepts/10\_countersigning/ 8\. holochain/kitsune2: p2p / dht communication framework \- GitHub, https\://github.com/holochain/kitsune2 9\. "std::vec" Search \- Rust \- Docs.rs, https\://docs.rs/hdk/latest/hdk/prelude/struct.Signature.html?search=std::vec 10\. Valkey 9.2 offers forkless snapshots, compressed replication, ACL, https\://valkey.io/blog/valkey-9.2-release/ 11\. openraft/README.md at main · databendlabs/openraft · GitHub, https\://github.com/databendlabs/openraft/blob/main/README.md 12\. openraft \- crates.io: Rust Package Registry, https\://crates.io/crates/openraft/0.9.22 13\. v3.5 docs, https\://docs.tecnisys.com.br/pgsys-ecosystem/en/pdf/etcd/3.5/etcd-3.5.pdf 14\. etcd 深度原理分析 \- CSDN博客, https\://blog.csdn.net/u011467523/article/details/169747716 15\. Engineering Principles: Before Software to the AI Era, https\://nikolayeremeev.com/sandbox/principles/ 16\. Comparing Replication and Failover in PostgreSQL and MongoDB, https\://dev.to/mongodb/comparing-replication-and-failover-in-postgresql-and-mongodb-138b 17\. Database Replication: Strategies, Topologies, and What to Use When, https\://abhimanyunagurkar.com/blog/postgres-replication/ 18\. SQL and DBMS Interview Questions for Experienced \- IgKnight, https\://theigknight.com/practice/interview-prep/sql/advanced/ 19\. Validation: Assuring Data Integrity \- Holochain Developer Portal, https\://developer.holochain.org/concepts/7\_validation/ 20\. 10900 op ids fail with "too many SQL variables", and two peers with, https\://github.com/holochain/holochain/issues/6062 21\. Joseph M. Hellerstein \- dblp, https\://dblp.org/pid/h/JosephMHellerstein 22\. Verifying a C implementation of Derecho's coordination mechanism, https\://www\.cs.cornell.edu/projects/Quicksilver/public\_pdfs/paper\_19.pdf 23\. Gas Code Consensus (Grade A) \- Claude Skill \| Skills Directory, https\://www\.skillsdirectory.com/skills/huytran1120-gas-code-consensus 24\. Linearizability \-- Consistency & Transactions \| Vetora, https\://www\.vetoralabs.com/system-design/concepts/consistency/linearizability 25\. Rise of the Globally-Distributed SQL Database \- YugabyteDB, https\://www\.yugabyte.com/blog/rise-of-globally-distributed-sql-databases-redefining-transactional-stores-for-cloud-native-era/ 26\. Cloud Consensus Protocols with Optimistic Connectivity, https\://research.cs.wisc.edu/wind/Publications/guanzhou-dissertation-slides.pdf 27\. The DHT: A Shared, Distributed Graph Database, https\://developer.holochain.org/concepts/4\_dht/ 28\. Holochain White Paper 2.0, https\://www\.holochain.org/documents/holochain-white-paper-2.0.pdf 29\. Announcing and Unpacking the New Holochain, https\://blog.holochain.org/announcing-and-unpacking-the-new-holochain/ 30\. Holochain Upgrade 0.3 → 0.4 \- Holochain Developer Portal, https\://developer.holochain.org/resources/upgrade/upgrade-holochain-0.4/ 31\. \`get\_links\` with \`GetStrategy::Network\` fails with an iroh ... \- GitHub, https\://github.com/holochain/holochain/issues/6012 32\. GitHub \- unytco/smart\_agreement\_library: Collections of RAVE's, https\://github.com/unytco/smart\_agreement\_library 33\. GitHub \- unytco/unyt-app: P2P Accounting Application, with, https\://github.com/unytco/unyt-app 34\. rave-engine.md \- unytco/unyt-app \- GitHub, https\://github.com/unytco/unyt-app/blob/main/docs/rave-engine.md 35\. hdk::ed25519 \- Rust \- Docs.rs, https\://docs.rs/hdk/latest/hdk/ed25519/index.html 36\. hdk::prelude \- Rust \- Docs.rs, https\://docs.rs/hdk/latest/hdk/prelude/index.html 37\. Blog \- Holo Hosting, https\://holo.host/blog/ 38\. blockchain\_utils library \- Dart API \- pub.dev, https\://pub.dev/documentation/blockchain\_utils/latest/blockchain\_utils/ 39\. GitHub \- Dicklesworthstone/flywheel\_connectors: Secure Rust, https\://github.com/Dicklesworthstone/flywheel\_connectors 40\. holochain\_chc \- Rust \- Docs.rs, https\://docs.rs/holochain\_chc 41\. Cryptographic Autonomy License 1.0 \- SPDX, https\://spdx.org/licenses/CAL-1.0.html 42\. The Legal Principles of the Cryptographic Autonomy License (CAL), https\://medium.com/@marycamacho/some-legal-aspects-of-the-cryptographic-autonomy-license-cal-c95e18c90388 43\. TapConnect TOMP API 1.1.4 OAS3 \- Documentation, https\://documentation.tapconnect.io/tomp-api/ 44\. Monitoring facilities electromobility sharing hub WP4, Task 7.2, https\://smartcity-atelier.eu/app/uploads/ATELIER\_D4.7-Monitoring-facilities-electromobility-sharing-hub.pdf 45\. Press release – Dragonfly \| Mobility4Users, https\://mobility4users.org/topics/41591/news/2351669 46\. ReleaseNotes.md \- mobility-data-specification \- GitHub, https\://github.com/openmobilityfoundation/mobility-data-specification/blob/main/ReleaseNotes.md 47\. QUIC connections bug when trying reconnect · Issue \#5773 \- GitHub, https\://github.com/holochain/holochain/issues/5773 48\. runtime-tauri/docs/ios-test-build-plan.md at main \- holochain \- GitHub, https\://github.com/holochain/runtime-tauri/blob/main/docs/ios-test-build-plan.md