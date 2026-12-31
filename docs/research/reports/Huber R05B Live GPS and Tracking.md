# **Huber R05B — Live GPS, Authenticated Driver Presence and Private Real-Time Tracking Engineering Research**

**Report Designation:** R05B · **Research Date:** 31 December 2026 · **Target Milestones:** GEO-03 (Authenticated Real-Device Presence) and RT-01 (Private Live Tracking), aligned with GEO-02, AUTH-01, SEC-02, REL-01, and MOBILE-01 · **Pinned Snapshots:** ConorTttttt/Huber (fe96dfc7167fa1800d935faf995b2eb5d6fcc3a8) and ConorTttttt/holochain-moq (15d9fd39838fb8bc427a2483577719189d71fac6).  
To move Huber from synthetic coordinates to real-device GPS and private live tracking without compromising its ten architectural invariants, the engineering team should execute **Option A (Synthetic Real-Time Location Prototype)** immediately behind replaceable Rust ports, advance to **Option B (Controlled Real-Device Technical Beta)** using an **end-to-end encrypted WebSocket relay (XChaCha20-Poly1305 \+ per-ride ephemeral X25519 keys)** as the primary RT-01 transport, and defer **holochain-moq** to an optional MoqRealtimeTransport adapter gated on local source inspection and physical-handset NAT, UDP-blocking, and battery benchmarks (**ENGINEERING RECOMMENDATION**). Driver availability (**GEO-03**) must remain strictly decoupled from booking exclusivity inside the Rust Market's in-memory h3o Resolution-8 index—bound to single-active authenticated shift sessions and coarse pre-booking disclosure—while **RT-01** must treat live tracking as strictly ephemeral, ride-grant-scoped, latest-value-only telemetry that never touches the public Holochain DHT and never alters booking or payment state (**ENGINEERING RECOMMENDATION**).  
**Mandatory Evidence and Access Disclosure:** Direct raw-file retrieval from GitHub for ConorTttttt/Huber and ConorTttttt/holochain-moq was unavailable during this investigation. Consequently, all codebase-specific findings rely strictly on the pinned 31 December 2026 repository source packs, the complete R05 geospatial report, and the prior REUSE\_ASSESSMENT.md audit (fba4ccf0e11b9840d1f0fa6636d5450fe56fb1e5). Uninspected files are catalogued explicitly in Section 2.2 and Section 9.1, and every holochain-moq module whose current lines could not be directly verified is marked cannot verify pending local checkout. No live GPS drive tests, handset battery profiles, or transport latency benchmarks were executed in this study; all performance thresholds are explicitly labelled as provisional targets or attributed literature values. Every major claim carries one of six epistemic tags: VERIFIED SOURCE FACT, REPOSITORY OBSERVATION, EMPIRICALLY MEASURED RESULT, ESTIMATE, ENGINEERING RECOMMENDATION, or UNVERIFIED ASSUMPTION.

## **1\. Executive summary**

Transitioning Huber from simulated vehicles to physical Android and iOS handsets exposes five unresolved engineering failure modes that earlier research reports (R01–R05) flagged but left open: operating-system termination of background GPS pipelines, pre-booking driver harvesting through coarse discovery endpoints, conflation of peer transport identity with ride-specific authorisation in holochain-moq, hardware keystore elliptic-curve incompatibility with Holochain's Ed25519 keys, and mandatory Data Protection Impact Assessment (DPIA) obligations under UK GDPR and the Data (Use and Access) Act 2025 (ENGINEERING RECOMMENDATION).  
To resolve these failure modes safely, Huber's runtime must partition location processing across five isolated trust zones connected by four explicitly typed channels (ENGINEERING RECOMMENDATION). First, the **Driver Device** (owning GNSS acquisition and phone-held key custody) sends authenticated shift presence solely to the **Rust Market Authority** over TLS. Second, the **Rust Market Authority** (holding authoritative booking locks, the RAM-only H3 presence index, and self-hosted Valhalla routing) exchanges only coarse availability summaries, road quotes, and signed RideLocationGrants with the **Rider Device** (running MapLibre UI and ephemeral ride keys). Third, once a booking is confirmed, Driver and Rider exchange an **Encrypted Ride Stream** through an untrusted **Zero-Knowledge Tracking Relay** that holds strictly one overwriteable latest-value ciphertext slot per active ride. Fourth, the **Holochain DHT** sits behind a strict zero-live-GPS boundary, receiving only bilateral signed agreement anchors and never live coordinates, street addresses, or linkable ride stream identifiers.

| Decision Area | Recommended Architecture (Initial Beta) | Epistemic Basis | Key Invariants Protected | Primary Reconsideration Trigger |
| :---- | :---- | :---- | :---- | :---- |
| **RT-01 Primary Transport** | **E2EE WebSocket Relay** (tokio-tungstenite / axum WS, TLS 1.3 \+ XChaCha20-Poly1305 E2EE, latest-value slot per ride) | ENGINEERING RECOMMENDATION | Invariants 3, 5, 7, 8, 9 | Measured handset tests show MoQ/QUIC cuts reconnect staleness ≥40% with 0% UDP-block lockout (via automatic fallback). |
| **Sister Project holochain-moq** | **Defer from critical path**; build optional MoqRealtimeTransport behind RealtimeTransport trait after local audit and Holochain 0.7.2/0.7.3 version reconciliation | ENGINEERING RECOMMENDATION / REPOSITORY OBSERVATION | Invariants 3, 5, 9 | Local audit confirms relay service completion, non-media raw-byte framing, DHT-ad removal, and Market-grant revocation. |
| **GEO-03 Presence and Discovery** | **Single-session authenticated in-memory h3o Res-8** index in Rust Market; Res-7 aggregate supply \+ server-computed quantized ETA pre-booking disclosure | ENGINEERING RECOMMENDATION / REPOSITORY OBSERVATION | Invariants 1, 4, 5, 8 | Fleet exceeds single-node Market capacity or multi-process HA requires ephemeral Valkey 9.2 AP presence store. |
| **Mobile Key Custody and Conductor** | **Phone-held signing keys** (Secure Enclave/StrongBox P-256 or TEE wrapping Ed25519 seeds) \+ **thin FFI / remote non-signing conductor** pending MOBILE-01 embedded tests | VERIFIED SOURCE FACT / ENGINEERING RECOMMENDATION | Invariants 2, 5, 10 | MOBILE-01 physical tests show embedded Holochain 0.7.x stays \<300–450 MB RAM and \<3%/h idle drain on low-memory iPhone. |
| **Road ETA and Map Matching** | **Valhalla 3.8.3** /route \+ **Meili** /trace\_route / /trace\_attributes (map\_snap, search\_radius ≤ 100 m) behind Market Router port; honest traffic-unaware range | VERIFIED SOURCE FACT / ENGINEERING RECOMMENDATION | Invariants 1, 6, 9 | Lancaster drive benchmarks show unacceptable peak-hour ETA bias requiring a licensed live-traffic overlay. |
| **Immediate Next Step** | **Option A (Synthetic Prototype)** using recorded GPX/JSONL tracks, authenticated synthetic shift sessions, and E2EE WebSocket relay in existing web UI | ENGINEERING RECOMMENDATION | All 10 Invariants | Completion of Option A negative tests, SEC-02 session enrolment, and MOBILE-01 diagnostic Swift/Kotlin shells. |

### **Verification of mandatory architectural invariants**

Every engineering design in this report upholds Huber's ten invariants (REPOSITORY OBSERVATION):

> 1. **Single booking authority:** Only the Rust Market confirms, holds, cancels, or completes bookings; neither GEO-03 presence nor RT-01 relays hold booking locks.  
> 2. **Holochain accountability scope:** Holochain handles agent identity, bilateral signed agreements, participant evidence, and accountability—never booking exclusivity.  
> 3. **Zero live GPS on DHT:** Live coordinates, street addresses, and linkable ride-specific stream announcements are strictly prohibited on the Holochain DHT.  
> 4. **Coarse pre-booking privacy:** Unmatched riders never receive raw driver coordinates or persistent trackable driver identifiers.  
> 5. **Authenticated sessions:** Every presence observation and tracking sample requires an authenticated, authorised, session-bound credential.  
> 6. **Non-authoritative tracking:** Arrival, start, completion, cancellation, and payment are never decided solely by live GPS streams.  
> 7. **Failure isolation:** Loss of GPS, relay crashes, or stalled subscribers degrade UI freshness visibly without modifying booking state.  
> 8. **Data minimisation:** Ephemeral RAM-only latest-value handling; zero GPS in logs, metrics, browser journals, backups, or routine vaults.  
> 9. **Replaceable providers:** Both geospatial routing (Router/Geocoder) and live tracking (RealtimeTransport) remain abstracted behind narrow Rust traits.  
> 10. **Verifiable v2 agreements:** Existing canonical v2 agreement verification remains intact.

## **2\. Current Huber implementation and integration gaps**

Distinguishing merged baseline functionality from open draft PRs, proposed specifications, and unexecuted experiments prevents GEO-03 and RT-01 work from colliding with active AUTH-01, GEO-02, SEC-02, REL-01, and MOBILE-01 deliverables.

### **2.1 Verified status of Huber milestones as of 31 December 2026**

