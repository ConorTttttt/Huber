# **Huber R05 — Geospatial Routing, Geocoding and ETA Engineering Research**

**Research date:** 31 December 2026 · **Repository:** https\://github.com/ConorTttttt/Huber · **Target milestone:** GEO-02 (Road Routing, Geocoding and ETA) · **Epistemic convention:** Every major claim is tagged as VERIFIED SOURCE FACT, REPOSITORY OBSERVATION, EMPIRICALLY MEASURED RESULT, ESTIMATE, ENGINEERING RECOMMENDATION, or UNVERIFIED ASSUMPTION. No unexecuted benchmark figures are fabricated.  
For Huber's next milestone (**GEO-02**), the engineering team should adopt a **self-hosted Valhalla 3.8.3 (MIT) \+ regional Photon 1.3.0 (Apache-2.0, OpenSearch) \+ MapLibre / Protomaps PMTiles (BSD-2/BSD-3)** geospatial stack operated behind the Rust Market's Router and Geocoder ports, starting with **Lancaster, England** as the sole controlled benchmark area and treating **Option A (Minimal Experimental Stack)** as the immediate build target leading into **Option B (Local Marketplace Technical Beta)**. This recommendation directly unblocks GEO-02 Work Package 3 (provider selection and ADR-005 update) while respecting the existing Rust boundary in crates/huber-geo (PR \#23), the contract discipline from PR \#18, and the privacy invariants established in R01–R04.  
Three explicit caveats bound this recommendation. First, direct repository inspection in this research environment was limited to the supplied project documents (ADR-005-geospatial-stack.md.txt, GEOSPATIAL\_DISCOVERY.md.txt, GEO-02.md.txt), the PR \#17 review summary (GEO02\_PACK\_REVIEW.md and MANIFEST.json), and the PR \#23 description for crates/huber-geo; files such as AGENTS.md, ADR-003-location-privacy.md, crates/huber-core/src/fare.rs, crates/int01/src/authority.rs, src/services/booking.ts, and fixtures/lancaster.json were not directly readable and are flagged where relevant. Second, no live routing engine, geocoding index, container stack, or Lancaster drive test was executed here; all performance thresholds are stated as reproducible test protocols and target acceptance criteria rather than measured results. Third, because open-source OpenStreetMap (OSM) extracts lack commercial live-traffic feeds, deterministic road-graph ETAs must be framed honestly to passengers as traffic-unaware estimates until empirical speed profiles or a licensed traffic overlay are validated.

## **1\. Executive summary and ranked recommendations**

The six ranked recommendations below prioritise replaceable interfaces, minimal operational footprint, strict location privacy, and measurable validation before real-device deployment.

| Rank | Recommendation | Label | Rationale and Primary Evidence | Immediate Action / Gate |
| :---- | :---- | :---- | :---- | :---- |
| **1** | **Select Valhalla 3.8.3 (MIT) as primary self-hosted routing engine**; keep OSRM v26.11.0 (BSD-2) as high-QPS matrix fallback | ENGINEERING RECOMMENDATION | Native dynamic runtime costing, tiled hierarchical graphs for low-RAM regional extracts, turn penalties, alternatives, matrices, and Meili HMM map matching in one MIT-licensed binary. Rust tile server valhalla/rati is also available in the Valhalla organisation. | Benchmark against OSRM v26.11.0 and GraphHopper 11.2 on 100+ directed Lancaster journeys before closing ADR-005. |
| **2** | **Select self-hosted regional Photon 1.3.0 (Apache-2.0) for autocomplete/search**; pair with Nominatim 5.2+/5.3+ during index builds if building entrances are needed | ENGINEERING RECOMMENDATION | Photon 1.3.0 (2026-08-07) runs on OpenSearch (Elasticsearch removed in 1.0.0), improved optional-space/dash postcode search and computed postcodes, and has weekly country dumps via GraphHopper. Nominatim 5.2.0+ added building/area entrances. | Confirm UK postcode and Lancaster entrance recall in WP2/WP3; never direct app traffic to public nominatim.openstreetmap.org or photon.komoot.io. |
| **3** | **Use Lancaster, England as the sole initial benchmark area** | ENGINEERING RECOMMENDATION | Existing synthetic fixtures (fixtures/lancaster.json) and PR \#23 quoting tests (5,200 m, 840 s → 1295 minor units) already target Lancaster. Keep Paris strictly segregated as a secondary sanity dataset. | Maintainer must freeze an authorised, reproducible Lancaster (+ Morecambe boundary decision) GeoJSON polygon before running WP2. |
| **4** | **Retain Rust Market as sole quote/booking authority via crates/huber-geo (PR \#23)** | ENGINEERING RECOMMENDATION | Preserves architectural invariants 1, 4, 5, and 6: browsers never price trips, failures fail visibly without straight-line fallback, and provider outputs are normalised into exact integer metres and seconds. | Merge PR \#18 (contract) and PR \#23 (huber-geo) after AUTH-01 PRs \#14/\#16 settle workspace boundaries. |
| **5** | **Retain in-memory H3 Res-8 (h3o 0.11.2, BSD-3) for single-city pilot discovery**; defer Valkey 9.2 until multi-process or multi-host scaling | ENGINEERING RECOMMENDATION | h3o 0.11.2 is already locked in Cargo, handles pentagons and spherical Haversine distance natively, and avoids unnecessary operational dependencies during single-city beta. | Introduce Valkey 9.2 (BSD-3) strictly as an ephemeral AP presence store (30 s TTL)—never as a linearizable booking lock. |
| **6** | **Implement Option A first (reproducible experimental stack), evolving into Option B (local technical beta)** | ENGINEERING RECOMMENDATION | Avoids premature multi-market federation (Option C) and avoids leaking user search/route intent to third-party APIs. One Hetzner CX33 (4 vCPU, 8 GB RAM, 80 GB NVMe, €8.99/mo incl. IPv4, excl. VAT) or CAX21 (€10.99/mo) provides a low-cost EU beta host. | Execute physical drive calibration before displaying minute-level ETAs to real passengers. |

## **2\. Huber's current architecture and integration gaps**

Huber remains a synthetic, single-machine alpha whose booking authority resides strictly inside the Rust Market. Distinguishing merged baseline functionality from unmerged draft PRs prevents accidental overwrites and keeps GEO-02 aligned with AUTH-01 ownership boundaries.

### **2.1 Verified repository state vs. draft PR work**

| Component / Artifact | Status | Label | Key Technical Details & Constraints |
| :---- | :---- | :---- | :---- |
| **GEO-01 In-memory driver discovery** (docs/architecture/GEOSPATIAL\_DISCOVERY.md) | Implemented on baseline (synthetic demo) | REPOSITORY OBSERVATION | Uses h3o 0.11.2 (BSD-3-Clause) at H3 Resolution 8 behind PresenceStore in crates/int01/src/lib.rs. Enforces finite coords, exclusive 30 s TTL (sample\_ts \+ 30), monotonic sequence watermarks, expanding ring disk (2 \+ ceil(r/400) rings), and ascending metres → newest sample → lowest driver ID ranking. Generic cap is 20 km; service searches 1, 2, 4, 8 km for 3 drivers. |
| **Booking authority & Holochain boundary** | Implemented on baseline (synthetic alpha) | REPOSITORY OBSERVATION | Only Rust Market confirms bookings and holds reservations; spatial index, coordinates, and candidates stay out of SQLite checkpoints, durable outcomes, browser journals, and the public DHT. Confirmed holds survive location loss; reassignment uses a new explicit request. |
| **docs/architecture/decisions/ADR-005-geospatial-stack.md** | Proposed / pending R05 (2026-12-19) | REPOSITORY OBSERVATION | Introduces DiscoveryPort and RoutingPort; lists H3/h3o, in-memory/Valkey, MapLibre, Protomaps, Valhalla, OSRM, GraphHopper, S2/geohash as candidates. Gates provider selection on R05 plus benchmark tests. |
| **docs/development/specs/GEO-02.md** | Proposed spec (depends on MAIN-01; M9) | REPOSITORY OBSERVATION | Defines Market-owned Router::route(from, to) and Geocoder::search(text, area)/reverse(point), recorded CI adapter, fail-visible semantics, MeteredService/PriceSheet reuse, and proposed v3 private route commitment (SHA-256(salt \|\| canonical\_route)). |
| **PR \#17 — GEO02\_PACK\_REVIEW.md & MANIFEST.json** | Draft review PR | REPOSITORY OBSERVATION | Statically reviews 14 inline Gemini sections against main and draft PRs \#13/\#14. Notes 0 imported original byte streams (null SHA-256 values) and flags the missing authorised Lancaster boundary plus Market quote and v2 agreement constraints. |
| **PR \#23 — crates/huber-geo** | Draft / open PR (base main at 9e2229e) | REPOSITORY OBSERVATION | Implements WP1 rules layer as an isolated crate (nothing calls it yet). Includes Router/Geocoder traits, recorded adapters, strict decoding of PR \#18 messages, exact decimal-text ceiling rounding to integer metres/seconds, and quote\_route validating market, service area, identical endpoints, snap distance (1% \+ 1 m), and geometry-to-snapped-point continuity. |
| **PR \#18 (contract), PR \#19, PR \#15, PR \#22** | Referenced draft PRs (contents not directly accessible here) | UNVERIFIED ASSUMPTION / REPOSITORY OBSERVATION | PR \#23 copies two sample files from PR \#18 commit d3dec87 and confirms git merges cleanly one-at-a-time with \#14, \#15, \#16, \#18, and \#19. PR \#22 was not present in the provided records and must be checked directly on GitHub before merging. |
| **Directly unread baseline files** | Not available in this environment | UNVERIFIED ASSUMPTION | AGENTS.md, ADR-003-location-privacy.md, crates/huber-core/src/fare.rs, crates/int01/src/authority.rs, src/services/booking.ts, and fixtures/lancaster.json require local verification before code edits. |

### **2.2 Key integration gaps identified**

Six concrete gaps separate Huber's current synthetic alpha from real road-aware quoting. First, there is no live routing/geocoding adapter or HTTP facade: crates/huber-geo (PR \#23) runs strictly on recorded fixtures, src/services/booking.ts retains an unused GeoPorts sketch, and the UI only consumes BookingPortV1 rankings across four fixed places at a fixed fare. Second, the authorised Lancaster boundary and snap limit remain unratified; both PR \#17 and PR \#23 note that the test polygon and 50 m snap-distance cap are invented placeholders awaiting maintainer sign-off. Third, GEO-01 still ranks drivers by ascending spherical Haversine metres, which ignores rivers (such as the River Lune in Lancaster), one-way city-centre loops, and road access barriers.  
Fourth, existing v2 agreements do not bind a canonical route digest, so a signed agreement cannot cryptographically prove the destination or quoted route; introducing v3 terms remains a WP5 change that alters the Holochain DNA hash while keeping historical v2 verification intact. Fifth, PR \#23 enforces three checks stricter than PR \#18's reference schema—rejecting requested-to-snapped drift exceeding 1% \+ 1 m, rejecting snapped road points outside the service area even when the requested point is inside, and refusing whole-number JSON floats written as 5200.0—which live adapters must normalise strictly. Sixth, root Cargo.toml and Cargo.lock fall under AUTH-01 ownership (PRs \#13, \#14, \#16), so wiring huber-geo into crates/int01 must wait for PRs \#14 and \#16 to merge.

## **3\. Ride-hailing geospatial architecture and data flows**

### **3.1 Adaptation of contemporary industry patterns**

Published engineering disclosures from incumbent ride-hailing platforms establish a consistent separation between **volatile spatial indexing** (AP, high-write, short-TTL) and **authoritative booking/fulfillment state** (CP, strongly consistent). Huber does not need to replicate centralised corporate clouds; it should adapt these bounded algorithms inside its hybrid Rust Market and Holochain architecture.

| Technical Problem | Documented Incumbent Practice | Publicly Documented vs. Inferred | Adaptation for Huber's Hybrid Architecture |
| :---- | :---- | :---- | :---- |
| **Spatial indexing & availability** | Uber uses **H3** hexagonal grids; Gojek uses **S2** cells; Namma Yatri uses **Redis Geo**. | Documented (VERIFIED SOURCE FACT via R01). | Keep **H3 Res-8** (h3o 0.11.2) in RAM for pilot, or ephemeral **Valkey 9.2** (BSD-3) when scaling horizontally. Zero DHT writes. |
| **Candidate discovery & ETA matrix** | Multi-stage funnel: coarse spatial cell filter (sub-10 ms) → top-K (e.g., K ≤ 12\) Haversine pre-filter → road-network 1-to-K travel-time matrix. | Documented pattern (VERIFIED SOURCE FACT via R01). | Keep GEO-01 H3 disk search as Stage 1 pre-filter; add Valhalla /sources\_to\_targets matrix for top-K candidates in MATCH-01. |
| **Matching & reassignment** | Grab (IKM), Lyft (Hungarian), DiDi (RL+KM), Uber (batched bipartite matching), Gojek (Jaeger); sequential 15–20 s exclusive offers with per-request exclusion sets. | Documented (VERIFIED SOURCE FACT via R01). | Pilot with sequential exclusive offers ranked by ETA plus bounded fairness credit; upgrade to pathfinding::kuhn\_munkres above \~300 active drivers. |
| **ETA prediction** | Uber **DeepETA** uses a linear-transformer ML post-processor atop shortest-path road-graph ETAs (replacing XGBoost). | Documented (VERIFIED SOURCE FACT via secondary summary citing Uber blog). | Without fleet telemetry or live traffic, start with deterministic Valhalla road-graph duration plus a transparent uncertainty note; add time-of-day speed profiles once empirical data exist. |
| **Pickup-point selection** | Commercial apps combine GPS fixes with POI/entrance snapping and explicit pin-drag confirmation to mitigate urban-canyon multipath drift (up to 53 m). | Documented (VERIFIED SOURCE FACT via R01). | Model four distinct coordinates: requested, geocoded, selected\_pickup, and snapped\_routable (Section 5.2). |
| **Route-based pricing** | Deterministic tariff applied to road-network distance and duration (base \+ d \* rate \+ t \* rate) bound to policy version. | Documented (VERIFIED SOURCE FACT via R01). | Normalise provider output to integer metres/seconds in huber-geo and pass directly into existing PriceSheet::quote(). |
| **Stale GPS & exclusivity** | Gojek DLOR (10–20 s cadence); Namma Yatri Rust LTS; Uber Fulfillment Supply on Cloud Spanner for atomic AVAILABLE \-\> LOCKED. | Documented (VERIFIED SOURCE FACT via R01). | Keep 30 s exclusive presence TTL in discovery; enforce exclusivity inside the Rust Market (and future 3-node openraft witness under R03 MVCA). |
| **Map matching & navigation handoff** | HMM road snapping (e.g., Valhalla Meili) plus handoff to a dedicated navigation SDK. | Documented (VERIFIED SOURCE FACT via R04). | Keep navigation out of GEO-02 scope (NAV-01); design route geometry output (GeoJSON/polyline6) to feed **Ferrostar 0.61.0** natively later. |

### **3.2 Target GEO-02 architecture and sequence flows**

flowchart LR  
    UI\["React/Vite/MapLibre UI\\n(Rider & Driver)"\]  
    MKT\["Rust Market\\n(int01 \+ huber-core \+ huber-geo)"\]  
    DISC\["In-Memory H3 Store\\n(GEO-01, 30 s TTL)"\]  
    VAL\["Self-Hosted Valhalla 3.8.3\\n(MIT, OSM Extract)"\]  
    PHO\["Self-Hosted Photon 1.3.0\\n(Apache-2.0, OpenSearch)"\]  
    PMT\["Protomaps PMTiles\\n(Static Vector Tiles)"\]  
    HC\["Holochain 0.7.2\\n(Agreements / Accountability ONLY)"\]

    UI \--\>\|"HTTPS POST /v1/\*\\n(no direct pricing)"\| MKT  
    UI \-.-\>\|"Viewport Tiles\\n(OSM attribution)"\| PMT  
    MKT \--\>\|"Router trait\\n(route / matrix)"\| VAL  
    MKT \--\>\|"Geocoder trait\\n(search / reverse)"\| PHO  
    MKT \--\>\|"PresenceStore\\n(coarse H3 Res-8)"\| DISC  
    MKT \--\>\|"Signed v2 (future v3 hash)\\nZero live GPS / addresses"\| HC

sequenceDiagram  
    participant R as Rider UI (MapLibre)  
    participant M as Rust Market (huber-geo)  
    participant G as Geocoder (Photon 1.3.0)  
    participant V as Router (Valhalla 3.8.3)  
    participant P as PriceSheet (huber-core)

    R-\>\>M: POST /v1/geocode/search (text, market\_id)  
    M-\>\>G: search(text, lancaster\_bbox)  
    G--\>\>M: Ranked candidate points (geocoded\_point)  
    M--\>\>R: Labelled candidates (no provider text leak)  
    R-\>\>R: User confirms pin \-\> selected\_pickup & dropoff  
    R-\>\>M: POST /v1/quote (selected\_pickup, dropoff, market\_id)  
    M-\>\>V: route(from, to, costing=auto)  
    alt Provider timeout / unreachable / outside area / malformed  
        V--\>\>M: Error / invalid payload  
        M--\>\>R: Explicit error code (NO quote, NO straight-line fallback)  
    else Valid route  
        V--\>\>M: distance\_m, duration\_s, snapped pts, geometry, versions  
        M-\>\>M: Verify service area, snap \<= limit, continuity, exact ceil()  
        M-\>\>P: quote(integer\_m, integer\_s)  
        P--\>\>M: Quote (total\_minor, quote\_id, expires\_at, provenance)  
        M--\>\>R: Authoritative Quote \+ Route Geometry  
    end

## **4\. Routing engine comparison matrix**

All release versions and licences below reflect upstream repositories and changelogs as of 31 December 2026 (VERIFIED SOURCE FACT). Note that GraphHopper's 11.2 tag date (29 December 2026\) is sourced from a secondary encyclopaedia entry rather than the upstream releases page and should be confirmed against GitHub tags before pinning. No theoretical throughput numbers are presented as measured benchmarks.

| Capability / Criterion | Valhalla (3.8.3, 2026-07-24) | OSRM (osrm-backend v26.11.0, 2026-11-01) | GraphHopper (11.2, 2026-12-29) |
| :---- | :---- | :---- | :---- |
| **Upstream Licence** | **MIT** (VERIFIED SOURCE FACT) | **BSD-2-Clause** (VERIFIED SOURCE FACT) | **Apache-2.0** (VERIFIED SOURCE FACT) |
| **Language / Runtime** | C++ library & HTTP service (valhalla\_service) | C++20 backend (osrm-routed) | Java library / standalone web server |
| **OSM Integration & Graph Model** | Native OSM PBF → tiled hierarchical graph | Native OSM PBF → CH or MLD graph (osrm-extract / partition / customize) | Native OSM PBF → CH / LM / flexible graph |
| **Turn Restrictions & One-Way Streets** | Native (dynamic edge/transition costing) | Native (compiled into Lua profile graph) | Native |
| **Turn Penalties & Intersection Costs** | Native & dynamically tunable per request (costing\_options) | Fixed at extract time via Lua profile (v26.10.0 improved driving-side turn costs, \#7725) | Native (custom models support dynamic rules) |
| **Road Class & Speed Profiles** | Native; supports historical speeds (note 3.6.0 removed old seasonal bit \#5156 / \#5087) | Compiled Lua profile; traffic speed overrides via osrm-customize | Native \+ custom weighting models |
| **Pickup / Drop-Off Snapping** | Native (/locate, radius, side\_of\_street, street\_side\_tolerance) | Native (/nearest, bearings, radiuses) | Native (edge snapping) |
| **Route Geometry & Alternatives** | Native (polyline6 / GeoJSON; configurable alternative\_iterations\_delta in 3.6.1) | Native (GeoJSON / polyline; alternatives) | Native |
| **Travel-Time Matrices** | Native (/sources\_to\_targets; CostMatrix::ReachedMap optimised in 3.6.1) | Native (/table; strong fit for high-QPS MLD matrices) | Native (matrix API; verify OSS vs commercial extensions) |
| **Map Matching** | Native **Meili** HMM (/trace\_route, /trace\_attributes) | Native (/match HMM) | Separate/addon module |
| **Data Update Procedure** | Tile tarball swap; 3.6.1 added remote tarball loading w/ HTTP basic auth; valhalla/rati (Rust S3 tile server) | Full rebuild for topology (CH/MLD) or osrm-customize for edge weights | Graph directory swap after rebuild |
| **Memory & Deployment Profile** | Low RAM footprint via tiled hierarchy; supports offline/mobile | Higher RAM for full graph in memory (CH/MLD); Docker migrated Alpine→Debian in v26.6.5 | JVM heap tuning required; higher baseline memory than regional Valhalla |
|  | **Build Time, Graph Size & Latency** | *Not measured here* — must be benchmarked on Lancaster/England extract | *Not measured here* — must be benchmarked on same extract |
| **Multi-Region Expansion** | Native tiled extracts & partial updates; graphs portable across Linux/macOS/iOS/Android | Per-region containers/extracts | Per-region graph instances |
| **Car, Motorcycle & Accessible Routing** | Native dynamic costing (auto, motorcycle, pedestrian, etc.) without graph rebuild | Requires separate compiled graph per Lua profile (e.g., car vs. motorcycle) | Native multi-profile / custom model support |

All three engines provide road routing, turn restrictions, snapping, and route geometry natively, and none includes live commercial traffic out of the box. Valhalla stands out for combining **dynamic per-request vehicle costing** (useful for future motorcycle, car, and accessible profiles), **low-memory tiled graphs**, **native Meili HMM map matching**, and **portable offline tile consumption** for mobile Ferrostar/offline fallback. Other open-source alternatives such as OpenRouteService or BRouter are only worth evaluating if specialised accessibility or cycling profiles exceed Valhalla's built-in costing.  
**Explicit recommendation for Lancaster:** Use **Valhalla 3.8.3** (VERIFIED SOURCE FACT, released 2026-07-24) for Lancaster GEO-02. **Reconsider** this choice only if the WP2 Lancaster benchmark reveals systematic snapping or turn-restriction defects on one-way streets or river crossings relative to OSRM v26.11.0, if matrix p95 latency exceeds 500 ms at target fleet density (in which case pair Valhalla /route with OSRM MLD /table), or if commercial live-traffic routing becomes a launch blocker requiring a licensed overlay (such as HERE Routing at \$2.92/1k after 5k free, or Stadia Maps traffic-influenced profiles at \+60 credits/request).

## **5\. Geocoding provider comparison matrix**

### **5.1 Provider comparison**

| Criterion | Photon (1.3.0, 2026-08-07) | Nominatim (5.x line, 2025–2026) | Pelias (MIT, active) | Managed Alternatives (Stadia / Mapbox / Google / Geolith) |
| :---- | :---- | :---- | :---- | :---- |
| **Licence** | **Apache-2.0** (VERIFIED SOURCE FACT) | Open-source (OSM ecosystem) | **MIT** (VERIFIED SOURCE FACT) | Commercial ToS; **permanent storage restricts Google (30 d) & Mapbox (\$5/1k)** |
| **Backend / Stack** | Java 21+ \+ **OpenSearch 3.x** (Elasticsearch dropped in 1.0.0, Feb 2026\) | Python package (since v5.0.0, Feb 2025\) \+ PostgreSQL/PostGIS | Node.js \+ **Elasticsearch 7/8** \+ Placeholder \+ PIP \+ libpostal \+ Interpolation | Hosted API (zero local ops) |
| **Forward & Reverse** | Native both; 1.1.0 added smaller reverse-only DB mode | Native both; 5.3+ improved reverse near overlapping POIs | Native both \+ /place | Native both |
| **Search Autocomplete** | **Primary design goal** (search-as-you-type) | **Not designed for autocomplete** (no typeahead; fuzzy matching stalled, \#759) | **Fast native autocomplete** (in-memory completion suggester) | Native autocomplete |
| **Address Normalisation & House Numbers** | Derived from Nominatim DB/JSON dump; 1.3.0 improved streetnumber exports | Canonical OSM source parser; 5.3.0 handles addr:interpolation with addr:housenumber | **libpostal** ML parsing \+ **Interpolation** service \+ OpenAddresses | High (commercial \+ government datasets) |
| **Landmarks, POIs & Pickup Entrances** | OSM POIs; **no full geometry output** in GraphHopper prebuilt dumps | **v5.2.0 (Oct 2025\) added building & area entrances** to aid routers | OSM \+ Who's On First \+ GeoNames \+ custom CSV venues | Highest POI coverage (Google benchmark) |
| **Multilingual & UK Postcodes** | Multilingual (en/de/fr/local in dumps); 1.3.0 improved optional-space/dash postcodes & computed postcodes | Free-form multilingual; v5.1.0 added pattern-based postcode parser | Multilingual; country-configurable outputSchema.json | Strong UK postcode coverage |
| **Geographic Search Bias** | Bounding box & countrycode filter (1.1.0) | viewbox / country restriction | Focus point, boundary circle/rect, country filters | Native bias |
| **Resource Requirements** | Planet: \~95 GB disk, ≥64 GB RAM (VERIFIED SOURCE FACT, 2026). Regional GB extract much smaller (ESTIMATE: 8–16 GB RAM, verify empirically). | Scales from city laptop to planet server; requires PostgreSQL maintenance | Multi-container stack; a core maintainer estimated \~32 GB RAM for a slow planet install | Zero local RAM/disk; API credit cost (Section 10\) |
| **Privacy & Usage Policy** | Self-hosted: zero third-party search leakage. Public photon.komoot.io: no SLA, throttled | Self-hosted: private. Public server strictly forbids heavy/generic-UA use (operations.osmfo\[span\_18\](start\_span)\[span\_18\](end\_span)undation.org/policies/nominatim/) | Self-hosted: private. Hosted via Geocode Earth | **Leaks rider search intent \+ IP/timestamps to external vendor** |

**Recommendation:** Use **self-hosted Photon 1.3.0** for rider search-as-you-type autocomplete and reverse geocoding, fed by a **Great Britain / England OSM extract** (or a Nominatim 5.3+ dump scoped to Lancaster/NW England). Use **Nominatim 5.2+/5.3+** strictly as the upstream import pipeline (or optional entrance-lookup sidecar) when building custom Photon dumps, because Nominatim 5.2.0's explicit building/area entrance support directly improves pickup placement. **Geolith** (\$19/mo for 500k requests, no temporary/permanent storage split) and **Stadia Maps** (\$20/mo Starter for 1M credits, temporary storage; \$80/mo Standard for persistent storage) remain transparent commercial fallbacks if self-hosting misses operational gates.

### **5.2 Four-point pickup workflow for inaccessible or unsafe addresses**

Addresses in UK city centres (such as pedestrianised shopping streets, rail stations, Lancaster Castle approaches, or large university campuses) frequently geocode to building centroids unreachable by car. Huber must never treat a raw geocoded coordinate as a routable pickup point.

| Stage | Field Name | Source | Validation / User Interaction | Privacy & Agreement Rule |
| :---- | :---- | :---- | :---- | :---- |
| **1\. Requested Point** | requested\_point | Rider search text, dropped map pin, or device GPS fix | Reject non-finite coords, invalid bounds (±90°/±180°), and mock flags on mobile. | Ephemeral UI/request input; never written to public DHT. |
| **2\. Geocoded Point** | geocoded\_point | Photon/Nominatim forward search result | Display label, postcode, and OSM entrance hint (if available). Rider may adjust pin explicitly. | Only label \+ coords sent back over HTTPS from Market. |
| **3\. Selected Pickup Point** | selected\_pickup | Explicitly confirmed draggable pin (+ optional structured entrance note) | Check strict point-in-polygon against authorised Market ServiceArea boundary. Reject if outside. | Input to authoritative Market /v1/quote request. |
| **4\. Snapped Routable Point** | snapped\_pickup | Valhalla /route or /locate nearest drivable road edge | Enforce: (a) snapped\_pickup inside ServiceArea; (b) geodesic distance(selected\_pickup, snapped\_pickup) ≤ max\_snap\_m (PR \#23 placeholder: 50 m; validate empirically for Lancaster); (c) provider-reported drift passes continuity check (1% \+ 1 m). If exceeded, **refuse quote** and prompt rider to move pin to an accessible kerbside. | Both selected\_pickup and snapped\_pickup feed canonical route provenance (and future v3 private route commitment). |

## **6\. Arrival-time estimation methodology**

Without commercial live-traffic feeds (such as Google Routes, HERE, or Stadia traffic-influenced profiles), an open-source routing engine computes **free-flow / road-class deterministic travel time** (duration\_s). As noted in R01 and R02, peak-hour urban ETAs based solely on static OSM road speeds risk systematic underestimation.

### **6.1 Five ETA scenarios and estimation tiers**

| ETA Component | Initial GEO-02 Logic (No Live Traffic) | Evolution Path (GEO-03 / Post-Pilot) | Display & Staleness Policy |
| :---- | :---- | :---- | :---- |
| **1\. Driver arrival at pickup (pre-booking & en-route)** | Deferred to MATCH-01 for ranking; once matched (GEO-03), call Valhalla /route(driver\_snapped, pickup\_snapped) | Add time-of-day speed multipliers per H3 cell / road class from consented anonymised fleet history, or licensed traffic overlay. | Display as a rounded minute range or clearly labelled *"Estimated (excludes live traffic)"*, never as a false-precision second countdown. |
| **2\. Passenger journey duration (after pickup)** | Valhalla /route(pickup\_snapped, dropoff\_snapped) normalised to integer duration\_s (ceil). | Hybrid ML post-processor (analogous to Uber DeepETA's graph-plus-model pattern) once sufficient local trip logs exist. | Bind exact integer duration\_s to the issued Quote for deterministic PriceSheet pricing. |
| **3\. Dynamic ETA updates as driver moves** | Recalculate only on material trigger: ≥150 m off-route deviation, ≥30 s elapsed since last calc, or driver entering final 300 m approach (ESTIMATE). | Map-match GPS breadcrumb trace with Valhalla Meili HMM to eliminate heading flip-flops on dual carriageways. | Rate-limit UI recalculations so ETA does not jitter every 3 s GPS tick. |
| **4\. Uncertainty & confidence** | Deterministic duration\_s paired with explicit traffic\_mode: "none" metadata flag. | Empirical p50/p90 residual bands derived from local drive tests (Section 11), conditioned on peak/off-peak bucket and weather flag. | Show an interval (e.g., *"6–9 min, traffic not included"*) rather than an invented confidence percentage. |
| **5\. Missing or stale GPS observations** | If now \- sample\_ts \> 30 s (matching GEO-01 presence TTL), mark ETA **STALE / UNAVAILABLE**. | Keep last known road-snapped marker greyed out with age indicator (*"Updated 45 s ago"*); alert if \>120 s offline. | **Hard invariant:** Never extrapolate a fictional moving car or fabricate an ETA during GPS loss. |

### **6.2 Empirical error-measurement protocol**

Because no Lancaster driving dataset was executed inside this research session, Huber must measure actual ETA error empirically before quoting confidence intervals.

> 1. Collect at least 100 consented reference journeys (or independently logged test drives) spanning peak (08:00–09:30, 16:30–18:00) and off-peak windows, recording start/end UTC timestamps, actual odometer/GPS-track metres, and actual elapsed seconds.  
> 2. Query Valhalla (and comparator engines) for each journey with identical endpoints and a pinned OSM snapshot date.  
> 3. Compute signed error e\_t \= t\_{\\text{pred}} \- t\_{\\text{actual}} (seconds) and relative percentage error \\text{APE}\_t \= \|t\_{\\text{pred}} \- t\_{\\text{actual}}\| / t\_{\\text{actual}}, reporting **median (p50)**, **p95**, **MAE**, and **bias (mean signed error)** separately for peak vs. off-peak and city-centre vs. outer Lancaster/Morecambe.  
> 4. Set Go/No-Go acceptance limits *before* running the comparison, per GEO-02.md. (As a reference benchmark design target—not a measured result—R02's proposed EXP-08 used ±3% odometer distance and ±15% off-peak ETA error.)

## **7\. Driver discovery and spatial-index recommendations**

Huber's existing GEO-01 PresenceStore uses **in-memory H3 Resolution 8** via h3o 0.11.2 (BSD-3-Clause). When transitioning from synthetic points to genuine device observations (GEO-03), that core index remains appropriate for a single-city marketplace.

| Design Dimension | GEO-01 Baseline (REPOSITORY OBSERVATION) | Real-GPS Transition Requirement (GEO-03 / MATCH-01) |
| :---- | :---- | :---- |
| **H3 Resolution** | Resolution 8 for lookup/membership. | Keep **Res-8** for dispatch candidate filtering (\~460 m edge length scale) and **Res-7** (\~1.22 km edge) for coarse public passenger supply display. |
| **Neighbouring Cells & Boundaries** | grid\_disk with 2 \+ ceil(r / 400\) rings, followed by exact spherical Haversine distance filter. | Retain pentagon-safe h3o disk lookup plus exact spherical filter; add antimeridian/polar regression tests as required by ADR-005. |
| **Candidate Expansion** | Doubling radius: 1 → 2 → 4 → 8 km seeking 3 drivers; generic cap 20 km. | Bound outer radius to Market ServiceArea extent; avoid querying outside Lancaster/Morecambe borders. |
| **In-Memory vs. Valkey 9.2** | Single-process Rust PresenceStore (no lock on discovery read; lazy TTL pruning). | Stay in-memory for single-node beta. Introduce **Valkey 9.2 (BSD-3-Clause)** only for multi-process HA edge discovery. **Never** use Valkey Sentinel for linearizable booking locks (async replication risks split-brain/wipe). |
| **Heartbeat, Expiry & Replay** | Exclusive 30 s TTL (sample\_ts \+ 30); process-local sequence \+ time watermarks. | Use 15 s driver heartbeat over persistent binary TLS WebSocket (not per-beacon HTTPS POST). Bind sequence watermarks to authenticated session keys (AUTH-01) so attackers cannot spoof or exhaust watermark maps. |
| **Multi-Device & Partitions** | Unauthenticated actor IDs. | Enforce **one active device session per driver** (device\_instance\_id lease) to prevent conflicting presence or Holochain source-chain forks. On partition, discovery self-heals on next heartbeat; **booking exclusivity stays strictly in Rust Market**. |
| **Matrix & Ranking** | Straight-line metres → newest sample → lowest driver ID. | Stage 1: H3 filter top K ≤ 12 by Haversine. Stage 2 (MATCH-01): 1-to-K Valhalla /sources\_to\_targets ETA matrix. Include per-request exclusion set for declined/expired offers and a bounded fairness idle bonus (R01's pseudocode caps this at 45 s). |
| **Position Spoofing** | Synthetic fixtures only. | Check Android location.isMock (API 31+) & iOS isSimulatedBySoftware, Play Integrity / App Attest, and server-side kinematic speed plausibility checks (Δd / Δt sanity). |

## **8\. GPS, privacy and security threat analysis**

H3 quantisation, TLS, and short-lived RAM storage reduce exposure **but do not alone solve location privacy**: de Montjoye et al. (2013) reported that four coarse spatiotemporal points uniquely identify 95% of individuals (VERIFIED SOURCE FACT via R02). Repeated H3 queries from the same authenticated rider session, reverse-proxy access logs, third-party map-tile viewports, and correlation of exact pickup/dropoff timestamps on the public DHT can all defeat naive anonymisation.

### **8.1 Privacy inventory across actors and services**

| Sensitive Field | Rider Device | Driver Device | Rust Market (int01 / huber-geo) | Self-Hosted Valhalla / Photon | Map Tile CDN (PMTiles) | Public Holochain DHT |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **Search text / destination address** | Knows | Never (pre-match) | Sees transiently (RAM); **zero disk logging** | Sees transiently (self-hosted, zero third-party egress) | Never | **Never** |
| **Coarse H3 Res-7/8 cell** | Sees nearby supply | Reports every 15 s | RAM index (30 s TTL) | Never | Sees tile Z/X/Y viewport | **Never** |
| **Exact pickup/dropoff coords** | Knows | **Only post-confirmation** | Validates quote & route (no durable log) | Computes route (stateless, no request logging) | Indirectly via high-zoom tile requests | **Never** (v3 uses salted SHA-256 digest only) |
| **Live driver GPS stream** | **Only post-confirmation** | Captures | Relays/validates availability (ephemeral) | Optional Meili HMM match (post-match) | Never | **Never** |
| **Route salt (32 B) & canonical route** | Receives privately (v3) | Receives privately (v3) | Generates/binds to quote | Never | Never | **Never** (digest only) |
| **Signed v2 / v3 agreement digest** | Stores in SQLCipher | Stores in SQLCipher | Issues quote | Never | Never | Stores hash/anchor only |
| **Network metadata (IP, WS timing)** | Originates | Originates | Reverse proxy (disable IP+path logging of coords) | Loopback / private VPC only | Sees client IP \+ requested tile coords | Iroh relay sees EndpointId pairs (\~10% relay sessions) |

### **8.2 Security controls and UK GDPR posture**

Four operational controls tighten Huber's location privacy boundary. First, enforce a **coarse-to-precise disclosure gate**: before booking confirmation, riders see only coarse/jittered supply markers (H3 Res-7/8) and drivers see only coarse pickup cells; exact coordinates and the pickup PIN are released strictly after Market confirmation (or MVCA CommitCertificate). Second, require **authenticated sessions and isolated caches**: all /v1/geocode/\* and /v1/quote endpoints require AUTH-01 session authentication with per-session rate limiting to deter H3 scraping, and routing/geocoding responses must never enter shared caches keyed on raw user text or exact coordinates across users.  
Third, enforce **coordinate-free logging and telemetry**: PR \#23 warns explicitly that Debug formatting of points and routes contains coordinates, so reverse proxies and Rust tracing spans must redact query strings, POST bodies, and coordinates while returning fixed error codes without provider text, addresses, or coords. Fourth, **self-host in UK/EU infrastructure** to avoid US/third-party transfers of rider searches: Hetzner's EU cloud states GDPR compliance with German/Finnish hosting (VERIFIED SOURCE FACT). Consistent with the 2025–2026 guidance reviewed in R02 (EDPB Guidelines 02/2025 v2.0 and CJEU *EDPS v SRB* C-413/23 P), keeping personal location traces strictly off-chain inside erasable local SQLCipher vaults with RAM-only presence (30 s TTL, zero search logs) directly supports data minimisation and Article 17 erasure.

## **9\. Mobile compatibility requirements**

GEO-02 runs on the existing React/Vite/MapLibre web prototype, but its API and data contracts must not block future native **Android (Kotlin/Jetpack Compose)** and **iOS (Swift/SwiftUI)** applications planned under MOBILE-01 (detailed in R04).

| Constraint Area | Verified Platform Reality (R04, Dec 2026\) | Requirement GEO-02 Must Accommodate Now |
| :---- | :---- | :---- |
| **Android Background GPS & FGS** | Driver shift tracking requires foregroundServiceType="location" launched from foreground. Google Play removed geofencing as an approved FGS justification effective **26 Aug 2026**, retaining ride-share navigation. | Keep pickup/dropoff service-area checks server-side in Market; never require client-side geofencing FGS for booking validity. |
| **iOS Background Location** | Requires UIBackgroundModes: \["location", "remote-notification"\], CLLocationUpdate.liveUpdates(.automotiveNavigation), and CLBackgroundActivitySession(). | Tolerate suspended/delayed mobile updates and mark \>30 s gaps visibly stale without breaking active bookings. |
| **GPS Accuracy & Anti-Spoofing** | Reject location.isMock (Android API 31+), isSimulatedBySoftware (iOS), and \>40 m urban-canyon fixes. | Include optional accuracy\_m, speed\_mps, bearing\_deg, observed\_at\_ms, and is\_mock fields in future GEO-03 presence schema. |
| **Native Map & Nav Portability** | **MapLibre Native** (Android 13.7.1/13.8.0 Vulkan default; iOS Metal; BSD-2/ISC) \+ **Ferrostar 0.61.0** (BSD-3, independent AAR/XCFramework to avoid UniFFI 0.28.2 vs. 0.32.2 ABI collision). | Return standard **polyline6 or GeoJSON LineString** geometry in Router::route, compatible with both MapLibre GL JS today and MapLibre Native / Ferrostar tomorrow. |
| **Intermittent Connectivity & Offline** | Mobile devices lose signal in garages/tunnels; Holochain 0.7.2 background signal handling remains unresolved on both OSes. | Make /v1/quote and booking requests **idempotent** (idempotency\_key \+ quote\_id \+ expires\_at) and safe to retry over flaky cellular handoffs. |
| **Key Custody & Sessions** | Hardware-backed StrongBox / Secure Enclave keys sign participant requests. | Authenticate routing/geocoding endpoints with existing Market session tokens rather than browser-only cookies so native clients reuse identical HTTP contracts. |

## **10\. Deployment, operational and cost analysis**

### **10.1 Verified vendor pricing snapshot (November–December 2026\)**

All prices below separate **verified vendor list prices** from unmeasured capacity assumptions. Note that Hetzner retired older CX22/CX32/CX42/CX52 plans for new orders on 1 January 2026; budgets referencing older €4.50 CX22 invoices are outdated.

| Option | Component / Tier | Verified Price & Vintage | What Is Included | Key Limitation / Note |
| :---- | :---- | :---- | :---- | :---- |
| **Self-Hosted VPS (Hetzner EU)** | **CX23** (x86, 2 vCPU, 4 GB RAM, 40 GB NVMe) | **€5.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included; €1.00/TB overage | Adequate for tiny Lancaster-only Valhalla \+ static PMTiles; tight for Photon OpenSearch heap. |
| **Self-Hosted VPS (Hetzner EU)** | **CX33** (x86, 4 vCPU, 8 GB RAM, 80 GB NVMe) | **€8.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | **Recommended baseline** for single-city beta (Valhalla \+ regional Photon \+ Rust Market \+ PMTiles). |
| **Self-Hosted VPS (Hetzner EU)** | **CAX21** (Arm64, 4 vCPU, 8 GB RAM, 80 GB NVMe) | **€10.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Verify ARM64 Docker images for Valhalla/Photon before choosing over x86 CX33. |
| **Self-Hosted VPS (Hetzner EU)** | **CX43** (x86, 8 vCPU, 16 GB RAM, 160 GB NVMe) | **€16.49/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Headroom for Great Britain / England extract plus concurrent Photon/Nominatim rebuilds. |
| **Self-Hosted VPS (Hetzner EU)** | **CX53** (x86, 16 vCPU, 32 GB RAM, 320 GB NVMe) | **€29.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Multi-city UK/EU growth or HA standby build host. |
| **Managed: Stadia Maps** | Starter / Standard / Professional | **\$20 / \$80 / \$250 per month** (Dec 2026\) | 1M / 7.5M / 25M credits; route=20 cr, geocode=20 cr, traffic=+60 cr | Persistent storage only from Standard (\$80/mo); sends queries to third party. |
| **Managed: Geolith** | Free / Starter | **\$0 (50k) / \$19/mo (500k)** (Dec 20, 2026\) | Commercial use allowed; hard 429 cap; no storage split | Geocoding only (does not replace Valhalla routing). |
| **Managed: Mapbox Geocoding** | Temporary / Permanent | **\$0.75/1k** (temp, \>100k) / **\$5.00/1k** (perm) (Nov 23, 2026\) | Hosted global geocoding | Temporary results cannot be stored; poor fit for private trip records. |
| **Managed: Google Geocoding** | Pay-as-you-go | **10k free/mo, then \$5.00/1k** (Dec 20, 2026\) | Global POI benchmark | 30-day max cache; non-Google map ban lifted only in EEA (Apr 2025). |

### **10.2 Operational lifecycle and scaling profile**

| Operational Task | Single-City Beta (Dozens → Low Hundreds of Drivers) | Scaling Target (1,000+ Simultaneous Drivers) |
| :---- | :---- | :---- |
| **Graph & index preparation** | Pre-build Lancaster/NW England or England .osm.pbf extract from Geofabrik (download.geofabrik.de/europe/united-kingdom/england-latest.osm.pbf) off-box in CI/nightly job; atomic directory/tarball swap. | Automated weekly blue/green tile builds stored on S3-compatible bucket (valhalla/rati or tarball fetch); separate build host from serving node. |
| **Map tile hosting** | Single regional .pmtiles file served via Caddy/Nginx with HTTP Range requests (BSD-3/CC0 Protomaps stack). | CDN-fronted Protomaps PMTiles (EU traffic \~€0–€1/TB on Hetzner or cheap object storage). |
| **Health checks & monitoring** | Readiness probes hitting Valhalla /status and Photon /status (or canary route); Prometheus latency histograms (Photon 1.3.0 fixed missing Prometheus histogram buckets). | Alert on p95 latency spikes, error rate \>1%, stale OSM snapshot age (\>14 days), and disk free \<20%. |
| **Rate limiting & overload** | Per-session token bucket at Rust Market API gateway; circuit-breaker timeouts (e.g., 1,500 ms route, 800 ms search) failing visibly. | Horizontal stateless replicas behind load balancer; shed load cleanly with HTTP 503 rather than cascading queue delays. |
| **Backups & recovery** | Reproducible declarative Docker Compose \+ pinned OSM snapshot SHA-256 (routing/geocoding indexes are ephemeral derived artefacts rebuilt from OSM, not source-of-truth DBs). | Dual-AZ CX33/CX43 pair (\~€18–€33/mo excl. VAT) for zero-downtime routing/geocoding failover. |
| **Licence & attribution** | Visible map attribution: *© OpenStreetMap contributors (ODbL)* \+ Protomaps/MapLibre notices. | Maintain ODbL share-alike compliance for any publicly redistributed modified OSM-derived databases. |

*Unverified capacity note:* Exact peak QPS on a single CX33 running Valhalla 3.8.3 \+ Photon 1.3.0 is **unmeasured** in this environment; load-testing before exceeding 50 concurrent drivers is a mandatory operational gate.

## **11\. Geographic benchmark specification and reproducibility**

### **11.1 Test area selection and data provenance**

The primary benchmark area is **Lancaster, England** (and surrounding Morecambe / Heysham / Lancaster University corridor, pending explicit maintainer boundary approval). Existing repository fixtures (fixtures/lancaster.json) and PR \#23 quoting tests (5,200 m, 840 s → 1295 minor units) already use Lancaster. Any draft **Paris, France** demo must stay strictly isolated in a separate fixture namespace; never mix Paris and Lancaster metrics in aggregate p50/p95 tables.  
Use the Geofabrik England extract (https\://download.geofabrik.de/europe/united-kingdom/england-latest.osm.pbf, ODbL licence) clipped reproducibly via osmium extract against a versioned lancas\[span\_167\](start\_span)\[span\_167\](end\_span)ter-service-area.geojson polygon committed to the repository, recording the exact PBF download timestamp, byte length, and SHA-256 checksum.

### **11.2 Minimum 100-journey test corpus design**

| Category | Min Count | What It Tests | Expected Pass / Behaviour |
| :---- | :---- | :---- | :---- |
| **City-centre routes** | 20 | Dense junctions, pedestrianised zones, Market Square/Penny Street area | Valid drivable route; snaps outside pedestrian-only ways |
| **Residential routes** | 20 | House-number geocoding, cul-de-sacs, speed limits | Reasonable residential routing without cutting through footpaths |
| **One-way street pairs** | 15 | Directed pairs (A → B) vs (B → A) across Lancaster's one-way gyratory | Asymmetric distances/times confirming turn restrictions obeyed |
| **River & bridge crossings** | 10 | River Lune crossings (Skerton Bridge, Greyhound Bridge, Lune Millennium pedestrian bridge exclusion) | Routes strictly via vehicular bridges; never across footbridges |
| **Morecambe & surrounding area** | 10 | Inter-town arterial trips (Lancaster ↔ Morecambe, University, M6 J33/J34) | Accurate distance scaling vs. straight-line baseline |
| **Edge-of-service-area routes** | 10 | Inside-to-edge and just-outside polygon coordinates | Strictly accepts inside; rejects outside (even if snapped point drifts outside) |
| **Unreachable destinations** | 5 | Footpaths, islands, railway lines, walled campus interiors | Explicit NoRoute / SnapExceeded error; **zero quote** |
| **Identical endpoints** | 3 | from \== to (exact and sub-metre jitter) | Explicit rejection or zero-distance policy per contract (huber-geo tests both) |
| **Candidate pickup entrances** | 4 | Large venues (Lancaster Castle, Infirmary, Station, University) with distinct entrances | Distinguishes geocoded\_point vs snapped\_pickup within max\_snap\_m |
| **GPS offset & snapping errors** | 5 | Synthetic 25 m, 60 m, 150 m perpendicular offsets from kerbside | Accepts ≤ max\_snap\_m; rejects \> max\_snap\_m and continuity drift \> 1% \+ 1 m |
| **Fault injection (outages/malformed)** | 10 | Stopped container, TCP blackhole/timeout, HTTP 500, truncated JSON, NaN, 5200.0 float string, negative duration | Fixed error code, **no quote**, **no straight-line fallback**, zero coords logged |
| **Total distinct directed cases** | **112** | Exceeds GEO-02's ≥100-trip mandate | Segregated clean JSONL report with p50/p95 |

### **11.3 Reproducible evaluation procedure (p50 / p95)**

> 1. Pin engine images (valhalla:3.8.3, osrm-backend:v26.11.0, graphhopper:11.2, photon:1.3.0) and OSM .osm.pbf SHA-256 in the benchmark manifest.  
> 2. Warm up each engine with 10 untimed queries, then execute all 112 directed cases serially (recording wall-clock latency in ms) and under mild concurrency (4 workers).  
> 3. Compare each engine's distance\_m and duration\_s against both the straight-line Haversine baseline (GEO-01) and an **independently sourced reference** (manually measured road distances on an independent UK routing service or consented real odometer drive logs, recording reference source, date, and licence restrictions).  
> 4. Compute **p50** and **p95** for absolute distance error (m and %), absolute ETA error (s and %), and end-to-end HTTP latency (ms). Emit a CSV/JSON summary without committing proprietary third-party reference coordinates if licence terms restrict redistribution.

## **12\. Detailed GEO-02 implementation roadmap**

Following GEO-02.md work packages 1–5 and respecting AUTH-01 PR ownership (Cargo.toml/Cargo.lock boundaries noted in PR \#23):

> 1. **WP1 — Ports, Recorded Adapter & Quoting Rules (Largely complete in PR \#23):** Review and merge PR \#18 (contract) and PR \#23 (crates/huber-geo). Deduplicate PR \#23's copied fixture files once PR \#18 lands on main. *Independent of R05.*  
> 2. **WP2 — Benchmark Harness & Lancaster Corpus:** Ratify the authorised Lancaster ServiceArea GeoJSON and max\_snap\_m limit (PR \#17 finding). Author the 112-case directed corpus (no Paris mixing) and automated Rust/Python runner emitting p50/p95 tables alongside the straight-line baseline.  
> 3. **WP3 — Provider Comparison & ADR-005 Update (Unblocked by this R05 report):** Execute the WP2 harness locally against Valhalla 3.8.3, OSRM v26.11.0, GraphHopper 11.2, and Photon 1.3.0. Record *actual measured* p50/p95 figures in ADR-005 and obtain maintainer sign-off.  
> 4. **WP4 — Live Adapters, Market Integration & Existing UI Extension:** *Waits for AUTH-01 PRs \#14 and \#16 to merge*. Implement ValhallaRouter and PhotonGeocoder adapters implementing huber\_geo::{Router, Geocoder}. Wire Market /v1/geocode/search, /v1/geocode/reverse, and /v1/quote endpoints. Replace the unused GeoPorts sketch in src/services/booking.ts with Market calls. Extend the existing React/MapLibre request screen with search input, draggable pickup pin confirmation, visible failure states, and OSM attribution.  
> 5. **WP5 — Private Route Commitment (v3 Terms) & Zome Change:** Only after WP4 passes acceptance tests and maintainer approves agreement byte layout, introduce v3 terms adding \`route \= SHA-256(32-byte salt \|

\| canonical\_route)\`. Deliver salt \+ canonical route privately to both parties prior to signing, freeze an independent test vector, and **keep the v2 verifier intact**. Changing the zome modifies the Holochain DNA hash.

## **13\. Proposed ADR-005 decision update, including alternatives**

**Status:** Proposed update for maintainer review (superseding Proposed / pending R05 dated 2026-12-19).  
Standardise Huber's replaceable geospatial stack behind Market-owned Rust Router, Geocoder, and PresenceStore traits (crates/huber-geo \+ crates/int01): **Valhalla 3.8.3 (MIT)** for self-hosted road routing, matrices, and map matching; **Photon 1.3.0 (Apache-2.0, OpenSearch)** for self-hosted autocomplete/geocoding (optionally fed by Nominatim 5.2+/5.3+ dumps for building entrances); **MapLibre \+ Protomaps PMTiles (BSD-2/BSD-3)** for maps; and **in-memory H3 Res-8 (h3o 0.11.2, BSD-3)** for single-city driver discovery. Keep recorded adapters mandatory in CI. Fail visibly with fixed error codes on any routing, snapping, bounds, or timeout failure—never substitute straight-line distances as road estimates.

| Alternative Rejected / Deferred | Reason Not Selected as Primary | Reconsideration Trigger |
| :---- | :---- | :---- |
| **OSRM v26.11.0 (BSD-2)** | Lacks dynamic per-request vehicle costing (separate compiled graphs needed for car/motorcycle/accessible profiles) and built-in tile flexibility. Retained as matrix fallback. | Matrix p95 exceeds 500 ms at target fleet density, or WP3 finds Valhalla snapping/turn-restriction defects. |
| **GraphHopper 11.2 (Apache-2.0)** | Heavier JVM operational profile than regional tiled Valhalla and less natural fit for future offline mobile tile reuse. | Lancaster benchmark shows clearly superior routing accuracy over Valhalla and OSRM. |
| **Pelias (MIT)** | Strong modular address parsing (libpostal), but higher multi-container/Elasticsearch operational complexity than regional Photon 1.3.0. | Photon 1.3.0 fails UK house-number or postcode recall targets on Lancaster. |
| **Commercial APIs (Google / Mapbox / Stadia / HERE)** | Rider search/route privacy leakage, caching restrictions (Google 30 d; Mapbox \$5/1k permanent storage), and per-trip unit economics. | Pilot drive tests show unacceptable peak-hour ETA bias without commercial live traffic. |

**Consequences:** Self-hosting derived OSM artefacts requires one EU VPS (\~€8.99/mo excl. VAT for beta) and visible OSM/ODbL attribution.

## **14\. Open questions and explicit maintainer approval gates**

> 1. **Gate 1 — Authorised Lancaster Boundary & Snap Threshold:** Approve the exact GeoJSON polygon for Lancaster (deciding whether Morecambe, Heysham, and M6 junctions are inside) and confirm the real max\_snap\_m limit replacing PR \#23's invented 50 m placeholder.  
> 2. **Gate 2 — Acceptable Benchmark Error Limits (Pre-Run):** Per GEO-02.md, set numeric p50/p95 thresholds for distance error, ETA error, and latency *before* executing WP3 benchmarks.  
> 3. **Gate 3 — Identical Endpoint & Route-Drift Policy:** Confirm whether identical pickup/dropoff returns a fixed refusal error (current recommendation) and define the maximum fare/distance drift tolerated between /v1/quote issuance and booking confirmation before forcing re-quote.  
> 4. **Gate 4 — Quote TTL & Idempotency Window:** Confirm quote expiry (e.g., 60–120 s) and retry idempotency key retention window in Rust Market.  
> 5. **Gate 5 — v3 Agreement Byte Layout Timing:** Decide whether WP5 (v3 private route commitment, which changes the DNA hash) lands inside GEO-02 immediately after WP4 or is deferred to a dedicated milestone so historical v2 testing stays isolated.  
> 6. **Gate 6 — Regional OSM Extract Scope:** Choose between clipping a tiny Lancaster/Lancashire extract (fastest builds, smallest RAM) vs. full England/Great Britain extract (required for cross-county trips) for local Docker Compose.  
> 7. **Gate 7 — PR \#22 Inspection & AUTH-01 Coordination:** Verify contents of open PR \#22 and wait for PRs \#14/\#16 to merge before modifying crates/int01 or root Cargo.toml/Cargo.lock.

## **15\. Primary-source bibliography with working URLs**

> 1. Valhalla Releases (v3.8.3, 2026-07-24) — https\://github.com/valhalla/valhalla/releases  
> 2. Valhalla Changelog (v3.8.0, 2026-07-06; v3.6.1, 2025-11-14) — https\://github.com/valhalla/valhalla/blob/master/CHANGELOG.md  
> 3. Valhalla Repository & MIT Licence — https\://github.com/valhalla/valhalla  
> 4. Valhalla Ecosystem (valhalla/rati, valhalla/RAD) — https\://github.com/valhalla  
> 5. Valhalla Route API Overview — https\://valhalla.github.io/valhalla/api/route/overview/  
> 6. OSRM (osrm-backend) Releases (v26.11.0, Nov 1, 2026\) — https\://github.com/Project-OSRM/osrm-backend/releases  
> 7. GraphHopper Repository (Apache-2.0) — https\://github.com/graphhopper/graphhopper  
> 8. GraphHopper Release Summary (secondary; verify tag on GitHub) — https\://en.wikipedia.org/wiki/GraphHopper  
> 9. Photon Releases (v1.3.0, Aug 7, 2026\) — https\://github.com/komoot/photon/releases  
> 10. Photon Changelog (OpenSearch cutover 1.0.0, postcodes 1.3.0) — https\://github.co\[span\_80\](start\_span)\[span\_80\](end\_span)m/komoot/photon/blob/master/CHANGELOG.md  
> 11. Photon Repository & Hardware Requirements — https\://github.com/k\[span\_174\](start\_span)\[span\_174\](end\_span)omoot/photon  
> 12. OpenStreetMap Wiki — Photon — https\://wiki.openst\[span\_75\](start\_span)\[span\_75\](end\_span)reetmap.org/wiki/Photon  
> 13. Nominatim Releases (v5.0–v5.3+ entrances & postcodes) — https\://github.com/osm-search/Nominatim/releases  
> 14. Nominatim Usage Policy Redirect — https\://wiki.openstreetmap.org/wiki/Nominatim\_usage\_policy  
> 15. Pelias Repository (MIT) — https\://github.com/pelias/pelias  
> 16. OpenStreetMap Wiki — Pelias — htt\[span\_51\](start\_span)\[span\_51\](end\_span)ps://wiki.openstreetmap.org/wiki/Pelias  
> 17. Uber DeepETA Summary — https\://www\.louisbouchard.ai/uber-deepeta/  
> 18. Hetzner Cloud Cost-Optimized Plans & EU GDPR — https\://www\.hetzner.com/cloud/cost-optimized/ and https\://www\.hetzner.com/cloud/  
> 19. Hetzner Cloud 2026 Pricing Snapshot (Dec 1, 2026\) — https\://vpsdex.com/en/acti\[span\_53\](start\_span)\[span\_53\](end\_span)vity/hetzner-cloud-pricing-2026/  
> 20. Stadia Maps Pricing (2026) — https\://stadiamaps.com/pricing/  
> 21. Hosted Geocoding API Comparison & Permanent Storage Rules (Nov–Dec 2026\) — https\://geolith.app/compare and https\://geolith.app/features/permanent\[span\_45\](start\_span)\[span\_45\](end\_span)-storage  
> 22. h3o 0.11.2 Documentation — https\://docs.rs/crate/h3o/0.11.2  
> 23. Internal Huber sources inspected: ADR-005-geospatial-stack.md, GEOSPATIAL\_DISCOVERY.md, GEO-02.md, PR \#17 review, PR \#23 (crates/huber-geo), and R01–R04 reports.

## **Engineering handoff package (for Claude Code and Codex)**

> * **Recommended stack:** Valhalla 3.8.3 (MIT) \+ regional Photon 1.3.0 (Apache-2.0, OpenSearch, Java 21+) \+ Protomaps PMTiles (BSD-3/CC0) \+ existing h3o 0.11.2 (BSD-3).  
> * **Dependencies:** Keep huber-geo free of new third-party packages for core rules; add reqwest (rustls-tls, strict connect/read timeouts, no redirects) inside a separate live-adapter crate/module so recorded CI builds stay lean. Enforce cargo deny bans on RSALv2, SSPLv1, AGPL-3.0, and CC-BY-NC-SA-4.0.  
> * **Rust interfaces & adapters:** Reuse Router (route(from, to)) and Geocoder (search(text, area), reverse(point)) from crates/huber-geo (PR \#23). Implement ValhallaRouter (normalising float metrics into exact integer metres/seconds via ceil(), checking snap distance, attaching engine\_version \+ osm\_data\_version) and PhotonGeocoder (filtering to ServiceArea bbox, mapping properties to labelled candidate points).  
> * **HTTP/API contract considerations:** Expose Market-owned POST /v1/geocode/search, POST /v1/geocode/reverse, and POST /v1/quote (market\_id, selected\[span\_9\](start\_span)\[span\_9\](end\_span)\_pickup, dropoff, idempotency\_key). Return quote\_id, expires\_at, integer distance\_m/duration\_s, total\_minor, geometry (polyline6/GeoJSON), provider\_version, osm\_data\_version, and traffic\_mode: "none". Return fixed machine-readable error codes with HTTP 400/422/503 on failure.  
> * **Reuse & file touchpoints:** Reuse PR \#18 contract samples and PR \#23 crates/huber-geo without overwriting open PRs. Future edits post-AUTH-01 merge: crates/int01/ (route/quote handlers), src/services/booking.ts (replace unused GeoPorts sketch), existing request UI component (search box \+ pin drag \+ OSM attribution), docs/architecture/decisions/ADR-005-geospatial-stack.md, fixtures/lancaster-service-area.geojson, and infra/geo/ Docker Compose.  
> * **Privacy & security invariants:** Zero coords/addresses/salts in public DHT, logs, or Git. Do not log Debug\[span\_21\](start\_span)\[span\_21\](end\_span) output of points/routes. Enforce ServiceArea on both requested and snapped endpoints. Never fall back to straight-line distance labelled as road ETA. Keep v2 verifier passing alongside any future v3 agreement.  
> * **Minimum passing & fault-injection tests:** PR \#18 positive/negative samples decode/reject; recorded Lancaster 5,200 m / 840 s yields 1295 minor units in Rust and TypeScript; all 17 failure codes \+ unreadable JSON \+ 5200.0 float string \+ drift \> 1% \+ 1 m \+ snapped point outside area yield **no quote**; stopped container / timeout / HTTP 500 returns explicit error; ≥100 directed Lancaster journeys emit p50/p95 report.  
> * **Benchmark commands (outline):**  
>   osmium extract \-p fixtures/lancaster-service-area.geojson \\  
>     england-latest.osm.pbf \-o data/lancaster.osm.pbf  
>   sha256sum data/lancaster.osm.pbf \> data/lancaster.osm.pbf.sha256  
>   docker compose \-f infra/geo/docker-compose.yml up \-d  
>   cargo run \--release \-p huber-geo-bench \-- \--area lancaster \--corpus fixtures/lancaster-112.jsonl

> * **Independent vs. gated work packages:** *Independent now:* WP2 benchmark harness & Lancaster corpus (once polygon approved), PR \#18/\#23 review, ADR-005 PR draft. *Must wait:* crates/int01 Market wiring (wait for AUTH-01 PRs \#14/\#16), WP4 UI live hookup (wait for WP3 sign-off), WP5 v3 signed route bytes (wait for WP4 \+ maintainer approval).  
> * **Stop/Go conditions:** **STOP** if provider failure ever yields a synthetic/straight-line quote, if coordinates appear in logs/DHT, or if snapped endpoints outside ServiceArea are priced. **GO** for WP4 once WP3 records measured Lancaster p50/p95 tables meeting maintainer-approved limits.

## **Final decision framework**

| Dimension | Option A — Minimal Experimental Stack | Option B — Local Marketplace Technical Beta | Option C — Future Multi-Market Architecture |
| :---- | :---- | :---- | :---- |
| **Scope** | Local Docker Valhalla 3.8.3 \+ Photon 1.3.0 \+ synthetic GEO-01 drivers (Lancaster only). | Single-city self-hosted stack on EU VPS (e.g., Hetzner CX33) supporting real-device GPS, road ETAs, Auth, and SQLCipher vaults. | Multiple independent city cooperatives, federated DNA cloning, HA Valkey 9.2 \+ 3-node openraft witness, CDN tiles, optional live-traffic overlays. |
| **Engineering Complexity** | **Low** — builds directly on PR \#18/\#23 and local Compose. | **Moderate** — adds TLS proxy, zero-log config, backups, real-GPS checks, monitoring. | **High** — distributed consensus, federation (TOMP-API 2.0), BFT/threshold ops. |
| **Data Privacy** | Highest (local loopback only, synthetic riders/drivers). | High (self-hosted EU/UK VPS, RAM-only presence, zero third-party search leakage). | Strongest institutional isolation across independent operators. |
| **Monthly Infra Cost** | €0 (developer laptop / CI). | **\~€8.99–€16.49/mo** excl. VAT (Hetzner CX33–CX43, incl. IPv4). | Hundreds of €/mo+ across HA clusters, EdgeNodes, KYC & 24/7 safety desk. |
| **Maintenance & Risk** | Minimal; derived OSM rebuilds manual. | Manageable for 1 operator; risk of single-node downtime and uncalibrated peak-hour ETA bias. | High operational burden; premature before single-city PMF. |
| **Scalability** | Developer/benchmark only (no public load). | Dozens to low hundreds of concurrent drivers (ESTIMATE, load-test required). | Thousands of drivers across independent metros. |

**Recommended choice for Huber's next milestone:** Execute **Option A immediately** to complete GEO-02 WP2–WP4 deterministically on Lancaster with zero cloud spend, while keeping all interfaces ready for **Option B** as the subsequent single-city real-device beta milestone. Defer **Option C** until more than one independent city operator or \>300 simultaneous drivers justify the operational overhead.

#### **Works cited**

1\. Releases · valhalla/valhalla \- GitHub, https\://github.com/valhalla/valhalla/releases 2\. Valhalla \- Open Source Routing Engine for OpenStreetMap \- GitHub, https\://github.com/valhalla/valhalla 3\. Photon \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Photon 4\. photon/CHANGELOG.md at master \- komoot \- GitHub, https\://github.com/komoot/photon/blob/master/CHANGELOG.md 5\. valhalla/CHANGELOG.md at master \- GitHub, https\://github.com/valhalla/valhalla/blob/master/CHANGELOG.md 6\. Releases · Project-OSRM/osrm-backend \- GitHub, https\://github.com/Project-OSRM/osrm-backend/releases 7\. GraphHopper \- Wikipedia, https\://en.wikipedia.org/wiki/GraphHopper 8\. GitHub \- graphhopper/graphhopper: Open source routing engine for, https\://github.com/graphhopper/graphhopper 9\. Pricing Plans for Maps, Geocoding, & Routing APIs \- Stadia Maps, https\://stadiamaps.com/pricing/ 10\. komoot/photon: an open source geocoder for openstreetmap data, https\://github.com/komoot/photon 11\. Releases · osm-search/Nominatim \- GitHub, https\://github.com/osm-search/Nominatim/releases 12\. Compare geocoding APIs: Google, Mapbox, Geoapify \| geolith, https\://geolith.app/compare 13\. Store geocoding results permanently \| geolith, https\://geolith.app/features/permanent-storage 14\. Cloud-hosting provider for developers & teams, https\://www\.hetzner.com/cloud/ 15\. secure vps hosting made in germany \- Hetzner, https\://www\.hetzner.com/cloud-made-in-germany/ 16\. Hetzner Cloud Pricing 2026 \| CX22, CX23 & IPv4 Costs \- VPSDEX, https\://vpsdex.com/en/activity/hetzner-cloud-pricing-2026/ 17\. Overview \- Valhalla Docs, https\://valhalla.github.io/valhalla/api/route/overview/ 18\. Releases · komoot/photon \- GitHub, https\://github.com/komoot/photon/releases 19\. Nominatim usage policy \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Nominatim\_usage\_policy 20\. Pelias is a modular open-source geocoder using Elasticsearch., https\://github.com/pelias/pelias 21\. Pelias \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Pelias 22\. Cheap cloud-hosting – low vps prices for developers \- Hetzner, https\://www\.hetzner.com/cloud/cost-optimized/ 23\. How Uber uses AI to serve you better \- Louis-François Bouchard, https\://www\.louisbouchard.ai/uber-deepeta/