| Workstream / Component | Repository Status | Epistemic Label | Implemented / Confirmed Facts | Remaining Gaps Blocking Live GPS and Tracking |
| :---- | :---- | :---- | :---- | :---- |
| **GEO-01 Synthetic Presence** (crates/int01/src/lib.rs, GEOSPATIAL\_DISCOVERY.md) | Merged on baseline (fe96dfc7) | REPOSITORY OBSERVATION | In-memory PresenceStore using h3o 0.11.2 (BSD-3-Clause) at H3 Resolution 8; exclusive 30 s TTL (sample\_ts \+ 30); monotonic sequence and timestamp watermarks; expanding disk searches at 1, 2, 4, and 8 km (generic cap 20 km) seeking 3 drivers; finite coordinate validation. | Accepts unauthenticated synthetic actor IDs; browser may currently observe precise synthetic driver positions; ranks by spherical Haversine metres rather than road ETA; lacks shift-epoch fencing and single-device enforcement. |
| **GEO-02 Road Routing and Geocoding** (crates/huber-geo, PR \#18, PR \#23) | Partly merged / open draft PRs | REPOSITORY OBSERVATION | Rust Router and Geocoder traits, recorded fixture adapters, local experimental provider infrastructure, and strict contract decoding merged or in draft PRs; R05 recommends Valhalla 3.8.3 \+ Photon 1.3.0. | Live Market quote wiring (WP4) not yet demonstrated; authorised Lancaster ServiceArea polygon and max\_snap\_m cap await maintainer sign-off; no Meili map-matching adapter yet. |
| **AUTH-01 Authority Durability** | WP1–WP2 merged; later WPs pending | REPOSITORY OBSERVATION | Authority durability packages active; root Cargo.toml and Cargo.lock ownership coordinated around AUTH-01 PRs (\#13, \#14, \#16). | Independent rollback witness and client history floors remain future packages; single-host Market cannot yet defeat a malicious operator rollback. |
| **SEC-02 Identity Custody** (SEC-02.md, AGENT\_KEY\_CUSTODY.md) | Proposed spec; unapproved policy | REPOSITORY OBSERVATION | Specifies independent agent/certificate key creation, signed operator enrolment (marketplace, agent, certificate fingerprint, nonce, expiry), certificate rotation, and identity succession. | No final key-custody or stuck-ride adjudication policy approved; single machine administering multiple agents is not independent custody; GEO-03 and RT-01 require an interim session-binding contract. |
| **REL-01 Runtime Reliability** | WP1 merged; soak/fault WPs pending | REPOSITORY OBSERVATION | Correlated runtime diagnostics merged; distinguishes benign internal SQLite lock retries from user-visible zome failures. | Repeated conductor loss, relay outage, and soak tests not yet executed. |
| **MOBILE-01 Native Clients** (MOBILE-01.md, ADR-004) | Proposed; no physical tests run | REPOSITORY OBSERVATION | Plans Kotlin/Jetpack Compose and Swift/SwiftUI diagnostic apps over a shared Rust FFI core. | Embedded-versus-remote conductor unresolved; zero physical-device measurements exist; Ed25519 hardware keystore limits must be accommodated. |
| **GEO-03 and RT-01** (RT-01.md, ADR-003, ADR-006) | Proposed specs only | REPOSITORY OBSERVATION | RT-01.md defines open(grant), publish(sample), latest(), close(), per-ride keys, latest-value delivery, and experimental timing defaults (3 s update, 10 s stale, 30 s hide, stop on dispute). | Zero prototype Rust implementation for authenticated driver presence, Market tracking grants, E2EE tracking envelope, or WebSocket/MoQ adapters. |

### **2.2 Explicit list of unaccessed repository files and dependent conclusions**

Because direct GitHub blob fetches returned access failures in this environment, the following committed files could not be read verbatim:

> * **Huber (fe96dfc7167fa1800d935faf995b2eb5d6fcc3a8):** crates/int01/src/lib.rs, crates/huber-core/src/lib.rs, int02/protocol/src/lib.rs, docs/development/specs/RT-01.md, docs/development/specs/GEO-02.md, docs/development/specs/SEC-02.md, docs/development/specs/MOBILE-01.md, docs/architecture/GEOSPATIAL\_DISCOVERY.md, docs/architecture/THREAT\_MODEL.md, docs/architecture/REUSE\_ASSESSMENT.md, docs/architecture/decisions/ADR-003-location-privacy.md, docs/architecture/decisions/ADR-006-realtime-transport.md, Cargo.toml, and Cargo.lock.  
> * **holochain-moq (15d9fd39838fb8bc427a2483577719189d71fac6):** README.md, ARCHITECTURE.md, PROTOCOL.md, Cargo.toml, Cargo.lock, and all source and test files under crates/realtime/, crates/protocol/, crates/node/, crates/hdk-bridge/, dna/, and crates/holochain-e2e/.

Four conclusions depend directly on local file verification before modifying code: (1) exact existing Rust struct and field identifiers inside crates/int01/src/lib.rs and int02/protocol/src/lib.rs; (2) exact workspace dependency versions and Holochain/HDK patch alignment between Huber (0.7.2 per pack summary) and holochain-moq (Cargo.lock at 15d9fd39); (3) whether holochain-moq embeds media-frame assumptions inside crates/realtime/src/publish.rs or live.rs that block zero-dependency binary GPS framing; and (4) exact existing ADR-003 and ADR-006 wording prior to drafting amendments. All Rust interfaces in Section 14 are therefore explicitly labelled as **proposed contracts** designed to wrap or extend the summarized int01 and RT-01 abstractions without breaking existing types.

## **3\. Real-world GPS acquisition architecture**

Real smartphone positioning is a noisy, intermittently stalled sensor-fusion pipeline rather than a continuous stream of exact points. Treating raw handset coordinates or device wall clocks as authoritative truth produces phantom driver availability, oscillating pickup ETAs, and spurious shift expiries (ENGINEERING RECOMMENDATION).

### **3.1 Positioning modalities, receiver physics, and edge-case handling**

Modern smartphones fuse multi-constellation GNSS (GPS, Galileo, GLONASS, BeiDou), Wi-Fi BSSID/RTT fingerprinting, cellular tower trilateration, and inertial sensors (accelerometer, gyroscope, magnetometer, barometer) behind platform fused location services (FusedLocationProviderClient on Android and Core Location on iOS) (VERIFIED SOURCE FACT). In open sky, GNSS dominates horizontal accuracy; indoors or under heavy urban cover, fused providers automatically blend Wi-Fi and cellular fixes, causing horizontal uncertainty to expand dramatically.  
Cold-start Time to First Fix (TTFF) is the dominant energy trap in mobile GNSS management. IoT GNSS engineering analyses citing ESA Navipedia note that when ephemeris data expires (after 2–4 hours offline, or after moving \>100 km while powered down), a cold start requires 30 seconds to several minutes—up to 12.5 minutes for a full almanac download without assistance—while drawing 25–40 mA (VERIFIED SOURCE FACT — engineering blog summary citing ESA Navipedia). Assisted GNSS (AGNSS) pre-loads ephemeris over cellular data in 2–5 seconds, reducing acquisition to warm starts (\~30–35 s) or hot starts (1–5 s), while multi-constellation tracking reduces cold-start TTFF by 30–50% (VERIFIED SOURCE FACT — engineering blog summary). At a representative 30 mA receiver draw, a single 60-second cold start consumes 0.50 mAh compared to 0.025 mAh for a 3-second hot start—a 20× per-fix energy penalty (ESTIMATE / blog calculation). Aggressively powering GNSS completely off between 15-second idle driver heartbeats is therefore counterproductive; keeping the fused receiver warm or leveraging OS motion gating preserves both fix freshness and battery life (ENGINEERING RECOMMENDATION).  
Dual-frequency L1+L5 GNSS introduces a sharp accuracy-versus-power trade-off across phone tiers. According to GNSS technical tutorials and vendor engineering documentation (u-blox, Quectel), single-band L1 achieves roughly 2–5 m in clear sky whereas dual-band L1+L5 achieves 1–2 m and improves urban horizontal accuracy by 20–40% by rejecting multipath reflections off buildings. Even with dual-band silicon, deep urban canyons still trigger spikes up to \~30 m (and up to 53 m on single-band urban multipath, as cited in R01/R05), while smartphone L5 carrier-to-noise ratio averages \~3 dB-Hz below L1 in weak-signal zones. Empirically, an arXiv smartphone power study comparing a dual-frequency Xiaomi Mi 8 against a single-frequency Redmi Note 7 measured **37% higher GNSS power consumption outdoors** (318 ± 32 mJ vs. 232 ± 20 mJ per update) and **28% higher power indoors** (321 ± 28 mJ vs. 251 ± 23 mJ) (EMPIRICALLY MEASURED RESULT). Although newer 7 nm GNSS receivers reduce silicon draw substantially—Broadcom's September 2021 BCM4778 press release cites 4 mW for L1-only versus 6 mW for simultaneous L1+L5 (VERIFIED SOURCE FACT — vendor datasheet)—low-memory budget handsets still exhibit higher relative drain under continuous GNSS duty cycles.  
Operational edge cases require explicit client-side quality gating rather than silent interpolation (ENGINEERING RECOMMENDATION). In tunnels, underground car parks, and covered indoor pickup zones, GNSS fails and fused providers either stop delivering fixes or fall back to Wi-Fi/cell estimates with 80–1,500 m horizontal accuracy. Huber clients must report the honest horizontal\_accuracy\_m and allow staleness banners to engage rather than fabricating synthetic movement. On multi-level junctions and parallel feeder roads, raw 2D points without speed or heading cause severe map-matching jumps, so clients should always attach speed\_cm\_s and bearing\_deg\_x10 when available (and suppress noisy random bearings when stationary at \<0.8 m/s, combining OS motion detection with a \~10 m stationary displacement hysteresis while still sending liveness heartbeats before the 30-second TTL expires).  
Crucially, phone wall-clock timestamps (Location.time / CLLocation.timestamp) are completely untrustworthy for TTL expiry or anti-replay enforcement because users can alter system clocks and automatic NTP or timezone adjustments jump non-monotonically (VERIFIED SOURCE FACT). Every Huber observation must therefore pair the device UTC estimate (observed\_at\_ms) with a monotonic boot-relative clock (device\_monotonic\_ns, sourced from Location.elapsedRealtimeNanos on Android and mach\_continuous\_time / uptime delta on iOS), a strictly increasing seq: u64 scoped to shift\_epoch, and an authoritative **server-assigned received\_at\_ms** on the Market. Because Android developer reports show getLastLocation() can stamp stale cached fixes close to current elapsedRealtimeNanos, driver apps must strictly use requestLocationUpdates with setMaxUpdateAgeMillis(0) rather than polling cached locations. Finally, if a **driver** grants only Approximate / Reduced Accuracy mode or revokes permission mid-shift, the app must immediately pause dispatch availability (DegradedPermission), whereas a **passenger** in Approximate or denied mode can still search an address and manually confirm a draggable pickup pin (ENGINEERING RECOMMENDATION).

### **3.2 Canonical observation fields and sensitivity classification**

Every real GPS sample (LocationObservation, full Rust schema in Section 14.1) separates kinematic telemetry, clocks, session scope, and quality flags under strict redaction rules (ENGINEERING RECOMMENDATION):

| Field Group | Fields | Sensitivity | Allowed Storage / Logging | Never Allowed In |
| :---- | :---- | :---- | :---- | :---- |
| **Precise Kinematics** | lat\_e7, lon\_e7, horizontal\_accuracy\_m, speed\_cm\_s, bearing\_deg\_x10 | **HIGH (Personal Data)** | Transient RAM only (Market H3 index ≤30 s TTL; RT-01 E2EE payload in flight; optional Valhalla loopback call) | Public Holochain DHT, application logs (Debug redacted\!), Prometheus metrics, crash dumps, reverse-proxy access logs, routine SQLCipher vaults |
| **Clocks and Ordering** | observed\_at\_ms, device\_monotonic\_ns, received\_at\_ms (server-set), seq, shift\_epoch | **MEDIUM (Timing Metadata)** | RAM presence/watermark state; aggregate latency histograms only (no per-driver raw timestamps) | Public DHT, unauthenticated endpoints |
| **Session and Identity** | schema\_version, market\_id, session\_id, driver\_agent\_id (server-derived from token), device\_instance\_id | **HIGH (Linkable Identity)** | Authenticated Market session table (ephemeral RAM); never exposed raw to browsing riders | Pre-booking discovery responses, public DHT stream advertisements |
| **Quality and Integrity Flags** | is\_fused, is\_stationary, is\_approximate\_permission, os\_mock\_reported, external\_accessory | **MEDIUM (Security Signal)** | Ephemeral validation pipeline; aggregate anomaly counters (strip exact coordinates before logging alerts) | Rider UI payloads, public DHT |

## **4\. Android location and background-lifecycle findings**

As of **31 December 2026**, Android's latest stable platform release is **Android 17** ("Cinnamon Bun", API level 37), succeeding **Android 16** (API level 36, released 10 June 2025); Google Play policy documentation explicitly cites targeting Android 17 (API level 37), while industry release trackers record Android 17 general availability on 16 June 2026 followed by QPR1 (September), QPR2 (November), and the December 2026 Pixel update (VERIFIED SOURCE FACT — Google Play policy & Android Developers; release dates via tech reporting). Huber's Android driver and rider clients must comply with foreground-service hardening across Android 13–17 and Google Play's 2026–2027 location policy updates.

### **4.1 Platform APIs, permissions, and 2026–2027 Google Play policy requirements**

Huber must enforce sharply separated permission profiles for riders versus drivers (VERIFIED SOURCE FACT / ENGINEERING RECOMMENDATION). The **rider app** never requires ACCESS\_BACKGROUND\_LOCATION or a location Foreground Service (FGS). Under Google Play's **Minimum Scope for Location Access** policy announced **15 April 2026**—with Play Console declarations opening in **December 2026** and mandatory enforcement beginning **27 January 2027** (60-day self-extensions available)—apps targeting **Android 17 (API 37)+** must use the **Android Location Button** (onlyForLocationButton manifest flag) for one-time transactional location lookups such as centring the pickup map or searching nearby (VERIFIED SOURCE FACT). Riders who decline location entirely can still type an address into Photon and drag the map pin manually.  
Conversely, the **driver app** requires continuous positioning while navigating or screen-locked during an active shift, justifying ACCESS\_FINE\_LOCATION (paired with ACCESS\_COARSE\_LOCATION), FOREGROUND\_SERVICE, FOREGROUND\_SERVICE\_LOCATION, and POST\_NOTIFICATIONS (Android 13+) (VERIFIED SOURCE FACT). Crucially, Huber can support continuous driver shifts using a foregroundServiceType="location" FGS **without** requesting ACCESS\_BACKGROUND\_LOCATION—provided the driver always initiates the shift by tapping "Go Online" inside a visible foreground Activity (VERIFIED SOURCE FACT). Avoiding ACCESS\_BACKGROUND\_LOCATION eliminates Google Play's highest-friction review barrier while preserving full shift reliability when started in the foreground (ENGINEERING RECOMMENDATION).  
Three Play Console compliance rules directly constrain Huber's Android release (VERIFIED SOURCE FACT):

> 1. **Precise Location Declaration (December 2026 / deadline 27 January 2027):** Required for any app declaring ACCESS\_FINE\_LOCATION, demonstrating why coarse location and the Android Location Button cannot satisfy continuous driver dispatch and pickup tracking.  
> 2. **Foreground Service Declaration (Android 14+):** Requires declaring location FGS usage, documenting user impact if deferred or interrupted, and submitting a demonstration video of the user-initiated trigger.  
> 3. **Removal of Geofencing as an Approved FGS Use Case:** Announced 15 April 2026 (preview effective 26 August 2026; listed under 27 January 2027 policy enforcement deadlines), Google Play prohibits justifying a location FGS for geofencing. Huber must keep all service-area and pickup-proximity checks server-side or inside an active navigation/shift FGS, never as a geofencing FGS (ENGINEERING RECOMMENDATION).

### **4.2 Foreground service restrictions (Android 13–17) and operating-state reliability**

Since Android 12 (API 31), launching an FGS from the background throws ForegroundServiceStartNotAllowedException outside narrow exemptions (VERIFIED SOURCE FACT). Android 14 (API 34\) mandates manifest android:foregroundServiceType="location", FOREGROUND\_SERVICE\_LOCATION, and granted runtime location permission prior to calling startForeground(), throwing MissingForegroundServiceTypeException or SecurityException otherwise (VERIFIED SOURCE FACT). Android 15 (API 35\) imposed 6-hour/24-hour execution limits on dataSync and mediaProcessing FGS types, prohibited BOOT\_COMPLETED receivers from launching six FGS types, and restricted the SYSTEM\_ALERT\_WINDOW background-start exemption to apps displaying an actively visible overlay (VERIFIED SOURCE FACT). Although location FGS is **not** subject to the 6-hour dataSync timeout, background starts remain blocked, and aggressive OEM power managers (Samsung, Xiaomi, Oppo/OnePlus) still terminate legitimate foreground services despite battery-optimisation exemptions (VERIFIED SOURCE FACT).

| Driver App Operating State (Android 13–17) | Continuous GPS Reliability | OS and OEM Platform Behaviour | Required Huber Engineering Behaviour |
| :---- | :---- | :---- | :---- |
| **1\. App foregrounded** | **High** (VERIFIED SOURCE FACT) | Full FusedLocationProviderClient cadence (PRIORITY\_HIGH\_ACCURACY), active network socket. | Stream presence (15 s idle / 3 s active ride). |
| **2\. Screen locked (active location FGS)** | **Moderate–High** on Pixel/stock; **Degraded** on aggressive OEMs (VERIFIED SOURCE FACT) | Active location FGS \+ ongoing notification survives initial lock, but deep Doze (when stationary) or OEM killers can defer GNSS and network sockets. | Rely on FLP delivery wakelocks (held above PRIORITY\_PASSIVE); surface OEM battery-exemption checklist in driver onboarding; tolerate TTL expiry gracefully. |
| **3\. Driver switches apps (e.g., to external nav)** | **High** with active location FGS (VERIFIED SOURCE FACT) | Ongoing notification sustains foreground-service priority while another Activity is visible. | Keep location FGS active; never attempt a fresh FGS start while backgrounded. |
| **4\. Backgrounded with active authorised location FGS** | **High** unless OOM/OEM killed (VERIFIED SOURCE FACT) | Runs continuously until user ends shift, stops service via Task Manager, or OS kills process under severe RAM pressure. | Display persistent notification with clear status and one-tap "Pause / End Shift" action. |
| **5\. Battery Saver enabled** | **Low–Moderate** (VERIFIED SOURCE FACT) | Android throttles background networking and GNSS while screen is off; GPS may halt entirely while locked. | Detect PowerManager.isPowerSaveMode, display warning banner to driver, allow stale presence without breaking active rides. |
| **6\. User force-stops the app** | **Zero (Hard Stop)** (VERIFIED SOURCE FACT) | App enters Android **stopped state** (further hardened in Android 15): all services, alarms, and broadcasts cease until manual user launch. | Market presence expires naturally at 30 s TTL; confirmed bookings remain intact in Market; driver must manually reopen app to resume. |
| **7\. OS kills app process (OOM / OEM killer)** | **Interrupted** (VERIFIED SOURCE FACT) | Process terminates; background START\_STICKY restart cannot re-acquire while-in-use location access (Foreground service started from background can not have location access). | Do **not** assume silent recovery restores GPS. Prompt driver via high-priority notification (non-location payload) to tap and relaunch shift from foreground. |
| **8\. Device reboot / Permission revoked** | **Zero until user action** (VERIFIED SOURCE FACT) | BOOT\_COMPLETED cannot reliably restart while-in-use location FGS; revoking fine location or switching to Approximate invalidates FGS prerequisites. | Fail closed: call stopSelf(), pause local shift state, notify Market if online, display remediation UI. |

### **4.3 Android driver location permission and shift state machine**

`stateDiagram-v2`  
    `[*] --> LoggedOut`  
    `LoggedOut --> ReadyOffline: Authenticated (SEC-02 session)`  
    `ReadyOffline --> CheckingPermissions: Driver taps Go Online (Foreground Activity)`  
    `CheckingPermissions --> PermissionBlocked: Denied / Approximate Only / Location Services Off`  
    `PermissionBlocked --> CheckingPermissions: User grants Fine Location & Notifications`  
    `CheckingPermissions --> StartingFGS: Fine Location + Notifications + GPS Ready`  
    `StartingFGS --> OnlineAcquiringFix: startForeground(location) succeeded`  
    `StartingFGS --> ReadyOffline: SecurityException / FGSStartNotAllowed`  
    `OnlineAcquiringFix --> OnlineAvailable: First valid non-mock fix (accuracy <= 40m)`  
    `OnlineAcquiringFix --> OnlineDegradedGPS: Fix timeout > 30s or accuracy > 40m`  
    `OnlineAvailable --> OnlineDegradedGPS: Signal loss / Tunnel / Mock detected`  
    `OnlineDegradedGPS --> OnlineAvailable: Valid non-mock fix restored`  
    `OnlineAvailable --> ActiveRideTracking: Market confirms ride + issues RideLocationGrant`  
    `OnlineDegradedGPS --> ActiveRideTracking: Market confirms ride (tracking starts stale)`  
    `ActiveRideTracking --> OnlineAvailable: Ride Completed or Cancelled (grant revoked)`  
    `ActiveRideTracking --> ShiftInterrupted: OS Kill / Force-Stop / Permission Revoked`  
    `OnlineAvailable --> ShiftInterrupted: OS Kill / Force-Stop / Permission Revoked / Battery Saver Kill`  
    `ShiftInterrupted --> CheckingPermissions: User reopens app in foreground (reconciles Market state)`  
    `OnlineAvailable --> ReadyOffline: Driver taps Go Offline (stopForeground + Market ShiftStop)`  
    `OnlineDegradedGPS --> ReadyOffline: Driver taps Go Offline`

## **5\. iOS location and background-lifecycle findings**

As of **31 December 2026**, Apple's current iOS release family is **iOS 26** (Apple Support documents iOS 26 with its Liquid Glass redesign; webstatus.dev confirms iOS 26.4 shipped on 24 March 2026 adding Safari WebTransport, and release-tracker data lists iOS 26.5 RC on 4 May 2026\) (VERIFIED SOURCE FACT — Apple Support & Web Platform Status; iOS 26.5 RC date via release tracker). Core Location's Swift Concurrency APIs—CLLocationUpdate.liveUpdates (iOS 17+), CLBackgroundActivitySession (iOS 17+), and CLServiceSession (iOS 18+)—form Apple's supported model for sustained driver tracking (VERIFIED SOURCE FACT).

### **5.1 Core Location execution rules and minimum OS baseline**

Setting Huber's minimum iOS deployment target to **iOS 18.0** enables a clean Swift Concurrency pipeline using CLServiceSession, CLLocationUpdate.liveUpdates(.automotiveNavigation), and CLBackgroundActivitySession without maintaining legacy delegate-based CLLocationManager state machines (ENGINEERING RECOMMENDATION). Official Apple Developer documentation specifies six binding execution constraints (VERIFIED SOURCE FACT):

> 1. **Background capability configuration:** The app target must enable Signing & Capabilities \-\> Background Modes \-\> **Location updates** (UIBackgroundModes: \["location", "remote-notification"\]), paired with transparent NSLocationWhenInUseUsageDescription strings.  
> 2. **Suspension by default:** iOS suspends most apps shortly after moving to the background; while suspended, an app cannot execute code, transmit WebSocket frames, or process location updates (the OS merely queues updates until execution resumes).  
> 3. **Sustained background tracking with When In Use:** Holding an active CLBackgroundActivitySession alongside CLLocationUpdate.liveUpdates(.automotiveNavigation) instructs iOS not to suspend the app while location updates flow, displaying the blue status bar / Dynamic Island indicator. Using CLBackgroundActivitySession or CLLocationUpdate implicitly requests When In Use authorisation unless NSLocationRequireExplicitServiceSession is set in Info.plist.  
> 4. **Foreground creation of C\[span\_111\](start\_span)\[span\_111\](end\_span)LServiceSession:** CLServiceSession(authorization: .whenInUse) (or .always, which requires mandatory user transparency notice and faces stricter App Review scrutiny) **must** be created while the app is in the foreground.  
> 5. **OS termination and background relaunch:** iOS may terminate any background app at any time to reclaim RAM (Jetsam). If terminated while receiving updates, the app must immediately recreate CLServiceSession and restart location APIs upon background relaunch to resume queued updates—and must **never** start location services at launch if authorisation status is .notDetermined.  
> 6. **Known Dynamic Island indicator bug:** Apple Developer Forum reports document a reproducible physical-iPhone defect in which installing a new app build over an active CLBackgroundActivitySession leaves the blue Dynamic Island indicator stuck permanently even after calling invalidate() and force-quitting, clearing only after reboot (VERIFIED SOURCE FACT — Apple Developer Forum report). Huber's beta instructions must advise drivers to end active shifts cleanly before installing TestFlight updates (ENGINEERING RECOMMENDATION).

### **5.2 Platform assumptions, iOS-vs-Android policies, and safe stale recovery**

Huber **can** assume continuous 3–15 s GPS updates on iOS while the driver switches apps or locks the screen **only** when full accuracy is granted, CLServiceSession and CLBackgroundActivitySession were started in the foreground, Low Power Mode has not throttled background networking, and memory stays safely below Jetsam ceilings (VERIFIED SOURCE FACT / ENGINEERING RECOMMENDATION). Huber **cannot** assume uninterrupted tracking if the handset hits Jetsam memory pressure (especially on 3–4 GB iPhones), if the driver **force-quits** (swipes up) the app in the App Switcher (exact iOS 26.x restart behaviour under force-quit must be verified physically under Section 13; Huber must assume force-quit halts live streams until manual reopen), if Reduced Accuracy is enabled (forcing shift pause unless temporary full accuracy is granted), or if silent push notifications (content-available: 1\) are counted on to wake a killed app (ENGINEERING RECOMMENDATION).  
Separate client operational policies are therefore necessary for iOS versus Android drivers, while the Rust Market remains platform-agnostic (ENGINEERING RECOMMENDATION). Android drivers manage a persistent FGS notification and OEM battery-exemption checklist; iOS drivers rely on the blue Dynamic Island indicator, avoid swiping away the app during shifts, and implement fast background-relaunch reconciliation (CLServiceSession recreation only if Market confirms an active shift or ride). On both platforms, any \>30 s OS-induced silence expires idle H3 availability automatically while preserving confirmed bookings with honest UI staleness indicators.

### **5.3 Comparison matrix 1: Android versus iOS location capabilities**

| Criterion | Android (API 33–37 / Android 13–17) | iOS (iOS 18–26) |
| :---- | :---- | :---- |
| **Core Location APIs** | FusedLocationProviderClient \+ LocationRequest.Builder (VERIFIED SOURCE FACT) | CLLocationUpdate.liveUpdates(.automotiveNavigation) \+ CLServiceSession \+ CLBackgroundActivitySession (VERIFIED SOURCE FACT) |
| **Benefits** | location FGS carries no 6-hour timeout (VERIFIED SOURCE FACT); native Location.isMock() on API 31+; granular interval and maxUpdateAgeMillis(0) controls. | Consistent hardware/OS power policy (no fragmented OEM killers); explicit OS relaunch contract if killed under memory pressure (VERIFIED SOURCE FACT). |
| **Risks** | Aggressive OEM power managers (Samsung, Xiaomi, Oppo/OnePlus) kill FGS despite exemptions (VERIFIED SOURCE FACT); strict 2026–2027 Google Play FGS & Location Button reviews. | Tight Jetsam RAM ceilings on low-memory iPhones (REPOSITORY OBSERVATION); force-quit halts live tracking; Dynamic Island indicator stickiness across app updates. |
| **Implementation Complexity** | **Moderate–High** (manifest types, runtime checks, OEM battery guidance, Play Console video and declarations). | **Moderate** (Swift Concurrency lifecycle, foreground CLServiceSession init, background relaunch restoration). |
| **Runtime Dependencies** | Google Play services Location (or LocationManager fallback on de-Googled phones like Volla). | Native Apple Core Location framework (zero third-party SDK). |
| **Security Implications** | Hardware Keystore TEE supports Ed25519 on some API 31+ OEMs, but StrongBox is **P-256 only**; Play Integrity omits non-Play/custom ROMs. | Secure Enclave is **P-256 only** for EC keys (plus PQ ML-DSA/ML-KEM on OS 26+), **no Ed25519** (VERIFIED SOURCE FACT); isSimulatedBySoftware checkable. |
| **Compatibility with Huber** | High for GEO-03/RT-01; must avoid geofencing FGS and adopt Location Button for riders targeting API 37+. | High for GEO-03/RT-01; embedded Holochain RAM footprint risks Jetsam kills of background tracking. |
| **Evidence Quality** | High (official Android Developers & Google Play 2026 docs); physical handset battery unmeasured. | High (official Apple Core Location docs); physical iOS 26 battery/Jetsam unmeasured. |
| **Recommendation** | Foreground-launched location FGS for drivers; Location Button / manual pin for riders (ENGINEERING RECOMMENDATION). | Target iOS 18+ with CLServiceSession \+ CLBackgroundActivitySession for drivers; When In Use / manual pin for riders (ENGINEERING RECOMMENDATION). |
| **Reconsideration Trigger** | Future Android versions cap location FGS duration, or de-Googled driver fleets require LocationManager parity. | Physical tests on low-memory iPhone show \>10% background termination rate during 1-hour shifts. |

## **6\. Authenticated driver presence and H3 architecture**

Huber's existing GEO-01 PresenceStore (crates/int01/src/lib.rs) establishes an effective spatial baseline: in-memory h3o 0.11.2 at Resolution 8, exclusive 30-second TTL, monotonic sequence watermarks, and expanding grid\_disk searches with exact spherical distance filtering (REPOSITORY OBSERVATION). Adapting GEO-01 to real-world authenticated drivers (GEO-03) requires binding presence strictly to server-verified shift sessions while keeping candidate discovery independent from booking exclusivity.

### **6.1 Architectural boundary and authenticated session invariants**

GEO-03 presence answers strictly: *"Which eligible drivers appear available near this approximate location?"* The Rust Market booking engine answers strictly: *"Can this specific driver be reserved or confirmed for this request?"* (REPOSITORY OBSERVATION / ENGINEERING RECOMMENDATION). Appearance in GEO-03 never creates a hold, and presence expiry during a signal blackout never cancels a confirmed booking.  
Hardening PresenceStore for real mobile devices requires six server-enforced invariants (ENGINEERING RECOMMENDATION):

> 1. **Session-bound driver identity:** Observations never trust a client-supplied driver\_id. Every presence WebSocket or HTTP frame authenticates via a DriverSession token bound to (market\_id, driver\_agent\_id, device\_instance\_id, shift\_epoch) issued only after checking DriverEligibility (enrolled under SEC-02/AUTH-01, not suspended, no conflicting active booking).  
> 2. **One active shift per driver (multi-device fencing):** If a driver starts a shift on Device B while Device A holds an active session, the Market either rejects with 409 Conflict or atomically increments shift\_epoch (fencing token) and revokes Device A. Any subsequent frame from Device A carrying an older shift\_epoch is rejected (StaleShiftEpoch), eliminating split-brain presence and Holochain source-chain forks.  
> 3. **Server-authoritative expiry and clock-skew protection:** Expiry (expires\_at\_ms \= server\_received\_at\_ms \+ 30\_000) uses strictly the Market's clock, never observed\_at\_ms. Observations whose observed\_at\_ms drifts \>60 s into the future or \>30 s into the past relative to server receipt time are rejected (ClockSkewExceeded).  
> 4. **Monotonic sequence and bounded watermark memory:** Each active DriverSession holds a single (shift\_epoch, last\_seq, last\_monotonic\_ns, last\_lat\_e7, last\_lon\_e7, last\_received\_at\_ms) watermark inside the bounded active-session map (capped at max\_active\_sessions per Market, with a bounded LRU replay window for recently closed shifts). Because unauthenticated packets are dropped prior to state lookup, attackers cannot exhaust session or watermark RAM.  
> 5. **Atomic H3 Res-8 cell migration and grid boundaries:** Updating a driver's position removes the driver from the prior h3o::CellIndex (Res-8, \~460 m edge) and inserts into the new cell atomically. Queries preserve GEO-01's pentagon-safe grid\_disk expansion (2 \+ ceil(r / 400\) rings) across 1, 2, 4, and 8 km tiers capped to the Market ServiceArea polygon, followed by exact Haversine pre-filtering so drivers straddling hexagonal borders are never missed (REPOSITORY OBSERVATION).  
> 6. **Temporary GPS loss and session recovery:** If an idle driver loses GPS or cellular connectivity for \>30 s (e.g., underground parking), PresenceStore lazily/periodically evicts them from H3 candidate buckets so they receive no impossible offers, while keeping the DriverSession open for a configurable grace window (e.g., 10 minutes ESTIMATE). Once a valid fix (horizontal\_accuracy\_m \<= 40 m) resumes, the driver re-enters H3 availability seamlessly on the next monotonic seq. Drivers on confirmed rides are excluded from H3 discovery regardless of GPS freshness.

### **6.2 Authenticated shift, heartbeat, discovery, and recovery sequence**

`sequenceDiagram`  
    `participant D as Driver App (Device A)`  
    `participant M as Rust Market (Auth + Booking)`  
    `participant P as GEO-03 PresenceStore (H3 Res-8)`  
    `participant R as Authenticated Rider`

    `D->>M: POST /v1/driver/shift/start (signed session challenge, device_instance_id)`  
    `M->>M: Check DriverEligibility (enrolled, active, not suspended)`  
    `M->>M: Increment shift_epoch (fences any prior device session)`  
    `M-->>D: 200 OK (session_id, shift_epoch, token, heartbeat_interval=15s, ttl=30s)`

    `loop Every 15s (idle) or 3s (en-route/active) over persistent TLS WS`  
        `D->>P: LocationObservation (session_token, shift_epoch, seq++, lat_e7, lon_e7, acc, speed, bearing, flags)`  
        `P->>P: Verify session, shift_epoch == current, seq > last_seq, !mock, acc <= 40m, kinematic plausibility`  
        `P->>P: Atomic H3 Res-8 cell migration; expires_at = server_now + 30s`  
        `P-->>D: Ack (server_received_at_ms, accepted_seq, next_deadline_ms)`  
    `end`

    `Note over D,P: Network partition > 30s`  
    `P->>P: Lazy/sweep expiry removes driver from H3 Res-8 buckets (DriverSession remains open for grace period)`

    `R->>M: POST /v1/discovery/supply (pickup area)`  
    `M->>P: Query eligible non-expired drivers in H3 disk within ServiceArea`  
    `P-->>M: Internal candidate set (never returned raw to rider)`  
    `M-->>R: Coarse Res-7 supply tier + quantized ETA bucket only`

    `D->>M: POST /v1/driver/shift/stop (session_id, shift_epoch)`  
    `M->>P: Immediately evict driver from H3 index & close session`  
    `M-->>D: 200 OK (ShiftEnded)`

### **6.3 Comparison matrix 3: GPS sample intervals and battery implications**

Cellular data estimates below assume a representative \~220-byte TLS/JSON WebSocket frame: at 15 s cadence (3600 / 15 \= 240 updates/h × 220 B ≈ 52.8 KB ≈ 52 KiB/h) and at 3 s cadence (3600 / 3 \= 1200 updates/h × 220 B ≈ 264 KB ≈ 258 KiB/h) (ESTIMATE). Battery figures are unmeasured ESTIMATE assessments requiring Profile 2/3 validation under Section 13\.

| Criterion | Idle Available (15 s / 30 s TTL) | Active En-Route / Ride (3 s) | High-Frequency (1 s) | Adaptive Motion-Gated (15 s stationary / 3–5 s moving) |
| :---- | :---- | :---- | :---- | :---- |
| **Benefits** | Matches GEO-01 30 s TTL with 1-packet loss tolerance; minimal cellular use (\~52 KiB/h ESTIMATE). | Smooth MapLibre map display and responsive Valhalla off-route checks (\~258 KiB/h ESTIMATE). | Finest input for dense multi-lane junctions. | Best trade-off between fresh moving tracking and parked battery preservation. |
| **Risks** | Too coarse for final 200 m live passenger pickup tracking. | Prevents cellular modem deep RRC idle sleep; higher battery draw. | Heavy CPU/radio wakeups; severe drain on budget phones; marginal UX gain over 3 s. | Transition-state bugs can add 5–10 s lag when pulling away from stationary wait. |
| **Implementation Complexity** | **Low** (fixed cadence \+ WS heartbeat). | **Low** (fixed cadence while grant active). | **Low**, but multiplies relay packet rate 3×. | **Moderate** (OS activity recognition \+ displacement hysteresis). |
| **Runtime Dependencies** | FusedLocationProviderClient / CLLocationUpdate. | Same \+ active RT-01 stream. | Same. | Adds Android ActivityRecognition / iOS CMMotionActivity. |
| **Security Implications** | Lower spatial/temporal granularity exposed to Market RAM. | Finer trajectory—strictly restricted to E2EE post-confirmation RT-01 channel. | Maximises high-resolution trace exposure on compromised handset. | Minimises unnecessary stationary drift broadcasts. |
| **Compatibility with Huber** | Direct fit for GEO-03 idle presence (REPOSITORY OBSERVATION). | Matches RT-01 experimental defaults (3 s update, 10 s stale, 30 s hide) (REPOSITORY OBSERVATION). | Unnecessary overhead; weak data-minimisation fit. | Strong candidate for Option B beta refinement. |
| **Evidence Quality** | ESTIMATE \+ REPOSITORY OBSERVATION. | ESTIMATE \+ REPOSITORY OBSERVATION. | ESTIMATE. | ESTIMATE grounded in GNSS power literature. |
| **Recommendation** | **Use for GEO-03 idle shifts** (ENGINEERING RECOMMENDATION). | **Use for RT-01 active rides** (ENGINEERING RECOMMENDATION). | **Reject** for beta. | **Adopt in Option B** after baseline fixed-interval benchmarks. |
| **Reconsideration Trigger** | Physical tests show \>15% false TTL expiries at 15 s (tighten to 10 s or raise TTL to 45 s). | Active shift drain exceeds provisional battery target (relax to 5 s when \>500 m from pickup). | Lane-level autonomous guidance becomes a goal. | Stationary-to-moving wake latency exceeds 8 s p95. |

### **6.4 Comparison matrix 4: In-memory H3 versus distributed ephemeral presence (Valkey 9.2)**

| Criterion | In-Memory h3o Res-8 (PresenceStore in Rust Market) | Ephemeral Valkey 9.2 (BSD-3) H3/Hash Presence Store |
| :---- | :---- | :---- |
| **Benefits** | Zero extra network hop; zero operational dependency; sub-millisecond reads; pentagon-safe h3o 0.11.2 already merged (REPOSITORY OBSERVATION). | Shared ephemeral availability across horizontally scaled stateless Market/gateway replicas; native key TTLs; redis 1.8.6 crate supports Valkey \+ Rustls (VERIFIED SOURCE FACT). |
| **Risks** | Cleared on Market process restart (self-heals within 15 s via driver heartbeats); bound to single-node memory. | Extra infrastructure to secure and monitor; **severe split-brain hazard if misused for booking locks** (async Sentinel replication is not linearizable) (VERIFIED SOURCE FACT via R05). |
| **Implementation Complexity** | **Low** (already implemented in crates/int01; wrap with session/epoch checks). | **Moderate** (Valkey deployment, Lua scripts for atomic sequence check \+ cell migration, TLS config). |
| **Runtime Dependencies** | h3o 0.11.2 (BSD-3-Clause) only. | Valkey 9.2 server \+ redis 1.8.6 (tokio-comp, tls-rustls-webpki-roots). |
| **Security Implications** | Smallest blast radius (RAM inside single Rust process, zero internal network hop for coordinates). | Coordinates transit internal VPC; requires TLS/mTLS and save "" / appendonly no to forbid RDB/AOF GPS snapshots on disk. |
| **Compatibility with Huber** | Full alignment with Option A and Option B (REPOSITORY OBSERVATION). | Compatible with Option C **only** as an AP presence index behind PresenceStore trait; **never** replaces Rust Market booking authority. |
| **Evidence Quality** | High (REPOSITORY OBSERVATION from GEO-01 / R05). | Moderate (VERIFIED SOURCE FACT on crate/Valkey; Huber QPS unmeasured). |
| **Recommendation** | **Retain for Option A and Option B** behind PresenceStore trait (ENGINEERING RECOMMENDATION). | **Defer to Option C** multi-process / multi-host scaling (ENGINEERING RECOMMENDATION). |
| **Reconsideration Trigger** | Single-host Market requires active-active stateless edge replicas or \>500 simultaneous drivers in one city. | N/A (deferred until scaling gate). |

## **7\. Privacy-preserving pre-booking discovery**

Releasing exact driver coordinates—or even coarse H3 cells paired with persistent driver identifiers—to arbitrary passengers enables systematic surveillance of drivers. Zhao et al. (NDSS 2019\) demonstrated empirically that adversaries querying ride-hailing "Nearby Cars" APIs with spoofed rider GPS coordinates and multiple accounts can infer drivers' home addresses, shift routines, and platform operating metrics (VERIFIED SOURCE FACT). Foundational mobility research by de Montjoye et al. (2013) proved that four coarse spatiotemporal points uniquely identify 95% of individuals (VERIFIED SOURCE FACT), while Khazbak et al. (2020) showed that observable closest-driver selection allows Voronoi-diagram inference that shrinks cloaked zones (VERIFIED SOURCE FACT). Neither H3 quantization nor transport encryption automatically yields anonymity.

### **7.1 Comparison of pre-booking disclosure techniques**

| Disclosure Technique | Rider UX Utility | Resistance to Harvesting and Triangulation | Implementation Cost | Verdict for Huber GEO-03 |
| :---- | :---- | :---- | :---- | :---- |
| **Exact vehicle coordinates \+ Driver ID** | Highest (smooth live cars on map) | **Broken** — trivial scraping, home-address tracking, competitor intelligence. | Low | **PROHIBITED** (violates Invariant 4). |
| **Coarse H3 Res-8 cell \+ stable Driver ID** | High | **Weak** — boundary crossings pinpoint exact road edges; successive updates link trajectories. | Low | **REJECT** (never expose stable driver\_id pre-booking). |
| **Jittered / Geo-Indistinguishable pins** (Planar Laplace noise) | Moderate–High | **Moderate** — resists single-shot localisation, but repeated queries allow spatial averaging unless noise is locked to (driver\_session, 60 s epoch). | Moderate | **OPTIONAL COSMETIC ONLY** — only if deterministic epoch-seeded jitter \+ rotating non-correlatable tokens are enforced. |
| **Aggregate supply density (H3 Res-7) \+ Server-computed quantized ETA band** | High (directly answers *"Are cars nearby and roughly how soon?"*) | **Strongest practical defence** — releases zero per-driver coordinates or IDs; rounds ETA to 2-minute buckets (*"4–6 min"*) to block sub-minute ETA trilateration. | Low–Moderate | **RECOMMENDED DEFAULT FOR HUBER** (ENGINEERING RECOMMENDATION). |
| **Cryptographic oblivious matching (ORide SHE / pRide)** | High against honest-but-curious SP | Strong cryptographic guarantees, but heavy MPC/HE overhead incompatible with Valhalla server-side road ETA matrices. | Very High | **REJECT for Beta**; long-term research only. |

### **7.2 Comparison matrix 2: Pre-booking versus post-confirmation disclosure**

| Criterion | Pre-Booking Coarse Discovery (GEO-03) | Post-Confirmation Private Tracking (RT-01) |
| :---- | :---- | :---- |
| **Disclosed Information** | H3 Res-7 aggregate supply tier (none/limited/available/busy, suppressing exact counts when k \< 3\) \+ 2-minute quantized road ETA bucket; zero driver coordinates or IDs. | Exact road-matched vehicle position, speed, heading, accuracy, and live road ETA encrypted end-to-end strictly between confirmed driver and rider. |
| **Benefits** | Eliminates NDSS 2019 Nearby Cars harvesting and driver stalking while still giving riders honest local wait estimates. | Gives the confirmed rider precise kerbside arrival visibility without exposing coordinates to the relay or public DHT. |
| **Risks** | Riders accustomed to decorative moving cars may perceive a simpler UI; aggressive Sybil querying can still probe coarse demand/supply density. | Compromised counterparty phone can record the driver's approach path during the authorised ride window; relay sees IP/timing metadata. |
| **Implementation Complexity** | **Low–Moderate** (H3 Res-7 snapping, k-anonymity suppression, Valhalla /sources\_to\_targets bucketing, per-session rate limiter). | **Moderate** (Market-signed RideLocationGrant, ephemeral X25519 \+ XChaCha20-Poly1305 E2EE, latest-value relay, mid-stream revocation). |
| **Runtime Dependencies** | Rust Market PresenceStore \+ Valhalla 3.8.3 \+ AUTH-01 session quotas. | chacha20poly1305 0.11.0, x25519-dalek, ed25519-dalek, zero-knowledge WebSocket relay. |
| **Security Implications** | Zero per-driver PII leaves the Market; defeats lens-intersection and ETA-trilateration attacks. | Cryptographically scoped to one (ride\_id, booking\_revision, tracking\_epoch) with hard expiry and key zeroization at ride end. |
| **Compatibility with Huber** | Satisfies Invariant 4 and ADR-003 strictly. | Satisfies Invariants 3, 5, 6, 7, 8, and RT-01.md strictly. |
| **Evidence Quality** | High (grounded in NDSS 2019, de Montjoye 2013, PrivateRide). | High (standard audited AEAD/DH primitives); UX staleness timings require beta validation. |
| **Recommendation** | **Enforce as mandatory pre-booking ceiling** (ENGINEERING RECOMMENDATION). | **Activate strictly upon Market booking confirmation** (ENGINEERING RECOMMENDATION). |
| **Reconsideration Trigger** | User research proves riders abandon booking without decorative map markers (evaluate deterministic 60 s epoch-jittered synthetic markers only with maintainer approval). | Maintainer Gate 1 restricts post-pickup tracking to approach-only (EnRoute) rather than full journey (InProgress). |

### **7.3 Role-based disclosure policy across all eight actor classes**

| Actor / Lifecycle Stage | Precise Driver GPS | Driver Identity | Coarse Availability / ETA | Precise Pickup / Dropoff | Rationale |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **1\. Unauthenticated visitor** | **Never** | **Never** | Static service-area polygon only (zero live supply counts) | Own local UI only | Blocks anonymous scraping (ENGINEERING RECOMMENDATION). |
| **2\. Authenticated rider browsing** | **Never** | **Never** | H3 Res-7 supply tier (suppress if k \< 3\) \+ 2-min quantized ETA bucket | Own local UI / Market /v1/quote | Eliminates Nearby Cars harvesting (VERIFIED SOURCE FACT). |
| **3\. Rider with pending offer** | **Never** | **Never** (opaque pending status) | *"Searching nearby drivers…"* status only | Held transiently by Market for dispatch | Prevents request-and-cancel driver harvesting. |
| **4\. Rider with confirmed booking** | **Yes — E2EE RT-01 stream only** (until terminal event) | Enrolled driver profile per bilateral agreement | Live road-based ETA derived from road-snapped position | Both parties hold agreed pickup/dropoff | Scoped strictly by RideLocationGrant (REPOSITORY OBSERVATION). |
| **5\. Assigned driver (offer vs. confirmed)** | Own device only | Own identity | **Pre-confirm:** Coarse pickup H3 Res-8 cell \+ est. distance/fare. **Post-confirm:** Exact pickup & dropoff. | Exact pickup released strictly **after** confirmation | Protects rider home address from unaccepted offers (REPOSITORY OBSERVATION). |
| **6\. Marketplace operator (Rust Market)** | Transient RAM presence (30 s TTL) for dispatch; **zero plaintext access** to RT-01 stream | Enrolled driver/rider IDs | Full H3 RAM index for dispatch & routing | Transient for /v1/quote & matching; zero disk log | Minimises operator breach blast radius (REPOSITORY OBSERVATION). |
| **7\. Support and safety personnel** | **No live eavesdropping** on RT-01 E2EE stream | Account & agreement records | Ride state & transition timestamps only | Only via explicit user-submitted incident export | Prevents insider stalking; separates evidence from routine tracking (ENGINEERING RECOMMENDATION). |
| **8\. Unauthorised third parties / Public DHT** | **Never** | **Never** | **Never** | **Never** (v3 uses salted SHA-256 digest only) | Hard Invariants 3 and 8 (REPOSITORY OBSERVATION). |

### **7.4 Pre-booking privacy threat matrix and mitigations**

| Attack Vector | Attack Mechanism | Practical Mitigation in Huber GEO-03 |
| :---- | :---- | :---- |
| **Repeated geographic queries and grid sweeping** | Adversary polls adjacent coordinates across Lancaster to enumerate active cars. | Require authenticated session on /v1/discovery/supply; enforce per-account token bucket (e.g., 1 query / 10 s, max 20 / hour) and maximum spatial jump velocity per session. |
| **H3 cell intersection** | Querying overlapping radii to isolate a single vehicle at the lens intersection. | Snap query origin to the enclosing H3 Res-7 cell centre before computing aggregates; enforce k-anonymity suppression (mask exact counts whenever k \< 3, returning "limited"). |
| **Triangulation from arrival times** | Querying exact second-level ETAs from 3+ spoofed locations to trilaterate a driver's street. | Quantize pre-booking ETAs into 2-minute buckets (3–5 min, 5–7 min, 7–10 min) plus bounded deterministic epoch jitter (±30 s per Res-7 cell per 60 s epoch). |
| **Sybil / multi-account harvesting and rate-limit evasion** | Spinning up fake rider accounts to defeat per-account rate limits. | Bind discovery quotas to SEC-02 enrolled identities \+ IP/ASN limits; penalise repeated request-and-cancel loops with progressive cooldowns. |
| **Cross-update trajectory correlation and re-identification** | Linking anonymous map pins across successive 15 s ticks to trace a driver home. | Omit per-vehicle coordinates and persistent candidate tokens pre-booking; never reuse identifiers across epochs. |
| **Map viewport metadata leakage** | High-zoom tile requests (Z/X/Y) leak pickup locations to third-party CDNs. | Self-host regional Protomaps .pmtiles on Huber's EU VPS with zero IP+tile logging, or bundle regional vector tiles offline (VERIFIED SOURCE FACT via R05). |

`sequenceDiagram`  
    `participant R as Authenticated Rider`  
    `participant M as Rust Market (Discovery Gateway)`  
    `participant P as GEO-03 PresenceStore (H3 Res-8)`  
    `participant V as Valhalla 3.8.3 (Self-Hosted)`

    `R->>M: POST /v1/discovery/supply (pickup_lat, pickup_lon, market_id)`  
    `M->>M: Enforce AUTH-01 session, rate-limit, ServiceArea check`  
    `M->>M: Snap query origin to H3 Res-7 cell center (prevents lens intersection)`  
    `M->>P: Find eligible drivers within expanding H3 Res-8 disk (1,2,4,8 km)`  
    `P-->>M: Top K <= 12 internal driver coords (RAM only)`  
    `alt K == 0`  
        `M-->>R: CoarseSupplySummary (supply_tier="none", eta_bucket_min=null)`  
    `else K > 0`  
        `M->>V: POST /sources_to_targets (top K drivers -> snapped pickup)`  
        `V-->>M: Road travel times (seconds)`  
        `M->>M: Select min ETA, quantize to 2-min bucket + deterministic epoch jitter`  
        `M->>M: Aggregate supply tier (suppress exact count if k < 3)`  
        `M-->>R: CoarseSupplySummary (supply_tier, eta_bucket_min, h3_res7_cell, zero raw driver coords/IDs)`  
    `end`

## **8\. Ride-scoped encrypted tracking design**

Once the Rust Market confirms a booking, **RT-01** enables private, latest-value vehicle tracking strictly between the confirmed driver and confirmed passenger. Crucially, **the tracking relay never holds decryption keys**, and **the Rust Market does not receive the RT-01 live tracking stream**—minimising Market exposure while keeping authoritative booking transitions cleanly decoupled (ENGINEERING RECOMMENDATION).

### **8.1 Ride-scoped access grants, renewal, and revocation**

Transport identity (an Ed25519 Holochain agent key or TLS client certificate) proves *who* a device is, **never** *whether that device is authorised to track a specific ride right now* (REPOSITORY OBSERVATION). Authorisation is governed exclusively by a **Market-issued RideLocationGrant** signed with the Market's Ed25519 key (ed25519-dalek 3.0.0). Each grant cryptographically binds grant\_version, grant\_id, market\_id, ride\_id, an **unlinkable 256-bit random channel\_id** (never hashed deterministically from ride\_id), subject\_agent, peer\_agent, role (PublisherDriver \| SubscriberRider), booking\_revision, tracking\_epoch, issued\_at\_ms, expires\_at\_ms (short **5-minute TTL**), and relay\_endpoint.  
Clients renew grants at 60% of TTL (every 3 minutes) via POST /v1/rides/{ride\_id}/tracking-grant/renew. The Market verifies authoritative booking state before issuing a fresh grant; if the ride has transitioned to Cancelled, Completed, Disputed, or DriverSuspended, renewal fails closed (403 TrackingRevoked). On any terminal booking transition or mid-ride device replacement, the Market pushes an authenticated internal RevokeChannel(channel\_id, tracking\_epoch, reason) command to the Tracking Relay, which immediately closes active sockets, zeroes the RAM latest-value slot, and caches (channel\_id, tracking\_epoch) in a bounded revocation set until expires\_at\_ms passes—defeating reconnect attempts using previously captured unexpired grants (ENGINEERING RECOMMENDATION).

### **8.2 Key establishment, authenticated encryption, and key rotation**

Huber must avoid bespoke encryption and avoid reusing Ed25519 signing keys directly for encryption (VERIFIED SOURCE FACT — RFC 9180 and ed25519-dalek-hpke security notes caution against dual-use signing/encryption keys). Instead, RT-01 establishes **fresh per-ride ephemeral X25519 keys authenticated by each participant's Holochain Ed25519 identity key** (ENGINEERING RECOMMENDATION):

> 1. **Authenticated ephemeral key exchange:** Upon confirmation (via the private bilateral ride handshake or Market-relayed signed blob), Driver and Rider each generate a fresh ephemeral X25519 keypair (x25519-dalek) and sign a canonical binding transcript with their Holochain Ed25519 identity key: \`Sig\_Ed25519("huber-rt01-eph-v1" \|

\| market\_id \| \| ride\_id \| \| channel\_id \| \| tracking\_epoch \| \| role \| \| eph\_x25519\_pub \| \| expires\_at\_ms). 2\. \*\*MITM-resistant key derivation:\*\* Each device verifies the counterparty's Ed25519 signature against the AgentPubKeycommitted in the confirmed bilateral agreement—preventing either the relay or a compromised Market from substituting encryption keys—then computesX25519 DH and derives directional 256-bit AEAD keys via \*\*HKDF-SHA256\*\* (K\_d2r \= HKDF-Expand(PRK, "huber-rt01-d2r-v1" \|  
\| channel\_id \| \| tracking\_epoch)). Note: RFC 9180 HPKE (hpkecrate) is a viable alternative if verified audited, though directx25519-dalek+hkdf+chacha20poly1305 relies strictly on minimal, widely reviewed RustCrypto primitives (chacha20poly1305 0.11.0passed an NCC Group security audit with no significant findings\[span\_177\](start\_span)\[span\_177\](end\_span), whereashpke 0.2.1explicitly carried an unaudited warning\[span\_181\](start\_span)\[span\_181\](end\_span); confirm current audit status ofhpke 0.15.3\[span\_182\](start\_span)\[span\_182\](end\_span) before adopting). All secret key types must derive ZeroizeOnDrop (zeroize 1.8). 3\. \*\*Sample encryption, paddin\[span\_174\](start\_span)\[span\_174\](end\_span)g, and replay defence:\*\* Plaintext RealtimeSample payloads are padded to a fixed \*\*128-byte block\*\* (hiding presence of optional ETA/speed fields) and sealed with \*\*XChaCha20-Poly1305\*\* (chacha20poly1305 0.11.0, Apache-2.0/MIT). Nonces (192 bits) c\[span\_178\](start\_span)\[span\_178\](end\_span)ombine (tracking\_epoch: u32 \|  
\| seq: u64 \| \| random\_salt: 96 bits), guaranteeing zero nonce reuse across reconnects, while Associated Data (AAD) binds (schema\_version \| \| channel\_id \| \| tracking\_epoch \| \| seq). Subscribers enforce strictly increasing seq \> last\_decrypted\_seqinside the activetracking\_epoch. 4\. \*\*Termination and device replacement:\*\* On cancellation, completion, or dispute, both clients immediately zeroize K\_d2rand ephemeral private scalars in RAM, delivering forward secrecy and cryptographic post-ride cut-off. If a driver swaps handsets mid-ride (via SEC-02 device rebind), the Market incrementstracking\_epoch, revokes epoch \- 1at the relay, and triggers a fresh signed ephemeralX25519\` handshake.

### **8.3 Latest-value transport, bounded memory, and residual metadata**

The Tracking Relay stores **strictly one** overwriteable Option\<EncryptedSampleEnvelope\> slot (≤1 KiB) per active channel\_id backed by a tokio::sync::watch (depth \= 1\) channel (ENGINEERING RECOMMENDATION). If a passenger's handset stalls on congested cellular for an hour, newer ciphertexts overwrite older ones in place: relay memory stays strictly O(1) per ride, publisher writes never block, and a reconnecting subscriber receives only the single latest frame (if \<30 s old), never accumulated journey history (REPOSITORY OBSERVATION).  
Even with end-to-end encryption, the Tracking Relay and passive network observers still see **network metadata**: client source IP addresses, connection start/end timestamps, channel\_id, padded ciphertext sizes (\~220 bytes), and 3-second transmission cadence (VERIFIED SOURCE FACT). Huber mitigates metadata leakage by using random unlinkable channel\_ids, fixed 128-byte plaintext padding, disabled IP+channel reverse-proxy logging, and zero durable relay storage (ENGINEERING RECOMMENDATION). Routine RT-01 updates are never saved to disk or SQLCipher vaults; any future user-initiated safety or dispute snapshot must be an explicit, locally stored evidence artefact separate from the ephemeral RT-01 stream (ENGINEERING RECOMMENDATION).  
`sequenceDiagram`  
    `participant R as Rider Client`  
    `participant M as Rust Market (Booking Authority)`  
    `participant D as Driver Client`  
    `participant T as Tracking Relay (Zero-Knowledge)`

    `M->>M: Atomic booking transition -> Confirmed (booking_revision=N)`  
    `M->>M: Generate random unlinkable channel_id (32B), tracking_epoch=1`  
    `M-->>D: Confirmation + Signed RideLocationGrant(role=PublisherDriver, ttl=5m)`  
    `M-->>R: Confirmation + Signed RideLocationGrant(role=SubscriberRider, ttl=5m)`

    `par Ephemeral Key Binding (authenticated by Holochain Ed25519 keys)`  
        `D->>D: Generate eph_X25519_D, sign transcript with Ed25519_D`  
        `R->>R: Generate eph_X25519_R, sign transcript with Ed25519_R`  
    `end`  
    `D<-->R: Exchange signed eph_X25519 public keys (via Market relay or bilateral handshake)`  
    `D->>D: Verify Sig_R against agreement AgentPubKey_R; derive K_d2r (HKDF-SHA256)`  
    `R->>R: Verify Sig_D against agreement AgentPubKey_D; derive K_d2r (HKDF-SHA256)`

`sequenceDiagram`  
    `participant D as Driver Client`  
    `participant T as Tracking Relay (Latest-Value Slot)`  
    `participant R as Rider Client`

    `D->>T: WSS Connect + Present RideLocationGrant(PublisherDriver)`  
    `T->>T: Verify Market Ed25519 signature, expiry, not revoked`  
    `R->>T: WSS Connect + Present RideLocationGrant(SubscriberRider)`  
    `T->>T: Verify Market Ed25519 signature, expiry, not revoked`

    `loop Every 3s while active`  
        `D->>D: Pad RealtimeSample (128B) -> XChaCha20-Poly1305(K_d2r, AAD={channel_id, epoch, seq})`  
        `D->>T: EncryptedSampleEnvelope (channel_id, epoch, seq, nonce, ciphertext)`  
        `T->>T: Verify seq > slot.seq; overwrite single watch(1) slot (drop older)`  
        `T-->>R: Push latest EncryptedSampleEnvelope`  
        `R->>R: Verify seq > last_seq; AEAD decrypt; check age (<10s fresh, 10-30s stale, >30s hide)`  
        `R->>R: Render road-snapped marker + age badge on MapLibre`  
    `end`

## **9\. Real-time transport comparison and holochain-moq reuse audit**

Huber's ADR-006 mandates comparing three candidate transports behind a provider-neutral RealtimeTransport port—**(A) Encrypted WebSocket Relay**, **(B) Huber's sister project holochain-moq (MoQ over QUIC)**, and **(C) Holochain Signals**—plus evaluating WebTransport on identical workloads and threat models (REPOSITORY OBSERVATION).

### **9.1 Technical audit of ConorTttttt/holochain-moq**

Because direct GitHub blob downloads failed in this environment, this audit relies strictly on the pinned 30 December 2026 holochain-moq source guide (15d9fd39838fb8bc427a2483577719189d71fac6) and Huber's prior REUSE\_ASSESSMENT.md (which audited earlier commit fba4ccf0e11b9840d1f0fa6636d5450fe56fb1e5). Every module whose lines at 15d9fd39 could not be inspected directly is explicitly marked cannot verify.  
The pinned project architecture separates a **Holochain control plane** (dna/, crates/hdk-bridge/, crates/protocol/src/advertisement.rs) from a **MoQ-over-QUIC ephemeral data plane** (crates/realtime/, crates/protocol/, crates/node/), including a large Rust QUIC transport (quic\_transport.rs, \>160,000 characters), private session admission, certificate pinning, live publication, and Holochain-to-MoQ e2e tests (REPOSITORY OBSERVATION). However, four verified technical barriers prevent adopting holochain-moq as Huber's primary beta transport today:

> 1. **Incomplete relay service and NAT traversal:** holochain-moq's own README.md at 15d9fd39 explicitly describes full relay service and real NAT traversal as **incomplete**, and Huber's earlier independent REUSE\_ASSESSMENT.md verified only one retention test and three session-lifecycle tests—not real handset batteries, production relay resilience, or carrier NAT survival (REPOSITORY OBSERVATION).  
> 2. **Pre-RFC protocol churn:** IETF Media over QUIC Transport (draft-ietf-moq-transport) remains a Work-in-Progress Internet-Draft (**draft-23** published 2 November 2026, expiring 6 May 2027, targeting IESG submission in December 2026\) (VERIFIED SOURCE FACT).  
> 3. **Critical DHT privacy violation in the Holochain control plane:** holochain-moq's dna/ and advertisement.rs publish stream discovery records on the Holochain DHT (REPOSITORY OBSERVATION). Publishing ride-specific stream names, ride\_ids, or participant endpoints on the public DHT would directly violate Huber Mandatory Invariant 3 by exposing travel pairings\! Any future Huber reuse of holochain-moq must **reject its Holochain DHT discovery DNA completely** and deliver unlinkable random channel\_ids and relay hints solely inside Market-signed RideLocationGrants (ENGINEERING RECOMMENDATION).  
> 4. **Holochain version and authorisation mismatch:** Huber targets **Holochain 0.7.2** (with 0.7.3 released 21 December 2026), whereas the previously audited holochain-moq lockfile pinned **Holochain/HDK 0.7.0** (REPOSITORY OBSERVATION; current Cargo.lock at 15d9fd39 is unverified). Moreover, peer certificate authentication in identity.rs establishes *transport identity*, not *ride authorisation*—reusing holochain-moq still requires binding Market-signed RideLocationGrants, enforcing mid-stream revocation across reconnects, stripping media/codec layers, and applying application-level E2EE (XChaCha20-Poly1305) above QUIC whenever traffic traverses a relay (ENGINEERING RECOMMENDATION).

Across Huber's four location flows, a single P2P MoQ architecture is unsuitable (ENGINEERING RECOMMENDATION): **driver-to-market availability (GEO-03)** terminates at the Market and should use simple TLS WebSocket/HTTP2 over TCP; **driver-to-passenger live tracking (RT-01)** could theoretically run over stripped MoQ datagrams/latest-object tracks **only** with a completed relay and UDP-block fallback; **revocation** must remain strictly Market-controlled rather than peer-negotiated.

#### **File-by-file holochain-moq component reuse matrix (Target rev 15d9fd39)**

| Source File (holochain-moq) | Verdict | Basis / Evidence | GPS-Specific Modifications Required if Adopted | Missing Evidence / Verification Gate |
| :---- | :---- | :---- | :---- | :---- |
| crates/realtime/src/transport.rs | cannot verify (candidate: reference-only / adapt) | Source index notes transport trait boundary | Wrap behind Huber's narrower RealtimeTransport trait (open/publish/latest/close). | Inspect exact trait signatures, error types, and async runtime coupling locally. |
| crates/realtime/src/quic\_transport.rs (\>160 KB) | cannot verify (candidate: adapt if stripped) | Large QUIC socket/session implementation | Strip media-track framing; cap buffers to 1 latest sample; verify UDP-blocked fallback and mobile cross-compile. | Audit file size, quinn/TLS deps, license compatibility, and iOS/Android socket behaviour. |
| crates/realtime/src/live.rs | cannot verify (candidate: adapt) | Source index notes bounded latest-value publication | Enforce strict capacity \= 1 latest-value overwrite with monotonic seq filter; zero history caching. | Verify no keyframe/GOP retention or unbounded subscriber fan-out queues exist. |
| crates/realtime/src/publish.rs & subscribe.rs | cannot verify (candidate: adapt) | Publishing/subscribing APIs | Strip any media frame headers or codec deps; carry opaque EncryptedSampleEnvelope bytes only. | Run cargo tree locally to prove zero audio/video codec dependencies. |
| crates/realtime/src/admission.rs & access.rs | cannot verify (candidate: adapt) | Private admission & rights checks | Enforce Market-signed RideLocationGrant (ride\_id, role, epoch, expiry) \+ active revocation hook. | Verify mid-stream disconnect and reconnect refusal in admission\_v2.rs & reconnect\_admission.rs. |
| crates/realtime/src/identity.rs & certs.rs | cannot verify (candidate: adapt) | Certificate pinning & mismatch rejection | Bind pinned transport key to subject\_agent in RideLocationGrant; support overlapping cert rotation. | Inspect identity\_verification.rs and rotation window logic. |
| crates/realtime/src/renewal.rs & stats.rs | cannot verify (candidate: adapt) | Token renewal & telemetry | Wire renewal to Market /tracking-grant/renew; audit stats.rs to ensure zero coordinates/IPs/ride IDs in metrics. | Inspect exact emitted metric labels and tracing spans. |
| crates/realtime/src/recovery.rs | reject (unless proven history-free) | Recovery/late-join semantics | **Never** replay missed GPS history on late join; deliver only current \<30 s latest slot. | Verify whether recovery.rs stores historical objects. |
| crates/protocol/src/{admission,capability,session}.rs | cannot verify (candidate: reference-only) | Wire types & capability scopes | Keep canonical RideLocationGrant owned inside Huber (huber-rt) rather than coupling to media capabilities. | Inspect wire encoding and version fields. |
| crates/protocol/src/advertisement.rs | **reject** | Public Holochain discovery metadata | Incompatible with Invariant 3 & ADR-003; replace with Market-delivered private grant hints. | N/A — architectural privacy violation if used on DHT. |
| crates/node/src/{directory,reconnect,session,select}.rs | cannot verify (candidate: reference-only / adapt) | Peer directory, reconnect backoff, endpoint selection | Remove Holochain DHT directory; stop reconnect loop immediately on terminal GrantRevoked. | Inspect nat\_relay\_e2e.rs & relay\_fallback.rs to distinguish real relay vs. simulated selection. |
| crates/hdk-bridge/ & dna/{integrity,coordinator}/ | **reject** | Holochain DHT directory publication & HDK bridge | **Do not import.** Leaks ride pairings on DHT and creates Holochain 0.7.0 vs. 0.7.2/0.7.3 version lock-in. | Confirm zero Huber need for DHT stream discovery. |
| Media/audio/video/screen-sharing crates/UI | **reject** | Noted in REUSE\_ASSESSMENT.md | Strictly excluded to avoid bloat, codec licences, and mobile binary size overhead. | N/A. |

### **9.2 Mobile networking, WebTransport, and Holochain signals assessment**

While Rust QUIC stacks (quinn/Rustls) can cross-compile to Android and iOS via cargo-ndk/UniFFI and theoretically benefit from QUIC connection migration across Wi-Fi-to-cellular handoffs, mobile networks routinely place handsets behind symmetric carrier-grade NAT (CGNAT) and corporate or public Wi-Fi firewalls that block UDP 443 (VERIFIED SOURCE FACT — widely documented mobile networking constraint; no independent UK carrier UDP-block percentage was retrieved in this study, so UDP-block failure rate must be measured empirically under Section 13). Without a production TCP/WebSocket fallback, a UDP-only QUIC transport fails closed on blocked networks.  
For **Option D (WebTransport)**, webstatus.dev and caniuse.com confirm that **Safari and Safari on iOS added WebTransport on 24 March 2026 in version 26.4**, joining Chrome (114+) and Firefox (VERIFIED SOURCE FACT). However, iOS 26.3 and earlier lack WebTransport, webstatus.dev explicitly flags **"Insufficient test coverage"** on Safari iOS, and native Kotlin/Swift apps gain nothing from browser WebTransport APIs relative to TCP/TLS WebSockets. WebTransport is therefore unnecessary for Huber's beta (ENGINEERING RECOMMENDATION).  
For **Option B/C (Holochain Signals)**, official Holochain 0.7 documentation confirms that send\_remote\_signal is strictly **send-and-forget** (no delivery confirmation, no buffering when offline) and acts as syntactic sugar for a remote zome call to recv\_remote\_signal requiring an **Unrestricted capability grant** (VERIFIED SOURCE FACT). Holochain 0.7 removed tx5/WebRTC in favour of Iroh over QUIC, and mobile background signal handling remains unresolved on both Android and iOS (REPOSITORY OBSERVATION). Pushing 3-second GPS streams through an Unrestricted zome entry point couples ephemeral telemetry to the conductor's SQLite/WASM lifecycle, risking contention with critical bilateral ride agreements (ENGINEERING RECOMMENDATION).

### **9.3 Comparison matrix 5: WebSocket relay versus Holochain signals versus holochain-moq**

| Criterion | Option A: E2EE WebSocket Relay | Option B: holochain-moq (MoQ / QUIC) | Option C: Holochain Signals (send\_remote\_signal) |
| :---- | :---- | :---- | :---- |
| **Benefits** | Universal TCP 443 firewall traversal; simplest O(1) latest-value relay; zero Holochain conductor coupling; mature audited crates. | Potential 0-RTT & QUIC connection migration on Wi-Fi↔cellular handoff; reuses owner's existing Rust project if stripped. | Zero separate relay binary in desktop sandbox; reuses existing Iroh/Kitsune2 peer transport. |
| **Risks** | 100% relay-dependent (single VPS downtime pauses live map); TCP reconnect (\~1–2 RTTs) on IP interface change. | Incomplete relay service & NAT traversal; UDP 443 blocked on some Wi-Fi networks; IETF MoQT draft-23 still evolving; large 160 KB transport maintenance burden. | Send-and-forget drops whenever phone suspends; Unrestricted cap grant DoS surface; mobile background signals unresolved. |
| **Supported Mobile and Web Platforms** | **Universal** (all Android, iOS, browsers, proxies over TCP 443\) (VERIFIED SOURCE FACT). | Native FFI via Rust cross-compile; browser WebTransport iOS 26.4+ only ("Insufficient test coverage"). | Requires active Holochain conductor cell per participant; mobile background unproven. |
| **Implementation Complexity** | **Low** (\~300–500 LoC Rust relay \+ E2EE envelope). | **High** (strip media/DHT layers, build missing relay, reconcile draft-23 & Holochain 0.7.2/0.7.3). | **Low** on desktop, **Very High** to harden for mobile without starving conductor. |
| **Runtime Dependencies** | axum / tokio-tungstenite 0.30.0, chacha20poly1305 0.11.0, Rustls. | quinn, custom MoQ framing, standalone QUIC relay server (strip hdk-bridge/media). | Full Holochain 0.7.2/0.7.3 conductor \+ Kitsune2/Iroh \+ Wasmer. |
| **Holochain Compatibility** | **Decoupled** — verifies Ed25519 keys only; zero HDK lock-in. | Must strip hdk-bridge/dna to avoid 0.7.0 vs. 0.7.2/0.7.3 drift. | Tightly coupled to Holochain 0.7.x conductor APIs. |
| **Delivery Latency and Reconnection** | Sub-second over persistent TLS 1.3; brief TCP reconnect on IP switch (measure empirically). | Potential QUIC migration edge on cellular handoff (unmeasured on handsets). | Best-effort fire-and-forget; silent drops across disconnects. |
| **Battery Usage and Background Operation** | Low steady-state TCP keepalive inside Android FGS / iOS CLBackgroundActivitySession (measure empirically). | Unmeasured on handsets; frequent UDP NAT keepalives may wake cellular radio more often on aggressive CGNATs (ESTIMATE). | Poor if embedded conductor runs continuous DHT gossip \+ WASM calls in background. |
| **NAT Traversal and Relay Requirements** | 100% relayed over HTTPS/WSS 443; zero NAT bugs. | Fails behind symmetric CGNAT without completed relay server. | Relies on Iroh relay fallback (\~10% desktop; higher on mobile CGNAT). |
| **Transport vs. App E2EE and Security** | TLS 1.3 \+ **mandatory App E2EE** (XChaCha20-Poly1305); Market-signed grant \+ immediate /internal/revoke. | QUIC TLS 1.3 \+ **still requires App E2EE** whenever relayed; must add Market grant binding & mid-stream revocation. | Iroh peer encryption, but Unrestricted recv\_remote\_signal cap grant requires manual per-call grant checks inside WASM. |
| **Backpressure, Memory, Scaling and Failure Isolation** | Trivial watch(1) O(1) slot; horizontally shardable by channel\_id; restarts cleanly without affecting Market or Holochain. | Must audit live.rs/subscribe.rs & reject recovery.rs history; UDP load-balancing adds ops complexity. | Shares conductor SQLite/WASM failure domain with durable ride agreements (**poor isolation**). |
| **Privacy and Metadata Exposure** | Relay sees client IPs, random channel\_id, timing, and padded 128 B payload size; zero coordinates. | Same relay metadata when relayed; **DHT ads leak pairings unless removed**. | Iroh relay sees EndpointId pairs; no public DHT write if signals only. |
| **Licensing and Maintenance** | MIT / Apache-2.0 crates (tokio-tungstenite, axum, RustCrypto). | Verify holochain-moq license locally; high custom protocol maintenance. | Holochain CAL-1.0 with Combined-Work-Exception. |
| **Compatibility with Huber** | **Full** compatibility with Invariants 1–10 and ADR-006. | **Conditional** — compatible only after stripping DHT ads & media and adding Market grants. | **Incompatible** with clean failure isolation and mobile reliability gates. |
| **Evidence Quality** | High on standards & crates (VERIFIED SOURCE FACT); Huber latency unmeasured. | Low–Moderate (incomplete relay; only 1 retention \+ 3 lifecycle tests verified earlier). | High on protocol limitations (VERIFIED SOURCE FACT); mobile performance unmeasured. |
| **Recommendation** | **SELECT as primary RT-01 transport** for Option A & Option B (ENGINEERING RECOMMENDATION). | **MAINTAIN as optional adapter** (MoqRealtimeTransport) behind trait for empirical benchmarking (ENGINEERING RECOMMENDATION). | **REJECT** for live GPS tracking (ENGINEERING RECOMMENDATION). |
| **Reconsideration Trigger** | Physical handoff tests show TCP reconnect gaps \>5 s p95 on UK cellular networks. | Local audit \+ handset tests prove MoQ+relay beats WebSocket with 0% UDP-block lockout. | Holochain introduces mobile-safe non-WASM scoped ephemeral datagrams. |

### **9.4 Explicit recommendation on holochain-moq integration and benchmarking gates**

Huber should **not** deploy holochain-moq as its primary beta transport based on decentralisation preference alone (ENGINEERING RECOMMENDATION). Instead: (1) for the **initial synthetic prototype (Option A)**, use an in-memory deterministic synthetic port plus the **E2EE WebSocket Relay**; (2) for the **controlled real-device technical beta (Option B)**, run the **E2EE WebSocket Relay** as the primary RT-01 transport and build an optional standalone **MoqRealtimeTransport** adapter behind RealtimeTransport for controlled head-to-head benchmarking; and (3) for **long-term multi-market operators (Option C)**, support a **hybrid architecture** behind RealtimeTransport (MoQ/QUIC where supported and proven beneficial, with automatic WebSocket TCP 443 fallback on UDP-blocked networks).  
To avoid code duplication and media bloat, do **not** vendor holochain-moq files into Huber. Once local inspection of 15d9fd39 completes, extract only the non-media, non-DHT transport/live-slot subset inside holochain-moq into a clean shared Rust crate (e.g., moq-ephemeral-transport, verifying license compatibility with Huber's cargo deny policy) with zero Holochain HDK or codec dependencies, and import it solely from an optional crates/huber-rt-moq adapter (ESTIMATE: 2–3 weeks of focused extraction and hardening).  
**Reproducible transport-switching experiment:** Replay identical 60-minute recorded Lancaster GPS traces (1,200 samples at 3 s cadence) across all three transports (WebSocket Relay, MoqRealtimeTransport, and Holochain Signals baseline) measuring end-to-end latency, p50/p95 latest-position age, message loss/reordering, Wi-Fi↔cellular reconnect time, battery drain, RSS memory, network bytes, UDP-port-443 block survival, max retained history (must be ≤1 sample), and revocation enforcement latency. Promote MoQ to primary only if empirical handset measurements show: (a) ≥40% reduction in p95 handoff staleness gap, (b) ≤10% battery overhead delta vs. WebSocket, (c) 100% pass rate on all negative/revocation tests, and (d) transparent automatic fallback when UDP is blocked (ENGINEERING RECOMMENDATION — provisional gate).

## **10\. Road-based arrival-time and map-matching integration**

Building on R05's baseline (**Valhalla 3.8.3 (MIT)** behind Market's Router port), live driver coordinates must undergo HMM map matching before driving passenger ETAs or map animations. Naive Euclidean snapping to the nearest road segment causes erratic heading flips across Lancaster's one-way city-centre gyratory, River Lune bridges, and dual carriageways.

### **10.1 Valhalla Meili map matching and ETA recalculation pipeline**

Valhalla ships natively with **Meili**, an HMM map-matching engine exposed via POST /trace\_route (returning road-snapped geometry and narrative) and POST /trace\_attributes (returning per-edge road metadata, speed limits, and OSM way IDs) (VERIFIED SOURCE FACT). For live rides, Huber should maintain a strictly RAM-only sliding window of the **last 4–6 valid driver GPS fixes** (12–18 s at 3 s cadence, purged immediately on ride termination) and invoke /trace\_attributes or /trace\_route with shape\_match: "map\_snap", setting trace\_options.gps\_accuracy to the device's horizontal\_accuracy\_m (clamped to 5–40 m) and trace\_options.search\_radius to min(max(2.0 \* accuracy\_m, 25.0), 100.0)—respecting Valhalla's documented **100 m hard maximum** on search\_radius (VERIFIED SOURCE FACT / ENGINEERING RECOMMENDATION). Keep turn\_penalty\_factor near default for vehicles, as high pedestrian smoothing factors (e.g., 500\) degrade clean vehicular GPS traces.  
To prevent noisy second-by-second ETA jitter and bound Valhalla CPU load, trigger a fresh /route(driver\_matched, pickup\_snapped, costing="auto") calculation **only** on material state changes: (1) ≥30 s elapsed since the last route computation, (2) matched coordinate deviates ≥150 m orthogonally from the active route polyline (**off-route detection**), or (3) driver enters the final 300 m approach zone (ESTIMATE / ENGINEERING RECOMMENDATION consistent with R05). Because RT-01 is end-to-end encrypted, the **driver app**—which holds both its own live GPS and the agreed pickup point—requests transient ETA refreshes from the Market's authenticated /v1/driver/eta-refresh endpoint (zero disk logging) and embeds the resulting (road\_eta\_s, matched\_coord, is\_road\_matched) inside the encrypted RealtimeSample sent to the rider (ENGINEERING RECOMMENDATION). Passenger browsers **never** compute authoritative fares, and dynamic road ETAs never modify quoted fares (REPOSITORY OBSERVATION).

### **10.2 Display freshness, uncertainty, and arrival semantics**

Huber's UI must never fabricate false precision when GPS or Valhalla degrades. Six distinct quantities must remain explicitly separated in client state (ENGINEERING RECOMMENDATION):

| State / Quantity | Authoritative Source | Freshness and Display Policy |
| :---- | :---- | :---- |
| **Last known raw GPS coordinate** | Driver GNSS (observed\_at\_ms) | Fallback diagnostic reference only; never animate smoothly across \>10 s dropouts. |
| **Last valid road-matched coordinate** | Valhalla Meili map\_snap | Drives passenger map pin when match succeeds and age ≤30 s; greyed out during 10–30 s staleness. |
| **Last confirmed driver presence** | Market GEO-03 received\_at\_ms | Controls pre-booking H3 candidate eligibility only (hard 30 s TTL). |
| **Most recent road ETA** | Valhalla /route duration\_s | Displayed as a rounded minute range with explicit traffic\_mode: "none" notice (*"5–7 min · excludes live traffic"*). |
| **Age of displayed location** | client\_now \- received\_at\_ms | \<10 s: *"Updating live"*; 10–30 s: *"Last updated Xs ago"* (amber); \>30 s: hide vehicle pin, show *"Location unavailable"* (REPOSITORY OBSERVATION). |
| **Pickup proximity and arrival** | Explicit driver confirmation (+ optional \<50 m hint) | **GPS proximity alone NEVER transitions a ride to Arrived, Started, or Completed** (Invariant 6). Entering \<50 m while stationary (speed \< 1.5 m/s) merely highlights the driver's manual *"I've Arrived"* confirmation button. |

On **driver reassignment** (new Market booking\_revision), the Market revokes the prior channel\_id, the passenger UI clears the previous driver pin and ETA, and a fresh RideLocationGrant \+ ephemeral key exchange initialises tracking for the newly assigned driver (ENGINEERING RECOMMENDATION).

## **11\. Spoofing and location-security threat model**

No single OS flag or hardware attestation proves a GPS observation is physically authentic: rooted devices can hook Location.isMock(), software-defined radio (SDR) GNSS spoofers deceive unrooted baseband chips without touching OS APIs, and Google Play Integrity excludes privacy-focused non-Google Android ROMs such as Volla phones. Huber therefore applies **layered, proportional anti-spoofing controls** (ENGINEERING RECOMMENDATION).

### **11.1 Threat mechanisms and platform signal capabilities**

Casual spoofing apps (Android Developer Options mock providers, Xcode GPX simulation) are caught cheaply via **Location.isMock()** (Android API 31+) and **CLLocationSourceInformation.isSimulatedBySoftware** / **isProducedByAccessory** (iOS). At the platform-integrity layer, **Android Play Integrity API** returns MEETS\_DEVICE\_INTEGRITY (hardware-backed proof of locked bootloader and certified ROM on Android 13+), optional MEETS\_STRONG\_INTEGRITY, appLicensingVerdict: "LICENSED", and appAccessRiskVerdict (detecting screen-capturing or overlay tools) (VERIFIED SOURCE FACT). However, Play Integrity returns empty verdicts on sideloaded builds, non-Play distributions, and uncertified custom ROMs. On iOS, **Apple App Attest** binds hardware Secure Enclave integrity to an unmodified binary (VERIFIED SOURCE FACT), while direct **Android Key Attestation** can be verified server-side against android.googleapis.com/attestation/root (accepting both the legacy RSA root and the ECDSA P-384 "Key Attestation CA1" active from 1 February 2026\) and Google's revocation list at android.googleapis.com/attestation/status (VERIFIED SOURCE FACT — Oct 2026 hardware-keys engineering analysis). Neither Play Integrity nor App Attest detects external RF GNSS spoofing.  
Server-side plausibility checks close the gap on OS-agnostic threats without vendor lock-in (ENGINEERING RECOMMENDATION). Using server-assigned received\_at\_ms deltas (never phone wall clocks), the Market rejects impossible teleportation when implied speed v \= max(0, Haversine(\[span\_138\](start\_span)\[span\_138\](end\_span)p\_prev, p\_curr) \- acc\_prev \- acc\_curr) / max(Δt\_server, 1 s) \> 45 m/s (162 km/h). Subtracting the reported horizontal accuracy radii prevents 30–40 m urban-canyon multipath bounces from falsely flagging honest drivers. In real-world pilots, background anomaly scoring flags zero-variance synthetic coordinates, off-road straight-line jumps across barriers (e.g., crossing the River Lune away from bridges), and anomalous mock/emulator rates—while shift\_epoch fencing, sender-constrained signed sessions, and strict market\_id checks block token theft, shared-device conflicts, replayed packets, and cross-marketplace replay.

### **11.2 Comparison matrix 7: Location spoofing defences**

| Control Layer | Benefits | Risks / Bypass Modes | Complexity | Runtime Dependencies | Security Implications | Compatibility with Huber | Evidence Quality | Recommendation (Beta vs. Pilot) | Reconsideration Trigger |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **OS Mock Flags (isMock / isSimulatedBySoftware)** | Zero cost; blocks casual mock-GPS apps and simulators immediately. | Hooked trivially on rooted/jailbroken devices; blind to RF spoofers. | **Low** | Native OS Location APIs. | Client-side hint only—never sole proof. | Full (allow explicit override only under \#\[cfg(test)\]). | High (VERIFIED SOURCE FACT). | **Required in Option B Beta & Pilot** (ENGINEERING RECOMMENDATION). | N/A (baseline hygiene). |
| **Signed Session \+ Monotonic seq \+ shift\_epoch** | Blocks replay, out-of-order injection, multi-phone sharing, and cross-market spoofing. | Compromised device holding valid key can still sign fake coordinates locally. | **Low–Moderate** | ed25519-dalek 3.0.0, SEC-02 session keys. | Cryptographic origin and sequence integrity. | Core Huber requirement (Invariant 5). | High (VERIFIED SOURCE FACT). | **Required in Option A, B & Pilot** (ENGINEERING RECOMMENDATION). | N/A (mandatory). |
| **Server Kinematic and Road-Network Plausibility** | Detects teleportation, impossible velocities, and synthetic off-road bots without Google/Apple lock-in. | False positives in multipath spikes if accuracy buffer omitted; slow road-following replays evade simple speed checks. | **Moderate** | h3o/Haversine \+ optional Valhalla snap check. | Server-enforced anomaly barrier; strip exact coords from audit logs. | Full; works identically on de-Googled Android. | Moderate (ENGINEERING RECOMMENDATION). | **Speed check in Option B; road-consistency scoring in Pilot**. | False-positive rate \>1% during Profile 3 Lancaster drives. |
| **Play Integrity / Apple App Attest** | Strong deterrent against emulators, repackaged binaries, and rooted Sybil farms. | Excludes sideloaded/FOSS/Volla ROMs if hard-blocked; adds Google/Apple API dependency. | **Moderate–High** | Play Integrity SDK \+ server verifier; Apple App Attest CBOR verifier. | Verifies app/OS environment, **not** RF GNSS integrity. | Tension with de-Googled privacy phones unless used as risk tier. | High (VERIFIED SOURCE FACT). | **Optional telemetry in Beta; tiered risk control in Pilot** (ENGINEERING RECOMMENDATION). | Sustained emulator or rooted-device Sybil attacks in pilot. |
| **Independent Driver Enrolment (SEC-02)** | Raises identity and operational cost of Sybil/ghost-driver attacks sharply. | Operator onboarding effort. | **Moderate** (ops) | SEC-02 signed enrolment & out-of-band fingerprint check. | Ties cryptographic keys to verified physical drivers. | Native to Huber's cooperative marketplace design. | High (REPOSITORY OBSERVATION). | **Required before any real-world Pilot** (ENGINEERING RECOMMENDATION). | N/A (mandatory for public rides). |

## **12\. Data protection and retention analysis**

**Mandatory legal boundary:** End-to-end encryption and 30-second RAM-only storage drastically lower breach exposure, **but do not automatically confer legal compliance** (VERIFIED SOURCE FACT). Before running Option B with non-team participants or launching Option C publicly, Huber's marketplace operator must engage qualified UK data-protection counsel and execute a formal **Data Protection Impact Assessment (DPIA)**.

### **12.1 UK GDPR, Data (Use and Access) Act 2025, and PECR obligations**

In Huber's target UK jurisdiction (Lancaster), real-device location processing falls under the **UK GDPR (as amended)**, the **Data Protection Act 2018 (DPA 2018\)**, the **Data (Use and Access) Act 2025 (DUAA)** (Royal Assent **19 June 2025**, with ICO guidance actively updated through December 2026), and the **Privacy and Electronic Communications Regulations (PECR)** (VERIFIED SOURCE FACT).  
**Legal requirements versus engineering choices (VERIFIED SOURCE FACT):**

> * **Personal data status:** UK GDPR explicitly lists **location data** as an identifier of personal data. Per Recital 26 and ICO guidance, **pseudonymised or encrypted location data** (such as channel\_id ciphertexts or session-linked H3 entries where the controller or participants can re-identify the driver) **remains personal data**. Even inaccurate GPS coordinates relating to an identifiable individual remain personal data subject to Article 5(1)(d) accuracy and Article 25(1) data-protection-by-design obligations—enforced recently in the ICO's November 2026 Home Office Helios reprimand.  
> * **OS permission vs. UK GDPR lawful basis:** Granting "While Using App" permission in Android or iOS satisfies platform security sandboxing, **not** UK GDPR Article 6 lawful basis or Article 13/14 transparency. ICO guidance on **Contract (Article 6(1)(b))** stresses strict *necessity*: if a less intrusive design achieves the service (such as coarse Res-7 supply tiers instead of broadcasting raw driver coordinates pre-booking), Contract cannot justify excess collection. DUAA 2025 also introduced **Recognised Legitimate Interests** alongside Legitimate Interests (e.g., for fraud/spoofing detection), which counsel must document per processing purpose. While PECR Regulation 14 primarily regulates *public electronic communications providers* and value-added network location services, counsel should confirm PECR cookie/device-storage boundaries for any mobile telemetry or push tokens.  
> * **Mandatory DPIA triggers:** Under UK GDPR Article 35 and ICO DPIA guidance (incorporating WP248rev01 high-risk criteria), a DPIA is **legally mandatory** whenever processing involves **tracking individuals' geolocation** alongside any second high-risk factor—explicitly including: (1) tracking workers'/drivers' geolocation (vulnerable data subjects / power imbalance), (2) innovative technological solutions (decentralised Holochain \+ E2EE tracking), or (3) data whose breach could cause **risk of physical harm** (stalking/harassment).  
> * **Processors and cross-border transfers:** Self-hosting Valhalla 3.8.3, Photon 1.3.0, Protomaps PMTiles, and the Tracking Relay on GDPR-compliant UK/EU infrastructure (e.g., Hetzner Germany/Finland) prevents sending rider searches or driver coordinates to US commercial map APIs. Conversely, **APNs**, **FCM**, **Play Integrity**, and crash-reporting SDKs involve third-party processors and potential international transfers; as an engineering safeguard, Huber must **never** include coordinates, street addresses, or ride locations inside push notification payloads or crash reports (ENGINEERING RECOMMENDATION).

### **12.2 Location-data processing and retention inventory**

| Data Element | Legal Classification | Processing System(s) | Purpose and Candidate Lawful Basis (Verify w/ Counsel) | Maximum Retention | Technical Deletion / Minimisation Enforcement |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **Driver idle H3 Res-8 and raw fix** | Personal Data | Rust Market RAM (PresenceStore) | Availability and dispatch (Contract / Legitimate Interests) | **≤30 seconds** (RAM only) | Automatic TTL eviction; zero disk/log/backup writes; disable core dumps/swap. |
| **Pre-booking rider search text and pickup pin** | Personal Data | Rust Market RAM \+ self-hosted Photon/Valhalla loopback | Pre-contractual quote (Contract, Art. 6(1)(b)) | **Transient request (\<2 s)** | Zero query/body logging in reverse proxy, Rust tracing, Photon, and Valhalla. |
| **Post-booking RT-01 live GPS ciphertext** | Personal Data (Pseudonymised/Encrypted) | Driver device \-\> Relay RAM \-\> Rider device | Active ride coordination and safety (Contract) | **Single latest slot ≤30 s** in RAM; zero history | watch(1) overwrite; immediate key & slot zeroization on ride end/cancel/dispute. |
| **Relay metadata (IP, channel\_id, timing)** | Personal Data (Online Identifier) | Reverse proxy / Tracking Relay | Transport delivery & DoS protection (Legitimate Interests) | **0 s** for IP-to-channel\_id linkage; ≤7–14 days aggregate edge DDoS logs | Strip tokens and channel\_id from access logs; automated edge log rotation. |
| **Signed v2 / future v3 agreement and route salt** | Personal Data (Contractual Record) | Local SQLCipher vaults; public DHT holds **salted hash only** (v3) | Contract performance, legal obligation, dispute accountability | Statutory/accounting period (local vault erasable where lawful) | Plaintext addresses and routes never written to public DHT. |
| **Anti-spoofing anomaly events** | Personal Data | Market security audit store | Security & fraud prevention (Legitimate Interests) | **≤30–90 days** (ENGINEERING RECOMMENDATION) | Record anomaly code (ImplausibleVelocity, OsMockFlag) \+ session\_id \+ coarse Res-7 cell only—**strip exact lat/lon**. |
| **Crash reports and incident exports** | Potentially Personal Data | Crash collector / Support workflow | Reliability / user-initiated safety investigation | Incident resolution \+ statutory period | Automated coordinate scrubber before crash upload; zero silent support eavesdropping on RT-01. |

Structurally keeping live GPS strictly ephemeral (≤30 s RAM-only, zero backups) sharply simplifies **data subject rights** (Access, Rectification, Erasure, and Data Portability—updated 14 December 2026 under DUAA 2025\) and **incident response** (72-hour ICO breach assessment), because no historical live trajectory database exists to leak or expunge (ENGINEERING RECOMMENDATION).

## **13\. Physical-device benchmarking methodology**

Emulator simulations, recorded synthetic traces, and real physical driving measure fundamentally different failure domains and must **never** be conflated (ENGINEERING RECOMMENDATION).

### **13.1 Required physical hardware matrix**

| Device Category | Representative Hardware | Specific Failure Modes Exercised |
| :---- | :---- | :---- |
| **1\. Low-memory Android** | 4 GB RAM budget handset (entry-level Samsung Galaxy A-series / Xiaomi / Motorola on Android 14–16) | OEM background power managers, OOM FGS termination, single-band GNSS TTFF and accuracy. |
| **2\. Recent Android** | Google Pixel 9/10 or Samsung Galaxy S25/S26 running **Android 17** (API 37\) | Android 17 app memory limits, Google Play Location Button, L1+L5 GNSS power draw. |
| **3\. Low-memory iPhone** | 3–4 GB RAM iPhone (iPhone SE 3rd gen / iPhone 12/13 mini on iOS 18–26) | iOS Jetsam RAM ceiling (proposed \<450 MB research budget) during active CLBackgroundActivitySession. |
| **4\. Recent iPhone** | iPhone 16/17 Pro running **iOS 26.x** | Dynamic Island indicator lifecycle, dual-band GNSS, Safari 26.4+ WebTransport. |

### **13.2 Three reproducible test profiles**

> 1. **Profile 1 — Synthetic laboratory (CI & workstation, executable immediately):** Replay recorded Lancaster GPS tracks (100+ routes plus edge-case fault traces) through SyntheticLocationSource into authenticated Market sessions and the RT-01 relay under deterministic fault injection (tc netem / toxiproxy): 5%–20% packet loss, 200–1,500 ms jitter, reordered packets, 30–90 s and 5-minute network blackouts, UDP port 443 block, relay restart, Market restart, mid-ride grant revocation, and a 1-hour stalled-reader bounded-memory soak test.  
> 2. **Profile 2 — Controlled stationary-device experiment (physical handsets, desk/carpark):** Run 2-hour continuous shift sessions using genuine Android/iOS location APIs covering cold/warm/hot TTFF, 30-minute screen lock, app switching to external maps, Low Power Mode / Battery Saver, Wi-Fi-to-cellular handoff (disable Wi-Fi mid-stream), OS process kill, user force-stop, runtime permission revocation, and stationary multipath drift.  
> 3. **Profile 3 — Controlled real-device movement (Lancaster lawful test journeys):** Consenting team members execute ≥20 supervised rides spanning Lancaster's city-centre one-way gyratory, River Lune bridges, multi-storey car park signal loss, 30–90 s offline cellular zones, and Lancaster ↔ Morecambe arterial trips, logging independent NTP-synced reference timestamps, odometer distances, Android adb dumpsys batterystats, and iOS Xcode Energy Organizer readings.

### **13.3 Reporting requirements and provisional acceptance thresholds**

Every test report must record device model, OS build, app commit SHA, mobile carrier, **total sample count (n)**, **total failures/drops (never filtered out)**, **p50**, **p95**, and **maximum** across all runs (ENGINEERING RECOMMENDATION). Because no physical-device experiments have yet been executed for Huber, every numeric threshold below is a **provisional target requiring maintainer pre-test approval**.

| Metric | Measurement Procedure | Provisional Acceptance Target (Pre-Test Approval Required) | Evidential Basis |
| :---- | :---- | :---- | :---- |
| **Warm/Hot TTFF** | Shift start \-\> first valid fix (acc \<= 40 m) | p50 ≤ 5 s; p95 ≤ 15 s (outdoor open/suburban) | PROVISIONAL TARGET (GNSS hot-start range 1–5 s). |
| **Outdoor Horizontal Accuracy** | Device horizontal\_accuracy\_m and Meili snap offset | p50 ≤ 10 m; p95 ≤ 25 m (excluding tunnels/garages) | PROVISIONAL TARGET (L1/L5 urban literature). |
| **Missing Update Rate (3 s ride)** | Expected vs. received valid samples in normal coverage | ≤ 3% missing samples over 30-min drive | PROVISIONAL TARGET. |
| **End-to-End Sample Age (RT-01)** | rider\_render\_ts \- driver\_observed\_ts (NTP-synced) | p50 ≤ 1.0 s; p95 ≤ 3.5 s; stale UI fires cleanly at 10 s | PROVISIONAL TARGET (aligned to RT-01 3 s/10 s defaults). |
| **Wi-Fi ↔ Cellular Handoff Reconnect** | Interface toggle \-\> next decrypted sample | p95 ≤ 5.0 s (aligned to MOBILE-01 draft target) | PROVISIONAL TARGET (unmeasured). |
| **Tunnel / 30–90 s Offline Recovery** | Signal return \-\> live green UI state | p95 ≤ 10.0 s; 0 booking mutations; 0 replayed stale points | PROVISIONAL TARGET \+ Invariant 7\. |
| **Long-Shift Battery Drain (2 h)** | Physical drain via OS energy profiler (screen off/nav) | Idle presence (15 s): ≤ 4%/h; Active tracking (3 s): ≤ 8%/h | PROVISIONAL TARGET (MOBILE-01 idle draft target \<3%/h; active GNSS adds draw). |
| **Cellular Data Consumption** | OS socket counters per active tracking hour | ≤ 1.0 MB/h (arithmetic estimate \~0.26 MB/h at 220 B / 3 s) | PROVISIONAL TARGET (ESTIMATE). |
| **Stalled-Reader Relay Memory (1 h)** | Relay RSS under 1,200 published samples w/ frozen reader | ≤ 1 KiB queued per ride; zero monotonic memory growth | MANDATORY INVARIANT (RT-01 spec). |
| **Revocation Enforcement Latency** | Market revoke \-\> relay socket close & reconnect refusal | p95 ≤ 500 ms; **0** post-revoke samples after 1 s; **100%** reconnect rejection | MANDATORY SECURITY GATE (RT-01 spec). |

## **14\. Proposed Rust interfaces and message schemas**

All types and endpoints below are **proposed contracts** designed to integrate cleanly with Huber's existing Rust workspace (crates/int01, crates/huber-core, crates/huber-geo) without altering merged code (ENGINEERING RECOMMENDATION). Every struct holding coordinates implements a **custom redacted fmt::Debug** printing \[REDACTED\_COORD\] to prevent the default-Debug logging hazard flagged in PR \#23 (REPOSITORY OBSERVATION). Using integer fixed-point coordinates (lat\_e7: i32, lon\_e7: i32) also eliminates JSON float formatting ambiguities such as 5200.0.

### **14.1 GEO-03 Rust domain contracts (Proposed)**

`use std::fmt;`  
`use serde::{Deserialize, Serialize};`

`/// Canonical schema version for forward-compatible presence evolution.`  
`pub const LOCATION_OBS_SCHEMA_V1: u16 = 1;`

`#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`#[serde(rename_all = "snake_case")]`  
`pub enum ShiftStatus {`  
    `Offline,`  
    `Available,`  
    `DegradedGps,`  
    `AssignedRide,`  
    `Suspended,`  
`}`

`#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`#[serde(rename_all = "snake_case")]`  
`pub enum DriverEligibility {`  
    `Eligible,`  
    `NotEnrolled,`  
    `Suspended,`  
    `ActiveBookingConflict,`  
    `ConflictingDeviceSession,`  
`}`

`#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`pub struct DriverSession {`  
    `pub market_id: String,`  
    `pub session_id: String,            // 128-bit random opaque token ID`  
    `pub driver_agent_id: String,       // Verified Holochain AgentPubKey (base64url)`  
    `pub device_instance_id: String,    // Per-install device identifier`  
    `pub shift_epoch: u64,              // Monotonic fencing token per driver`  
    `pub status: ShiftStatus,`  
    `pub started_at_ms: i64,            // Server UTC ms`  
    `pub expires_at_ms: i64,            // Server-authoritative session expiry`  
`}`

`#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`pub struct LocationQualityFlags {`  
    `pub is_fused: bool,`  
    `pub is_stationary: bool,`  
    `pub is_approximate_permission: bool,`  
    `pub os_mock_reported: bool,        // Android Location.isMock / iOS isSimulatedBySoftware`  
    `pub external_accessory: bool,      // iOS isProducedByAccessory`  
`}`

`/// Wire observation sent by authenticated driver device.`  
`/// Custom Debug redacts coordinates.`  
`#[derive(Clone, Serialize, Deserialize)]`  
`pub struct LocationObservation {`  
    `pub schema_version: u16,           // Must equal 1`  
    `pub market_id: String,`  
    `pub session_id: String,`  
    `pub shift_epoch: u64,`  
    `pub seq: u64,                      // Strictly increasing per shift_epoch`  
    `pub observed_at_ms: i64,           // Untrusted device UTC timestamp (skew-checked only)`  
    `pub device_monotonic_ns: u64,      // Monotonic clock since device boot`  
    `pub lat_e7: i32,                   // Latitude * 1e7 (range -900_000_000..=900_000_000)`  
    `pub lon_e7: i32,                   // Longitude * 1e7 (range -1_800_000_000..=1_800_000_000)`  
    `pub horizontal_accuracy_m: u16,    // Validated integer metres (reject > 40m for dispatch)`  
    `pub speed_cm_s: Option<u16>,       // Optional speed in cm/s`  
    `pub bearing_deg_x10: Option<u16>,  // Optional heading 0..=3600 (tenths of a degree)`  
    `pub flags: LocationQualityFlags,`  
`}`

`impl fmt::Debug for LocationObservation {`  
    `fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {`  
        `f.debug_struct("LocationObservation")`  
            `.field("schema_version", &self.schema_version)`  
            `.field("market_id", &self.market_id)`  
            `.field("session_id", &self.session_id)`  
            `.field("shift_epoch", &self.shift_epoch)`  
            `.field("seq", &self.seq)`  
            `.field("coords", &"[REDACTED_COORD]")`  
            `.field("horizontal_accuracy_m", &self.horizontal_accuracy_m)`  
            `.field("flags", &self.flags)`  
            `.finish()`  
    `}`  
`}`

`#[derive(Clone, Debug, PartialEq, Eq)]`  
`pub struct PresenceExpiry {`  
    `pub ttl_ms: i64,                   // Default 30_000 ms (aligned to GEO-01)`  
    `pub received_at_ms: i64,           // Server authoritative receipt time`  
    `pub expires_at_ms: i64,            // received_at_ms + ttl_ms`  
`}`

`/// Internal validated update accepted by PresenceStore.`  
`#[derive(Clone)]`  
`pub struct PresenceUpdate {`  
    `pub session: DriverSession,`  
    `pub observation: LocationObservation,`  
    `pub expiry: PresenceExpiry,`  
    `pub h3_res8_cell: u64,             // h3o::CellIndex representation`  
`}`

`/// Internal Market candidate (NEVER serialized directly to browsing riders).`  
`#[derive(Clone)]`  
`pub struct DiscoveryCandidate {`  
    `pub driver_agent_id: String,`  
    `pub shift_epoch: u64,`  
    `pub h3_res8_cell: u64,`  
    `pub straight_line_m: u32,`  
    `pub received_at_ms: i64,`  
    `pub horizontal_accuracy_m: u16,`  
`}`

`/// Coarse privacy-preserving response safe for authenticated browsing riders.`  
`#[derive(Clone, Debug, Serialize, Deserialize)]`  
`pub struct CoarseSupplySummary {`  
    `pub market_id: String,`  
    `pub h3_res7_cell: String,`  
    `pub supply_tier: String,           // "none" | "limited" | "available" | "busy"`  
    `pub eta_bucket_min: Option<(u16, u16)>, // e.g., (4, 6) minutes; None if unavailable`  
    `pub traffic_mode: String,          // "none" (explicitly traffic-unaware)`  
    `pub computed_at_ms: i64,`  
`}`

`pub trait PresenceStore: Send + Sync {`  
    `fn upsert_presence(&self, update: PresenceUpdate) -> Result<(), PresenceError>;`  
    `fn evict_driver(&self, market_id: &str, driver_agent_id: &str, min_epoch: u64);`  
    `fn query_candidates(`  
        `&self,`  
        `market_id: &str,`  
        `center_lat_e7: i32,`  
        `center_lon_e7: i32,`  
        `radius_m: u32,`  
        `now_ms: i64,`  
        `limit: usize,`  
    `) -> Vec<DiscoveryCandidate>;`  
    `fn prune_expired(&self, now_ms: i64) -> usize;`  
`}`

`#[derive(Clone, Debug, PartialEq, Eq)]`  
`pub enum PresenceError {`  
    `InvalidSchemaVersion,`  
    `InvalidCoordinateOrAccuracy,`  
    `ApproximateLocationRejected,`  
    `MockLocationRejected,`  
    `StaleOrOutOfOrderSeq { expected_gt: u64, got: u64 },`  
    `StaleShiftEpoch { current: u64, got: u64 },`  
    `ClockSkewExceeded,`  
    `ImplausibleVelocity,`  
    `UnauthorizedSession,`  
    `StoreCapacityExceeded,`  
`}`

### **14.2 RT-01 Rust domain contracts (Proposed)**

`use serde::{Deserialize, Serialize};`

`#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`#[serde(rename_all = "snake_case")]`  
`pub enum TrackingRole {`  
    `PublisherDriver,`  
    `SubscriberRider,`  
`}`

`#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]`  
`#[serde(rename_all = "snake_case")]`  
`pub enum TrackingState {`  
    `Idle,`  
    `Connecting,`  
    `UpdatingLive,`  
    `Stale { age_s: u32 },`  
    `LocationUnavailable,`  
    `PoorAccuracy { accuracy_m: u16 },`  
    `DriverDisconnected,`  
    `TrackingEnded,`  
    `RideStateUncertain,`  
`}`

`/// Market-signed authorization token scoping live tracking strictly to one ride.`  
`#[derive(Clone, Debug, Serialize, Deserialize)]`  
`pub struct RideLocationGrant {`  
    `pub grant_version: u16,               // 1`  
    `pub grant_id: String,`  
    `pub market_id: String,`  
    `pub ride_id: String,`  
    `pub channel_id: String,               // 32-byte random hex (UNLINKABLE to ride_id)`  
    `pub subject_agent: String,            // Holder's Holochain AgentPubKey`  
    `pub peer_agent: String,               // Authorized counterparty AgentPubKey`  
    `pub role: TrackingRole,`  
    `pub booking_revision: u64,`  
    `pub tracking_epoch: u32,`  
    `pub issued_at_ms: i64,`  
    `pub expires_at_ms: i64,               // Short TTL (e.g., 300_000 ms)`  
    `pub relay_endpoint: String,           // WSS or MoQ URL hint`  
    `pub market_signature_ed25519: String, // Detached Ed25519 sig over canonical grant bytes`  
`}`

`/// Plaintext payload sealed inside XChaCha20-Poly1305 (padded to fixed 128B block before sealing).`  
`#[derive(Clone, Serialize, Deserialize)]`  
`pub struct RealtimeSample {`  
    `pub seq: u64,`  
    `pub observed_at_ms: i64,`  
    `pub lat_e7: i32,`  
    `pub lon_e7: i32,`  
    `pub horizontal_accuracy_m: u16,`  
    `pub speed_cm_s: Option<u16>,`  
    `pub bearing_deg_x10: Option<u16>,`  
    `pub road_eta_s: Option<u32>,          // Optional driver-refreshed Valhalla ETA (traffic_mode=none)`  
    `pub is_road_matched: bool,`  
`}`

`/// Wire frame carried by untrusted relay (zero plaintext coordinates).`  
`#[derive(Clone, Debug, Serialize, Deserialize)]`  
`pub struct EncryptedSampleEnvelope {`  
    `pub schema_version: u16,              // 1`  
    `pub channel_id: String,`  
    `pub tracking_epoch: u32,`  
    `pub seq: u64,`  
    `pub nonce_b64: String,                // 24 bytes (XChaCha20-Poly1305)`  
    `pub ciphertext_b64: String,           // Fixed 128B padded plaintext + 16B Poly1305 tag`  
`}`

`#[derive(Clone, Debug, PartialEq, Eq)]`  
`pub enum TransportError {`  
    `GrantInvalidOrExpired,`  
    `GrantRevoked,`  
    `UnauthorizedRole,`  
    `StaleSequence,`  
    `DecryptionFailed,`  
    `ConnectionLost,`  
    `ProtocolViolation,`  
    `BackpressureDropped,`  
    `Timeout,`  
`}`

`#[async_trait::async_trait]`  
`pub trait LocationPublisher: Send + Sync {`  
    `async fn publish(&self, envelope: EncryptedSampleEnvelope) -> Result<(), TransportError>;`  
    `async fn renew_grant(&self, grant: RideLocationGrant) -> Result<(), TransportError>;`  
    `async fn close(&self) -> Result<(), TransportError>;`  
`}`

`#[async_trait::async_trait]`  
`pub trait LocationSubscriber: Send + Sync {`  
    `/// Returns the newest unconsumed encrypted envelope (latest-value-only semantics).`  
    `async fn next_latest(&mut self) -> Result<EncryptedSampleEnvelope, TransportError>;`  
    `async fn renew_grant(&self, grant: RideLocationGrant) -> Result<(), TransportError>;`  
    `async fn close(&self) -> Result<(), TransportError>;`  
`}`

`#[async_trait::async_trait]`  
`pub trait RealtimeTransport: Send + Sync {`  
    `async fn open_publisher(&self, grant: RideLocationGrant) -> Result<Box<dyn LocationPublisher>, TransportError>;`  
    `async fn open_subscriber(&self, grant: RideLocationGrant) -> Result<Box<dyn LocationSubscriber>, TransportError>;`  
`}`

### **14.3 Example JSON wire messages (fictional Lancaster identifiers)**

**Proposed endpoint:** WSS /v1/driver/presence — LocationObservation:  
`{`  
  `"schema_version": 1,`  
  `"market_id": "uk-lancaster-beta",`  
  `"session_id": "sess_019b74c2e91f7a8b9c0d1e2f3a4b5c6d",`  
  `"shift_epoch": 14,`  
  `"seq": 402,`  
  `"observed_at_ms": 1798717200450,`  
  `"device_monotonic_ns": 84519200411200,`  
  `"lat_e7": 540472100,`  
  `"lon_e7": -28014300,`  
  `"horizontal_accuracy_m": 8,`  
  `"speed_cm_s": 890,`  
  `"bearing_deg_x10": 1425,`  
  `"flags": {`  
    `"is_fused": true,`  
    `"is_stationary": false,`  
    `"is_approximate_permission": false,`  
    `"os_mock_reported": false,`  
    `"external_accessory": false`  
  `}`  
`}`

**Proposed endpoint:** POST /v1/rides/{ride\_id}/tracking-grant — RideLocationGrant:  
`{`  
  `"grant_version": 1,`  
  `"grant_id": "grt_019b74c311a47b2e88c14d9f20e7b102",`  
  `"market_id": "uk-lancaster-beta",`  
  `"ride_id": "ride_20261231_lancaster_0042",`  
  `"channel_id": "9f8e7d6c5b4a392817162534435261708f9e0d1c2b3a495867768594a3b2c1d0",`  
  `"subject_agent": "uhCAk_FICTIONAL_RIDER_AGENT_KEY_001",`  
  `"peer_agent": "uhCAk_FICTIONAL_DRIVER_AGENT_KEY_009",`  
  `"role": "subscriber_rider",`  
  `"booking_revision": 3,`  
  `"tracking_epoch": 1,`  
  `"issued_at_ms": 1798717210000,`  
  `"expires_at_ms": 1798717510000,`  
  `"relay_endpoint": "wss://relay.lancaster.example.invalid/v1/rt01",`  
  `"market_signature_ed25519": "BASE64URL_ED25519_SIGNATURE_PLACEHOLDER"`  
`}`

**Proposed wire frame:** WSS /v1/rt01 — EncryptedSampleEnvelope (relay never sees plaintext):  
`{`  
  `"schema_version": 1,`  
  `"channel_id": "9f8e7d6c5b4a392817162534435261708f9e0d1c2b3a495867768594a3b2c1d0",`  
  `"tracking_epoch": 1,`  
  `"seq": 19,`  
  `"nonce_b64": "AAAAAQAAAAAAAAATc2FsdF9yYW5kb205NmJpdHM=",`  
  `"ciphertext_b64": "BASE64_144_BYTES_PADDED_PLAINTEXT_PLUS_16B_POLY1305_TAG"`  
`}`

**Resource bounds and Market integration:** All WebSocket and HTTP endpoints enforce a 4 KiB frame cap, strict integer coordinate bounds (lat\_e7 ∈ \[-900\_000\_000, 900\_000\_000\], lon\_e7 ∈ \[-1\_800\_000\_000, 1\_800\_000\_000\]), bounded session/channel maps, and strict schema\_version checks for forward compatibility. The Rust Market queries PresenceStore read-only during dispatch and emits RideLocationGrant and RevokeChannel strictly as **side effects** of authoritative booking transitions—neither GEO-03 nor RT-01 can mutate booking state (ENGINEERING RECOMMENDATION).

## **15\. Failure and recovery state machines**

Missing GPS fixes, cellular dropouts, or relay restarts must **never** be treated as proof that a ride finished or that a booking hold should be released (REPOSITORY OBSERVATION — Invariants 6 and 7).

### **15.1 Failure modes and recovery matrix (Comparison matrix 8\)**

| \# | Failure Event | Failure Posture | Booking State Effect | Rider Visible UI State | Driver Visible UI State | Recovery Mechanism |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **1** | **Driver loses GPS (tunnel / car park)** | Graceful degrade | **None** (booking intact) | 10–30 s: *"Last updated Xs ago"*; \>30 s: *"Location unavailable"* \+ *"Arrival estimate unavailable"* | *"Weak/no GPS signal"* | Idle: auto-expires from H3 at 30 s, resumes on valid fix. Active ride: next valid fix increments seq and resumes live state. |
| **2** | **Driver loses mobile connectivity** | Graceful degrade | **None** | \>10 s: *"Last updated Xs ago"*; \>30 s: *"Driver disconnected"* | *"Offline — reconnecting"* | Exponential backoff WS reconnect (1→2→4→max 15 s); publish **latest fix only** (discard stale backlog). |
| **3** | **Passenger loses connectivity** | Graceful degrade | **None** | *"Connecting…"* / *"Ride state uncertain"* (\>60 s unable to reach Market) | **None** | Reconnect WS with valid grant; reconcile authoritative booking revision via Market /v1/rides/{id}. |
| **4** | **Tracking relay fails / restarts** | Graceful degrade | **None** | *"Connecting…"* \-\> *"Location unavailable"* | *"Live sharing reconnecting"* | Stateless relay restarts cleanly; both clients reconnect with unexpired RideLocationGrant and resume E2EE flow. |
| **5** | **Routing provider (Valhalla) fails** | Fail visibly (no straight-line fallback) | **None** (active ride continues; new quotes refused) | *"Arrival estimate unavailable"* (vehicle pin still moves\!) | Navigation/ETA warning | Retry Valhalla on next 30 s trigger; never substitute Euclidean distance labelled as road ETA (REPOSITORY OBSERVATION). |
| **6** | **Market restarts** | Recover from AUTH-01 durable state | Active bookings restored from durable store | *"Ride state uncertain"* during brief 503 window | *"Reconnecting to Market…"* | Idle drivers repopulate in-memory H3 store within 15 s via heartbeats; active RT-01 relay continues until next renewal. |
| **7** | **Driver device crashes / reboots** | Graceful degrade | **None** (ride intact) | *"Driver disconnected"* after 30 s | Reopens to reconciled Market ride screen | Driver reopens app in foreground \-\> reconciles Market state \-\> refreshes grant \-\> new tracking\_epoch key exchange if RAM keys lost. |
| **8** | **Driver force-quits app** | Hard local stop (OS constraint) | **None** | *"Driver disconnected"* after 30 s | App closed; shift paused | Non-location push reminder if active ride; Market idle presence expires at 30 s. |
| **9** | **Passenger revokes location permission** | Graceful degrade | **None** | Rider blue dot hidden; driver tracking & pickup pin unaffected | **None** | Rider continues using manually confirmed pickup pin and views driver pin. |
| **10** | **Driver is suspended** | **Fail closed** | Market handles explicit ride-safety transition | *"Tracking ended"* (once revoked) | *"Account/Shift suspended"* | Market immediately evicts driver from H3, revokes DriverSession & RideLocationGrant, closes relay channel. |
| **11** | **Ride is disputed** | **Fail closed** (RT-01 default) | Market moves booking to Disputed | *"Tracking ended"* | *"Tracking ended"* | Market revokes grant; clients zeroize E2EE keys; optional user-initiated dispute evidence remains separate. |
| **12** | **Ride is cancelled** | **Fail closed** | Market moves booking to Cancelled | *"Tracking ended"* | *"Ride cancelled"* (returns to Available if shift active) | Immediate RevokeChannel; relay terminates sockets and zeroes slot; both clients zeroize keys. |
| **13** | **Ride is completed** | **Fail closed** | Market moves booking to Completed | *"Tracking ended"* | *"Ride completed"* | Immediate RevokeChannel \+ key zeroization; driver re-enters H3 discovery on next shift heartbeat. |
| **14** | **Tracking grant expires (5 min TTL)** | **Fail closed** at relay | **None** (unless ride ended) | *"Connecting…"* during renewal, else *"Location unavailable"* | Silent renewal at 3 min; reconnect on failure | Client refreshes grant via Market /renew; if Market reports terminal ride, transition to *"Tracking ended"*. |
| **15** | **Stale sample arrives after revocation** | **Fail closed** (drop) | **None** | Ignored (stays *"Tracking ended"*) | Ignored | Relay rejects on revoked (channel\_id, epoch); subscriber drops because keys are zeroized and UI state is terminal. |

**Comparison of Huber's three recovery postures:** *Graceful Degradation* (Events 1–4, 7–9) preserves ride continuity with zero extra runtime dependencies, honest UI staleness badges, and low complexity, at the cost of temporary blind spots—recommended for all transient sensor/network faults (reconsider only if safety policy requires automated welfare check-ins after \>5 min blind gaps). *Fail Closed* (Events 10–15) enforces hard cryptographic/authorisation cut-offs with high security guarantees and moderate relay-revocation complexity—mandatory for all terminal/authorisation boundaries. *Authoritative Market Reconciliation* (Events 3, 6, 7\) resolves split-brain client views with low HTTP polling overhead by making Market booking\_revision the sole truth—mandatory after any connectivity loss \>60 s (ENGINEERING RECOMMENDATION).

### **15.2 Connection loss, recovery, and revocation diagrams**

`stateDiagram-v2`  
    `[*] --> Connecting: Ride Confirmed + Grant Issued`  
    `Connecting --> UpdatingLive: WS Connected + Valid Decrypted Sample (<10s old)`  
    `Connecting --> LocationUnavailable: Connect Timeout > 15s`  
    `UpdatingLive --> PoorAccuracy: Decrypted sample accuracy > 40m`  
    `PoorAccuracy --> UpdatingLive: Decrypted sample accuracy <= 40m`  
    `UpdatingLive --> LastUpdatedStale: No new valid sample for 10..30s`  
    `LastUpdatedStale --> UpdatingLive: Fresh valid sample arrives (seq > last_seq)`  
    `LastUpdatedStale --> DriverDisconnected: No sample > 30s (hide moving marker)`  
    `DriverDisconnected --> UpdatingLive: Fresh sample arrives`  
    `UpdatingLive --> RideStateUncertain: Rider offline > 60s (cannot reach Market or Relay)`  
    `DriverDisconnected --> RideStateUncertain: Rider offline > 60s`  
    `RideStateUncertain --> Connecting: Network restored + Market confirms ride still active`  
    `RideStateUncertain --> TrackingEnded: Network restored + Market confirms ride terminal`  
    `UpdatingLive --> TrackingEnded: RevokeChannel / Cancel / Complete / Dispute`  
    `LastUpdatedStale --> TrackingEnded: RevokeChannel / Cancel / Complete / Dispute`  
    `DriverDisconnected --> TrackingEnded: RevokeChannel / Cancel / Complete / Dispute`  
    `TrackingEnded --> [*]: Zeroize X25519/AEAD keys + Clear map pin`

`sequenceDiagram`  
    `participant M as Rust Market (Authority)`  
    `participant T as Tracking Relay`  
    `participant D as Driver Client`  
    `participant R as Rider Client`

    `M->>M: Authoritative state transition (Cancelled / Completed / Disputed / Suspended)`  
    `M->>T: POST /internal/revoke (channel_id, tracking_epoch, reason)`  
    `T->>T: Zeroize latest-value RAM slot; add (channel_id, epoch) to revocation set until grant expiry`  
    `T-->>D: WS Close(4003, "TrackingRevoked")`  
    `T-->>R: WS Close(4003, "TrackingRevoked")`  
    `D->>D: Stop RT-01 publisher; zeroize K_d2r & eph_X25519_D`  
    `R->>R: Zeroize K_d2r & eph_X25519_R; UI -> "Tracking ended"`

    `Note over R,T: Negative Test — Captured Grant Reconnect Attempt`  
    `R->>T: WSS Connect (previously captured unexpired RideLocationGrant)`  
    `T->>T: Match (channel_id, epoch) in revocation set`  
    `T-->>R: 403 Forbidden (TrackingRevoked) — Zero samples delivered`

## **16\. GEO-03 implementation roadmap**

| WP | Scope | Prerequisites | Execution Readiness |
| :---- | :---- | :---- | :---- |
| **GEO-03-WP1** | Versioned LocationObservation, DriverSession, PresenceUpdate, redacted Debug, and integer coordinate validation in an isolated crate (crates/huber-presence). | None (defer root Cargo.toml edits until AUTH-01 PRs \#14/\#16 merge). | **Start immediately** (synthetic unit tests). |
| **GEO-03-WP2** | Session-bound PresenceStore adapter wrapping GEO-01 H3 Res-8 logic: single active shift\_epoch fencing, server-clock 30 s TTL, bounded watermark LRU, and kinematic speed plausibility check. | GEO-03-WP1 | **Start immediately** (recorded tracks). |
| **GEO-03-WP3** | Coarse pre-booking discovery (/v1/discovery/supply): H3 Res-7 origin snap, k \< 3 suppression, 2-min quantized ETA buckets via GEO-02 Router matrix, and per-session rate limiting. | GEO-03-WP2 \+ GEO-02 WP4 (or recorded router mock first) | **Start partially** on recorded router fixtures. |
| **GEO-03-WP4** | Market shift lifecycle endpoints (/v1/driver/shift/start, /stop, WS /v1/driver/presence) bound to SEC-02 / interim AUTH-01 signed device sessions. | AUTH-01 merged \+ SEC-02 session enrolment contract | **Gated** on AUTH-01 & SEC-02. |
| **GEO-03-WP5** | Real Android GPS collection (FusedLocationProviderClient, location FGS, isMock, Android 17 Location Button for riders). | MOBILE-01 Kotlin diagnostic shell \+ real Android handsets | **Gated** on MOBILE-01 & hardware. |
| **GEO-03-WP6** | Real iOS GPS collection (CLLocationUpdate, CLServiceSession, CLBackgroundActivitySession, isSimulatedBySoftware). | MOBILE-01 Swift diagnostic shell \+ real iPhones | **Gated** on MOBILE-01 & hardware. |
| **GEO-03-WP7** | Physical-device fault injection, Profile 2/3 Lancaster test drives, and spoofing calibration. | GEO-03-WP4/5/6 \+ Maintainer Gate 3 approval | **Gated** on physical devices & approval. |

## **17\. RT-01 implementation roadmap**

| WP | Scope | Prerequisites | Execution Readiness |
| :---- | :---- | :---- | :---- |
| **RT-01-WP1** | RealtimeTransport, LocationPublisher, LocationSubscriber, RideLocationGrant, RealtimeSample, EncryptedSampleEnvelope, and in-memory deterministic synthetic port (crates/huber-rt). | None | **Start immediately** (synthetic tracks). |
| **RT-01-WP2** | Cryptographic E2EE layer (x25519-dalek, ed25519-dalek, chacha20poly1305 0.11.0, zeroize 1.8), 128 B fixed padding, strict seq replay checks, and all negative tests (wrong peer, wrong ride/role, expired grant, replay, post-revoke delivery). | RT-01-WP1 | **Start immediately** (pure Rust tests). |
| **RT-01-WP3** | Standalone zero-knowledge E2EE WebSocket Relay (crates/huber-rt-relay): watch(1) latest-value slots, Market Ed25519 grant verification, /internal/revoke, zero coordinate/channel logging, and 1-hour stalled-reader bounded-memory test. | RT-01-WP2 | **Start immediately** (CI \+ synthetic harness). |
| **RT-01-WP4** | Market grant issuance, renewal, and revocation side effects wired to authoritative confirmation, cancellation, completion, dispute, and suspension transitions. | AUTH-01 merged \+ RT-01-WP2 | **Gated** on AUTH-01 merge. |
| **RT-01-WP5** | React/Vite/MapLibre rider and driver tracking UI: live pin rendering, all 9 staleness/connectivity states, traffic-unaware ETA range, zero browser-journal persistence. | RT-01-WP3/WP4 | **Start partially** against WP3 synthetic relay. |
| **RT-01-WP6** | Mobile native tracking client integration (shared Rust FFI crypto \+ platform/Rust WS client) and background handoff testing. | MOBILE-01 \+ RT-01-WP3 | **Gated** on MOBILE-01. |
| **RT-01-WP7** | Local holochain-moq (15d9fd39) audit, extraction of minimal non-media/non-DHT crate, optional MoqRealtimeTransport adapter, and head-to-head synthetic \+ handset benchmarking against WebSocket relay. | RT-01-WP3 \+ local holochain-moq audit \+ REL-01 findings | **Gated** on local audit & benchmark rig. |
| **RT-01-WP8** | ADR-006 transport selection update and technical-beta readiness review. | RT-01-WP7 | **Gated** on empirical measurements. |

## **18\. MOBILE-01 integration dependencies**

GEO-03 and RT-01 **do not require embedding a full Holochain conductor inside every smartphone** to preserve independent phone-held key custody and private live GPS (ENGINEERING RECOMMENDATION). Decoupling location acquisition and E2EE tracking from embedded conductor execution unblocks Option B real-device testing immediately while MOBILE-01 resolves conductor placement empirically.

### **18.1 Minimal native capabilities and hardware key-custody constraint**

Three minimal native components suffice for GEO-03 and RT-01: (1) thin Kotlin (FusedLocationProviderClient \+ location FGS \+ isMock \+ Android 17 Location Button) and Swift (CLLocationUpdate \+ CLServiceSession \+ CLBackgroundActivitySession \+ isSimulatedBySoftware) location wrappers; (2) a coarse shared Rust FFI library (huber-mobile-core) exposing v2 agreement signing/verification, LocationObservation validation, and X25519/XChaCha20-Poly1305 sealing/unsealing while avoiding UniFFI ABI collisions with Ferrostar; and (3) hardware-aware Ed25519 key storage.  
Crucially, official Apple and Android documentation confirm that **neither Apple's Secure Enclave nor Android's StrongBox supports native Ed25519 keys**—both hardware secure elements restrict elliptic-curve keys to NIST **P-256** (with Apple adding post-quantum ML-DSA/ML-KEM on OS 26+, and Android Keystore TEE offering OEM-dependent Ed25519 on some API 31+ devices) (VERIFIED SOURCE FACT). MOBILE-01 must therefore implement the **wrapped-key custody pattern**: seal Holochain Ed25519 seeds at rest using an iOS Secure Enclave P-256 agreement key / Keychain (biometryCurrentSet) or an Android StrongBox/TEE AES-256 sealer, unwrapping into memory solely for single signing operations with ZeroizeOnDrop (consistent with the IronKeys architecture) (ENGINEERING RECOMMENDATION).

### **18.2 Comparison matrix 6: Embedded versus remote Holochain mobile placement for location and tracking**

| Criterion | Embedded Conductor on Phone | Remote Non-Signing Conductor (Phone Holds Keys and GPS) |
| :---- | :---- | :---- |
| **Benefits** | Full peer-to-peer autonomy on handset; local offline DHT/SQLite reads. | Much lower RAM and battery footprint on low-memory iPhones (protects CLBackgroundActivitySession from Jetsam kills); defers Holochain CAL-1.0 mobile binary licensing/store review; phone still retains exclusive Ed25519 signing keys and raw GPS. |
| **Risks** | High risk of breaching the proposed 450 MB low-memory iPhone budget (REPOSITORY OBSERVATION); background WASM/SQLite/Iroh wakeups drain battery; iOS WASM execution is slower (VERIFIED SOURCE FACT). | Requires an operator or user-hosted edge node (e.g., Holo Edge Node) for DHT gossip; edge node sees agreement submission timing metadata (must **never** hold private signing keys or see live GPS\!). |
| **Implementation Complexity** | **Very High** (cross-compile Holochain 0.7.2/0.7.3 \+ Wasmer \+ Lair \+ SQLCipher to iOS/Android). | **Moderate** (thin Rust crypto FFI \+ native GPS \+ E2EE WS client submitting phone-signed actions to remote conductor). |
| **Runtime Dependencies** | Full Holochain 0.7.x conductor \+ Lair \+ Wasmer in APK/IPA. | Thin Rust FFI (ed25519-dalek, x25519-dalek, chacha20poly1305) \+ remote conductor API. |
| **Security Implications** | Strongest local data sovereignty; zero remote conductor metadata. | Private signing keys still **never leave phone** (REPOSITORY OBSERVATION); live GPS never traverses the conductor at all. |
| **Compatibility with Huber** | Long-term aspiration *only if* MOBILE-01 handset benchmarks pass. | **100% compatible** with GEO-03, RT-01, and Invariants 1–10. |
| **Evidence Quality** | Low (zero physical handset RAM/battery measurements exist). | High for thin-client mobile GPS/WS; remote non-signing conductor API requires SEC-02/MOBILE-01 verification. |
| **Recommendation** | **Do NOT gate GEO-03 or RT-01 on embedded conductor** (ENGINEERING RECOMMENDATION). | **Use thin Rust FFI \+ phone-held keys for Option B Beta** while MOBILE-01 benchmarks embedded conductor (ENGINEERING RECOMMENDATION). |
| **Reconsideration Trigger** | MOBILE-01 physical tests prove embedded Holochain 0.7.x stays \<300 MB peak RAM and \<3%/h idle drain on low-memory iPhone with zero Jetsam kills over 2-hour GPS shifts. | Cooperative sovereignty policy or edge-node hosting cost requires eliminating remote conductors. |

## **19\. Proposed ADR-003 and ADR-006 updates**

### **19.1 Proposed ADR-003 update (Off-DHT Location Privacy)**

**Status:** Proposed amendment for maintainer review (extending ADR-003-location-privacy.md).

> 1. **Pre-booking disclosure ceiling:** Authenticated browsing riders receive strictly H3 Resolution-7 aggregate supply tiers (with k \< 3 suppression) and server-computed 2-minute quantized road ETA buckets—never raw driver coordinates, never stable per-driver IDs, and never unauthenticated live supply counts.  
> 2. **Zero-DHT stream metadata:** Neither live coordinates nor ride-specific transport stream names or endpoints (including holochain-moq DHT advertisements) may be published to the public Holochain DHT. RT-01 channel\_ids must be 256-bit cryptographically random unlinkable tokens delivered privately inside Market-signed RideLocationGrants.  
> 3. **Redaction and fixed-size padding:** All coordinate-bearing Rust structs must implement redacted fmt::Debug (\[REDACTED\_COORD\]), reverse proxies must disable IP+channel/coordinate logging, and RT-01 plaintexts must be padded to a fixed 128-byte block prior to XChaCha20-Poly1305 encryption.  
> 4. **DPIA governance gate:** Any deployment beyond internal consenting team members requires a completed UK GDPR Article 35 DPIA addressing driver geolocation tracking and physical-safety breach risks.

### **19.2 Proposed ADR-006 update (Replaceable Real-Time Transport)**

**Status:** Proposed amendment for maintainer review (extending ADR-006-realtime-transport.md).

> 1. **Primary beta transport:** Adopt an **End-to-End Encrypted WebSocket Relay** (XChaCha20-Poly1305 \+ per-ride signed ephemeral X25519 keys over TLS 1.3 WSS) as the primary RT-01 transport for Option A (Synthetic Prototype) and Option B (Controlled Real-Device Beta) behind the replaceable RealtimeTransport trait.  
> 2. **Rejected transport:** Reject Holochain send\_remote\_signal for live GPS due to send-and-forget drop behaviour, Unrestricted capability grant exposure, unresolved mobile background signal delivery, and shared failure domain with durable ride agreements.  
> 3. **Optional holochain-moq adapter:** Maintain holochain-moq strictly as an optional future MoqRealtimeTransport adapter contingent on: (a) local source audit of revision 15d9fd39+, (b) extraction of a minimal non-media, non-DHT transport crate, (c) production relay completion and UDP-block fallback verification, and (d) empirical handset benchmarks meeting Section 9.4's promotion criteria.

## **20\. Open questions requiring maintainer approval**

Coding agents **must not** decide the following seven policy gates autonomously:

> 1. **Gate 1 — Post-pickup tracking duration:** Decide whether RT-01 live tracking runs strictly during driver approach (EnRoute) or continues throughout the entire ride (InProgress) for passenger safety/map visibility.  
> 2. **Gate 2 — Pre-booking map UX:** Confirm strict **Res-7 aggregate supply tier \+ quantized ETA bucket** (recommended) versus deterministic 60 s epoch-jittered decorative vehicle icons.  
> 3. **Gate 3 — Provisional physical-device thresholds:** Ratify or revise the provisional Go/No-Go acceptance targets in Section 13.3 (TTFF, accuracy, battery drain %/h, handoff latency, and 3 s / 10 s / 30 s freshness thresholds) prior to Profile 2/3 execution.  
> 4. **Gate 4 — Interim driver session auth pending SEC-02:** Approve whether Option B beta authenticates driver shifts via Market-enrolled device Ed25519 keys prior to final SEC-02 key-succession and adjudication sign-off.  
> 5. **Gate 5 — De-Googled Android attestation policy:** Decide whether Play Integrity (MEETS\_DEVICE\_INTEGRITY) is a soft risk-scoring signal (preserving Volla/GrapheneOS compatibility) or a hard gate in real-world pilots.  
> 6. **Gate 6 — holochain-moq shared crate extraction and licensing:** Confirm whether holochain-moq will extract a standalone Apache-2.0/MIT non-media crate aligned with Holochain 0.7.2/0.7.3 before scheduling RT-01-WP7.  
> 7. **Gate 7 — DPIA and legal sign-off boundary:** Confirm the exact transition trigger between internal consenting team beta (Option B) and external public pilot (Option C) requiring UK GDPR DPIA completion, legal lawful-basis review, and CAL-1.0 mobile distribution clearance.

## **21\. Primary-source bibliography with working URLs**

> 1. Android Developers — Foreground service types are required (Android 14+) — https\://developer.android.com/about/versions/14/changes/fgs-types-required  
> 2. Android Developers — Changes to foreground services (Android 12–15+) — https\://developer.android.com/develop/background-work/services/fgs/changes  
> 3. Android Developers — Foreground service types (location, shortService, mediaProcessing) — https\://developer.android.com/develop/background-work/services/fgs/service-types  
> 4. Android Developers — Restrictions on starting a foreground service from the background — https\://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start  
> 5. Android Developers — Behavior changes: Apps targeting Android 15 or higher — https\://developer.android.com/about/versions/15/behavior-changes-15  
> 6. Android Developers — Foreground service timeout behavior — https\://developer.android.com/develop/background-work/services/fgs/timeout  
> 7. Android Developers — Latest updates (Android 16/17 platform milestones, Dec 2026\) — https\://developer.android.com/latest-updates  
> 8. Google Play services API Reference — FusedLocationProviderClient and LocationRequest — https\://developers.google.com/android/reference/com/google/android/gms/location/FusedLocationProviderClient and https\://developers.google.com/android/reference/com/google/android/gms/location/LocationRequest  
> 9. Android Developers — Play Integrity API verdicts — https\://developer.android.com/google/play/integrity/verdicts  
> 10. Android Developers — Android Keystore system (StrongBox KeyMint algorithms) — https\://developer.android.com/privacy-and-security/keystore  
> 11. Google Play Policy Center — Policy announcement (15 April 2026: Location Button and Geofencing FGS removal) — https\://support.google.com/googleplay/android-developer/answer/16926792?hl=en  
> 12. Google Play Policy Center — Minimum Scope for Location Access and Android Location Button (Dec 2026 / Jan 2027\) — https\://support.google.com/googleplay/android-developer/answer/17033915?hl=en  
> 13. Google Play Policy Center — Preview: Foreground service and full-screen intent requirements (geofencing effective 26 Aug 2026\) — https\://support.google.com/googleplay/android-developer/answer/16965181?hl=en-AE  
> 14. Google Play Policy Center — Policy Deadlines Table — https\://support.google.com/googleplay/android-developer/table/12921780?hl=en-GB  
> 15. Google Play Policy Center — Background Location permissions policy — https\://support.google.com/googleplay/android-developer/answer/9799150?hl=en  
> 16. Apple Developer Documentation — Handling location updates in the background (CLBackgroundActivitySession, CLLocationUpdate, CLServiceSession) — https\://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background  
> 17. Apple Developer Documentation — CLServiceSession.init(authorization:) (iOS 18.0+) — https\://developer.apple.com/documentation/corelocation/clservicesession-pt7n/init(authorization:)  
> 18. Apple Developer Documentation — Protecting keys with the Secure Enclave (NIST P-256) — https\://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave  
> 19. Apple Support — About iOS 26 Updates — https\://support.apple.com/en-us/123075  
> 20. Web Platform Status and Can I Use — WebTransport (Safari iOS 26.4, 24 March 2026\) — https\://webstatus.dev/features/webtransport and https\://caniuse.com/webtransport  
> 21. Holochain Developer Portal — Signals (emit\_signal and send\_remote\_signal) — https\://developer.holochain.org/build/signals/  
> 22. Holochain Developer Portal — Upgrading to Holochain 0.7 (Iroh over QUIC, removal of tx5/WebRTC) — https\://developer.holochain.org/resources/upgrade/upgrade-holochain-0.7/  
> 23. Holochain Roadmap and Compatibility Table (0.7.2 recommended; 0.7.3 released 21 Dec 2026\) — https\://www\.holochain.org/roadmap/ and https\://developer.holochain.org/resources/compatibility/holochain-0.7/  
> 24. Holochain Cryptographic Autonomy License (CAL-1.0 with Combined-Work-Exception) — https\://github.com/holochain/cryptographic-autonomy-license  
> 25. IETF Datatracker — Media over QUIC Transport (draft-ietf-moq-transport-23, 2 Nov 2026\) — https\://datatracker.ietf.org/doc/draft-ietf-moq-transport/  
> 26. Valhalla Documentation — Meili Map Matching API (trace\_route, trace\_attributes, trace\_options) — https\://valhalla.github.io/valhalla/api/map-matching/  
> 27. Rust Crates.io — chacha20poly1305 0.11.0, ed25519-dalek 3.0.0, tungstenite 0.30.0, redis 1.8.6 — https\://crates.io/crates/chacha20poly1305, https\://crates.io/crates/ed25519-dalek, https\://crates.io/crates/tungstenite, https\://crates.io/crates/redis  
> 28. UK Information Commissioner's Office (ICO) — What is personal data? (Pseudonymisation and Location Data) — https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/personal-information-what-is-it/what-is-personal-data/what-is-personal-data/  
> 29. UK ICO — Data Protection Impact Assessments (DPIAs) and Examples of processing likely to result in high risk — https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/examples-of-processing-likely-to-result-in-high-risk/  
> 30. UK ICO — Guide to Lawful Basis: Contract — https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/contract/  
> 31. UK ICO — Guide to PECR: Location data (DUAA 2025 review notice) — https\://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/communications-networks-and-services/location-data/  
> 32. UK ICO — Home Office Helios Reprimand (November 2026, Art. 5(1)(d) and Art. 25(1)) — https\://ico.org.uk/media2/rpmnkze3/home-office-helios-reprimand-202611.pdf  
> 33. Zhao, Q., Zuo, C., Pellegrino, G., & Lin, Z. (2019). *Geo-locating Drivers: A Study of Sensitive Data Leakage in Ride-Hailing Services*. NDSS 2019 — https\://doi.org/10.14722/ndss.2019.23052 and https\://trouge.net/papers/ride-hailing\_ndss19.pdf  
> 34. de Montjoye, Y.-A. et al. (2013). *Unique in the crowd: The privacy bounds of human mobility*. Scientific Reports, 3, 1376 — https\://doi.org/10.1038/srep01376  
> 35. Andrés, M. E. et al. (2013). *Geo-indistinguishability: Differential privacy for location-based systems*. ACM CCS 2013 — https\://doi.org/10.1145/2508859.2516735  
> 36. Pham, A. et al. (2017). *PrivateRide* (PoPETS 2017\) and *ORide* (USENIX Security 2017\) — https\://petsymposium.org/popets/2017/popets-2017-0015.pdf and https\://www\.usenix.org/system/files/conference/usenixsecurity17/sec17-pham.pdf  
> 37. Khazbak, Y. et al. (2020). *Preserving Personalized Location Privacy in Ride-Hailing Service*. Tsinghua Science and Technology — https\://www\.sciopen.com/local/article\_pdf/10.26599/TST.2020.9010010.pdf  
> 38. Dual-Frequency Smartphone GNSS Power Consumption Study (Xiaomi Mi 8 vs. Redmi Note 7\) — https\://arxiv.org/html/1910.13041v3

## **22\. Claude Code and Codex engineering handoff package**

This executable handoff equips coding agents to implement **Option A (Synthetic Prototype)** immediately and prepare **Option B (Controlled Real-Device Beta)** without colliding with active GEO-02, AUTH-01, SEC-02, REL-01, or MOBILE-01 pull requests.

### **22.1 Pre-flight local inspection checklist (mandatory before editing code)**

> 1. Read crates/int01/src/lib.rs, crates/huber-core/src/lib.rs, int02/protocol/src/lib.rs, docs/development/specs/RT-01.md, and Cargo.lock locally to verify exact struct names and pinned crate versions.  
> 2. Check open branch ownership—do **not** modify root Cargo.toml or Cargo.lock while AUTH-01 PRs (\#14/\#16) hold workspace lock ownership unless rebased onto merged main.  
> 3. For optional hol\[span\_165\](start\_span)\[span\_165\](end\_span)ochain-moq work (PR-7 only), check out ConorTttttt/holochain-moq at 15d9fd39 locally, inspect Cargo.toml/Cargo.lock for Holochain version and license, and run cargo tree \-p realtime to confirm zero audio/video codec or HDK transitive dependencies.

### **22.2 Recommended initial architecture, reuse boundaries, and crate versions**

> * **Reuse unchanged:** Existing h3o 0.11.2 Res-8 disk search and exact spherical distance filter in crates/int01; existing Router/Geocoder traits and Lancaster fixtures in crates/huber-geo; existing React/Vite/MapLibre web map; existing canonical v2 agreement verifier.  
> * **Create isolated new crates:** crates/huber-presence (GEO-03 observation validation, DriverSession, shift\_epoch fencing, kinematic plausibility check, CoarseSupplySummary), crates/huber-rt (RT-01 RealtimeTransport trait, RideLocationGrant verifier, X25519+HKDF-SHA256+XChaCha20-Poly1305 E2EE envelope with 128 B padding and ZeroizeOnDrop, and deterministic SyntheticRealtimeTransport), and crates/huber-rt-relay (standalone ephemeral WebSocket relay with watch(1) slots and /internal/revoke).

| Crate | Verified Version (Dec 2026\) | License | Verification Notes |
| :---- | :---- | :---- | :---- |
| chacha20poly1305 | 0.11.0 | Apache-2.0 / MIT | Check MSRV 1.85.0 vs. Huber's rust-toolchain.toml; use XChaCha20Poly1305. |
| ed25519-dalek | 3.0.0 (or match existing 2.x in Cargo.lock) | BSD-3-Clause | Enable zeroize; call verify\_strict(); avoid duplicate major versions in workspace. |
| x25519-dalek | ^3.0.0 (or match 2.x aligned to curve25519-dalek) | BSD-3-Clause | Verify exact crates.io tag locally; enable zeroize. |
| zeroize | 1.8 | Apache-2.0 / MIT | Derive ZeroizeOnDrop on all key and decrypted sample types. |
| tokio-tungstenite | 0.30.0 (or ^0.29.0 aligned to axum) | MIT | Use rustls-tls-webpki-roots; match axum's tokio-tungstenite version. |
| h3o | 0.11.2 | BSD-3-Clause | Already locked in Huber. |

*Maintain cargo deny bans on RSALv2, SSPLv1, AGPL-3.0, and CC-BY-NC-SA-4.0 (consistent with R05).*

### **22.3 Mobile, authentication, privacy, and fault-injection implementation contracts**

> * **Android requirements (when MOBILE-01 lands):** Target API 37 (Android 17); declare FOREGROUND\_SERVICE, FOREGROUND\_SERVICE\_LOCATION, and foregroundServiceType="location" for driver shifts only; start FGS strictly from foreground Activity; reject Location.isMock() (API 31+) and horizontal\_accuracy\_m \> 40; use Android Location Button (onlyForLocationButton) for one-time rider pickup; never use FGS for geofencing.  
> * **iOS requirements (when MOBILE-01 lands):** Target iOS 18.0+; enable UIBackgroundModes: \["location", "remote-notification"\]; create CLServiceSession(authorization: .whenInUse) in foreground \+ CLBackgroundActivitySession() \+ CLLocationUpdate.liveUpdates(.automotiveNavigation); recreate CLServic\[span\_175\](start\_span)\[span\_175\](end\_span)eSession immediately on background relaunch; reject isSimulatedBySoftware and .reducedAcc\[span\_176\](start\_span)\[span\_176\](end\_span)uracy for drivers; wrap Ed25519 seeds under Secure Enclave P-256 / Keychain.  
> * **Authentication and encryption boundaries:** Market signs RideLocationGrant with Market Ed25519 key; Driver and Rider sign ephemeral X25519 public keys with Holochain Ed25519 identity keys and verify against the bilateral agreement; Relay validates Market grant signature \+ revocation cache and forwards opaque EncryptedSampleEnvelopes without ever seeing K\_d2r or coordinates.  
> * **Immediate synthetic fault-injection tests (CI-blocking):**  
  1. Third-party subscription with wrong AgentPubKey \-\> 403 / DecryptionFailed.  
  2. Wrong ride\_id or wrong role (SubscriberRider attempting publish) \-\> UnauthorizedRole.  
  3. Expired RideLocationGrant \-\> GrantInvalidOrExpired.  
  4. Replayed or out-of-order seq \-\> StaleSequence (dropped at relay and subscriber).  
  5. Stale sample arriving 100 ms after /internal/revoke \-\> dropped; zero UI update.  
  6. Reconnect attempt using previously captured unexpired grant after revoke \-\> 403 GrantRevoked.  
  7. Relay killed mid-ride \-\> assert Market booking stays Confirmed and UI enters Location unavailable.  
  8. Stalled subscriber for 1,200+ samples (accelerated 1-hour soak) \-\> constant O(1) RSS and strictly latest sample delivered on resume.  
  9. Automated log/DHT privacy scan \-\> **0** occurrences of synthetic lat/lon coordinates or ride\_id in relay logs, Market logs, Prometheus output, and Holochain DHT entries.

### **22.4 Sequence of small, reviewable pull requests (parallel-agent friendly)**

| PR \# | Exact Repository Files Likely to Change | Deliverable and Acceptance Evidence | Parallelisable With |
| :---- | :---- | :---- | :---- |
| **PR-1** | crates/huber-presence/Cargo.toml, src/lib.rs, src/validation.rs | LocationObservation, DriverSession, redacted Debug, mock/approx/skew/velocity validation \+ unit tests. | PR-2 |
| **PR-2** | crates/huber-rt/Cargo.toml, src/lib.rs, src/crypto.rs, src/synthetic.rs | RealtimeTransport trait, RideLocationGrant, X25519+XChaCha20-Poly1305 (128 B padded), SyntheticRealtimeTransport, and negative crypto/replay tests. | PR-1 |
| **PR-3** | crates/huber-presence/src/store.rs, src/coarse.rs, fixtures/tracks/lancaster\_\*.jsonl | Recorded Lancaster synthetic tracks \+ session-bound H3 Res-8 adapter \+ CoarseSupplySummary (k \< 3 suppression & 2-min ETA bucketing tests). | PR-4 |
| **PR-4** | crates/huber-rt-relay/Cargo.toml, src/main.rs, src/relay.rs, tests/fault\_injection.rs | Zero-knowledge E2EE WebSocket relay (watch(1) slots, /internal/revoke, zero-coord logging) \+ all 9 synthetic fault-injection & stalled-reader tests. | PR-3 |
| **PR-5** | crates/int01/src/lib.rs, crates/int01/src/market.rs (post-AUTH-01 merge\!) | Wire Market shift endpoints, coarse discovery, and RideLocationGrant issuance/renewal/revocation side effects; prove booking holds survive relay failure. | None (waits for AUTH-01 \+ PR-3/4) |
| **PR-6** | src/services/tracking.ts, src/components/Map\*.tsx | Replace raw synthetic car pins with CoarseSupplySummary pre-booking and E2EE WS live tracking post-confirmation implementing all 9 UI states (Location unavailable, Connecting, Updating, Last updated, Poor accuracy, Arrival estimate unavailable, Driver disconnected, Tracking ended, Ride state uncertain). | PR-7 |
| **PR-7** | crates/huber-rt-moq/ (optional, post-local audit) | Local holochain-moq audit, minimal MoqRealtimeTransport adapter over extracted non-media/non-DHT crate, identical synthetic benchmark comparison against PR-4 WebSocket relay emitting p50/p95/max report. | PR-6 |

### **22.5 Rollback, feature-disable, and non-autonomous boundaries**

> * **Feature flags and instant rollback:** Gate authenticated presence behind HUBER\_ENABLE\_AUTH\_PRESENCE=false\|true and live tracking behind HUBER\_ENABLE\_LIVE\_TRACKING=false\|true. Setting HUBER\_ENABLE\_LIVE\_TRACKING=false immediately disables grant issuance and renders TrackingDisabled cleanly in the UI while leaving ride quoting, confirmation, bilateral Holochain agreements, and completion 100% operational (Invariant 7).  
> * **Decisions agents must NOT take automatically:** Never alter canonical v2 agreement bytes, never publish location or stream discovery records to Holochain DNAs, never disable isMock checks outside \#\[cfg(test)\], never log raw coordinates, and never advance from Option A to external testers without Maintainer Gate sign-offs (Section 20).

## **23\. Final decision recommendation: Options A, B, and C**

### **23.1 Comparison matrix 9: Immediate technical beta versus future production pilot**

| Criterion | Option A — Synthetic Real-Time Location Prototype | Option B — Controlled Real-Device Technical Beta | Option C — Production-Oriented Multi-Market System |
| :---- | :---- | :---- | :---- |
| **Scope and Hardware** | Recorded Lancaster GPS tracks, authenticated synthetic shift sessions, E2EE WebSocket relay, existing React/MapLibre web UI. Zero real handsets or public users. | Consenting internal testers on 4 physical device classes (Android 14–17 & iOS 18–26), real GNSS, Valhalla 3.8.3 \+ Meili road ETAs, E2EE WebSocket relay (+ optional MoQ benchmark). No paid rides. | Multi-city cooperatives, HA Valkey 9.2 AP presence, dual-AZ relays \+ optional hybrid MoQ/WS transport, Play Integrity / App Attest risk tiers, formal UK GDPR DPIA, 24/7 safety operations & PHV licensing. |
| **Benefits** | **Immediately executable today** (€0 cloud cost); proves all E2EE, grant-revocation, coarse-discovery, bounded-memory, and failure-isolation invariants deterministically before touching mobile OS APIs. | Measures real battery drain, urban-canyon accuracy, OS background kills, and Lancaster ETA error empirically before any public exposure. | Full production resilience, independent multi-operator sovereignty, and statutory compliance. |
| **Risks** | Cannot capture real GNSS multipath, iOS Jetsam terminations, OEM battery killers, or UK cellular handoffs. | Single-VPS outage risk; uncalibrated peak-hour ETA bias; requires strict tester consent and zero public access. | Heavy operational, legal, and licensing burden; premature prior to single-city empirical validation. |
| **Implementation Complexity** | **Low–Moderate** (PR-1 through PR-6, ESTIMATE: 2–4 engineering weeks). | **Moderate–High** (adds MOBILE-01 Swift/Kotlin shells, Hetzner CX33 EU VPS \~€8.99/mo excl. VAT, physical Lancaster drives). | **Very High** (distributed HA ops, multi-operator governance, legal/DPIA/licensing). |
| **Runtime Dependencies** | Local Rust toolchain \+ Docker Compose (optional Valhalla). | Hetzner CX33/CX43 VPS, Valhalla 3.8.3, Photon 1.3.0, TestFlight \+ Google Play Internal Testing. | Multi-region VPS/cloud, Valkey 9.2, S3 tile distribution, Play Integrity / App Attest backends, optional live traffic feed. |
| **Security Implications** | Proves cryptographic, replay, and isolation invariants with zero real personal data at risk. | Real tester coordinates enter RAM; requires zero-log proxy hardening, wrapped Ed25519 custody, and internal privacy notice. | Full adversarial threat model (Sybil farms, RF spoofers, insider threats, ICO regulatory scrutiny). |
| **Compatibility with Huber** | 100% aligned with merged main \+ GEO-02 Option A (REPOSITORY OBSERVATION). | Direct evolution of Option A \+ MOBILE-01 diagnostic apps. | Long-term architecture aligned with R03/R05 Option C. |
| **Evidence Quality** | High (deterministic CI and fault-injection gates). | Moderate (contingent on Profile 2 and Profile 3 physical benchmarks). | Low until Option B empirical data exist. |
| **Recommendation** | **EXECUTE IMMEDIATELY as Huber's next step** (ENGINEERING RECOMMENDATION). | **NEXT GATE** once Option A negative tests, MOBILE-01 shells, and Maintainer Gates 1–4 pass. | **DEFER** until Option B meets all physical acceptance thresholds and legal/DPIA clearance completes. |
| **Reconsideration Trigger** | Only if native MOBILE-01 shells are already merged ahead of schedule (still execute Option A CI tests first). | Physical battery or background-survival tests breach provisional targets (requiring transport or conductor redesign). | Second independent cooperative operator onboards or fleet exceeds \~300 simultaneous drivers. |

**Final Recommendation:** Execute **Option A immediately** (starting PR-1 through PR-4 in parallel today, followed by PR-5 and PR-6 once AUTH-01 merges) using the **E2EE WebSocket Relay** behind Huber's replaceable RealtimeTransport trait and recorded Lancaster GPS tracks. This delivers verified end-to-end encrypted tracking, coarse pre-booking driver protection, and failure-isolated booking safety immediately on Huber's current stack, while building the exact reproducible benchmark harness required to judge real handsets (Option B) and holochain-moq (PR-7) strictly on measured evidence (ENGINEERING RECOMMENDATION).

#### **Works cited**

1\. Guide to Privacy and Electronic Communications Regulations \- ICO, https\://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/ 2\. What is a device key? Meaning and uses \- Offline Protocol, https\://www\.offlineprotocol.com/learning/encryption/what-is-a-device-key 3\. A Study of Sensitive Data Leakage in Ride-Hailing Services, https\://trouge.net/papers/ride-hailing\_ndss19.pdf 4\. FusedLocationProviderClient \| Google Play services, https\://developers.google.com/android/reference/com/google/android/gms/location/FusedLocationProviderClient 5\. Android Kotlin: FusedLocationProvider returns inaccurate/stale, https\://www\.reddit.com/r/androiddev/comments/1u77lw8/android\_kotlin\_fusedlocationprovider\_returns/ 6\. GNSS TTFF Cold Start vs Hot Start \| IoT Tracker Battery Life, https\://blog.appleko.io/gnss-ttff-cold-start-battery-killer/ 7\. GNSS Cold Start vs Hot Start: Why TTFF Is the Silent Battery Killer in, https\://dev.to/applekoiot/gnss-cold-start-vs-hot-start-why-ttff-is-the-silent-battery-killer-in-iot-trackers-5h93 8\. What is GNSS multipath mitigation? \- U-blox, https\://www\.u-blox.com/en/technologies/multipath-mitigation 9\. What is dual-band GNSS? \- Quectel, https\://www\.quectel.com/blog/what-is-dual-band-gnss/ 10\. GNSS in Smartphones: Dual-Frequency and Raw Measurements, https\://diginto.tech/tutorials/gnss-modernisation-future-trends/gnss-in-smartphones-advanced 11\. Characterizing Power Consumption of Dual-Frequency GNSS of, https\://arxiv.org/html/1910.13041v3 12\. Broadcom Introduces World's Lowest Power L1/L5 GNSS Receiver, https\://investors.broadcom.com/news-releases/news-release-details/broadcom-introduces-worlds-lowest-power-l1l5-gnss-receiver 13\. Android 17: All the new features, release dates, and supported phones, https\://www\.androidauthority.com/android-17-3561251/ 14\. FusedLocationProviderClient getLastLocation ... \- Stack Overflow, https\://stackoverflow.com/questions/49034473/fusedlocationproviderclient-getlastlocation-elapsedrealtimenanos-mostly-current 15\. LocationRequest \| Google Play services, https\://developers.google.com/android/reference/com/google/android/gms/location/LocationRequest 16\. Minimum Scope: Foreground Location Access and the Location Button, https\://support.google.com/googleplay/android-developer/answer/17033915?hl=en 17\. Latest updates \- Android Developers, https\://developer.android.com/latest-updates 18\. Android version history \- Wikipedia, https\://en.wikipedia.org/wiki/Android\_version\_history 19\. Android 17 \- Wikipedia, https\://en.wikipedia.org/wiki/Android\_17 20\. Android 16 \- Wikipedia, https\://en.wikipedia.org/wiki/Android\_16 21\. Policy announcement: April 15, 2026 \- Play Console Help, https\://support.google.com/googleplay/android-developer/answer/16926792?hl=en 22\. Foreground service types are required \- Android Developers, https\://developer.android.com/about/versions/14/changes/fgs-types-required 23\. Foreground service types \| Background work \- Android Developers, https\://developer.android.com/develop/background-work/services/fgs/service-types 24\. Launch a foreground service \| Background work \- Android Developers, https\://developer.android.com/develop/background-work/services/fgs/launch 25\. Understanding foreground service and full-screen intent requirements, https\://support.google.com/googleplay/android-developer/answer/16965181?hl=en-AE 26\. Restrictions on starting a foreground service from the background, https\://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start 27\. Understanding location in the background permissions \- Google Help, https\://support.google.com/googleplay/android-developer/answer/9799150?hl=en 28\. Developer Programme deadlines \- Play Console Help \- Google Help, https\://support.google.com/googleplay/android-developer/table/12921780?hl=en-GB 29\. Preview: Use of SMS or call log permission groups \- Google Help, https\://support.google.com/googleplay/android-developer/answer/17225965?hl=en-AE 30\. Changes to foreground services \| Background work, https\://developer.android.com/develop/background-work/services/fgs/changes 31\. Declare foreground services and request permissions, https\://developer.android.com/develop/background-work/services/fgs/declare 32\. Changes to foreground service types for Android 15, https\://developer.android.com/about/versions/15/changes/foreground-service-types 33\. Behavior changes: Apps targeting Android 15 or higher, https\://developer.android.com/about/versions/15/behavior-changes-15 34\. Foreground service timeouts \| Background work \- Android Developers, https\://developer.android.com/develop/background-work/services/fgs/timeout 35\. Why Your Android Background Location Still Gets Killed... \- Daily.dev, https\://daily.dev/posts/why-your-android-background-location-still-gets-killed-and-how-to-fight-oem-power-managers--is2elfr2h 36\. What Android OEMs do to background apps, and the 11 layers I built, https\://dev.to/stoyan\_minchev/what-android-oems-do-to-background-apps-and-the-11-layers-i-built-to-survive-it-28bb 37\. WebTransport \| Can I use... Support tables for HTML5, CSS3, etc, https\://caniuse.com/webtransport 38\. WebTransport \- Web Platform Status, https\://webstatus.dev/features/webtransport 39\. iOS Release Dates: Every Update and the Day Apple Ships, https\://betaprofiles.com/ios-release-dates/ 40\. About iOS 26 Updates \- Apple Support, https\://support.apple.com/en-us/123075 41\. init(authorization:) \| Apple Developer Documentation, https\://developer.apple.com/documentation/corelocation/clservicesession-pt7n/init(authorization:) 42\. CLMonitor.Events.Iterator \| Apple Developer Documentation, https\://developer.apple.com/documentation/corelocation/clmonitor-2r51v/events-swift.struct/iterator 43\. Handling location updates in the background \- Apple Developer, https\://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background 44\. Maps & Location \| Apple Developer Forums, https\://developer.apple.com/forums/forums/topics/app-and-system-services/app-and-system-services-maps-and-location 45\. Maps and Location \| Apple Developer Forums, https\://developer.apple.com/forums/tags/maps-and-location 46\. Geo-locating Drivers: A Study of Sensitive Data Leakage in Ride, https\://scholars.cityu.edu.hk/en/publications/geo-locating-drivers-a-study-of-sensitive-data-leakage-in-ride-ha/ 47\. Privacy-Preserving Geospatial Analytics in Location-Based Services, https\://yakarm.com/journals/ades/article/view/444 48\. Preserving Personalized Location Privacy in Ride-Hailing Service, https\://www\.sciopen.com/local/article\_pdf/10.26599/TST.2020.9010010.pdf 49\. ed25519-dalek \- crates.io: Rust Package Registry, https\://crates.io/crates/ed25519-dalek 50\. HPKE encryption/decryption using \`ed25519-dalek\` keys ... \- GitHub, https\://github.com/rustonbsd/ed25519-dalek-hpke 51\. cas-lib \- crates.io: Rust Package Registry, https\://crates.io/crates/cas-lib/dependencies 52\. draft-ietf-moq-transport-23 \- Media over QUIC Transport, https\://datatracker.ietf.org/doc/draft-ietf-moq-transport/ 53\. MoQT draft-23 \- moqtap, https\://moqtap.com/spec/draft-23/ 54\. Holochain \| Distributed app framework with P2P networking, https\://www\.holochain.org/ 55\. Holochain 0.7 Compatibility Table, https\://developer.holochain.org/resources/compatibility/holochain-0.7/ 56\. Media over QUIC is finally real. Here's what it actually changes., https\://nikodev1.medium.com/media-over-quic-is-finally-real-heres-what-it-actually-changes-d6460ae05cc4 57\. Signals \- Holochain Developer Portal, https\://developer.holochain.org/build/signals/ 58\. Holochain Upgrade 0.6 → 0.7, https\://developer.holochain.org/resources/upgrade/upgrade-holochain-0.7/ 59\. Map matching \- Valhalla Docs \- GitHub Pages, https\://valhalla.github.io/valhalla/api/map-matching/ 60\. Mobile Holochain Applications Shipped\!, https\://blog.holochain.org/mobile-holochain-applications-shipped/ 61\. Returned integrity verdict format \- Google Play \- Android Developers, https\://developer.android.com/google/play/integrity/verdicts 62\. How to Detect Fake GPS and Mock Location in Android Apps, https\://blog.anmolthedeveloper.com/how-to-detect-fake-gps-and-mock-location-in-android-apps-a-developers-security-guide 63\. Remediation dialogs \| Play Integrity \- Android Developers, https\://developer.android.com/google/play/integrity/remediation 64\. Hardware-backed keys: Secure Enclave, StrongBox, TPM, PIV, https\://ecdsa.com/learn/hardware-backed-keys 65\. Information Commission Board \- ICO, https\://ico.org.uk/media2/yshpnnfz/corporate-strategy-main-20261103.pdf 66\. Your right to data portability \| ICO, https\://ico.org.uk/for-the-public/your-right-to-data-portability/ 67\. The Data (Use and Access) Act 2025 \- Trowers & Hamlins, https\://www\.trowers.com/insights/the-data-use-and-access-act-2025 68\. Data Protection Policy \| ICO, https\://ico.org.uk/media2/zckc1h3j/data-protection-policy.pdf 69\. What is personal information: a guide \| ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/personal-information-what-is-it/what-is-personal-information-a-guide/ 70\. What is personal data? \| ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/personal-information-what-is-it/what-is-personal-data/what-is-personal-data/ 71\. REPRIMAND \| ICO, https\://ico.org.uk/media2/rpmnkze3/home-office-helios-reprimand-202611.pdf 72\. Contract \- ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/a-guide-to-lawful-basis/contract/ 73\. Location data \| ICO, https\://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/communications-networks-and-services/location-data/ 74\. Data protection impact assessments \| ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/guide-to-accountability-and-governance/data-protection-impact-assessments/ 75\. When do we need to do a DPIA? \- ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/when-do-we-need-to-do-a-dpia/ 76\. Examples of processing 'likely to result in high risk' \| ICO, https\://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/examples-of-processing-likely-to-result-in-high-risk/ 77\. Secure edDSA Key Management on iOS & Android \- Yash Goyal, https\://blog.yashgoyal.dev/secure-eddsa-key-management-on-ios-android-08263ce452f2 78\. Android Keystore system \| Security \- Android Developers, https\://developer.android.com/privacy-and-security/keystore 79\. Protecting keys with the Secure Enclave \- Apple Developer, https\://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave 80\. IronKeys/README.md at master \- nervosys \- GitHub, https\://github.com/nervosys/IronKeys/blob/master/README.md 81\. Development Roadmap \- Holochain, https\://www\.holochain.org/roadmap/ 82\. redis \- crates.io: Rust Package Registry, https\://crates.io/crates/redis 83\. chacha20poly1305 \- crates.io: Rust Package Registry, https\://crates.io/crates/chacha20poly1305 84\. tungstenite \- crates.io: Rust Package Registry, https\://crates.io/crates/tungstenite 85\. Cryptographic Autonomy License version 1.0 \- holochain \- GitHub, https\://github.com/holochain/cryptographic-autonomy-license 86\. ORide: A Privacy-Preserving yet Accountable Ride-Hailing Service, https\://www\.usenix.org/system/files/conference/usenixsecurity17/sec17-pham.pdf 87\. PrivateRide: A Privacy-Enhanced Ride-Hailing Service, https\://petsymposium.org/popets/2017/popets-2017-0015.pdf