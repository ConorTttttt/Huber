# **Huber R04: Mobile Holochain Engineering and Deployment Architecture**

The most practical, reliable, and legally defensible approach to building Huber's Android and iOS passenger and driver applications is a **Mixed Sovereign Mobile Architecture**: native **Kotlin (Jetpack Compose)** on Android and native **Swift (SwiftUI)** on iOS driving a shared **Rust core (huber-core)** through a single coarse-grained **Mozilla UniFFI** boundary, running **one embedded zero-arc Holochain 0.7.2 cell (huber\_city\_dna, target\_arc\_factor: 0\)** alongside a local **Lair-signed SQLCipher encrypted vault (huber-vault)**, and supported by cooperative-operated edge infrastructure from R03's Minimum Viable Coordination Architecture (3-node openraft Witness, Valkey 9.2 Geo-Edge with visible APNs/FCM push wake-ups and a 24-hour encrypted mailbox, and 3–5 patched full-arc Holo EdgeNodes). Consolidating mobile Holochain from R02's Dual-DNA design into one zero-arc city cell plus local SQLCipher eliminates cross-DNA non-atomicity, delivers genuine GDPR Article 17 erasure of personally identifiable information (PII), and lowers analytically modeled iOS wasmi peak physical memory from an estimated 455 MB to 330 MB—retaining an estimated 1,070 MB of headroom below a conservative 1,400 MB multitasking limit on 4 GB iPhones (all memory, binary, and battery estimates remain unverified analytically until physical benchmarking). Isolating the CAL-1.0 Holochain conductor behind a narrow Rust trait (HolochainPort) enables iOS to pivot cleanly to a **Custom Non-Custodial Remote Conductor Proxy** (local Lair key custody and ZomeCallParamsSigned signing over TLS WebSocket, modeled at \~195 MB peak RAM with zero CAL-1.0 crates linked into the IPA) without rewriting UI, vault, Witness, or navigation code if Gate-0 physical tests show excessive wasmi cold-boot latency (\>10 s), Jetsam kills (\>30%), or App Store static-linking friction.  
As of December 2026, **no production consumer Holochain 0.7 application is verified on the Apple App Store**—iOS builds were only unblocked on December 3, 2026 via Holochain 0.7.2's \#5977 fix, and official iOS verification remains limited to Holochain's developer example harness on an iPhone 12 mini and simulator—while **Volla Messages** (preloaded on custom Volla OS hardware with an Android beta APK and Google Play release described as in progress) is the sole widely documented consumer Android deployment. Four verified upstream constraints strictly govern Huber's mobile engineering: (1) background signal processing remains explicitly unsolved on both Android and iOS; (2) open SQLite gossip bug \#6062 (failing above 10,922 offered op IDs) makes applying Flowsta's chunking patch non-negotiable on all EdgeNodes and conductors before exceeding 10 drivers; (3) must\_get\_agent\_activity hits wasmer\#6397 under iOS wasmi and must be banned from all integrity zomes; and (4) holochain, hdi, hdk, and holochain\_client are licensed under CAL-1.0, necessitating formal pre-commercial IP counsel clearance for App Store static linking.  
Every claim below is explicitly tagged so engineering leads never confuse analytical sizing or proposed architecture with hardware-verified results: **\[Documented Capability\]** (verified from primary Holochain 0.7.x repositories, official documentation, issue trackers, or Apple/Google specifications as of December 2026), **\[Experimentally Demonstrated\]** (proven via executable verification, upstream hardware tests, or R03's 349,056-state formal model checks), **\[Analytical Estimate\]** (transparent numerical sizing models pending physical-device confirmation), and **\[Proposed Architecture\]** (engineering designs, code boundaries, and fallback mechanisms specified for Huber).

## **1\. Holochain 0.7.2 Mobile Readiness and Production Landscape**

### **1.1 Holochain 0.7 Release Line Ground Truth**

Engineering Huber's mobile applications requires anchoring every runtime assumption to the December 2026 state of the Holochain 0.7.x release line rather than outdated 0.3–0.6 guides or unshipped 0.8/0.9 roadmap goals \[Documented Capability\]. Holochain 0.7.2 (commit 257e49d, tagged December 3, 2026; announced in Dev Pulse 158 on December 14, 2026\) is a non-breaking bug-fix and performance release over 0.7.1 whose sole database schema change is additive hot-path indexing (\#5726). Although the official Holochain 0.7 compatibility table still lists 0.7.1 as its baseline recommended release (hdi \= 0.8.1, hdk \= 0.7.1, lair\_keystore\_api \= 0.7.1, holochain\_client \= 0.9.1, @holochain/client \= 0.21.1, kitsune2\_bootstrap\_srv \= 0.5.2, holochain\_serialized\_bytes \= 0.0.57), pinning **holochain \= "=0.7.2"** is mandatory for Huber because 0.7.2 delivers the iOS and memory fixes absent from 0.7.0 and 0.7.1.  
Crucially, 0.7.2 resolved Issue \#5977 by ensuring the in-process Lair keystore flag is respected and no longer spawns a standalone server binding an AF\_UNIX Unix domain socket whose path inside sandboxed iOS app containers overflows the \~104-byte OS socket-path ceiling. It also fixed Issue \#6060 (deferring source-chain loading so zome startup latency no longer degrades linearly with source-chain length), resolved a WASM bytecode memory leak by co-caching compiled WASM modules with their engine so bytecode is freed on eviction (vital under iOS Jetsam), fixed multi-space agent-info gossip clobbering (\#5962), restricted capability-grant lookups to the author's private database while matching revocations strictly by tag name, hardened create\_clone\_cell genesis atomicity with init\_properties support, and enabled full cleanup of unshared DNA static data and peer tables upon app uninstall or clone deletion.  
Separating production-ready 0.7.2 features from experimental, unhardened, or broken subsystems prevents critical rework \[Documented Capability\]:

| Holochain 0.7.2 Subsystem | Verified Status (Dec 2026\) | Technical Reality & Source-Code Caveats | Huber Mobile Engineering Mandate |
| :---- | :---- | :---- | :---- |
| **Iroh / QUIC Transport (kitsune2 0.5.4)** | Stable (\[Documented Capability\]) | tx5/WebRTC permanently removed; Iroh is compiled in unconditionally, and legacy signal\_url/webrtc\_config config keys fail startup. Zombie QUIC Doze bug \#5773 was closed via kitsune2\#545 in 0.7, yet kitsune2 0.5.4 still skips dialing peers marked unresponsive during its \~2-minute TTL, and \#4978 tracks 20-minute stale agent\_info expiry after unclean shutdown. | Pair active-trip Iroh streams with R03's 24-hour E2E-encrypted (XSalsa20-Poly1305) fallback mailbox on huber-geo-edge to bypass \~2-minute post-tunnel cooldowns. |
| **WASM Engines (wasmer-sys-cranelift vs. wasmer-wasmi)** | Stable Android; Functional/Unhardened iOS (\[Documented Capability\]) | Android/Desktop run Cranelift JIT (wasmer-sys-cranelift); iOS prohibits JIT and compiles wasmer-wasmi (wasmer 7.1 / wasmi 1.1.0) via target cfg. wasmi lacks zome metering, suffers wasmer\#6397 on must\_get\_agent\_activity, and showed \~34.0 s unoptimized debug cold boot on an iPhone A14. | Ban must\_get\_agent\_activity across all integrity zomes (use O(1) must\_get\_valid\_record on the CreateRecord path); run Gate-0 stripped ARM64 release cold-boot benchmark (MBENCH-01). |
| **In-Process Wrapper (holochain-conductor-runtime 0.2.0)** | Early Beta (\[Documented Capability\]) | Released Nov 17, 2026 (MIT/Apache, 171 downloads/mo on lib.rs; 52 total in an earlier crates.io snapshot); calls AdminInterfaceApi and AppInterfaceApi in-process with zero open localhost ports, supporting two-phase boot (Lair \-\> hc-auth \-\> Conductor). \#5977 fixed in 0.7.2 unblocks iOS container boot. | Embed holochain-conductor-runtime directly inside huber-hc-adapter (pure Rust, bypassing Tauri) behind the HolochainPort trait. |
| **Direct Signals (AppRequest::SendDirectSignal)** | Stable in 0.7.1+ (\[Documented Capability\]) | Up to DIRECT\_SIGNAL\_MAX\_SIZE (1 MiB), bypasses WASM (Signal::AppDirect), best-effort with silent drop on missing grant; lazy init() requires a prior zome call before receiving signals. GrantDirectSignalCapability commits grants without a coordinator zome. | Commit one static init() grant at onboarding (zero per-trip DHT CapGrant churn) and enforce per-trip authorization in RAM via an ephemeral XSalsa20-Poly1305 trip\_session\_key. |
| **Zero-Arc Mode (target\_arc\_factor: 0\)** | Active Beta (\[Documented Capability\]) | Exercised in Wind Tunnel (unyt\_swap) and h2hc-linker, removing mobile DHT gossip and storage growth; open Issue \#6012 causes get\_links(GetStrategy::Network) to fail with an Iroh timeout when a previously seen peer drops, and kitsune2\#192 tracks Android gossip task timeouts. | Mandate target\_arc\_factor: 0 on every smartphone anchored by 3–5 full-arc EdgeNodes; pair client reads with local caching, multi-EdgeNode retries, and an optional signed-record HTTP mirror fallback. |
| **Gossip Sync SQLite Bind Limit (\#6062)** | **CRITICAL OPEN BUG** (\[Documented Capability\]) | check\_op\_hashes\_present binds each offered op hash 3 times across three IN (...) clauses against SQLite 3.46.1 MAX\_VARIABLE\_NUMBER \= 32,766, failing above 32,766 / 3 \= 10,922 op IDs and leaving peers with null arcs. The 1 MiB gossip budget cap breaks historical DHT diff. get\_chain\_ops\_for\_wire and get\_warrants\_for\_wire share an unbatched 32,766-op cap. | **Mandatory:** Build EdgeNodes and mobile binaries with Flowsta's 0006-presence-check-in-chunks.patch (10,000-ID chunks; demonstrated 82,006 ops synced in 10 min and 109,000 ops across two real devices in 18 min) until upstream merges \#6062. |
| **Background Signal Processing (Android & iOS)** | **UNRESOLVED** (\[Documented Capability\]) | Dev Pulse 158 (Dec 14, 2026\) explicitly states background signal handling remains unsolved on both Android and iOS; iOS pauses the conductor when backgrounded. | Never depend on Holochain signals to wake sleeping phones. Use Android foregroundServiceType="location" for active driver shifts and visible high-priority APNs/FCM alerts for wake-up. |
| **DNA Cloning & Coordinator Updates (\#5973)** | Cloning Stable; Clone Upgrades Undefined (\[Documented Capability\]) | 0.7.2 fixed create\_clone\_cell startup corruption and added init\_properties; however, Issue \#5973 leaves UpdateCoordinators semantics on cloned cells undefined, and 0.8 Coordinator Updates sit at 9% completion. | Use cloning per metropolitan cooperative via (network\_seed, init\_properties) and rely on explicit annual epoch-based clone rotation (flowsta-hc-lines pattern) rather than hot clone upgrades. |
| **Source-Chain Restore (restore\_from\_dht) & Multi-Device (holochain\_chc)** | Public-Only / Experimental (\[Documented Capability\]) | 0.7.1 restore\_from\_dht rebuilds public DHT records only (omitting private entries and capability-grant bodies) and has open bootstrap-URL bug \#5960. holochain\_chc resolves forks via GraftRecords (CHC acts as authoritative override). | Persist all private bilateral contracts in local SQLCipher with encrypted personal cloud backup; enforce one active device per AgentPubKey in MVP via Witness session lease. |
| **Countersigning & Dynamic Sharding** | **UNSTABLE / DEFERRED** (\[Documented Capability\]) | unstable-countersigning and unstable-sharding remain disabled by default. Official roadmap (Nov 30, 2026\) puts 0.8.x at 20% (\~71 weeks remaining) and defers sharding to 0.9.x planning (0% estimated, \+25 weeks). | Exclude both permanently from MVP and Pilot; use R03's openraft Witness for linearizable booking CAS and zero-arc \+ EdgeNodes for scaling. |

### **1.2 Audit of Existing Mobile Holochain Deployments**

Inspecting active repositories as of December 2026 prevents assuming mature consumer mobile templates exist where none have shipped \[Documented Capability\]. **Volla Messages** (HelloVolla/volla-messages, formerly Relay) is the only widely documented consumer mobile Holochain application, preloaded on Volla Phone Quintus (Volla OS / custom AOSP) with an Android/desktop beta and a Google Play release described in Volla press materials as in progress. Volla Messages runs Tauri \+ SvelteKit in either a self-contained **Bundled** mode (tauri-plugin-holochain in-process) or a **Lite** mode delegating to an external system-wide Android Foreground Service (volla-cloud-services) via Android IPC. Two concrete warnings prohibit direct reuse by Huber: Volla Messages uses the non-standard **Volla License 1.0**, and its external Lite service build broke when the app upgraded to Holochain 0.7 because the system-service fork remained pinned on 0.6.1. Similarly, VollaRecovery is a privileged AOSP system application requiring android.permission.BACKUP and MANAGE\_EXTERNAL\_STORAGE rather than a Play Store app.  
Beyond Volla, **holochain/runtime-tauri** (apps/holochain-runtime-example) provides the only verified end-to-end iOS demonstration—booting a conductor, installing forum.happ, calling zomes, signing payloads, emitting signals, and persisting across restarts on a physical **iPhone 12 mini (iOS 18.7.8)** and **iPhone 17 Pro simulator**—yet it remains an early developer harness (1 GitHub star; Dev Pulse 158 confirms iOS Tauri ergonomics still require work). **Flowsta** (WeAreFlowsta, launched January 2026\) offers battle-tested desktop Vault blueprints—specifically dual-line 0.6/0.7 migration (flowsta-hc-lines, MIT) and public-DHT PII elimination (flowsta-identity-dna v1.4, Apache-2.0, which removed email\_hash, display\_name, and biometric profile\_picture after security audits)—but does not ship an embedded iOS/Android conductor app. **Unyt** (unytco) lists native Android and iOS support as "Planned" with no published Android binary in its repository, and **Moss** (lightningrodlabs) remains desktop-first.  
Consequently, Huber should not depend on community mobile wrappers. Instead, Huber should embed Holochain core's framework-free Rust crate (holochain-conductor-runtime 0.2.0 \-\> holochain 0.7.2) directly inside a shared Rust engine paired with production-proven native mobile mapping and navigation libraries (**MapLibre Native 13.x**, **Ferrostar 0.61.0**, **Mozilla UniFFI 0.32.2**), keeping the conductor behind an interchangeable trait boundary \[Proposed Architecture\].

## **2\. Conductor Placement Strategy and Mobile Architecture Comparison Matrix**

### **2.1 Embedded vs. Hosted vs. Mixed Conductor Analysis**

Choosing where the Holochain conductor runs requires separating **cryptographic key custody and bilateral contract sovereignty** (which belong strictly on the user's handset) from **full-arc DHT validation storage, volatile geospatial supply indexing, and linearizable dual-key booking serialization** (which fail on battery-constrained, OS-suspended smartphones) \[Proposed Architecture\]. Even under R03's compressed 3–9 DHT ops/ride schema, 1,000 active drivers accumulate an analytically modeled 1.37–10.30 GiB/month (at 16 trips/day, or 0.86–6.44 GiB at RideAustin's empirical 10 trips/day mean) and cross Issue \#6062's 10,922-op cliff in 1.82–2.91 hours—making full-arc mobile execution unviable until 0.9.x sharding matures.

| Placement Model | Key Custody & Offline Fulfillment | Mobile Battery, Storage & iOS Jetsam Profile | CAL-1.0 §4.2 & App Store Legal Surface | Implementation Effort & 0.7.2 Readiness | Verdict for Huber |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **1\. Single-Device Full-Arc Embedded Conductor** | Full user custody; 100% offline capable. | **Unviable:** Multi-GiB/mo storage growth; hits \#6062 within hours; analytically modeled idle screen-off drain 555 mW (3.60%/hr vs. 0.94%/hr zero-arc). | Local end-user execution; still requires CAL-1.0 App Store static-linking opinion. | Low upfront, collapses operationally above \~10 drivers (\[Documented Capability\]). | **Reject** (sharding deferred to 0.9.x). |
| **2\. Mixed: Zero-Arc Embedded (target\_arc\_factor: 0\) \+ Co-op Full-Arc EdgeNodes \+ Local SQLCipher (R03 MVCA)** | **Optimal:** Private Lair keys and bilateral trip contracts remain strictly on handset; 100% offline PIN pickup and TripEvent journaling. | **Strong:** Eliminates mobile DHT bloat and gossip drain (modeled 145 mW / 0.94%/hr idle FGS; 330 MB iOS peak RAM with 1 DNA \[Analytical Estimate\]). Subject to Gate-0 iOS wasmi cold-boot test (MBENCH-01). | Cleanest user autonomy alignment; requires pre-commercial IP counsel review on static CAL-1.0 linking inside App Store IPA. | Moderate; relies strictly on stable 0.7.2 APIs (holochain-conductor-runtime), gated on \#6062 patch \+ MBENCH-01/03 (\[Proposed Architecture\]). | **Primary Recommended Architecture** (Android & iOS target). |
| **3\. Mixed Fallback: Non-Custodial Remote Conductor Proxy (Local Lair Signing \+ Co-op Conductor)** | **High Sovereignty:** Private Lair seeds and SQLCipher vault remain on phone; phone signs ZomeCallParamsSigned locally. Offline PIN/events commit locally in SQLCipher; DHT ops queue until online. | **Best iOS Profile:** Eliminates wasmi (\~140 MB removed \-\> modeled \~195 MB peak RAM \[Analytical Estimate\]), removes 34 s debug cold boot and wasmer\#6397, instant \<1 s reconnect. | Triggers CAL-1.0 §4.2 "Public Performance" on the co-op proxy, which non-custodial signing \+ local vault inherently satisfy (§4.2.1–4.2.2). **Eliminates all CAL-1.0 crates from the iOS IPA** when built with a clean-room MIT/Apache WS signer. | Moderate-High (custom proxy required). **Do NOT use Holo-Host/h2hc-linker:** labeled Alpha, throws on createCloneCell/enableCloneCell, and defaults LOCAL\_AUTHORITY\_FALLBACK=true returning unvalidated Judged::none ops as Valid. | **Pre-Architected Conditional iOS Fallback** (activate if MBENCH-01 fails or IP counsel flags CAL-1.0 IPA linking). |
| **4\. Custodial Cloud-Hosted Conductor (Co-op VPS Holds Lair Keys)** | **Unacceptable:** Host holds private keys; fails offline; reintroduces platform custody risk. | Negligible handset RAM/CPU/battery load; \<1 s WebSocket reconnect. | Direct CAL-1.0 §4.2 trigger legally obligating free User Data export and prohibiting key/access withholding. | Lowest mobile effort; severe server-side HSM key-custody liability. | **Reject** (violates agent-centric objective). |

### **2.2 Mobile Architecture Comparison Matrix**

R01 initially recommended **Tauri 2** for Phase 1–5 prototyping before migrating to Native Kotlin/Swift in Phase 8, whereas R02 and R03 warned that combining WKWebView's virtual Gigacage reservation (documented up to 1–2 GB virtual address space on iOS) with wasmi and MapLibre risks iOS Jetsam termination and creates avoidable UI rework. The matrix below evaluates all five credible mobile stacks against verified December 2026 dependencies \[Documented Capability\] and explicit analytical sizing \[Analytical Estimate\] (no independent physical cross-framework Holochain 0.7.2 mobile benchmark exists yet):

| Evaluation Dimension | 1\. Native Kotlin (Compose) \+ Swift (SwiftUI) \+ Shared Rust (UniFFI) | 2\. Tauri 2 (tauri-plugin-holochain) \+ TS/Svelte \+ MapLibre GL JS | 3\. React Native (Hermes \+ ubrn jsi2 TurboModule) | 4\. Flutter (Impeller \+ flutter\_rust\_bridge v2) | 5\. Kotlin Multiplatform (Compose MP \+ gobley UniFFI) |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **Holochain 0.7.2 Integration** | Embeds holochain-conductor-runtime 0.2.0 directly in huber-core; zero WebSocket port; single UniFFI facade (\[Proposed Architecture\]). | Official holochain/runtime-tauri plugin; Tauri IPC (\_\_HC\_TAURI\_HOLOCHAIN\_\_), verified on iPhone 12 mini & Android (\[Documented Capability\]). | No official Holochain plugin; custom ubrn (@ubjs/react-native jsi2) TurboModule wrapping huber-core (\[Documented Capability\]). | No official Holochain plugin; custom flutter\_rust\_bridge v2 (2.14.0-beta.2, MIT) bridge (\[Documented Capability\]). | No official Holochain plugin; gobley-uniffi-bindgen generates JVM \+ Kotlin/Native bindings (\[Documented Capability\]). |
| **Modeled iOS Peak Physical RAM (1 Zero-Arc DNA)** | **\~330 MB** (23.6% of 1,400 MB safe 4 GB ceiling; **0 MB** JS/WebView overhead) (\[Analytical Estimate\]). | **\~550 MB** physical \+ **1–2 GB** WKWebView Gigacage virtual reservation (\[Analytical Estimate\] / \[Documented Capability\]). | **\~435 MB** (includes \~95 MB Hermes VM \+ React tree) (\[Analytical Estimate\]). | **\~430 MB** (includes \~85 MB Dart VM \+ Impeller) (\[Analytical Estimate\]). | Unmodeled / unbenchmarked (adds Kotlin/Native GC \+ Skia overhead above Native Swift; no Holochain wasmi data). |
| **Maps & Turn-by-Turn Navigation** | **Best-in-Class:** Direct **MapLibre Native** (Vulkan Android 13.7.1/13.8.0, Metal iOS) \+ **Ferrostar 0.61.0** native SwiftUI/Compose UI (\[Documented Capability\]). | Weak for Driver App: MapLibre GL JS inside WebView lags native GPU frame pacing; cannot embed Ferrostar native SwiftUI/Compose views directly. | Good: MapLibre RN \+ proven ride-hailing UI patterns (Namma Yatri ny-react-native, CoopCycle MIT), but Ferrostar needs native view wrappers. | Good: MapLibre Flutter transitioned iOS to FFI (Feb 2026), but Ferrostar ships no Flutter UI layer. | Emerging: MapLibre Compose supports Android/iOS (Aug 2025\) and Ferrostar lists Compose MP, with smaller production adoption. |
| **Background GPS, Android FGS & iOS CoreLocation** | **Direct First-Class Access:** Native Kotlin foregroundServiceType="location", CLLocationUpdate.liveUpdates(), CLBackgroundActivitySession, ActivityKit Live Activities. | Still requires authoring and maintaining custom native Kotlin and Swift Tauri plugins for FGS, CoreLocation, StrongBox, Secure Enclave, and APNs. | Requires native Kotlin/Swift modules for Android FGS, CoreLocation, Live Activities, and hardware keystore crypto-binding. | Requires Kotlin/Swift platform channels or FFI plugins for Android FGS, StrongBox CryptoObject, CoreLocation, and Live Activities. | Direct on Android; requires Kotlin/Native Objective-C interop wrappers for Swift-only APIs (ActivityKit, CLLocationUpdate, CryptoKit). |
| **Hardware Keystore & App Attestation** | Direct access to BiometricPrompt.CryptoObject, StrongBox, SecKey/Secure Enclave, StandardIntegrityManager, DCAppAttestService. | Must bridge via custom Rust/Kotlin/Swift Tauri commands; WebView JS strings cannot be reliably zeroized. | Requires custom native bridges; JS String values cannot be securely zeroized. | Requires platform channels; Dart GC strings cannot be securely zeroized. | Direct on Android; Swift interop shim required for CryptoKit / DCAppAttestService. |
| **Engineering Effort & Code Sharing** | Majority of protocol, crypto, state-machine, and storage logic shared in Rust (huber-core \+ huber-vault \+ Ferrostar); two thin declarative UI shells (Jetpack Compose & SwiftUI). | Single TypeScript UI codebase; fastest desktop/lab harness, but incurs a full UI rewrite if migrated to native at Pilot. | Single TS UI codebase; viable ONLY if team specializes in React Native \+ JSI/CocoaPods/Gradle maintenance. | Single Dart UI codebase; isolated from Holochain's Rust/TS tooling (@holochain/client). | Shared Kotlin UI \+ Rust core; elevated toolchain complexity (Gradle \+ KMP \+ Cargo \+ Xcode). |
| **App Store / Play Store Risk** | **Lowest:** Zero WebView Guideline 4.2 rejection exposure; cleanest 16 KB ELF alignment and PrivacyInfo.xcprivacy audit trail. | Elevated: WebView apps face Apple Guideline 4.2 rejection risk; runtime-tauri iOS tooling explicitly incomplete. | Moderate: Must track ubrn packaging rules (issue \#512 fixed 0.31.0 App Store Connect bundle versions). | Low-Moderate: Flutter engine bundles BoringSSL (triggers export-compliance declaration). | Moderate: KMP/Compose iOS profiling and accessibility ecosystem still maturing. |
| **Architectural Verdict** | **RECOMMENDED PRIMARY STACK** (Production Driver & Passenger apps; eliminates mid-project rewrite). | **Lab / Desktop Bench Only** (or Passenger prototype ONLY if MBENCH-01 confirms \<5 s boot & \>=90% Jetsam survival). | **Credible Alternative** strictly for RN-native teams willing to maintain ubrn jsi2 pipelines. | **Reject** (ecosystem isolation from Holochain & Ferrostar). | **Defer** (track Gobley \+ Compose MP post-MVP). |

Two structural realities explain why **Native Kotlin and Swift over Shared Rust (UniFFI)** decisively outperforms Tauri 2 even for a lean initial pilot \[Proposed Architecture\]. First, a production ride-hailing client is heavily bound to OS-specific background, security, and location subsystems: Android demands a lifecycle-aware foregroundServiceType="location" service, hardware BiometricPrompt.CryptoObject key unwrapping, and OEM battery-readiness checks, while iOS requires CLLocationUpdate.liveUpdates(), CLBackgroundActivitySession, Lock Screen ActivityKit Live Activities, Secure Enclave ECIES wrapping, and DCAppAttestService. Choosing Tauri 2 still forces engineers to author and debug all of those native Kotlin and Swift layers as custom Tauri plugins while paying an analytically estimated \+220 MB physical RAM penalty (550 MB vs. 330 MB) plus WKWebView Gigacage pressure. Second, **Ferrostar 0.61.0**—Huber's BSD-3-Clause turn-by-turn navigation SDK—already ships native Jetpack Compose and SwiftUI views backed by its own Rust core and MapLibre Native. Standardizing on native declarative UI over a shared Rust core aligns mapping, navigation, vault custody, and Holochain into a single engineering paradigm from Day 1, eliminating R01's planned Phase 8 rewrite.

## **3\. Verified Software Dependency Matrix**

Every crate, mobile SDK, and build dependency below was verified against primary registries, repositories, and official documentation as of December 2026 \[Documented Capability\]. Exact pins (=) are mandatory across the Holochain and UniFFI families to prevent silent wire, database, or FFI-checksum drift.

| Layer / Component | Exact Package / Crate | Verified Version (Dec 2026\) | Verified License | Holochain 0.7.2 & Mobile Status | Mandatory Configuration & Notes |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **Holochain Core Conductor** | holochain | \=0.7.2 (compat table baseline 0.7.1) | **CAL-1.0** | Stable Android; unblocked iOS (\#5977); patch \#6062 mandatory | default-features \= false, features \= \["encryption", "schema", "wasmer-sys-cranelift"\] (non-iOS) / \["encryption", "schema", "wasmer-wasmi"\] (iOS). |
| **Conductor In-Process Wrapper** | holochain-conductor-runtime | 0.2.0 (Nov 17, 2026\) | MIT OR Apache-2.0 | Early Beta; invokes AdminInterfaceApi \+ AppInterfaceApi in-process | Override internal holochain pin from 0.7.1 \-\> 0.7.2 (via \[patch.crates-io\] until 0.2.1 ships) to include \#5977 iOS fix. |
| **Zome Integrity / Coordinator SDKs** | hdi, hdk, holochain\_serialized\_bytes | hdi \= "=0.8.1", hdk \= "=0.7.1", \=0.0.57 | hdi/hdk: **CAL-1.0**; types/derive: Apache-2.0 | Stable wasm32-unknown-unknown | HDI and HDK moved to separate repos (\#5990). Ban must\_get\_agent\_activity (avoids wasmer\#6397). |
| **Holochain Networking & Keystore** | kitsune2, lair\_keystore\_api, hc\_seed\_bundle | kitsune2 0.5.4 (bootstrap 0.5.2), lair\_keystore\_api \=0.7.1 | kitsune2: Apache-2.0; lair: MIT OR Apache-2.0 | Stable unconditional Iroh/QUIC; standalone lair repo is 0.9.0, pin 0.7.1 API to match conductor | hc\_seed\_bundle uses argon2id32 \+ secretstream\_xchacha20poly1305 \+ sodium\_\[span\_22\](start\_span)\[span\_22\](end\_span)kdf32. |
| **Rust Conductor Client (Edge / Relay Only)** | holochain\_client | \=0.9.1 | **\[span\_24\](start\_span)\[span\_24\](end\_span)CAL-1.0** | Stable (ClientAgentSigner \+ AppWebsocket) | Used **strictly server-side** by Blinded Rating Relay and cooperative remote-proxy backend (requires Rust 1.93+); **excluded from iOS fallback IPA** to keep fallback free of CAL-1.0. |
| **Multi-Language FFI Generator** | uniffi (vs. hc\_uniffi) | uniffi 0.32.2 (Sep 2026\) / hc\_uniffi 0.29.2 (Oct 2026\) | **MPL-2.0** | Production-ready Kotlin & Swift async (tokio feature) | Pin upstream uniffi \= "=0.32.2" for huber-ffi; never link hc\_uniffi 0.29.2 in the same library \[Proposed Architecture\]. |
| **Local Encrypted Vault (SQLCipher)** | rusqlite | 0.43.0 (Nov 15, 2026; SQLCipher 4.20 / SQLite 3.54.1 per Rust ecosystem changelogs) | MIT (SQLCipher BSD-style) | Stable Android/iOS; reported to remediate WAL page-size bug RUSTSEC-2026-0459 | Feature bundled-sqlcipher-vendored-openssl (must unify libsqlite3-sys against Holochain's bundled SQLite 3.46.1 — see Section 4.3). |
| **Memory Zeroization, Spatial & VC Crates** | zeroize, h3o, sd-jwt-payload | zeroize 1.9.2, h3o 0.11.1, sd-jwt-payload 0.5.1 | zeroize: MIT/Apache-2.0; h3o: BSD-3; sd-jwt: Apache-2.0 | Stable pure Rust, wasm32 & ARM64 safe | zeroize wipes rating privkeys & trip\_session\_key from RAM; sd-jwt-payload verifies RFC 9901 application/dc+sd-jwt. |
| **Direct P2P Fallback (Conditional)** | iroh / iroh-ffi (IrohLib) | v1.2.0 (Oct 22, 2026\) | MIT OR Apache-2.0 | Production SwiftPM XCFramework, CocoaPods, Android | Do NOT run dual QUIC endpoints by default; enable ONLY if MBENCH-02 exposes unrecoverable Kitsune2 stalls. |
| **Maps & Turn-by-Turn Navigation** | MapLibre Native \+ Ferrostar | Android org.maplibre.gl:android-sdk:13.7.1/13.8.0 (Vulkan default); iOS SwiftPM 6.x; Ferrostar 0.61.0 | MapLibre: BSD-2-Clause/ISC; Ferrostar: BSD-3-Clause; OSM: ODbL | Production Vulkan/Metal \+ native Compose/SwiftUI | Consume FerrostarCore strictly as an independent native AAR / SwiftPM XCFramework to isolate its UniFFI 0.28.2 runtime. |
| **Regional Edge Services (MVCA)** | openraft, valkey, valhalla, PMTiles | openraft 0.9.22, Valkey 9.2 (Nov 2026), Valhalla, PMTiles | openraft: MIT/Apache-2.0; Valkey: BSD-3; Valhalla: MIT; PMTiles: BSD-3/CC0 | Production server-side (openraft pre-1.0 APIs may evolve) | Ban Redis 7.4+/8 (RSALv2/SSPLv1/AGPLv3) and never rely on Valkey Sentinel for linearizable CAS. |
| **Build, Audit & Migration Tooling** | cargo-ndk, cargo-deny, flowsta-hc-lines | cargo-ndk 4.1.2, cargo-deny 0.20.2, flowsta-hc-lines (0.6/0.7) | cargo-ndk/deny: MIT/Apache-2.0; flowsta-hc-lines: MIT | Active (cargo-ndk 4.1.2 tested against NDK r28/r29; check r30 compatibility before bumping NDK) | CI cargo-deny bans RSALv2, SSPLv1, CC-BY-NC-SA-4.0, Volla-License-1.0, Coopyleft, and mobile AGPL-3.0. |

## **4\. Shared Rust Application Architecture and FFI Design**

### **4.1 Workspace Crate Topology and Boundary Hygiene**

Centralizing protocol logic, cryptography, state machines, local vault persistence, and networking inside one shared Rust Cargo workspace guarantees bit-identical canonical CBOR signing across Android and iOS while confining Holochain's evolving beta APIs and CAL-1.0 licensing boundary behind a single trait \[Proposed Architecture\].

| Crate | Target(s) | License | Core Responsibilities & Dependency Boundaries |
| :---- | :---- | :---- | :---- |
| **huber-proto** | wasm32, ARM64, x86\_64 | Apache-2.0 | Pure data and signing crate (zero I/O, zero tokio). Implements deterministic CBOR serialization, domain-separated tags (b"huber:v1:\<artifact\>:" \|\| dna\_hash \|\| cbor\_bytes), Ed25519 verification helpers, and all 12 MVCA wire structs (RideRequest, LeaseGrant, DriverLock, DriverDecline, CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, TripTerminated, RideAgreement, TripEvent, CompletedTripProof, DriverRating, EquivocationFraudProof). |
| **huber-vault** | ARM64, x86\_64 | Apache-2.0 | Owns the local encrypted SQLCipher database (agent\_profile\_pii, witness\_epoch\_hwm, agreements, trip\_events, outbox\_queue), ACID driver epoch-guard transactions (PR-4), one-time Ed25519 rating keypair generation with immediate zeroize wiping, and encrypted backup bundle serialization. |
| **huber-net** | ARM64, x86\_64 | Apache-2.0 | Async reqwest (rustls-tls) \+ tokio-tungstenite clients for huber-witness (dual-key CAS \+ ensure\_linearizable() recovery poll), huber-geo-edge (persistent binary TLS WebSocket for 15 s H3 presence \+ 24 h XSalsa20-Poly1305 fallback mailbox), and Blinded Rating Relay (dedicated fresh TLS connection per submission to block HTTP/2 connection-reuse correlation). |
| **huber-hc-adapter** | ARM64, x86\_64 | Apache-2.0 (adapter) wrapping CAL-1.0 (embedded-conductor feature only) | Defines the async trait HolochainPort (boot, install\_or\_clone\_city, init\_static\_caps, call\_zome, send\_direct\_signal, subscribe\_signals, sign\_raw, export\_seed\_bundle, shutdown). Provides three compile-time backends: embedded-conductor (wraps holochain-conductor-runtime 0.2.0 \-\> holochain 0.7.2), remote-non-custodial (clean-room MIT/Apache local-Lair MessagePack+SHA-512 ZomeCallParamsSigned WS client for iOS fallback, zero CAL-1.0 crates), and mock (in-memory test double). |
| **huber-core** | ARM64, x86\_64 | Apache-2.0 | Deterministic Driver and Passenger state-machine controllers, offline 4-digit PIN preimage verifier (SHA256(pin \|\| request\_id)), ephemeral trip\_session\_key (X25519 ECDH \-\> XSalsa20-Poly1305 inside Zeroizing\<\[u8; 32\]\>), transactional outbox retry worker, h3o 0.11.1 spatial bucketing, sd-jwt-payload 0.5.1 VC verifier, and on-device RideCheck anomaly detector. |
| **huber-ffi** | cdylib (Android .so), staticlib (iOS .a / XCFramework) | MPL-2.0 boundary (uniffi 0.32.2) | Single thin UniFFI facade owning the shared multi-threaded tokio runtime (\#\[uniffi::export(async\_runtime \= "tokio")\]), coarse-grained async commands, foreign callback listener (HuberEventListener) bridging Rust events to Kotlin SharedFlow and Swift AsyncStream, and catch\_unwind FFI guards. |
| **dnas/huber\_city\_dna** | wasm32-unknown-unknown | Apache-2.0 (source) linking CAL-1.0 hdi/hdk | Single mobile DNA with five zome pairs/modules (governance, credentials, proofs\_reputation, accountability, coordinator-only p2p\_comms) compiled to stripped .wasm and packed into huber\_city.happ. |

### **4.2 Target-Specific Compilation and Cargo Feature Architecture**

To keep Cranelift JIT strictly out of iOS binaries (Apple forbids dynamic JIT code generation) and preserve single-flag switching to the CAL-1.0-free iOS fallback, huber-hc-adapter/Cargo.toml governs target selection purely via Cargo cfg directives \[Proposed Architecture\]:  
`# crates/huber-hc-adapter/Cargo.toml`  
`[package]`  
`name = "huber-hc-adapter"`  
`version = "0.1.0"`  
`edition = "2024"`

`[features]`  
`default = ["embedded-conductor"]`  
`embedded-conductor = ["dep:holochain-conductor-runtime", "dep:holochain", "dep:lair_keystore_api"]`  
`# Pure MIT/Apache iOS fallback: local Lair signing over TLS WS, zero CAL-1.0 crates linked`  
`remote-non-custodial = ["dep:lair_keystore", "dep:lair_keystore_api", "dep:tokio-tungstenite", "dep:rmp-serde", "dep:sha2"]`

`[dependencies]`  
`tokio = { version = "1", features = ["rt-multi-thread", "sync", "time", "macros"] }`  
`thiserror = "2.0"`  
`zeroize = { version = "1.9.2", features = ["derive"] }`

`holochain-conductor-runtime = { version = "=0.2.0", optional = true, default-features = false }`  
`lair_keystore_api = { version = "=0.7.1", optional = true }`  
`lair_keystore = { version = "=0.7.1", optional = true }`  
`tokio-tungstenite = { version = "0.26", optional = true, features = ["rustls-tls-webpki-roots"] }`  
`rmp-serde = { version = "1.3", optional = true }`  
`sha2 = { version = "0.10", optional = true }`

`# Android / Desktop: Cranelift JIT`  
`[target.'cfg(not(target_os = "ios"))'.dependencies]`  
`holochain = { version = "=0.7.2", optional = true, default-features = false, features = [`  
  `"encryption",`  
  `"schema",`  
  `"wasmer-sys-cranelift"`  
`] }`

`# iOS: App-Store-compliant wasmi interpreter (zero JIT)`  
`[target.'cfg(target_os = "ios")'.dependencies]`  
`holochain = { version = "=0.7.2", optional = true, default-features = false, features = [`  
  `"encryption",`  
  `"schema",`  
  `"wasmer-wasmi"`  
`] }`

`# Workspace-level release profile for minimal mobile binary footprint`  
`[profile.release-mobile]`  
`inherits = "release"`  
`opt-level = "z"`  
`lto = "thin"`  
`codegen-units = 1`  
`strip = "symbols"`  
`panic = "unwind" # Mandatory for UniFFI/JNI/Swift catch_unwind safety (~100 KB vs abort)`

### **4.3 Systems Engineering Hazards Across Rust, Holochain, and Mobile FFI**

Three low-level systems hazards regularly break mobile Rust integrations combining Holochain, SQLCipher, and navigation SDKs. Addressing them in Sprint 1 prevents late-stage linker failures \[Documented Capability\] / \[Proposed Architecture\].  
First, **duplicate libsqlite3 and libcrypto C symbol collisions** arise whenever two divergent SQLCipher builds link into one mobile library. Holochain 0.7.2 embeds SQLCipher via holochain\_data (bundled SQLite 3.46.1), whereas rusqlite 0.43.0 (bundled-sqlcipher-vendored-openssl) compiles SQLCipher 4.20 on SQLite 3.54.1. Linking two incompatible libsqlite3-sys copies into one iOS staticlib (libhuber\_ffi.a) or Android cdylib (libhuber\_ffi.so) fails at link time with duplicate symbols (\_sqlite3\_open, \_sqlite3\_key). Under embedded-conductor, Huber resolves this in MOB-1.1 by verifying a single unified libsqlite3-sys graph (cargo tree \-d \-i libsqlite3-sys)—either pinning huber-vault's rusqlite version to match Holochain's libsqlite3-sys (enforcing fixed PRAGMA cipher\_page\_size \= 4096 to mitigate WAL page-size mismatch issues) or using unified SQLite with pure-Rust XChaCha20-Poly1305 envelope encryption on vault rows if C-library consolidation conflicts.  
Second, **UniFFI ABI checksum mismatches** prohibit mixing multiple UniFFI versions inside a single Rust dynamic library. Holochain's android-service-runtime relies on a fork (hc\_uniffi 0.29.2), Ferrostar 0.61.0 uses upstream uniffi 0.28.2, and current upstream uniffi is 0.32.2—with breaking checksum changes introduced across 0.29, 0.30, and 0.31. Huber avoids all ABI collisions by never importing holochain-conductor-runtime-ffi or hc\_uniffi: huber-hc-adapter consumes only the FFI-free crate holochain-conductor-runtime 0.2.0, huber-ffi exports one domain-level boundary compiled with uniffi \= "=0.32.2", and Ferrostar is consumed strictly as a separate prebuilt native AAR (Android) and XCFramework (iOS).  
Third, **FFI panic unwinding and cross-thread event marshaling** require strict discipline. Compiling mobile binaries with panic \= "abort" saves roughly 100 KB but disables std::panic::catch\_\[span\_156\](start\_span)\[span\_156\](end\_span)unwind, turning any Rust panic crossing a JNI or Swift stack frame into undefined behavior and an unlogged crash. Huber retains panic \= "unwind", transfers only coarse-grained immutable UniFFI records and enums across FFI (never raw SQLite handles or 60 fps UI animation ticks), and streams asynchronous events from Rust to Kotlin SharedFlow and Swift AsyncStream through a single foreign callback trait (HuberEventListener).

### **4.4 Coarse-Grained UniFFI Contract (huber-ffi)**

`// crates/huber-ffi/src/lib.rs (Illustrative UniFFI 0.32.2 contract)`  
`use std::sync::Arc;`

`#[derive(uniffi::Enum, Clone, Debug)]`  
`pub enum ConductorMode {`  
    `EmbeddedZeroArc,`  
    `RemoteNonCustodial { proxy_wss_url: String },`  
`}`

`#[derive(uniffi::Record, Clone, Debug)]`  
`pub struct HuberInitConfig {`  
    `pub data_dir: String,`  
    `pub city_network_seed: String,`  
    `pub happ_bundle_path: String,`  
    `pub bootstrap_url: String,`  
    `pub relay_url: String,`  
    `pub witness_urls: Vec<String>,`  
    `pub geo_edge_url: String,`  
    `pub mode: ConductorMode,`  
`}`

`#[derive(uniffi::Enum, Clone, Debug)]`  
`pub enum HuberEvent {`  
    `ConductorReady { agent_pubkey_b64: String, boot_ms: u64 },`  
    `OfferReceived {`  
        `offer_id: String,`  
        `request_id: String,`  
        `driver_epoch: u64,`  
        `lease_exp_ms[span_25](start_span)[span_25](end_span): u64,`  
        `fare_minor: u64,`  
        `currency: String,`  
        `coarse_pickup_h3: u64,`  
    `},`  
    `BookingConfirmed { request_id: String, commit_cert_hash_hex: String, driver_epoch: u64 },`  
    `BookingReleased { request_id: String, reason: String },`  
    `CounterpartyLocation {`  
        `trip_id: String,`  
        `seq_num: u32,`  
        `lat: f64,`  
        `lng: f64,`  
        `bearing_deg: f32,`  
        `source: String,`  
    `},`  
    `TripStateChanged { trip_id: String, new_state: String, synced: bool },`  
    `NetworkDegraded { channel: String, detail: String },`  
`}`

`#[uniffi::export(with_foreign)]`  
`pub trait HuberEventListener: Send + Sync {`  
    `fn on_event(&self, event: HuberEvent);`  
`}`

`#[derive(uniffi::Object)]`  
`pub struct HuberEngine { /* inner Arc<huber_core::Engine> */ }`

`#[uniffi::export(async_runtime = "tokio")]`  
`impl HuberEngine {`  
    `#[uniffi::constructor]`  
    `pub async fn start(`  
        `config: HuberInitConfig,`  
        `vault_passphrase_32b: Vec<u8>, // Immediately wrapped in Zeroizing<[u8; 32]>`  
        `listener: Arc<dyn HuberEventListener>,`  
    `) -> Result<Arc<Self>, HuberFfiError> { /* ... */ }`

    `pub async fn reconcile_with_witness(&self) -> Result<String, HuberFfiError> { /* ... */ }`  
    `pub async fn driver_set_online(&self, online: bool, attestation_token: String) -> Result<(), HuberFfiError> { /* ... */ }`  
    `pub async fn driver_update_gps(`  
        `&self,`  
        `lat: f64,`  
        `lng: f64,`  
        `accuracy_m: f32,`  
        `speed_mps: f32,`  
        `bearing_deg: f32,`  
        `is_mock: bool,`  
    `) -> Result<(), HuberFfiError> { /* ... */ }`  
    `pub async fn driver_accept_offer(&self, request_id: String, driver_epoch: u64) -> Result<(), HuberFfiError> { /* ... */ }`  
    `pub async fn driver_verify_pickup_pin(&self, request_id: String, pin_4d: String) -> Result<bool, HuberFfiError> { /* ... */ }`  
    `pub async fn handle_push_wake(&self, payload_json: String) -> Result<(), HuberFfiError> { /* ... */ }`  
    `pub async fn prepare_for_background_suspend(&self) -> Result<(), HuberFfiError> { /* ... */ }`  
    `pub async fn export_encrypted_backup(&self, user_passphrase: String) -> Result<Vec<u8>, HuberFfiError> { /* ... */ }`  
`}`

## **5\. Recommended Android Architecture**

### **5.1 Single-Process In-App Architecture vs. External android-service-runtime**

Holochain's holochain/android-service-runtime demonstrates running a system-wide conductor inside a separate Android service app reached over Android IPC. While sensible for custom OS platforms like Volla OS, **Huber should not require a separate conductor companion app** \[Proposed Architecture\]. Forcing riders and drivers to install and keep alive two separate apps harms onboarding conversion and recreates the exact cross-app version-skew breakage seen in Volla Messages' Lite mode when volla-messages upgraded to 0.7 while volla-cloud-services stayed on 0.6.1.  
Huber instead ships two self-contained native Kotlin applications (**Huber Driver** and **Huber Passenger**, targeting Android 15–16 / API 35–36, minSdk 28), each embedding libhuber\_ffi.so directly in-process. In **Huber Driver**, tapping **"Go Online"** from the foreground starts a dedicated DriverShiftForegroundService declared with android:foregroundServiceType="location", promotes it via startForeground(NOTIF\_ID, notification, FOREGROUND\_SERVICE\_TYPE\_LOCATION) synchronously within 5 seconds (preventing the uncatchable ForegroundServiceDidNotStartInTimeException), hosts the single HuberEngine instance (in-process Lair \+ Cranelift Holochain 0.7.2 zero-arc cell \+ SQLCipher vault), runs FusedLocationProviderClient (15 s idle / 1 Hz active nav), maintains the persistent binary TLS WebSocket to huber-geo-edge, and streams 3-second AEAD SendDirectSignal updates during active rides. Toggling **Offline** flushes the transactional outbox, closes the Geo-Edge WebSocket, checkpoints SQLCipher WAL, stops location updates, and shuts down the Foreground Service cleanly.  
In **Huber Passenger**, no persistent background Foreground Service runs while idle. The embedded zero-arc conductor boots asynchronously on launch while cached MapLibre Native (org.maplibre.gl:android-sdk:13.7.1/13.8.0, Vulkan default) renders immediately. High-priority FCM alerts wake the passenger during SEARCHING \-\> MATCHED\_EN\_ROUTE for CommitCertificate and DriverArrived. Only when a passenger opts into active background RideCheck during IN\_TRIP does the Passenger App temporarily promote a location Foreground Service tied strictly to that ride and tear it down immediately at TripCompleted.

### **5.2 Android 14–16 Foreground Service, Google Play 2026 Policy, and OEM Task-Killer Survival**

Production Android reliability turns on four verified 2025–2026 platform and Play Store enforcement boundaries \[Documented Capability\]. First, under **Google Play's April/August 2026 Foreground Service policy**, **geofencing** was removed as an approved TYPE\_LOCATION Foreground Service use case effective **August 26, 2026**. However, Google Play explicitly retains **"Background location updates: Navigation (e.g., continuing driving navigation in maps, ride tracking for ride share)"** and **"User-initiated location sharing"** as approved TYPE\_LOCATION use cases. Huber's Play Console App Content declaration must justify DriverShiftForegroundService strictly under ride-share navigation and active shift tracking, supply a screen-recorded video showing the user-initiated "Go Online" toggle and persistent notification, and run pickup/dropoff proximity checks inside active navigation or via the Play Services Geofence API rather than claiming geofencing as the FGS justification.  
Second, Android 14–16 enforce strict **while-in-use location FGS restrictions**: an app cannot launch a location Foreground Service from the background unless it holds ACCESS\_BACKGROUND\_LOCATION, which triggers stringent Play Store rejection scrutiny. Launching DriverShiftForegroundService exclusively from the foreground "Go Online" button requires only ACCESS\_FINE\_LOCATION plus normal permission FOREGROUND\_SERVICE\_LOCATION, avoiding ACCESS\_BACKGROUND\_LOCATION entirely. That same while-in-use restriction prevents a background BOOT\_COMPLETED receiver from starting a location FGS after a device restart (alongside Android 15's explicit BOOT\_COMPLETED FGS bans on dataSync, camera, mediaPlayback, phoneCall, mediaProjection, and microphone). After reboot, Huber's BootReceiver checks a lightweight shift flag and displays a high-priority local notification (*"Shift paused after restart — tap to resume online or reconcile active trip"*), returning the driver cleanly to the foreground to restart the service.  
Third, Android 14 reclassified USE\_FULL\_SCREEN\_INTENT as a special app-access permission automatically granted **only** to calling and alarm apps starting **January 22, 2025**. Huber must not claim default eligibility; instead, incoming offers use NotificationManager.IMPORTANCE\_HIGH heads-up alerts with a distinct chime and vibration, with an optional Settings deep link letting drivers manually grant full-screen overlays while degrading gracefully if denied.  
Fourth, programmatic REQUEST\_IGNORE\_BATTERY\_OPTIMIZATIONS prompts risk Play Store rejection for non-exempt app categories, and neither Samsung, Xiaomi, OnePlus, nor Huawei provide developer APIs to prevent proprietary background kills. Huber's Driver App therefore embeds a **Shift Readiness Diagnostic Screen** inspecting Build.MANUFACTURER and PowerManager.isIgnoringBatteryOptimizations() to walk drivers through OEM-specific setup during onboarding and post-update checks \[Documented Capability\] / \[Proposed Architecture\]:

| Android OEM / Skin | Documented Background Killing Mechanism | Mandatory Driver Onboarding Guidance (In-App Checklist) |
| :---- | :---- | :---- |
| **Samsung (One UI)** | "Put unused apps to sleep" (3-day threshold), Sleeping / Deep Sleeping Apps lists, aggressive Adaptive Battery, and Game Booster kills. *(Note: Samsung committed from One UI 6.0 / Android 14 to honor compliant standard FGS APIs).* | 1\. Disable *Put unused apps to sleep* (Battery \> Background usage limits). 2\. Add Huber Driver to *Never sleeping apps*. 3\. Set App Battery to *Unrestricted*. |
| **Xiaomi / Redmi / Poco (MIUI / HyperOS)** | Aggressive MIUI battery saver terminates FGS and blocks auto-restart unless whitelisted. | 1\. Set *App battery saver* \-\> *No restrictions*. 2\. Enable *Autostart* under Manage Apps. 3\. Swipe down in Recent Apps and tap the **Padlock icon**. |
| **OnePlus (OxygenOS)** | Deep Optimization, Sleep Standby Optimization (cuts push network), aggressive Recent Apps swipe kill, and **random overnight reversion** of Battery Optimization toggles. | 1\. Set Battery Optimization \-\> *Don't optimize*. 2\. **Lock app in Recent Apps** (stops overnight reversion). 3\. Disable *Deep optimization* and *Sleep standby optimization*. |
| **Huawei / Honor (EMUI)** | Automatic App Launch management kills even active Foreground Services. | 1\. Settings \> Battery \> App launch \-\> Disable *Manage automatically*. 2\. Manually enable *Auto-launch*, *Secondary launch*, and *Run in background*. |

### **5.3 Android Packaging, 16 KB Page-Size Alignment, and Anti-Spoofing**

Every 64-bit native .so library (arm64-v8a, x86\_64) targeting Android 15 (API 35\) and higher must support **16 KB ELF memory page alignment** for Google Play distribution (enforced on 64-bit ABIs; developer build audits cite a February 1, 2027 enforcement cutoff for Play Store updates, with Play Console flagging unaligned binaries on upload) \[Documented Capability\]. Huber must compile using **Android NDK r28+** (which aligns to 16 KB by default) while explicitly retaining both linker flags in .cargo/config.toml (-C link-arg=-Wl,-z,max-page-size=16384 and \-C link-arg=-Wl,-z,common-page-size=16384) to cover all vendored C libraries (SQLCipher, OpenSSL, libsodium), enforced in CI with readelf \-lW target/aarch64-linux-android/release-mobile/libhuber\_ffi.so \| grep LOAD verifying 0x4000 alignment.  
For GPS anti-spoofing and binary integrity, Android clients warm up the **Google Play Integrity Standard API** (IntegrityManagerFactory.createStandard(context) \-\> prepareIntegrityToken(cloudProjectNumber), capped at \<=5x/min) at launch, request a token bound to requestHash \= SHA256(canonical\_context) before Driver Go-Online and RideRequest calls, and verify PLAY\_RECOGNIZED \+ MEETS\_DEVICE\_INTEGRITY on huber-geo-edge. All fixes where location.isMock (API 31+) is true are rejected locally.

## **6\. Recommended iOS Architecture**

### **6.1 Native SwiftUI \+ wasmer-wasmi Architecture and Jetsam Defense**

On iOS (targeting iOS 17+/18+/26+), Apple prohibits JIT compilation—forcing Holochain 0.7.2 onto its wasmer-wasmi interpreter—and enforces strict background suspension and physical memory ceilings \[Documented Capability\]. Huber's iOS client protects against cold-boot lag and Jetsam kills through four architectural defenses \[Proposed Architecture\].  
First, **single zero-arc DNA \+ native SwiftUI** eliminates both WKWebView (\~180 MB modeled physical RAM plus 1–2 GB virtual Gigacage reservation) and R02's second private Holochain DNA (\~125 MB modeled extra wasmi footprint), holding analytically modeled peak phys\_footprint near **\~330 MB** on 4 GB iPhones (iPhone 12/13) and leaving \~1,070 MB of headroom below a 1,400 MB multitasking threshold when drivers switch briefly to Camera or Maps. Second, **asynchronous two-stage launch** never blocks didFinishLaunchingWithOptions or the first SwiftUI frame on conductor startup: the cached MapLibre Native (Metal) canvas renders immediately while a background Task unwraps the Secure Enclave key, opens huber-vault SQLCipher (\<50 ms), reconciles any active ride with huber-witness (\<150 ms), and warms the embedded wasmi conductor asynchronously. Third, **runtime memory headroom monitoring** queries os\_proc\_available\_memory() (strictly advisory and never cached) upon didReceiveMemoryWarningNotification and before map-tile preloads; if headroom drops below 150 MB, the app evicts off-screen MapLibre tile caches and trims RAM buffers before Jetsam intervenes. Fourth, CI enforces zero must\_get\_agent\_activity calls (wasmer\#6397 avoidance) and strictly O(1) validation loops because wasmi lacks execution metering.

### **6.2 Background Location, ActivityKit Live Activities, and APNs Wake-Up Design**

Because iOS suspends backgrounded apps—pausing the in-process wasmi conductor—Huber never assumes an always-listening iOS P2P socket \[Documented Capability\]. During an active driver shift, Info.plist must declare UIBackgroundModes \= \["location", "remote-notification"\] (enabling allowsBackgroundLocationUpdates \= true without the location background mode causes an immediate fatal crash). While mounted on a dashboard and toggled Online, the Driver App sets UIApplication.shared.isIdleTimerDisabled \= true, disables pausesLocationUpdatesAutomatically, and runs Swift Concurrency's CLLocationUpdate.liveUpdates(.automotiveNavigation) paired with a **CLBackgroundActivitySession()** (which displays Apple's blue background-location indicator pill and sustains continuous location delivery during brief app switches), rejecting fixes where location.sourceInformation?.isSimulatedBySoftware \== true. During MATCHED\_EN\_ROUTE, DRIVER\_ARRIVED, and IN\_TRIP, an ActivityKit Live Activity pins live ETA, vehicle plate, and the passenger's 4-digit pickup PIN to the Lock Screen and Dynamic Island, updated locally while awake or via apns-push-type: liveactivity pushes strictly on trip milestones (remaining well inside Apple's \~10–12 frequent updates/hour limit).  
For incoming ride offers and arrival alerts on locked or backgrounded iPhones, Huber obeys three strict Apple APNs boundaries \[Documented Capability\] / \[Proposed Architecture\]. **PushKit VoIP is strictly prohibited** for ride offers because iOS 13+ mandates invoking CXProvider.reportNewIncomingCall(...) on every VoIP push or Apple permanently halts delivery and rejects the app under Guideline 2.5.4. **Silent background pushes** (content-available: 1\) are likewise unsuitable for 15-second offers because they require apns-priority: 5 (priority 10 is rejected) and are deferred up to 24 hours or dropped after force-quit. Huber therefore dispatches **visible Time-Sensitive alerts** (apns-push-type: alert, apns-priority: 10, "interruption-level": "time-sensitive") carrying strictly zero-PII offer metadata (offer\_id, request\_id, driver\_epoch, lease\_exp\_ms, fare, coarse pickup neighborhood); tapping the alert foregrounds the app so HuberEngine.handle\_push\_wake() verifies now \< lease\_exp\_ms and renders the instant Accept card. If Huber later adds an optional UNNotificationServiceExtension to decrypt E2E-encrypted alert previews, that extension runs under a **\~24 MB RAM ceiling** (with developer reports citing \~12–24 MB on newer iOS 27 constraints) and a 30-second timeout; **never link Holochain, wasmi, MapLibre, or SQLCipher into a Notification Service Extension**—use only lightweight native Swift CryptoKit (ChaChaPoly) against a dedicated per-device push key in an App Group Keychain (1C8F.1).

### **6.3 App Store Compliance, Privacy Manifest, Export Compliance, and App Attest**

Submitting a Rust \+ Holochain \+ SQLCipher binary to the Apple App Store requires four verified compliance controls \[Documented Capability\]:

| Compliance Requirement | Exact iOS Technical Artifact & Rules | Huber Implementation Mandate |
| :---- | :---- | :---- |
| **Privacy Manifest (PrivacyInfo.xcprivacy)** | Mandatory since May 2024 (ITMS-91053 upload rejection if missing in app or extensions). Must declare NSPrivacyTracking \= false and exact Apple Required Reason codes. | Declare: NSPrivacyAccessedAPICategoryFileTimestamp \-\> **C617.1** (container DB metadata); SystemBootTime \-\> **35F9.1** (Tokio/QUIC timers); DiskSpace \-\> **E174.1** (paired with visible low-storage warning); UserDefaults \-\> **CA92.1** (plus 1C8F.1 only if App Group extension added). |
| **Encryption Export Compliance (ITSAppUsesNonExemptEncryption)** | Bundling third-party cryptography (libsodium/Lair, rustls TLS 1.3 in Iroh/reqwest, SQLCipher AES-256 via vendored OpenSSL) places the IPA outside Apple's OS-only (URLSession/CryptoKit) exemption under 15 CFR Part 740.17. | Set **ITSAppUsesNonExemptEncryption \= YES** in Info.plist (avoids TestFlight "Missing Compliance" holds); confirm U.S. BIS self-classification/open-source notification obligations under 15 CFR Part 740.17 with export counsel and submit the French ANSSI declaration before French App Store distribution. |
| **App Review Guidelines (2.5.2, 2.5.5, 4.3(a), 4.5.4, 5.1.1)** | Self-contained code bundles (no downloading executable code), full IPv6-only (DNS64/NAT64) operation, no per-city duplicate apps, optional push permissions, and in-app account deletion. | Bundle huber\_city.happ statically inside the signed IPA (no dynamic OTA WASM downloads); test all edge/Iroh endpoints on IPv6-only NAT64; publish one Passenger App and one Driver App using city DNA cloning; allow foreground usage without push permission; implement in-app **"Delete My Account & Local Data"** wiping SQLCipher/Keychain and triggering Tier-5 GDPR erasure \+ Bitstring VC revocation. |
| **Device & App Integrity (DCAppAttestService)** | Hardware Secure Enclave attestation (iOS 14.0+) via isSupported \-\> generateKey() \-\> attestKey(\_:clientDataHash:) \-\> generateAssertion(\_:clientDataHash:). | Persist keyID in Keychain (note: survives app updates, invalidates on reinstall/iCloud restore); attach per-request assertions to Driver Go-Online and RideRequest; enforce strictly monotonic assertion counters on huber-geo-edge (and inspect iOS 27 authenticator-data extensions where present). |

### **6.4 Conditional iOS Fallback: Custom Non-Custodial Remote Conductor Proxy**

If Gate-0 physical benchmarks (MBENCH-01) record iOS wasmi cold boot \>10 s or 4 GB iPhone Jetsam kills \>30%, or if IP counsel blocks static CAL-1.0 holochain linking in an App Store IPA, Huber activates its **Conditional iOS Fallback** via \--no-default-features \--features remote-non-custodial without changing SwiftUI, huber-core, huber-vault, or huber-witness \[Proposed Architecture\].  
Primary repository verification rules out reusing **Holo-Host/h2hc-linker** for this role: h2hc-linker is explicitly marked Alpha (1 GitHub star, not production-ready), its client (@holo-host/web-conductor-client) throws errors on createCloneCell, enableCloneCell, and disableCloneCell, and its default H2HC\_LINKER\_LOCAL\_AUTHORITY\_FALLBACK=true setting returns unvalidated Judged::none publish-buffer ops as Valid on the wire. Instead, Huber's custom remote-non-custodial backend keeps **100% of the Lair Ed25519/X25519 seed, huber-vault SQLCipher database, offline 4-digit PIN checks, Witness CAS client, and 24-hour encrypted mailbox** locally on the iPhone (dropping modeled peak RAM to \~195 MB). For infrequent huber\_city\_dna calls (governance/VC queries or EquivocationFraudProof submission), a lightweight clean-room MIT/Apache WebSocket client (rmp-serde \+ sha2 \+ lair\_keystore \+ tokio-tungstenite, linking zero CAL-1.0 crates) hashes MessagePack ZomeCallParams with SHA-512 and signs locally with the user's Lair key (ZomeCallParamsSigned format), sending the signed request over TLS 1.3 to a cooperative-hosted huber-remote-conductor-proxy (holochain 0.7.2 \+ holochain\_client). All returned DHT records are cryptographically verified locally via verify\_signature\_raw before huber-core trusts them—preserving non-custodial key sovereignty while satisfying CAL-1.0 §4.2 on the open-source Linux edge host.

## **7\. Key and Identity Custody Model**

Huber cleanly separates **sovereign cryptographic identity** (on-device Lair Ed25519/X25519 keys) from **regulatory vetting** (IETF RFC 9901 application/dc+sd-jwt credentials plus W3C Bitstring Status List v1.0 anchored by licensed local cooperatives) and **unlinkable post-trip reputation** (ephemeral one-time Ed25519 rating keys zeroized immediately after signing) \[Proposed Architecture\].

### **7.1 Hardware-Backed Key Hierarchy and Biometric Sealing**

Gating vault access behind a boolean if biometricSucceeded flag is trivially bypassed via runtime hooking on rooted or jailbroken devices. Huber cryptographically binds OS biometric verification to hardware decryption of a 32-byte **Master Vault Wrapping Key (MVWK)** that unlocks both Lair Keystore and huber-vault SQLCipher \[Documented Capability\] / \[Proposed Architecture\]:

| Key Material | Cryptographic Primitive & Storage | Protection Policy & Lifecycle |
| :---- | :---- | :---- |
| **Hardware Device Seal Key (HDSK)** | **Android:** 256-bit AES-GCM key in StrongBox (setIsStrongBoxBacked(true), TEE fallback on StrongBoxUnavailableException), setUserAuthenticationParameters(0, AUTH\_BIOMETRIC\_STRONG), setUnlockedDeviceRequired(true), setInvalidatedByBiometricEnrollment(true). **iOS:** P-256 EC key in Secure Enclave (kSecAttrTokenIDSecureEnclave, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, \[.privateKeyUsage, .biometryCurrentSet\]). | Never leaves secure hardware. Unwraps MVWK solely via BiometricPrompt.CryptoObject(cipher) (Android) or .eciesEncryptionCofactorVariableIVX963SHA256AESGCM (iOS). |
| **Master Vault Wrapping Key (MVWK, 32 B)** | Random 256-bit secret created at onboarding; persisted **only** as two wrapped blobs: (1) sealed by HDSK (biometric path), and (2) sealed by a user Recovery Passphrase via argon2id32 \+ XChaCha20-Poly1305 (fallback if KeyPermanentlyInvalidatedException fires after adding a new biometric). | Held in RAM strictly inside CryptoKit.SymmetricKey (Swift) \-\> zeroize::Zeroizing\<\[u8; 32\]\> (Rust). Derives domain-separated HKDF-SHA256 subkeys: k\_lair (Lair unlock passphrase) and k\_sqlcipher (SQLCipher PRAGMA key). |
| **Root Agent Seed & AgentPubKey** | In-process Lair Keystore (lair\_keystore\_api 0.7.1) Ed25519 signing \+ X25519 encryption seed inside Lair's encrypted SQLite store. | Signs RideRequest, DriverLock, RideAgreement, TripEvent, and source-chain actions. Exportable as standard MSGPACK hc\_seed\_bundle (id\_ver: 'hcsb0', argon2id32 MODERATE, secretstream\_xchacha20poly1305 24 B header / 49 B ciphertext). |
| **Per-Trip Session Key (trip\_session\_key, 32 B)** | Ephemeral X25519 ECDH secret derived per confirmed ride bound to CommitCertificate / request\_id (HKDF(shared\_secret, request\_id)). | Lives **exclusively in RAM** (Zeroizing\<\[u8; 32\]\>). Seals 3 s SendDirectSignal GPS frames, call\_remote RPCs, and 24 h mailbox payloads. **Zeroized immediately on TripTerminated** (zero DHT CapGrant churn). |
| **One-Time Rating Keypair (passenger\_rating\_pubkey/privkey)** | Fresh local Ed25519 keypair created per ride inside huber-vault (passenger only). | Public key anchored inside RideAgreement and CompletedTripProof; private key signs DriverRating once and is **immediately zeroized and NULLed in SQLCipher**, preserving 0.00% cross-trip passenger linkage on huber\_city\_dna. |

### **7.2 OS File Protection, Single-Device Fork Prevention, and Compromise Recovery**

Proper OS storage policy prevents both silent backup leaks and background SQLite crashes \[Documented Capability\] / \[Proposed Architecture\]. On Android, set android:allowBackup="false" and explicitly exclude Lair, SQLCipher, and Keystore files in data\_extraction\_rules.xml so ADB or cloud backups cannot copy vault blobs off-device. On iOS, configure SQLCipher and Holochain WAL directories with **NSFileProtectionCompleteUntilFirstUserAuthentication** rather than NSFileProtectionComplete; under Complete, iOS revokes open WAL file descriptors shortly after screen lock, crashing background CoreLocation trip writes. All rows remain encrypted at rest under SQLCipher AES-256-CBC.  
Because running the same Lair seed concurrently on two active handsets creates divergent action\_seq writes and triggers permanent Holochain Immune System warrants, MVP enforces **one active device session per AgentPubKey** via a signed device\_instance\_id lease on huber-witness (blocking dual-device activation until clean handoff). Phase 9 multi-device support (e.g., vehicle tablet plus personal phone) will adopt either distinct per-device keys linked via Flowsta's pairwise IsSamePersonEntry attestation or **holochain\_chc** (ChainHeadCoordinator::add\_records\_request \+ get\_record\_data\_request \+ GraftRecords, noting CHC strictly overrides local state on ChcError::InvalidChain).  
If a locked handset is **lost** (key uncompromised), the user installs Huber on a replacement device, imports their client-side encrypted hc\_seed\_bundle and huber-vault cloud backup using their Recovery Passphrase, restores public city-DHT reputation via restore\_from\_dht (verifying bootstrap URLs against \#5960), and registers the new device\_instance\_id on Witness. If an unlocked handset is **stolen or compromised**, out-of-band authentication with the local cooperative's Tier 5 KYC desk flips the old **W3C Bitstring Status List v1.0** revocation bit (0 \-\> 1, barring the old key network-wide in \<30 s), terminates the Witness lease, and issues a fresh application/dc+sd-jwt credential to a newly generated AgentPubKey.

## **8\. Communication, Networking, and Notification Architecture**

Mobile ride-hailing collapses when real-time signaling, OS push wake-ups, and eventual DHT convergence share a single transport. Huber implements a **Four-Channel Communication Architecture** matched to latency, privacy, and cellular NAT physics \[Proposed Architecture\]:

| Channel | Underlying Transport & Protocol | Payload Scope & Encryption | Cadence / Latency Target | Failure Mode & Automatic Failover |
| :---- | :---- | :---- | :---- | :---- |
| **1\. Discovery & Control Plane** | Persistent binary TLS 1.3 WebSocket (idle drivers) \+ HTTPS/TLS REST (huber-geo-edge & 3-node openraft huber-witness). | Coarse H3 Res-7/8 presence beacons (30 s TTL, 0 disk logs), RideRequest, LeaseGrant, DriverLock, CommitCertificate, TripTerminated. Canonical domain-separated CBOR \+ Ed25519 sigs. | Presence: 15 s (\~350 B wire; 960 msgs \= 0.32 MiB / 0.34 MB decimal per 4 h \[Analytical Estimate\]). Witness CAS: \<80 ms p95; failover \<3 s. | Exponential-backoff reconnect across 3 Witness AZ endpoints \+ ensure\_linearizable() poll (GET /v1/witness/agent-state). |
| **2\. Wake-Up Notification Plane** | **iOS:** APNs visible alerts (apns-priority: 10, time-sensitive) \+ ActivityKit (liveactivity). **Android:** FCM priority: "high" (Play flavor) or optional **UnifiedPush (ntfy v2.38.4)** \+ FGS WebSocket (F-Droid/de-Googled flavor). | Strictly zero PII: offer\_id, request\_id, driver\_epoch, lease\_exp\_ms, fare, coarse pickup neighborhood (or ID-only trigger for DriverArrived). | \<3 s locked-screen wake-up (MBENCH-04); stale pushes dropped immediately if now \>= lease\_exp\_ms. | Foreground apps and live Android FGS WebSockets receive offers directly in \<200 ms on Channel 1 (push acts as redundant wake-up deduplicated by offer\_id). |
| **3\. Active Bilateral P2P Plane** | Holochain 0.7.2 **Iroh QUIC** (SendDirectSignal for 3 s GPS/chat; call\_remote receive\_sealed\_envelope for RideAgreement & TripEvent sync). | Iroh TLS 1.3 **plus** app-layer XSalsa20-Poly1305 sealed with ephemeral trip\_session\_key (protects payloads across Iroh relays and mailbox). | 3 s GPS (\~400 B wire \-\> 7.81 KiB/min, 1.83 MiB per 4 h active \[Analytical Estimate\]); \<600 ms p95 RTT. | Iroh hole-punching succeeds roughly 90% of the time, auto-falling back to stateless kitsune2-bootstrap-srv-iroh-relay. If Kitsune2's \~2-min unresponsive TTL (\#4999/\#5773) or CGNAT drop stalls delivery \>4 s, **auto-failover to Channel 3b (24 h Encrypted Mailbox on huber-geo-edge)**. |
| **4\. Shared Accountability & Blinded Reputation Plane** | Zero-arc Holochain 0.7.2 \-\> 3–5 full-arc **Holo EdgeNodes** (patched \#6062) \+ unlinkable fresh-TLS HTTPS POST to **Blinded Rating Relay**. | Zero PII, zero persistent passenger keys: MarketplacePolicy, CredentialAttestation, DriverPublicCard, shuffled 12–48 h batched CompletedTripProof \+ DriverRating, on-demand EquivocationFraudProof (3–9 DHT ops/ride). | Eventual (\<2 s EdgeNode reads; 12–48 h delayed rating publish). | On \#6012 get\_links(GetStrategy::Network) unreachable-peer timeout, serve SQLCipher cache and retry across surviving EdgeNodes (fallback: EdgeNode HTTP signed-record read mirror verified locally via verify\_signature\_raw). |

Primary Iroh documentation confirms that although relays cannot decrypt TLS 1.3 payloads, **relays observe connected EndpointId pairs, IP addresses, and byte counts during the \~10% of sessions requiring relay fallback**. Huber therefore deploys cooperative-operated kitsune2-bootstrap-srv-iroh-relay instances configured with **zero disk logging of relay pairing metadata**, and strictly routes one-time-key-signed DriverRating submissions over a fresh, unlinkable TLS connection to the Blinded Rating Relay (never over the passenger's persistent Holochain peer channel), preventing cross-trip IP or key correlation \[Proposed Architecture\].

## **9\. Application Lifecycle State Machines**

R03 formally verified the MVCA booking state machines across 349,056 exhaustive states (HuberFencedBookingV2.tla, zero safety violations within bounded domains \[Experimentally Demonstrated\]). Preserving those invariants on physical handsets requires coupling the protocol state machines to two mobile runtime machines: the **OS/Conductor Lifecycle Machine** and the **Transport Failover Machine** \[Proposed Architecture\].

### **9.1 Mobile Conductor and OS Process Lifecycle State Machine**

| Current Runtime State | OS / User Trigger | Guard & Platform Behavior | Next Runtime State | Mandatory Rust / Native Side Effects |
| :---- | :---- | :---- | :---- | :---- |
| **COLD\_STOPPED** | App launch / Push tap | Render cached MapLibre canvas immediately (never block main thread). | **UNLOCKING\_VAULT** | Prompt BiometricPrompt.CryptoObject (Android) or Secure Enclave ECIES unwrap (iOS) \-\> derive k\_sqlcipher \+ k\_lair (Zeroizing). |
| **UNLOCKING\_VAULT** | MVWK unwrapped | SQLCipher opens cleanly (PRAGMA key); KeyPermanentlyInvalidatedException falls back to Recovery Passphrase. | **VAULT\_READY\_BOOTING\_HC** | Poll huber-witness (ensure\_linearizable()) immediately to restore active trip UI (\<200 ms) while booting Lair \-\> hc-auth \-\> zero-arc holochain 0.7.2 asynchronously. |
| **VAULT\_READY\_BOOTING\_HC** | holochain-conductor-runtime ready | Verify huber\_city\_dna installed/cloned; verify lazy init() called once so SendDirectSignal capability is live. | **ACTIVE\_FOREGROUND** | Emit HuberEvent::ConductorReady; flush outbox\_queue; attach subscribe\_to\_app\_signals. |
| **ACTIVE\_FOREGROUND** | Driver taps **Go Online** (Android) | ACCESS\_FINE\_LOCATION \+ FOREGROUND\_SERVICE\_LOCATION granted; Play Integrity ready. | **ANDROID\_SHIFT\_FGS** | Launch DriverShiftForegroundService, call startForeground(..., FOREGROUND\_SERVICE\_TYPE\_LOCATION) within 5 s, open Geo-Edge binary WS, emit 15 s H3 beacons. |
| **ACTIVE\_FOREGROUND** | Driver taps **Go Online** (iOS) | authorizedWhenInUse/Always granted; UIBackgroundModes: location present; App Attest ready. | **IOS\_SHIFT\_ACTIVE** | Set isIdleTimerDisabled \= true; start CLLocationUpdate.liveUpdates(.automotiveNavigation) \+ CLBackgroundActivitySession(); open Geo-Edge binary WS. |
| **ACTIVE\_FOREGROUND** / **IOS\_SHIFT\_ACTIVE** | Backgrounding (iOS idle passenger or offline driver) | iOS grants brief expiration window before process suspension. | **OS\_SUSPENDED** | Invoke prepare\_for\_background\_suspend(): run PRAGMA wal\_checkpoint(PASSIVE), halt idle polls, rely on visible APNs alerts for wake-up. |
| **ANDROID\_SHIFT\_FGS** / **IOS\_SHIFT\_ACTIVE** | Memory pressure (didReceiveMemoryWarning / onTrimMemory) | iOS os\_proc\_available\_memory() \< 150 MB or Android TRIM\_MEMORY\_RUNNING\_CRITICAL. | Same state (degraded cache) | Evict MapLibre off-screen tile cache, cap telemetry ring buffer to 5 fixes, log diagnostic metric to prevent Jetsam / LMK kill. |
| **Any Active State** | OS Jetsam / Android LMK / OEM Kill / Reboot | Process killed abruptly (maps to CRASHED in HuberFencedBookingV2.tla). | **COLD\_STOPPED** \-\> **CRASH\_RECOVERING** | On next launch or push tap, load witness\_epoch\_hwm \+ agreements from SQLCipher, poll GET /v1/witness/agent-state (ensure\_linearizable()), and converge last\_ep \= max(local, witness) before allowing new offers. |

### **9.2 Active-Trip Transport Failover State Machine**

| Transport State | Trigger / Probe | Guard | Next State | Action |
| :---- | :---- | :---- | :---- | :---- |
| **DIRECT\_IROH\_QUIC** | CommitCertificate verified & trip\_session\_key derived | Peer reachable via direct hole-punch (\~90%) or stateless Iroh relay (\~10%). | **DIRECT\_IROH\_QUIC** | Stream 3 s AEAD SendDirectSignal GPS (monotonic seq\_num) and call\_remote TripEvent envelopes. |
| **DIRECT\_IROH\_QUIC** | Delivery stall \>4 s, QUIC error, or Wi-Fi \<-\> 5G drop | Active trip (CONFIRMED / DRIVER\_ARRIVED / IN\_TRIP); bypasses Kitsune2 \~2-min unresponsive TTL. | **ENCRYPTED\_MAILBOX\_FALLBACK** | Switch outbound GPS and TripEvent AEAD ciphertexts immediately to POST /v1/mailbox/{trip\_id} on huber-geo-edge (24 h TTL, opaque ciphertext); probe Iroh recovery every 15 s. |
| **ENCRYPTED\_MAILBOX\_FALLBACK** | Both Iroh and HTTPS fail (garage / tunnel) | Zero cellular/Wi-Fi connectivity. | **OFFLINE\_LOCAL\_FIRST** | Continue 100% local SQLCipher TripEvent commits (including offline 4-digit PIN check) and enqueue envelopes in ACID outbox\_queue; display non-blocking offline status banner. |
| **OFFLINE\_LOCAL\_FIRST** | OS Connectivity callback (NetworkCallback / NWPathMonitor) reports online | Network restored. | **ENCRYPTED\_MAILBOX\_FALLBACK** \-\> **DIRECT\_IROH\_QUIC** | Immediately flush outbox\_queue to Mailbox and Witness (\<5 s recovery); promote back to **DIRECT\_IROH\_QUIC** after two consecutive healthy Iroh probes. |

### **9.3 Coupled MVCA Ride-Lifecycle Execution Rules**

Both mobile apps commit every protocol transition atomically into huber-vault SQLCipher before sending outbound network frames, enforcing R03's invariants even across forced mid-handshake process kills \[Experimentally Demonstrated\] / \[Proposed Architecture\]. On the **Driver Handset** (OFFLINE \-\> UNLOCKED \-\> LOCKED(r, ep) \-\> CONFIRMED \-\> DRIVER\_ARRIVED \-\> IN\_TRIP \-\> COMPLETED \-\> UNLOCKED), tapping Accept on LeaseGrant(d, r, ep) first commits a single SQLCipher ACID transaction verifying driver\_lock\_state \== UNLOCKED AND ep \> last\_ep, advancing last\_ep \= ep and setting LOCKED(r, ep) *before* signing DriverLock (PR-4). Confirmation proceeds strictly after verifying CommitCertificate(d, r, ep) against the city-DNA-anchored witness\_pubkey; receiving LeaseRejectedProof, LeaseExpiredProof, or TripTerminated unlocks immediately, and TripCompleted (or 15-minute UnconfirmedCompletion) notifies Witness and **zeroizes trip\_session\_key from RAM**.  
On the **Passenger Handset** (IDLE \-\> QUOTING \-\> OPEN \-\> CONFIRMED \-\> IN\_TRIP \-\> COMPLETED\_UNSETTLED \-\> RATED\_ARCHIVED \-\> IDLE), requesting a ride persists request\_id, ride\_salt\_32b, pin\_4d, and the fresh one-time (passenger\_rating\_pubkey, passenger\_rating\_privkey) in SQLCipher, transmitting exact street pickup coordinates and \`pin\_hash \= SHA256(pin\_4d \|  
\| request\_id)strictly \*\*after\*\* verifyingCommitCertificate. Upon rating submission, huber-coresignsDriverRatingwithpassenger\_rating\_privkey, \*\*immediately zeroizes and NULLs passenger\_rating\_privkey\` in SQLCipher, and queues the bundle for the unlinkable Blinded Rating Relay.

## **10\. Local Encrypted Storage, Offline Recovery, and Upgrade Migration Specification**

### **10.1 Local Encrypted SQLCipher Schema (huber-vault)**

Storing R03's Plane 3 (Permanent Private Signed Agreements and PII) inside local SQLCipher rather than a second Holochain DNA yields ACID transactional outbox guarantees, fast relational queries, authentic GDPR Article 17 deletion (DELETE \+ PRAGMA secure\_delete \= ON \+ VACUUM), and an analytically estimated \~125 MB iOS RAM savings versus Dual-DNA \[Proposed Architecture\]. On open, huber-vault sets PRAGMA cipher\_page\_size \= 4096; PRAGMA journal\_mode \= WAL; PRAGMA synchronous \= FULL; PRAGMA foreign\_keys \= ON; PRAGMA secure\_delete \= ON;.  
`-- 1. User PII Profile (Strictly local; genuinely GDPR Art. 17 erasable)`  
`CREATE TABLE agent_profile_pii (`  
    `agent_pubkey            BLOB PRIMARY KEY,`  
    `role                    TEXT NOT NULL CHECK (role IN ('PASSENGER', 'DRIVER')),`  
    `display_first_name      TEXT NOT NULL,`  
    `phone_e164              TEXT,`  
    `vehicle_plate           TEXT,`  
    `emergency_contacts_json TEXT NOT NULL DEFAULT '[]',`  
    `updated_at_ms           INTEGER NOT NULL`  
`);`

`-- 2. Durable Monotonic Witness Epoch High-Water Mark (MVCA PR-4 Replay Guard)`  
`CREATE TABLE witness_epoch_hwm (`  
    `witness_pubkey    BLOB PRIMARY KEY,`  
    `last_ep           INTEGER NOT NULL DEFAULT 0,`  
    `active_request_id TEXT,`  
    `driver_lock_state TEXT NOT NULL CHECK (driver_lock_state IN ('UNLOCKED','LOCKED','CONFIRMED')),`  
    `updated_at_ms     INTEGER NOT NULL`  
`);`

`-- 3. Bilateral Signed Ride Agreements & Ephemeral Rating Key Custody`  
`CREATE TABLE agreements (`  
    `request_id               TEXT PRIMARY KEY,`  
    `witness_pubkey           BLOB NOT NULL,`  
    `driver_epoch             INTEGER NOT NULL,`  
    `counterparty_pubkey      BLOB NOT NULL,`  
    `commit_cert_cbor         BLOB NOT NULL,`  
    `bilateral_agreement_cbor BLOB,`  
    `pin_hash_sha256          BLOB NOT NULL, -- SHA256(pin_4d || request_id)`  
    `ride_salt_32b            BLOB,          -- Passenger only; NULLed after rating/retention`  
    `rating_privkey_32b       BLOB,          -- Passenger one-time key; ZEROIZED + NULLed immediately after signing`  
    `state                    TEXT NOT NULL,`  
    `created_at_ms            INTEGER NOT NULL,`  
    `terminated_at_ms         INTEGER`  
`);`

`-- 4. Offline-Capable Append-Only Signed Trip Event Journal`  
`CREATE TABLE trip_events (`  
    `event_id       TEXT PRIMARY KEY,`  
    `request_id     TEXT NOT NULL REFERENCES agreements(request_id) ON DELETE CASCADE,`  
    `seq_num        INTEGER NOT NULL,`  
    `event_type     TEXT NOT NULL, -- DRIVER_ARRIVED | PICKUP_VERIFIED | TRIP_STARTED | DEST_REACHED | TRIP_COMPLETED | PAYMENT_RECEIPT`  
    `payload_cbor   BLOB NOT NULL,`  
    `author_sig     BLOB NOT NULL,`  
    `synced_to_peer INTEGER NOT NULL DEFAULT 0,`  
    `created_at_ms  INTEGER NOT NULL,`  
    `UNIQUE(request_id, seq_num)`  
`);`

`-- 5. ACID Transactional Outbox (At-least-once delivery across crashes & tunnels)`  
`CREATE TABLE outbox_queue (`  
    `id               INTEGER PRIMARY KEY AUTOINCREMENT,`  
    `dedup_key        TEXT NOT NULL UNIQUE,`  
    `channel          TEXT NOT NULL CHECK (channel IN ('PEER_P2P_OR_MAILBOX','WITNESS_TERMINATE','BLINDED_RATING_RELAY')),`  
    `payload_bytes    BLOB NOT NULL,`  
    `attempts         INTEGER NOT NULL DEFAULT 0,`  
    `next_retry_at_ms INTEGER NOT NULL,`  
    `expires_at_ms    INTEGER NOT NULL`  
`);`

### **10.2 Deterministic Offline Trip Execution, Backup, and Minor-Version Migration**

> 1. **Offline Underground Pickup Verification**: Once both handsets store CommitCertificate and RideAgreement (pin\_hash\_sha256), losing cellular reception inside a garage does not stall pickup. The passenger states their 4-digit PIN verbally; the driver enters it offline; huber-core verifies \`SHA256(entered\_pin \|

\| request\_id) \== pin\_hash\_sha256locally in constant time, writesTripEvent::PickupVerified, TripEvent::TripStarted, and an outbox\_queuerow in one SQLCipher transaction, and starts offline-tile Ferrostar navigation. 2\. \*\*Mid-Handshake Crash / Jetsam Reconciliation\*\*: If the Driver App dies after persistingLOCKED(r, ep)inwitness\_epoch\_hwmbefore receivingCommitCertificate, the restarted process blocks new offers until GET /v1/witness/agent-state (openraft::ensure\_linearizable()) fetches the authoritative signed certificate retained by Witness for 24 hours (CommitCertificate, LeaseExpiredProof, LeaseRejectedProof, or TripTerminated). The vault sets last\_ep \= max(local\_last\_ep, witness\_ep)and converges cleanly (zero deadlocks across 349,056 checked states\[Experimentally Demonstrated\]). 3\. \*\*Permanent Counterparty Disappearance (\>15 min Offline Drop-Off)\*\*: If one phone dies permanently mid-ride, the surviving device waits 15 minutes past destination geofence entry while retrying Channel 3/3b, then submits a signed UnconfirmedCompletion(embeddingCommitCertificate, PickupVerifiedPIN preimage, and Meili-snapped route hash) tohuber-witness, which emits TripTerminated(DISPUTABLE)to free the driver while preserving cryptographic arbitration proof. 4\. \*\*Encrypted Personal Cloud Backup\*\*: Because Holochain0.7.1+ restore\_from\_dhtrecovers \*\*publichuber\_city\_dnarecords only\*\* (skipping all private agreements and affected by open bootstrap bug\#5960)\[span\_285\](start\_span)\[span\_285\](end\_span), huber-vaultruns an automatic post-trip client-side encrypted backup combininghc\_seed\_bundle and a SQLCipher online backup snapshot sealed under the user's Recovery Passphrase (argon2id32+XChaCha20-Poly1305) to personal iCloud Drive, Google Drive AppData, or WebDAV \[Proposed Architecture\]. 5\. \*\*Breaking Minor-Version Upgrades (0.7 \-\> 0.8)\*\*: Holochain 0.6 \-\> 0.7offered zero automatic database migration, and0.8DNA Migration is 27% complete with \~71 weeks remaining. Because Huber's private user history and receipts live inhuber-vaultSQLCipher outside Holochain, private records survive0.7 \-\> 0.8untouched. Forhuber\_city\_dnatransitions and annual city-DNA epoch rotations (which also bypass\#5973's undefined clone coordinator updates), Huber implements Flowsta's verified flowsta-hc-linesdual-line export/import pattern (MIT), migrating the user's Lair seed and active credentials to the new DNA epoch without data loss\[Documented Capability\]/\[Proposed Architecture\]\`.

## **11\. Battery, Memory, Binary Size, and Performance Engineering**

No independent empirical mobile benchmark of Holochain 0.7.2 release cold boot, memory footprint, or battery consumption exists as of December 2026: Holochain's Wind Tunnel reports omit raw ride-hailing mobile tables, and runtime-tauri documents only unoptimized debug artifacts (\~34.0 s iPhone A14 cold boot under wasmi; \~1.5 GB iOS / 919 MB Android debug libraries) \[Documented Capability\]. To establish transparent pre-Gate-0 targets prior to physical measurement (MBENCH-01–MBENCH-05), we modeled a 4,000 mAh (3.85 V \= 15.4 Wh) smartphone battery across five shift regimes alongside stripped ARM64 release packaging and realistic QUIC/TLS framing \[Analytical Estimate\].  
Three targeted optimizations translate these analytical bounds into engineering sign-off criteria \[Proposed Architecture\] / \[Analytical Estimate\]. On **cold boot and bundle size**, stripping symbols under \[profile.release-mobile\] (opt-level \= "z", lto \= "thin", codegen-units \= 1\) yields an analytically estimated **\~48.8 MB** iOS ARM64 IPA and **\~31.3 MB** compressed Android AAB—well under Google Play's 200 MB base AAB and Apple's 200 MB cellular download thresholds. Because Holochain 0.7.2 persists compiled WASM inside SQLite after first install and defers source-chain loading (\#6060), subsequent cold launches avoid WASM recompilation; MBENCH-01 must record both first-install boot and warm cold-process boot separately.  
On **battery and thermal control**, zero-arc mode trims modeled idle conductor power by 89% (35 mW vs. 320 mW), keeping idle screen-off Android FGS drain at \~0.94%/hr. Because continuous 70%-brightness screen-on navigation unplugged models at \~14.74%/hr (above R01/R03's 12%/hr target), Huber Driver must default to OLED dark-mode navigation styling, drop idle GPS polling to PRIORITY\_BALANCED\_POWER\_ACCURACY after 2 minutes stationary, and prompt drivers when unplugged below 15% battery or under OS Low Power Mode.  
On **wire bandwidth**, adding realistic IP/UDP/QUIC/Iroh headers (\~180 B) to 220 B AEAD GPS payloads (\~400 B/msg at 20 msgs/min) produces **7.81 KiB/min** (1.83 MiB per 4 active hours), while 15-second persistent binary TLS WebSocket heartbeats (\~350 B/msg at 4 msgs/min) consume **0.32 MiB (0.34 MB decimal)** per 4 idle hours—confirming R02/R03's \<10 KiB/min active wire budget and outlawing per-beacon HTTPS POST polling (\~1.15 MB/4 h).

## **12\. Existing Reusable Open-Source Components and Licensing Compliance**

### **12.1 Audit of Reusable Open-Source Components**

Huber accelerates delivery by reusing verified, actively maintained open-source components while enforcing hard bans on license-incompatible or unmaintained repositories \[Documented Capability\]:

| Domain | Verified Reusable Component | License | Exact Reuse Scope in Huber | Explicit "Do Not Reuse" Traps |
| :---- | :---- | :---- | :---- | :---- |
| **Holochain Runtime & Migration** | holochain-conductor-runtime 0.2.0, WeAreFlowsta/flowsta-hc-lines, WeAreFlowsta/flowsta-identity-dna (pattern only) | MIT/Apache-2.0, MIT, Apache-2.0 | Embed holochain-conductor-runtime directly in huber-hc-adapter; adopt flowsta-hc-lines dual-line migration for 0.7 \-\> 0.8; apply Flowsta's \#6062 0006-presence-check-in-chunks.patch. | **Reject** HelloVolla/volla-messages (Volla License 1.0, broken 0.6.1 Lite build), legacy holochain-open-dev/profiles & peer-status (0.2.x manifests, writes PII to host DHT), and Holo-Host/h2hc-linker (Alpha, no clone cells, unvalidated fallback). |
| **Maps, Navigation & Spatial** | stadiamaps/ferrostar 0.61.0, maplibre/maplibre-native 13.x, protomaps/PMTiles, HydroniumLabs/h3o 0.11.1, valhalla/valhalla | BSD-3, BSD-2/ISC, BSD-3/CC0, BSD-3, MIT | Drop-in native SwiftUI/Compose turn-by-turn UI, Vulkan/Metal vector maps, serverless CDN basemaps, WASM-safe H3 indexing, and Meili HMM route auditing. | Avoid proprietary Mapbox v2+ SDK (\$0.08/trip Nav fee erodes co-op margins). |
| **Storage, Crypto & Identity** | rusqlite 0.43.0 (bundled-sqlcipher-vendored-openssl), zeroize 1.9.2, iotaledger/sd-jwt-payload 0.5.1, spruceid/ssi | MIT, MIT/Apache-2.0, Apache-2.0 | Local ACID encrypted vault, RAM secret zeroization, RFC 9901 application/dc+sd-jwt verification, and W3C Bitstring Status List v1.0 checks. | **Reject** bh-sd-jwt (AGPL-3.0) and JSON-LD RDFC-1.0 VCs (31–49x CPU overhead \+ SSRF exposure per Fujie et al., Nov 2026). |
| **Edge Coordination & P2P Fallback** | databendlabs/openraft 0.9.22, valkey-io/valkey 9.2, n0-computer/iroh-ffi v1.2.0, evenfurther/pathfinding 4.17.0 | MIT/Apache-2.0, BSD-3, MIT/Apache-2.0 | 3-node linearizable Witness CAS, RAM-only H3 presence edge, conditional direct QUIC fallback XCFramework/Android bindings, and Phase 9 IKM batch matching. | **Reject** Redis 7.4+/8 (RSALv2/SSPLv1/AGPLv3), verbatim beckn/protocol-specifications-v2 copying (CC-BY-NC-SA-4.0), and Coopyleft (Art. 3 excludes independent-contractor taxi co-ops). |
| **Mobile UX & Testing Tooling** | coopcycle/coopcycle-app (UX patterns), nammayatri/react-native-app-monitor, holochain/wind-tunnel | MIT, MIT, Apache-2.0/CAL | Reference courier shift UX & mobile diagnostic patterns; run custom Nomad/InfluxDB Wind Tunnel scale scenarios. | Do NOT import AGPL-3.0 nammayatri core frontend code into Huber's Apache-2.0 mobile repos. |

### **12.2 Open-Source Licensing and CAL-1.0 App Store Implications**

Primary crate metadata confirms that **holochain**, **hdi**, **hdk**, **holochain\_client**, **holochain\_secure\_primitive**, and **h2hc-linker** are licensed under **CAL-1.0 (Cryptographic Autonomy License 1.0)** without the optional CAL-1.0-Combined-Work-Exception (correcting R01's Apache-2.0 error) \[Documented Capability\]. Under CAL-1.0 Sections 2.1, 4.1, and 4.2.1–4.2.3, linking CAL-1.0 software obligates providing Recipients with complete Source Code, and operating any hosted service via CAL-1.0 software ("Public Performance"—such as cooperative EdgeNodes, the Blinded Rating Relay, or a hosted remote proxy) legally mandates giving Recipients a **no-charge electronic copy of their User Data (§4.2.1)** while forbidding cryptographic keys, seeds, or technical/contractual measures that restrict Recipient access (§4.2.2–4.2.3). Huber's on-device key custody, open-source client code, and built-in hc\_seed\_bundle \+ SQLCipher JSON/CBOR export satisfy Sections 4.1 and 4.2 structurally.  
One legal gate nevertheless requires formal OSS IP counsel before commercial iOS distribution (MOB-1.3): because CAL-1.0 Section 2.3 grants Recipients specific-performance rights as third-party beneficiaries and Section 7.3 prohibits imposing additional terms on Recipients, statically linking CAL-1.0 holochain inside an Apple App Store FairPlay DRM-wrapped IPA raises anti-restriction questions analogous to GPLv3 on the App Store. Huber's HolochainPort boundary supplies an immediate architectural escape hatch: if IP counsel flags static CAL-1.0 IPA linking as unacceptable, iOS compiles with \--no-default-features \--features remote-non-custodial, linking zero CAL-1.0 crates inside the IPA (pure MIT/Apache lair\_keystore \+ rmp-serde \+ tokio-tungstenite \+ rusqlite) while the cooperative's open-source Linux edge host runs the CAL-1.0 conductor with full §4.2 User Data compliance \[Proposed Architecture\]. Every pull request runs cargo-deny 0.20.2 (deny.toml) permitting Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0, and Unicode-3.0, restricting CAL-1.0 strictly to an explicit Holochain crate allow-list, and blocking RSALv2, SSPLv1, AGPL-3.0, CC-BY-NC-SA-4.0, Volla-License-1.0, and Coopyleft.

## **13\. Development Environment, Packaging, Signing, and CI/CD Infrastructure**

### **13.1 Development Environment Setup Requirements**

Pinning the complete cross-compilation and Holochain toolchain inside a root flake.nix (extending Holonix main-0.7) and rust-toolchain.toml prevents version drift across developer laptops and CI runners \[Documented Capability\] / \[Proposed Architecture\]:

> 1. **Host Workstations**: macOS Apple Silicon (arm64, 32 GB+ RAM recommended; mandatory for Xcode 16+/26+, iOS Simulator, xcrun xctrace, and Apple signing) for dual-OS mobile builds; Linux x86\_64/arm64 (32 GB RAM, 80+ GB SSD) suffices for Rust, zomes, Android, and Wind Tunnel load tests.  
> 2. **Pinned Rust Toolchain (rust-toolchain.toml)**: Pin **Rust 1.93+** (required by Holochain 0.7 client crates per flowsta-hc-lines) with targets wasm32-unknown-unknown (zomes), aarch64-linux-android \+ x86\_64-linux-android (64-bit Android & emulator), and aarch64-apple-ios \+ aarch64-apple-ios-sim (iPhone & Simulator).  
> 3. **Android Build Stack**: Android Studio, Android SDK Platform **API 35/36**, **Android NDK r28+** (native 16 KB ELF alignment), cargo-ndk 4.1.2 (cargo binstall cargo-ndk), OpenJDK 17/21, plus perl and make (needed by rusqlite's bundled-sqlcipher-vendored-openssl). Add explicit 16 KB alignment linker flags in .cargo/config.toml:

`[target.'cfg(target_os = "android")']`  
`rustflags = [`  
  `"-C", "link-arg=-Wl,-z,max-page-size=16384",`  
  `"-C", "link-arg=-Wl,-z,common-page-size=16384",`  
`]`

> 1. **iOS Build Stack**: Xcode 16+/26+ Command Line Tools, uniffi-bindgen (0.32.2), xcodebuild \-create-xcframework (or cargo-swift / cargo-make pipeline as used by iroh-ffi), and an Apple Developer Program Team ID (mandatory for APNs .p8 auth keys, App Attest, and TestFlight).  
> 2. **Holochain, Formal Methods & Edge Testbed**: hc CLI (0.7.1/0.7.2), patched holochain 0.7.2 binary (0006-presence-check-in-chunks.patch), kitsune2-bootstrap-srv-iroh-relay 0.5.2, cargo-deny 0.20.2, Docker Compose (3-node openraft Witness \+ Valkey 9.2 \+ huber-geo-edge \+ 3 patched Holo EdgeNodes), TLA+ tlc2.TLC CLI, and Wind Tunnel \+ InfluxDB/Telegraf.

### **13.2 Automated Packaging, Signing, Distribution, and Physical Test Infrastructure**

CI executes across three coordinated GitHub Actions pipelines \[Proposed Architecture\]. The **Linux Core & Zome Runner (ubuntu-24.04)** runs cargo fmt \--check, cargo clippy \--workspace \--all-targets, cargo deny check, TLC verification on HuberFencedBookingV2.tla, Rust unit and **Sweettest** concurrency/privacy/warrant integration tests (upstream @holochain/tryorama was retired in January 2026), and deterministic hc dna pack / hc app pack compilation of huber\_city.happ. The **Android Runner (ubuntu-24.04)** executes cargo ndk \-t arm64-v8a \-t x86\_64 \--platform 28 \-o android/app/src/main/jniLibs build \--profile release-mobile, enforces readelf \-lW ... \| grep LOAD verifying 0x4000 (16 KB) alignment, regenerates Kotlin UniFFI bindings, builds signed **Android App Bundles (.aab)** for **Google Play Internal Testing** (with Play App Signing), and optionally builds reproducible unsigned APKs for F-Droid or cooperative sideloading. The **iOS Runner (macos-15 Apple Silicon)** compiles aarch64-apple-ios and aarch64-apple-ios-sim staticlib archives with \--profile release-mobile, generates Swift UniFFI bindings, packages HuberCore.xcframework, lints PrivacyInfo.xcprivacy and ITSAppUsesNonExemptEncryption, signs the .ipa via Fastlane Match / App Store Connect API, and pushes to **TestFlight**.  
Automated CI must be complemented by a four-device physical test bench—a **Google Pixel 8/9 (Android 15/16)**, **Samsung Galaxy (One UI)**, **Xiaomi (HyperOS)**, and a **4 GB iPhone 12/13 plus 6–8 GB iPhone 15/16 (iOS 18/26)**—driven via ADB and xcrun devicectl / xcrun xctrace to catch hardware Jetsam, OEM background kills, and carrier CGNAT failures that emulators mask.

## **14\. Reproducible Physical-Device Benchmark Plan**

All six benchmarks below are **proposed empirical protocols not yet executed** (\[Proposed Architecture\]), aligned directly with R03's VEXP-02/VEXP-03/VEXP-04/VEXP-06 and R02's EXP-01/EXP-02/EXP-05. Completing MBENCH-01 through MBENCH-03 during Weeks 1–4 is a **hard Gate-0 Go/No-Go checkpoint** locking runtime placement strictly on physical handset measurements.

| Benchmark ID & Gate | Hypothesis & Hardware | Reproducible Procedure & Instrumentation | Measured Metrics | Hard Pass Criteria | Hard Fail / Pivot Trigger |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **MBENCH-01 (Gate 0 — Weeks 1–2)** iOS wasmi Release Cold Boot, Binary Size, Jetsam & wasmer\#6397 | **H:** Stripped ARM64 Native Swift \+ 1 zero-arc DNA (0.7.2) cuts debug 34 s boot to \<5 s, stays \<450 MB physical RAM, and runs deterministic wasmi validation without must\_get\_agent\_activity. **Devices:** Physical iPhone 12/13 (4 GB RAM, iOS 18/26), iPhone 15/16 (6–8 GB), Pixel 8 (Android 15/16). | Build 3 stripped release-mobile IPAs: **(A)** Native Swift \+ 1 DNA \+ SQLCipher; **(B)** Native Swift \+ 2 DNAs (R02 baseline); **(C)** Tauri 2 (runtime-tauri) \+ 1 DNA. Run 10 cold launches (measuring main() \-\> ConductorReady via os\_signpost \+ xcrun xctrace record \--instrument 'App Launch'), 20 multitasking loops (Huber \-\> Camera capture \-\> Apple Maps \-\> Huber) logging os\_proc\_available\_memory() and xcrun xctrace record \--instrument 'Allocations' \--instrument 'VM Tracker', and 100 calls to validate\_create\_driver\_rating (must\_get\_valid\_record \+ verify\_signature\_raw). | First-install boot (s), warm cold-process boot p50/p95 (s), stripped IPA & AAB size (MB), peak dirty phys\_footprint (MB), Jetsam survival (%), wasmi validation determinism (%). | Native 1-DNA IPA \<80 MB, warm cold-boot p95 \<5.0 s, peak phys\_footprint \<450 MB, Jetsam survival \>=90% on 4 GB iPhone, 100% deterministic wasmi validation. | Cold boot \>10 s **OR** Jetsam kills \>30% on 4 GB iPhone **OR** wasmi panic \-\> **Activate remote-non-custodial iOS WS proxy (MADR-001)**. |
| **MBENCH-02 (Gate 0 — Weeks 2–3)** Cellular CGNAT, Wi-Fi \<-\> 5G Handoff & Mailbox Failover | **H:** Matched Android \+ iOS handsets sustain \>=98% 3 s AEAD SendDirectSignal delivery online and recover \<5 s after 30–90 s blackouts via the 24 h encrypted mailbox. **Devices:** 1 Android \+ 1 iOS on two distinct carrier SIMs (CGNAT) \+ EU VPS (kitsune2-bootstrap-srv-iroh-relay \+ huber-geo-edge). | **TC1:** 60 min continuous 3 s 220 B AEAD SendDirectSignal stream \+ call\_remote probes (tcpdump/Wireshark capture). **TC2:** 20 Wi-Fi \<-\> 5G switches mid-stream. **TC3:** 10x 30 s and 10x 90 s Faraday-pouch blackouts comparing pure Kitsune2 vs. Huber 4 s automatic mailbox failover. | Delivery %, RTT p50/p95 (ms), actual wire rate (KiB/min), direct vs. relay ratio (%), post-blackout recovery latency (s). | Online delivery \>=98%, RTT p95 \<600 ms, wire rate \<10 KiB/min, post-blackout recovery \<5.0 s via mailbox. | Pure SendDirectSignal stalls \>15 s without failover **OR** relay drop \>5% \-\> promote direct iroh-ffi v1.2.0 or E2E WS tunnel for live GPS. |
| **MBENCH-03 (Gate 1 — Weeks 3–4)** \#6062 Patch Convergence & Zero-Arc \#6012 Resilience | **H:** Chunk-patched 0.7.2 EdgeNodes eliminate \#6062 past 25,000 ops and zero-arc handsets sustain \>=99.5% read success with 1 of 5 EdgeNodes dead. **Harness:** 5 Docker/Nomad full-arc EdgeNodes \+ 20 zero-arc Wind Tunnel conductors \+ 2 physical phones. | **TC1:** Inject 25,000 ops (past 10,922 limit) on unpatched vs. Flowsta-patched 0.7.2; join fresh EdgeNode \+ zero-arc handset. **TC2:** Hard-kill 1 of 5 EdgeNodes uncleanly and run 500 get\_links(GetStrategy::Network) calls from zero-arc phones (probing \#6012). **TC3:** Execute UpdateCoordinators against a cloned city cell (\#5973). | \#6062 SQLite error count, sync convergence (s), mobile SQLite DB size (MB), zero-arc query success (%), clone upgrade outcome. | 0 \#6062 errors on patched build, mobile DB \<50 MB, zero-arc query success \>=99.5% (\<2 s) with 1 dead EdgeNode. | Zero-arc fails \#6012 despite multi-EdgeNode retry \-\> enable EdgeNode HTTP signed-record read mirror verified locally via verify\_signature\_raw. |
| **MBENCH-04 (Gate 1 — Weeks 4–5)** OEM Android FGS Survival & Locked iPhone APNs Wake-Up Endurance | **H:** High-priority visible APNs/FCM wake locked handsets \<3 s (\>=98%), while un-whitelisted Samsung/Xiaomi/OnePlus phones kill FGS absent onboarding guidance. **Devices:** Pixel 8/9, Samsung Galaxy (One UI), Xiaomi (HyperOS), OnePlus (OxygenOS), iPhone 12/13 & 15/16. | Execute two 8-hour shift simulations (pre- and post-OEM Readiness Checklist): 15 s idle H3 binary WS heartbeats \+ 32 visible time-sensitive 15 s offers (every 15 min) sent to locked screens, correlating server send and handset wake timestamps. | Push-to-screen wake latency p50/p95 (s), offer delivery success (%), silent FGS kill count (pre vs. post onboarding). | \>=98% visible wake-ups \<3.0 s on iOS & whitelisted Android; 0 silent FGS kills post-onboarding across 8 h. | Wake-up \<90% **OR** Samsung/Xiaomi kills FGS despite checklist \-\> tighten keep-awake guidance and add redundant fallback alert path. |
| **MBENCH-05 (Gate 1 — Weeks 5–6)** Physical 4-Hour Idle & Active Battery / Thermal Profile | **H:** Zero-arc idle Android FGS drains \<3%/hr screen-off; active screen-on navigation stays \<12%/hr with adaptive dark styling. **Devices:** Same Android & iOS phones, unplugged from 100%. | Measure 4 h idle screen-off (Android FGS) and 4 h active simulated driving (1 Hz GPS \+ 3 s SendDirectSignal \+ MapLibre \+ Ferrostar) via **Android Battery Historian** (dumpsys batterystats) and **iOS Power Profiler** (Settings \> Developer \> Power Profiler \-\> .atrc in Instruments \+ Thermal State). | Hourly drain (%/hr), mAh per subsystem (CPU/Radio/GPS/Display), peak iOS ProcessInfo.thermalState. | Idle screen-off \<3%/hr (well under 8% NFR); active navigation \<12%/hr dimmed (\<15%/hr 70% bright); zero critical thermal throttling. | Active unplugged drain \>18%/hr **OR** critical thermal throttle \-\> throttle idle beacons to 20 s, cap MapLibre nav FPS at 30 fps, enforce charger alert. |
| **MBENCH-06 (Gate 2 — Week 6\)** End-to-End Two-Handset Field Lifecycle & Underground Garage Trial | **H:** 1 Android Driver \+ 1 iOS Passenger execute 20 physical rides including offline garage PIN pickup and mid-lock force-kill with 0 state divergences. **Hardware:** 2 physical phones \+ full MVCA regional Docker stack (3-node openraft Witness, Valkey 9.2 Geo-Edge, 3 patched EdgeNodes, Valhalla). | Execute 20 scripted physical rides spanning 6 scenarios: happy path, driver decline \+ reassign, pre-match cancel race, forced swipe-kill during LOCKED, zero-signal garage 4-digit PIN start \+ emerge sync, and post-trip blinded rating audit. | Match-to-confirm p95 (s), offline PIN sync success (%), Witness/Vault state divergence count, public city DHT passenger key leak count. | 20/20 trials complete, 0 state divergences, post-tap confirm p95 \<2.0 s, 100% offline PIN recovery, 0 persistent passenger keys on city DHT. | Any unresolved state divergence or persistent passenger DHT header leak \-\> hard stop prior to Pilot build-out. |

## **15\. Minimal Mobile Holochain Proof-of-Concept Specification**

Before integrating full ride-hailing screens, Valhalla routing, Ferrostar navigation, or payment rails, the engineering team should build and verify **huber-mobile-poc v0.1**—a minimal, two-device Android \+ iOS application exercising every load-bearing mobile Holochain and MVCA primitive end-to-end in 3–4 weeks \[Proposed Architecture\].

### **15.1 Exact PoC Scope and Exclusion Boundary**

huber-mobile-poc v0.1 includes four concrete slices: (1) a Nix/Holonix main-0.7 workspace building a minimal two-zome huber\_city\_dna (proofs\_reputation \+ p2p\_comms, pinned to hdi \= "=0.8.1", hdk \= "=0.7.1") bundled inside both APK and IPA; (2) huber-vault SQLCipher (witness\_epoch\_hwm, agreements, trip\_events, outbox\_queue) sealed by Android StrongBox BiometricPrompt.CryptoObject and iOS Secure Enclave ECIES; (3) huber-hc-adapter booting in-process Lair plus zero-arc holochain 0.7.2 via holochain-conductor-runtime 0.2.0 (Cranelift on Android, wasmi on iOS) behind HolochainPort and huber-ffi (uniffi 0.32.2); and (4) a minimal three-screen diagnostic UI in Jetpack Compose (hosted inside DriverShiftForegroundService) and SwiftUI (running CLLocationUpdate.liveUpdates(), CLBackgroundActivitySession, and a live os\_proc\_available\_memory() HUD).  
Screen 1 (*Boot & Custody*) handles biometric unlock, displays a cold-boot stopwatch (ms), active AgentPubKey, and live memory headroom, and executes a 1-tap hc\_seed\_bundle encrypted export/restore test. Screen 2 (*Fenced Lock & P2P Stream*) connects to the Docker MVCA edge bundle (3-node openraft Witness, Valkey 9.2 huber-geo-edge mailbox, 3 \#6062-patched EdgeNodes), runs mock LeaseGrant \-\> ACID DriverLock \-\> CommitCertificate, streams 100x 220-byte AEAD SendDirectSignal GPS frames every 3 s across a simulated blackout, tests force-kill Witness recovery, and verifies an offline 4-digit PIN (\`SHA256(pin \|  
\| request\_id)). Screen 3 (\*wasmiIntegrity & Privacy Probe\*) invokes 100xvalidate\_create\_driver\_ratingproofs (zeromust\_get\_agent\_activity, proving wasmer\#6397safety) via the Blinded Rating Relay and checks EdgeNode SQLite for zero persistent passengerAgentPubKeyheaders. Full MapLibre/Ferrostar turn-by-turn UI (other than an optional static map canvas forMBENCH-01\` RAM realism), Valhalla/Photon geocoding, payment rails, W3C VC issuance portals, and RideCheck accelerometers are explicitly excluded.

### **15.2 PoC Monorepo Structure**

| Repository Path | Component Role | Key Configuration & Deliverable Files |
| :---- | :---- | :---- |
| Root (/) | Reproducible toolchain, license gates & Android alignment | flake.nix (Holonix main-0.7), rust-toolchain.toml (Rust 1.93+), deny.toml, .cargo/config.toml (16 KB ELF flags), Cargo.toml (\[profile.release-mobile\]). |
| patches/ | Mandatory Holochain 0.7.2 \#6062 fix | 0006-presence-check-in-chunks.patch (Flowsta 10,000-ID chunking patch). |
| dnas/huber\_city\_dna/ | Minimal single mobile DNA & zomes | dna.yaml, happ.yaml, zomes/proofs\_reputation\_integrity/ (O(1) CreateRecord, zero must\_get\_agent\_activity), zomes/proofs\_reputation/, zomes/p2p\_comms/ (static init() grant). |
| crates/huber-proto/ | Canonical CBOR & domain-separated signing | Zero-I/O wasm32 \+ ARM64 wire types & Ed25519 helpers. |
| crates/huber-vault/ | Local encrypted SQLCipher vault | 5-table schema, witness\_epoch\_hwm ACID guard, zeroize one-time rating keys, hc\_seed\_bundle backup. |
| crates/huber-hc-adapter/ | Isolated Holochain runtime boundary | HolochainPort trait \+ embedded-conductor (0.7.2) \+ remote-non-custodial (clean-room MIT/Apache WS signer) \+ mock. |
| crates/huber-net/ & crates/huber-core/ | Edge clients & deterministic MVCA controllers | Witness CAS/recovery client, Geo-Edge binary WS \+ 24 h AEAD mailbox, Blinded Rating Relay client, Driver/Passenger controllers, offline PIN, outbox worker. |
| crates/huber-ffi/ | Single coarse-grained UniFFI facade | uniffi \= "=0.32.2", panic \= "unwind", tokio async exports, HuberEventListener foreign trait. |
| edge/ | Regional MVCA testbed | docker-compose.yml launching 3x openraft huber-witness, Valkey 9.2, huber-geo-edge (APNs/FCM sandbox \+ 24 h mailbox), kitsune2-bootstrap-srv-iroh-relay, and 3x patched Holo EdgeNodes. |
| android/ & ios/ | Native thin diagnostic mobile shells | Android: Kotlin \+ Compose \+ DriverShiftForegroundService \+ StrongBox. iOS: Swift \+ SwiftUI \+ Secure Enclave \+ CLLocationUpdate \+ PrivacyInfo.xcprivacy. |

### **15.3 Reference Platform Integration Skeletons**

**Android DriverShiftForegroundService.kt (Synchronous 5-Second FGS Promotion \+ Location \+ UniFFI Hook)**:  
`class DriverShiftForegroundService : Service() {`  
    `private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)`  
    `private lateinit var fusedClient: FusedLocationProviderClient`

    `override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {`  
        `// 1. MUST promote within 5 s with FOREGROUND_SERVICE_TYPE_LOCATION (Android 14–16)`  
        `val notification = buildOngoingShiftNotification("Online — Listening for rides")`  
        `ServiceCompat.startForeground(`  
            `this, SHIFT_NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION`  
        `)`

        `// 2. Verify runtime prerequisite before requesting location fixes`  
        `val hasFine = PermissionChecker.checkSelfPermission(`  
            `this, Manifest.permission.ACCESS_FINE_LOCATION`  
        `) == PermissionChecker.PERMISSION_GRANTED`  
        `if (!hasFine) { stopSelf(); return START_NOT_STICKY }`

        `fusedClient = LocationServices.getFusedLocationProviderClient(this)`  
        `startAdaptiveLocationUpdates()`  
        `return START_STICKY`  
    `}`

    `private val locationCallback = object : LocationCallback() {`  
        `override fun onLocationResult(result: LocationResult) {`  
            `val loc = result.lastLocation ?: return`  
            `val isMock = Build.VERSION.SDK_INT >= 31 && loc.isMock`  
            `if (isMock || loc.accuracy > 40f) retu[span_173](start_span)[span_173](end_span)[span_175](start_span)[span_175](end_span)[span_177](start_span)[span_177](end_span)rn // Reject spoofed or >40 m urban-canyon fixes`  
            `serviceScope.launch {`  
                `HuberEngineHolder.instance?.driverUpdateGps(`  
                    `loc.latitude, loc.longitude, loc.accuracy, loc.speed, loc.bearing, isMock`  
                `)`  
            `}`  
        `}`  
    `}`  
`}`

**iOS SecureVaultSeal.swift \+ ShiftLocationController.swift (Secure Enclave ECIES \+ Modern Background CoreLocation)**:  
`import CoreLocation`  
`import CryptoKit`  
`import Security`

`final class SecureVaultSeal {`  
    `private let keyTag = "org.huber.mvca.hdsk.v1".data(using: .utf8)!`

    `func loadOrCreateEnclaveKey() throws -> SecKey {`  
        `let query: [String: Any] = [`  
            `kSecClass as String: kSecClassKey,`  
            `kSecAttrApplicationTag as String: keyTag,`  
            `kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,`  
            `kSecReturnRef as String: true`  
        `]`  
        `var item: CFTypeRef?`  
        `if SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess {`  
            `return (item as! SecKey)`  
        `}`  
        `guard let access = SecAccessControlCreateWithFlags(`  
            `kCFAllocatorDefault,`  
            `kSecAttrAccessibleWhenUnlockedThisDeviceOnly,`  
            `[.privateKeyUsage, .biometryCurrentSet],`  
            `nil`  
        `) else { throw VaultSealError.accessControlFailed }`

        `let attrs: [String: Any] = [`  
            `kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,`  
            `kSecAttrKeySizeInBits as String: 256,`  
            `kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,`  
            `kSecPrivateKeyAttrs as String: [`  
                `kSecAttrIsPermanent as String: true,`  
                `kSecAttrApplicationTag as String: keyTag,`  
                `kSecAttrAccessControl as String: access`  
            `]`  
        `]`  
        `var err: Unmanaged<CFError>?`  
        `guard let key = SecKeyCreateRandomKey(attrs as CFDictionary, &err) else {`  
            `throw err!.takeRetainedValue() as Error`  
        `}`  
        `return key`  
    `}`  
`}`

`@MainActor`  
`final class ShiftLocationController {`  
    `private var bgSession: CLBackgroundActivitySession?`  
    `private var streamTask: Task<Void, Never>?`

    `func startOnlineShift(engine: HuberEngine) {`  
        `UIApplication.shared.isIdleTimerDisabled = true`  
        `bgSession = CLBackgroundActivitySession() // Requires UIBackgroundModes: location in Info.plist`  
        `streamTask = Task {`  
            `for try await update in CLLocationUpdate.liveUpdates(.automotiveNavigation) {`  
                `guard let loc = update.location else { continue }`  
                `let isSimulated = loc.sourceInformation?.isSimulatedBySoftware ?? false`  
                `if isSimulated || loc.horizontalAccuracy < 0 || loc.horizontalAccuracy > 40 { continue }`  
                `try? await engine.driverUpdateGps(`  
                    `lat: loc.coordinate.latitude, lng: loc.coordinate.longitude,`  
                    `accuracyM: Float(loc.horizontalAccuracy), speedMps: Float(max(0, loc.speed)),`  
                    `bearingDeg: Float(max(0, loc.course)), isMock: isSimulated`  
                `)`  
            `}`  
        `}`  
    `}`

    `func stopOnlineShift() {`  
        `streamTask?.cancel()`  
        `bgSession?.invalidate()`  
        `bgSession = nil`  
        `UIApplication.shared.isIdleTimerDisabled = false`  
    `}`  
`}`

### **15.4 Eight-Step PoC Verification Script**

> 1. Launch the full MVCA edge stack via docker compose \-f edge/docker-compose.yml up \-d (3 openraft Witness nodes, Valkey 9.2, huber-geo-edge, kitsune2-bootstrap-srv-iroh-relay, and 3 \#6062-patched full-arc Holo EdgeNodes).  
> 2. Install stripped release-mobile binaries on a physical Pixel 8 and 4 GB iPhone 12/13; confirm warm cold-process boot \<5 s and zero SQLite/OpenSSL symbol errors.  
> 3. Confirm biometric unwrap opens huber-vault and boots zero-arc huber\_city\_dna (target\_arc\_factor: 0); verify static init() capability creation runs once with zero per-ride CapGrant writes.  
> 4. Lock both handsets and dispatch a mock LeaseGrant from huber-geo-edge; verify visible APNs/FCM alert wakes the driver handset in \<3 s.  
> 5. Tap Accept and confirm atomic witness\_epoch\_hwm update plus CommitCertificate return (\<2 s); repeat and force-kill the Driver App while LOCKED, verifying restart converges cleanly via GET /v1/witness/agent-state.  
> 6. Place both handsets on separate cellular SIMs; stream 100x 3 s AEAD SendDirectSignal GPS ticks across a Wi-Fi \<-\> 5G toggle and a 60 s Faraday-pouch blackout; verify \<5 s recovery via the 24 h encrypted mailbox.  
> 7. Enable Airplane Mode on both phones; verify offline 4-digit PIN entry commits PickupVerified \+ TripStarted locally in SQLCipher and synchronizes idempotently once Airplane Mode clears.  
> 8. Execute 100x validate\_create\_driver\_rating checks on iOS wasmi and submit a blinded rating through the Blinded Rating Relay; inspect EdgeNode SQLite confirming zero persistent passenger AgentPubKey headers.

## **16\. Prioritised Implementation Backlog**

This 8-week gate-driven mobile engineering backlog integrates R03's MVCA coordination services with runnable Android and iOS applications, retiring critical mobile risks in Weeks 1–4 before investing in full ride-hailing UI \[Proposed Architecture\]:

| Epic / ID | Pri | Work Item & Technical Scope | Dependencies | Concrete Acceptance Criteria (Definition of Done) |
| :---- | :---- | :---- | :---- | :---- |
| **MOB-E1: Workspace, Patch & Legal Gate (Weeks 1–2)** |  |  |  |  |
| **MOB-1.1** | P0 | **Pinned Mobile Rust Workspace & cargo-deny CI:** Bootstrap Holonix main-0.7, Rust 1.93+, holochain \= "=0.7.2", holochain-conductor-runtime \= "=0.2.0", uniffi \= "=0.32.2", .cargo/config.toml 16 KB Android flags, deny.toml license gate, and libsqlite3-sys symbol deduplication verification. | None | cargo test \--workspace, cargo deny check, aarch64-linux-android .so (0x4000 ELF check), and aarch64-apple-ios .a compile cleanly in CI with zero duplicate SQLite/OpenSSL symbols. |
| **MOB-1.2** | P0 | **Patched EdgeNode & Minimal PoC DNA (huber\_city\_dna):** Build Holochain 0.7.2 with Flowsta's 0006-presence-check-in-chunks.patch; implement minimal proofs\_reputation (CreateRecord O(1), zero must\_get\_agent\_activity) \+ p2p\_comms (static init() cap) zomes. | MOB-1.1 | Sweettest syncs 15,000+ ops across 2 conductors with 0 \#6062 errors; static cap passes 100 Direct Signals with 0 per-ride CapGrant writes. |
| **MOB-1.3** | P0 | **Commission CAL-1.0 App Store & Export Compliance Legal Opinion:** Retain OSS IP counsel on static CAL-1.0 linking in Apple App Store IPAs (§4.2/§7.3) and U.S. BIS / French ANSSI encryption export filings (ITSAppUsesNonExemptEncryption). | MOB-1.1 | Written legal memo clearing embedded iOS IPA distribution OR triggering MOB-3.4 (remote-non-custodial iOS proxy). |
| **MOB-E2: Shared Rust Core & Hardware Vault (Weeks 2–3)** |  |  |  |  |
| **MOB-2.1** | P0 | **huber-proto & huber-vault SQLCipher Implementation:** Implement canonical CBOR \+ domain-separated Ed25519 signing, 5-table SQLCipher schema (witness\_epoch\_hwm ACID guard, outbox\_queue), zeroize one-time rating keys, and hc\_seed\_bundle export/import. | MOB-1.1 | Unit tests verify ep \<= last\_ep rejection before signing, RAM zeroization of rating privkey, and round-trip encrypted backup restore across Android/iOS. |
| **MOB-2.2** | P0 | **HolochainPort Adapter & UniFFI Facade (huber-ffi):** Implement embedded-conductor backend (wasmer-sys-cranelift Android, wasmer-wasmi iOS, target\_arc\_factor: 0), tokio UniFFI async runtime (pani\[span\_205\](start\_span)\[span\_205\](end\_span)c \= "unwind"), and Kotlin/Swift HuberEventListener bridge. | MOB-1.2, MOB-2.1 | Android .so \+ Kotlin bindings and iOS HuberCore.xcframework \+ Swift bindings boot Lair \+ zero-arc conductor on physical handsets. |
| **MOB-E3: Gate-0 Physical Device Benchmark Sprint (Weeks 3–4 — HARD GO/NO-GO)** |  |  |  |  |
| **MOB-3.1** | P0 | **Execute MBENCH-01 (iOS Cold Boot, Jetsam & wasmer\#6397):** Build stripped Native Swift 1-DNA vs. 2-DNA vs. Tauri 2 IPAs; profile on physical 4 GB iPhone 12/13 using xcrun xctrace and os\_proc\_available\_memory(). | MOB-2.2 | Signed benchmark report locking Native Swift/Kotlin \+ 1-DNA placement OR triggering MOB-3.4 fallback strictly on hardware telemetry. |
| **MOB-3.2** | P0 | **Execute MBENCH-02 & MBENCH-03 (Cellular CGNAT, Mailbox Failover & Zero-Arc \#6012):** Test 3 s AEAD SendDirectSignal, Wi-Fi \<-\> 5G handoffs, 30–90 s Faraday blackouts with 24 h mailbox failover, and 25k-op EdgeNode failover. | MOB-2.2 | Delivery \>=98%, RTT p95 \<600 ms, mailbox recovery \<5 s, zero-arc query \>=99.5% with 1 dead EdgeNode. |
| **MOB-3.3** | P1 | **Minimal huber-mobile-poc v0.1 Verification Run:** Complete all 8 steps of Section 15.4 across 1 Android \+ 1 iOS physical device and Docker MVCA testbed. | MOB-3.1, MOB-3.2 | 100% pass on all 8 PoC checks including offline garage PIN, mid-lock kill recovery, and blinded rating audit. |
| **MOB-3.4** | P0 *(Cond.)* | **Conditional iOS remote-non-custodial Proxy Backend:** Triggered ONLY if MBENCH-01 fails or MOB-1.3 blocks CAL-1.0 IPA linking. Implement clean-room MIT/Apache local-Lair ZomeCallParamsSigned WS client \+ cooperative proxy. | MOB-3.1 / MOB-1.3 | iOS IPA builds with zero CAL-1.0 crates, peak RAM \<250 MB, \<1 s reconnect, and verified local signature provenance. |
| **MOB-E4: Hardened Native Android & iOS Platform Shells (Weeks 5–6)** |  |  |  |  |
| **MOB-4.1** | P0 | **Android Hardened Platform Layer:** Implement DriverShiftForegroundService (foregroundServiceType="location", \<5 s promotion), StrongBox BiometricPrompt.CryptoObject seal, Play Integrity Standard API, FCM high-priority wake-up \+ OEM Readiness Checklist (Samsung/Xiaomi/OnePlus/Huawei). | MOB-3.3 | Passes MBENCH-04 (8 h whitelisted shift with 0 silent kills, \<3 s wake-up) and Play Console FGS/16 KB preflight checks. |
| **MOB-4.2** | P0 | **iOS Hardened Platform Layer:** Implement Secure Enclave ECIES seal, NSFileProtectionCompleteUntilFirstUserAuthentication WAL config, CLLocationUpdate.liveUpdates() \+ CLBackgroundActivitySession, ActivityKit Live Activities, APNs time-sensitive alerts, App Attest, PrivacyInfo.xcprivacy, and ITSAppUsesNonExemptEncryption. | MOB-3.3 | Passes MBENCH-04 (\>=98% \<3 s APNs wake-up), TestFlight upload with zero ITMS-91053 or "Missing Compliance" warnings. |
| **MOB-E5: Maps, Navigation & MVCA Ride-Hailing Integration (Weeks 6–7)** |  |  |  |  |
| **MOB-5.1** | P1 | **MapLibre Native \+ Protomaps PMTiles \+ Ferrostar 0.61.0 Integration:** Integrate MapLibre Android 13.7.1/13.8.0 (Vulkan) & iOS SwiftPM (Metal) with city .pmtiles \+ separate FerrostarCore AAR/XCFramework turn-by-turn UI. | MOB-4.1, MOB-4.2 | Smooth 60 fps car interpolation from 3 s Direct Signals; offline city tiles render with zero network; adaptive dark nav styling active. |
| **MOB-5.2** | P1 | **Minimal Ride-Hailing Driver & Passenger UI Wiring:** Connect huber-core MVCA controllers to Driver screens (Online, 15 s Offer Card, En-Route/Arrived, 4-digit PIN, Complete) and Passenger screens (Draggable Pin, Upfront Fare, Live Car, PIN Display, Receipt, Blinded 1–5 Star Rating). | MOB-5.1 | Passes MBENCH-05 battery profile & MBENCH-06 (20/20 physical field rides, 0 divergences, \<2.0 s post-tap confirm). |
| **MOB-E6: Recovery, Migration & Pilot Packaging (Week 8\)** |  |  |  |  |
| **MOB-6.1** | P1 | **Encrypted Personal Cloud Backup & Epoch-Migration Harness:** Implement client-side encrypted hc\_seed\_bundle \+ SQLCipher online backup sync to iCloud Drive / Google Drive AppData \+ flowsta-hc-lines-style migration export/import. | MOB-5.2 | Full phone-wipe recovery test restores keys, active credentials, and private receipts on a fresh device in \<2 min. |
| **MOB-6.2** | P2 | **Optional F-Droid / De-Googled Android UnifiedPush Flavor:** Add build variant replacing FCM with UnifiedPush (ntfy v2.38.4) \+ FGS persistent WebSocket for Volla OS / GrapheneOS drivers. | MOB-4.1 | De-Googled APK builds reproducibly without Google Play Services and receives shift offers over FGS WS \+ UnifiedPush. |

## **17\. Mobile Technical Risk Register**

| Risk ID | Risk Description | Likelihood | Impact | Early Detection Signal | Concrete Architectural Mitigation & Fallback |
| :---- | :---- | :---- | :---- | :---- | :---- |
| **MR-01** | **iOS wasmi Cold Boot (\>10 s) or 4 GB iPhone Jetsam Kills (\>30%)** | High | Critical | MBENCH-01 (xctrace App Launch / os\_proc\_available\_memory). | Single zero-arc DNA \+ SQLCipher \+ Native Swift trims \~220 MB modeled RAM vs. Tauri 2\. Hard fallback: switch huber-hc\[span\_342\](start\_span)\[span\_342\](end\_span)-adapter to remote-non-custodial local-Lair WS signing proxy (\~195 MB modeled RAM). |
| **MR-02** | **CAL-1.0 Static Linking Friction on Apple App Store (§4.2 / §7.3)** | Medium | Critical | MOB-1.3 OSS IP counsel legal opinion. | Keep Huber client open-source with full seed/vault export; if counsel flags FairPlay DRM conflict, compile iOS with remote-non-custodial feature (zero CAL-1.0 crates inside IPA). |
| **MR-03** | **Holochain \#6062 SQLite 10,922-Op Gossip Crash** | High *(if unpatched)* | Critical | SqliteError { code: 1, "too many SQL variables" } / NoPeersForLocation (MBENCH-03). | Mandatory Flowsta 0006-presence-check-in-chunks.patch on all EdgeNodes and conductors until upstream merges \#6062; monitor get\_chain\_ops\_for\_wire 32,766 cap. |
| **MR-04** | **libsqlite3-sys / OpenSSL Duplicate C Symbol Linker Failure** | High | High | Android cdylib or iOS staticlib link error in MOB-1.1. | Unify rusqlite/libsqlite3-sys version with holochain 0.7.2 via workspace \[patch.crates-io\] (locking page\_size=4096), or use pure-Rust XChaCha20-Poly1305 envelope encryption over unified SQLite. |
| **MR-05** | **Kitsune2 \~2-Minute Unresponsive TTL & \#6012 Zero-Arc Read Timeout** | High | High | MBENCH-02 / MBENCH-03 post-blackout stalls or iroh connect timed out. | Auto-failover active GPS/TripE\[span\_70\](start\_span)\[span\_70\](end\_span)\[span\_72\](start\_span)\[span\_72\](end\_span)\[span\_74\](start\_span)\[span\_74\](end\_span)vent after 4 s stall to 24 h XSalsa20-Poly1305 mailbox on huber-geo-edge; multi-EdgeNode retry \+ signed-record HTTP mirror for \#6012. |
| **MR-06** | **Android OEM Task Killers (Samsung / Xiaomi / OnePlus / Huawei) Terminate Driver FGS** | High | Critical | Silent offer drops during 8 h MBENCH-04 endurance test. | Manufacturer-aware Shift Readiness Checklist \+ lock-in-recents guidance \+ redundant high-priority FCM wake-up \+ One UI 6.0+ compliant FGS declaration. |
| **MR-07** | **iOS WAL Corruption Under NSFileProtectionComplete During Background CoreLocation** | Medium | High | SQLite I/O error (SQLITE\_IOERR) shortly after locking iPhone screen. | Mandate NSFileProtectionCompleteUntilFirstUserAuthentication on SQLCipher/Holochain WAL paths (rows remain AES-256 encrypted by SQLCipher). |
| **MR-08** | **Google Play Rejection for FGS Geofencing Ban (Aug 2026), USE\_FULL\_SCREEN\_INTENT, or 16 KB Alignment** | Medium | Critical | Play Console pre-launch automated policy rejection. | Declare TYPE\_LOCATION strictly as ride-share navigation with demo video; avoid default USE\_FULL\_SCREEN\_INTENT; enforce NDK r28 \+ 0x4000 readelf CI gate. |
| **MR-09** | **Apple App Store Rejection (ITMS-91053 Privacy Manifest, Export Compliance, or Guideline 2.5.2)** | Medium | High | App Store Connect upload warning / Missing Compliance hold. | Ship validated PrivacyInfo.xcprivacy (C617.1, 35F9.1, E174.1, CA92.1), set ITSAppUsesNonExemptEncryption \= YES with BIS/ANSSI filings, and bundle .happ statically inside IPA. |
| **MR-10** | **wasmer\#6397 Panic or Unmetered Zome Infinite Loop on iOS wasmi** | Medium | High | MBENCH-01 validation panic or UI thread freeze. | Zero must\_get\_agent\_activity calls (CI grep check); O(1) bounded validate() loops using must\_get\_valid\_record only; execute all zome calls on Tokio worker threads. |
| **MR-11** | **Accidental Multi-Device Source-Chain Fork Triggering Permanent DHT Warrant** | Medium | Critical | Driver logs into spare phone with same seed bundle. | Enforce single active device\_instance\_id session lease on huber-witness in MVP; adopt Flowsta IsSamePerson pairwise keys or holochain\_chc (GraftRecords) in Phase 9\. |
| **MR-12** | **Holochain 0.7 \-\> 0.8 Breaking DB/Wire Change Stranding Installed Users** | High | High | Holochain 0.8.0 release (est. \~71 weeks from Nov 2026). | Private user history stays outside Holochain in huber-vault SQLCipher; city-DNA identity/reputation migrates cleanly via flowsta-hc-lines dual-line export/import. |

## **18\. Mobile Architectural Decision Records**

These eight Mobile ADRs extend R02's ADR-001 through ADR-015 specifically for R04 mobile engineering and R03's MVCA \[Proposed Architecture\].

### **MADR-001: Mixed Zero-Arc On-Device Placement with Pre-Architected Non-Custodial iOS Fallback**

> * **Status:** Proposed (Gated on MBENCH-01, MBENCH-03, and MOB-1.3).  
> * **Decision:** Run one embedded zero-arc Holochain 0.7.2 cell (huber\_city\_dna, target\_arc\_factor: 0\) on Android and iOS anchored by 3–5 \#6062-patched full-arc Holo EdgeNodes, abstracting the runtime behind HolochainPort so iOS can switch to a clean-room MIT/Apache non-custodial WS remote-signing proxy (ZomeCallParamsSigned signed locally by Lair) without app rewrites. Reject Holo-Host/h2hc-linker for production due to Alpha maturity, missing clone-cell support, and unsafe LOCAL\_AUTHORITY\_FALLBACK=true default.  
> * **Reconsider If:** MBENCH-01 measures iOS wasmi cold boot \>10 s or Jetsam kills \>30%, or MOB-1.3 legal review blocks static CAL-1.0 linking inside an Apple App Store IPA.

### **MADR-002: Native Kotlin (Jetpack Compose) and Native Swift (SwiftUI) Over Shared Rust Core**

> * **Status:** Proposed (Supersedes R01's Tauri 2 Phase 1–5 default; confirms R02 ADR-011 / R03 MVCA).  
> * **Decision:** Build both Driver and Passenger mobile shells natively in Jetpack Compose and SwiftUI atop a shared Rust core (huber-core), paired with MapLibre Native (Vulkan Android 13.7.1/13.8.0, Metal iOS) and Ferrostar \[span\_91\](start\_span)\[span\_91\](end\_span)0.61.0.  
> * **Rationale:** Saves an estimated \~220 MB modeled physical RAM and eliminates 1–2 GB WKWebView virtual Gigacage overhead on 4 GB iPhones versus Tauri 2, avoids building custom native plugins for Android FGS / iOS CoreLocation / Secure Enclave / StrongBox, and eliminates a costly Phase 8 rewrite.  
> * **Reconsider If:** The engineering team lacks Swift/Kotlin capacity and already runs a dedicated React Native \+ ubrn jsi2 TurboModule pipeline (the sole credible cross-platform alternative).

### **MADR-003: Single Mobile DNA (huber\_city\_dna) Plus Local SQLCipher Vault (huber-vault)**

> * **Status:** Accepted (Aligned with R03 MVCA; supersedes R02 Dual-DNA mobile layout).  
> * **Decision:** Replace R02's zero-peer huber\_private\_vault\_dna with a local encrypted SQLCipher database (huber-vault) storing PII, bilateral Lair-signed agreements, wit\[span\_114\](start\_span)\[span\_114\](end\_span)ness\_epoch\_hwm, trip\_events, and outbox\_queue.  
> * **Rationale:** Reduces modeled mobile wasmi footprint by \~125 MB, removes cross-DNA CallTargetCell::OtherRole non-atomicity, delivers genuine GDPR Article 17 deletion (secure\_delete \+ VACUUM), and insulates private trip history from Holochain 0.7 \-\> 0.8 breaking database upgrades.

### **MADR-004: In-Process Android Driver Foreground Service Over Separate System Conductor App**

> * **Status:** Accepted.  
> * **Decision:** Embed libhuber\_ffi.so directly inside DriverShiftForegroundService (foregroundServiceType="location") within the Huber Driver App rather than adopting holochain/android-service-runtime's separate system-wide conductor app.  
> * **Rationale:** Eliminates two-app install friction, prevents AIDL version-skew breakage (demonstrated by Volla Messages Lite breaking across 0.6 \-\> 0.7), and satisfies Google Play's April/August 2026 ride-share navigation FGS rules without requesting ACCESS\_BACKGROUND\_LOCATION.

### **MADR-005: Single Coarse-Grained UniFFI (0.32.2) Facade Isolated from hc\_uniffi and Ferrostar**

> * **Status:** Accepted.  
> * **Decision:** Depend strictly on FFI-free holochain-conductor-runtime 0.2.0 inside Rust, expose one domain-level huber-ffi crate compiled with upstream uniffi \= "=0.32.2" (panic \= "unwind", async\_runtime \= "tokio"), and consume Ferrostar 0.61.0 strictly as an independent sibling AAR / XCFramework.  
> * **Rationale:** Prevents UniFFI ABI checksum collisions across hc\_uniffi 0.29.2, Ferrostar's uniffi 0.28.2, and upstream 0.32.2.

### **MADR-006: Dual-Plane Messaging — Visible Push Wake-Up Plus Iroh QUIC and 4-Second Encrypted Mailbox Failover**

> * **Status:** Accepted (Gated on MBENCH-02 & MBENCH-04).  
> * **Decision:** Deliver idle/backgrounded offers via persistent FGS binary WebSocket plus visible high-priority APNs (apns-priority: 10, time-sensitive) / FCM (priority: "high") alerts (banning PushKit VoIP and silent pushes), stream active 3 s AEAD GPS via static-cap SendDirectSignal over Iroh QUIC, and automatically fail over after \>4 s stall to a 24 h XSalsa20-Poly1305 mailbox on huber-geo-edge.  
> * **Rationale:** Accounts for Dev Pulse 158's unresolved mobile background signal caveat and masks Kitsune2's \~2-minute unresponsive TTL during cellular tunnels.

### **MADR-007: Hardware-Bound Biometric Key Sealing and iOS CompleteUntilFirstUserAuthentication WAL Policy**

> * **Status:** Accepted.  
> * **Decision:** Seal the 32-byte MVWK inside Android StrongBox (BiometricPrompt.CryptoObject) and iOS Secure Enclave (.eciesEncryptionCofactorVariableIVX963SHA256AESGCM) with an argon2id32 Recovery Passphrase fallback, exclude vaults from OS backups, and configure iOS WAL directories with NSFileProtectionCompleteUntilFirstUserAuthentication.  
> * **Rationale:** Blocks runtime-hook bypass of boolean biometric flags and prevents iOS background WAL file-descriptor revocation after screen lock.

### **MADR-008: Strict CAL-1.0 Boundary Control, Automated cargo-deny Enforcement, and Export Compliance**

> * **Status:** Accepted (Gated on MOB-1.3 legal sign-off).  
> * **Decision:** License Huber's original mobile crates and zomes under Apache-2.0, isolate CAL-1.0 strictly inside huber-hc-adapter (embedded-conductor feature) and zome SDKs, ban RSALv2/SSPLv1/CC-BY-NC-SA/Volla-License-1.0/Coopyleft/mobile AGPL-3.0 via cargo-deny 0.20.2, and set ITSAppUsesNonExemptEncryption \= YES with U.S. BIS and French ANSSI filings.

## **19\. Annotated Bibliography**

### **Prior Huber Research Reports**

> 1. **Huber R03 — Advanced Agent-Centric Ride-Hailing Coordination (Dec 2026\)**. Establishes the Minimum Viable Coordination Architecture (MVCA), formally verifies HuberFencedBookingV2.tla across 349,056 states, defines the single mobile DNA (huber\_city\_dna) plus SQLCipher vault pivot, audits hdk/h2hc-linker CAL-1.0 and Alpha constraints, and specifies VEXP-01–VEXP-06.  
> 2. **Huber R02 — Independent Technical Architecture Review and Research Advancement (Dec 17, 2026\)**. Audits R01 against Holochain 0.7.2, quantifies \#6062 op-amplification limits, refutes self-reported timestamp locks, compares nine architectures and cooperative break-even economics, and synthesizes 2025–2026 legal rulings (\[2025\] UKSC 31, CJEU C-413/23 P, EDPB 02/2025 v2.0).  
> 3. **Huber R01 — Technical Reference Report: Implementing Ride-Hailing on an Agent-Centric Holochain Architecture (Dec 2026\)**. Documents the 22-stage ride lifecycle, global competitor feature baselines (Uber, Grab, Bolt, Lyft, inDrive, DiDi, Gojek, Maxim, Namma Yatri), open geospatial infrastructure, and six-tier privacy boundaries.

### **Holochain Core, Networking, Mobile Runtimes, and Open Issues**

> 1. **Holochain Blog — Dev Pulse 158: Holochain 0.7.2 Brings iOS Fixes (Dec 14, 2026\)**, https\://blog.holochain.org/dev-pulse-158-holochain-0-7-2-brings-ios-fixes/. Primary release note verifying \#5977 iOS Lair fix, \#6060 startup latency fix, WASM module memory leak fix, \#5726 indexes, remaining Tauri iOS work, and unresolved Android/iOS background signal handling.  
> 2. **Holochain Developer Portal — 0.7 Compatibility Table & 0.6 \-\> 0.7 Upgrade Guide**, https\://developer.holochain.org/resources/compatibility/holochain-0.7/ & .../upgrade/upgrade-holochain-0.7/. Official crate compatibility pins (hdi 0.8.1, hdk 0.7.1, lair\_keystore\_api 0.7.1, holochain\_client 0.9.1, holochain\_serialized\_bytes 0.0.57), Cargo feature changes (encryption, wasmer-sys-cranelift, unconditional Iroh), and breaking database changes.  
> 3. **Holochain Official Roadmap (Nov 30, 2026\)**, https\://www\.holochain.org/roadmap/. Confirms 0.7.2 Mobile Build completion, 0.8.x at 20% (\~71 weeks remaining, DNA migration 27%, Coordinator Updates 9%), and 0.9.x sharding in planning (0% estimated, \+25 weeks).  
> 4. **Holochain Mobile Runtimes — holochain/runtime-tauri, holochain-conductor-runtime 0.2.0, holochain/android-service-runtime & hc\_uniffi 0.29.2**, https\://github.com/holochain/runtime-tauri, https\://lib.rs/crates/holochain-conductor-runtime, https\://github.com/holochain/android-service-runtime, https\://docs.rs/hc\_uniffi. Primary source repositories verifying two-phase in-process Lair+Conductor boot, iPhone 12 mini iOS 18.7.8 verification, wasmi 1.1.0 (wasmer\#6397), \~1.5 GB debug staticlib, Kotlin FGS IPC architecture, and MIT/Apache vs. MPL-2.0 licensing.  
> 5. **Holochain Rustdocs & Split SDK Repos — AppRequest, holochain\_chc, hc\_seed\_bundle, holochain-hdi, holochain-hdk, lair**, https\://docs.rs/holochain\_conductor\_api/latest/holochain\_conductor\_api/enum.AppRequest.html, https\://docs.rs/holochain\_chc, https\://docs.rs/hc\_seed\_bundle, https\://github.com/holochain/holochain-hdi, https\://github.com/holochain/holochain-hdk, https\://github.com/holochain/lair. Exact API definitions for SendDirectSignal, GrantDirectSignalCapability, ZomeCallParamsSigned, ChainHeadCoordinator/GraftRecords, hc\_seed\_bundle (argon2id32/XChaCha20-Poly1305), and CAL-1.0 crate licensing.  
> 6. **Holochain Issue Trackers & Wind Tunnel — \#6062, \#5773, \#6012, kitsune2 0.5.4, holochain/wind-tunnel**, https\://github.com/holochain/holochain/issues/6062, .../5773, .../6012, https\://github.com/holochain/kitsune2, https\://github.com/holochain/wind-tunnel. Root-cause documentation of SQLite 10,922-op gossip failure \+ Flowsta chunking patch, \#5773 Doze fix alongside \~2-min unresponsive TTL, \#6012 zero-arc timeout, and Wind Tunnel Nomad/InfluxDB testing.  
> 7. **Holo-Host & Ecosystem Repositories — h2hc-linker, @holo-host/web-conductor-client, HelloVolla/volla-messages, WeAreFlowsta/flowsta-hc-lines, WeAreFlowsta/flowsta-identity-dna, ValiChord**, https\://github.com/Holo-Host/h2hc-linker, https\://github.com/HelloVolla/volla-messages, https\://github.com/WeAreFlowsta/flowsta-hc-lines, https\://github.com/WeAreFlowsta/flowsta-identity-dna, https\://github.com/ValiChord/ValiChord/releases. Verifies h2hc-linker Alpha/fallback/clone-cell limitations, Volla Messages 0.6.1 Lite breakage and Volla License 1.0, Flowsta dual-line migration (Rust 1.93+, MIT) and public-DHT PII removal, and Tryorama retirement.

### **Rust FFI, Storage, P2P, and Mobile Mapping Stack**

> 1. **Mozilla UniFFI 0.32.2, uniffi-bindgen-react-native (@ubjs/core), flutter\_rust\_bridge v2, cargo-ndk 4.1.2, cargo-deny 0.20.2**, https\://lib.rs/crates/uniffi, https\://github.com/jhugman/uniffi-bindgen-react-native/releases, https\://lib.rs/crates/cargo-ndk, https\://lib.rs/crates/cargo-deny. Verified FFI/cross-compile versions, jsi2 TurboModule architecture, and CI license auditing.  
> 2. **rusqlite 0.43.0, zeroize 1.9.2, h3o 0.11.1, sd-jwt-payload 0.5.1, n0-computer/iroh-ffi v1.2.0 & Iroh FAQ**, https\://lib.rs/crates/rusqlite, https\://lib.rs/crates/zeroize, https\://docs.iroh.computer/about/faq, https\://swiftpackageindex.com/n0-computer/iroh-ffi. Verifies bundled-sqlcipher-vendored-openssl, RAM zeroization, \~90% Iroh hole-punching and relay metadata visibility, and native Swift/Android IrohLib packaging.  
> 3. **MapLibre Native Android 13.7.1/13.8.0 (Vulkan) & Stadia Maps Ferrostar 0.61.0**, https\://github.com/maplibre/maplibre-native, https\://mvnrepository.com/artifact/org.maplibre.gl/android-sdk, https\://maplibre.org/news/2026-03-03-maplibre-newsletter-february-2026/, https\://github.com/stadiamaps/ferrostar. Primary verification of Android Vulkan default rendering, BSD-2/3-Clause licensing, and Rust/UniFFI/SwiftUI/Compose turn-by-turn architecture.

### **Android, iOS, Security, Push, and Open-Source Licensing Primary Documentation**

> 1. **Android Developers & Google Play Policies (2025–2026) — Foreground Service Types, Play Console FGS/Full-Screen Intent Policy, 16 KB Page Alignment, StrongBox KeyProtection, Play Integrity Standard API**, https\://developer.android.com/develop/background-work/services/fgs/service-types, https\://support.google.com/googleplay/android-developer/answer/16965181, https\://developer.android.com/reference/android/security/keystore/KeyProtection.Builder, https\://dontkillmyapp.com/samsung, https\://dontkillmyapp.com/oneplus. Authoritative Android 14–16 FGS rules, August 2026 geofencing removal, 16 KB ELF alignment, OEM task-killer mitigations, and hardware keystore/attestation workflows.  
> 2. **Apple Developer Documentation & App Store Compliance — allowsBackgroundLocationUpdates, os\_proc\_available\_memory, DCAppAttestService, App Store Review Guidelines, PrivacyInfo.xcprivacy, ITSAppUsesNonExemptEncryption, UNNotificationServiceExtension, xctrace**, https\://developer.apple.com/documentation/corelocation/cllocationmanager/allowsbackgroundlocationupdates, .../os/os\_proc\_available\_memory, .../devicecheck/dcappattestservice, https\://developer.apple.com/app-store/review/guidelines/. Authoritative iOS background location, Jetsam headroom, \~24 MB extension limit, PushKit/CallKit mandate, Required Reason API codes, and encryption export compliance.  
> 3. **Cryptographic Autonomy License v1.0 (SPDX / OSI)**, https\://spdx.org/licenses/CAL-1.0.html & https\://opensource.org/license/CAL-1.0. Verifies exact wording of Sections 2.1, 2.3, 4.1, 4.2.1–4.2.3 (User Data & Cryptographic Autonomy), Combined Work Exception applicability, and Section 7.3 no-sublicensing conditions governing mobile App Store and hosted EdgeNode compliance.

#### **Works cited**

1\. holochain-conductor-runtime \- Lib.rs, https\://lib.rs/crates/holochain-conductor-runtime 2\. UniFFI \- a multi-language bindings generator for Rust \- Lib.rs, https\://lib.rs/crates/uniffi 3\. AppRequest in holochain\_client \- Rust \- Docs.rs, https\://docs.rs/holochain\_client/latest/holochain\_client/enum.AppRequest.html 4\. holochain/runtime-tauri: crates, and supporting tools for ... \- GitHub, https\://github.com/holochain/runtime-tauri 5\. Volla Cloud in Action: Secure Messaging and Data Backup for, https\://volla.online/en/resources/documents/Volla-Cloud-im-Einsatz-Sicherer-Messenger-und-Datensicherung-fuers-Smartphone-ganz-ohne-Rechenzentrum-en-US.pdf 6\. Press releases \- Volla Phone, https\://volla.online/en/about/press/ 7\. HelloVolla/volla-messages \- GitHub, https\://github.com/HelloVolla/volla-messages 8\. hApps Spotlight: Relay \- Holochain Blog, https\://blog.holochain.org/happs-spotlight-relay/ 9\. runtime-tauri/docs/ios-test-build-plan.md at main \- holochain \- GitHub, https\://github.com/holochain/runtime-tauri/blob/main/docs/ios-test-build-plan.md 10\. The Holochain HDI (integrity zome SDK) and the type ... \- GitHub, https\://github.com/holochain/holochain-hdi 11\. The Holochain HDK (coordinator zome SDK), zome types ... \- GitHub, https\://github.com/holochain/holochain-hdk 12\. The current, performant & industrial strength version of Holochain on, https\://github.com/holochain/holochain 13\. holochain\_client \- crates.io: Rust Package Registry, https\://crates.io/crates/holochain\_client 14\. Introducing the Volla Phone Quintus with hide.me VPN, https\://hide.me/en/blog/introducing-the-volla-phone-quintus-with-hide-me-vpn/ 15\. Volla Messages Tauri Architecture: Bundled vs. Lite Modes, https\://manuals.plus/m/222846e7501b6e548b540c5dcccd10922e99a0ab78febd3df53e8116a5e0d331 16\. Volla Recovery \- hAppRadar, https\://happradar.com/tr/projects/vollarecovery 17\. 2026: Latest News about the HOT Token, Holo and Holochain\!, https\://www\.buyholo.net/en/learn/news 18\. Unyt \- OpenHaven, https\://openhaven.net/protocols/unyt/ 19\. kangaroo-unyt-sandbox-tx5/README.md at develop · unytco, https\://github.com/unytco/kangaroo-unyt-sandbox-tx5/blob/develop/README.md 20\. org.maplibre.gl » android-sdk \- Maven Repository, https\://mvnrepository.com/artifact/org.maplibre.gl/android-sdk 21\. 四大平台Web Canvas显存限制差异全解析 \- UniFuncs, https\://unifuncs.com/s/R1uiy08H 22\. Core Location \| Apple Developer Forums, https\://developer.apple.com/forums/tags/core-location 23\. SecuredKey.swift \- ForgeRock/forgerock-ios-sdk \- GitHub, https\://github.com/ForgeRock/forgerock-ios-sdk/blob/develop/FRCore/FRCore/Keychain/SecuredKey.swift 24\. DCAppAttestService \| Apple Developer Documentation, https\://developer.apple.com/documentation/devicecheck/dcappattestservice 25\. Hardening an Android app: Keystore and beyond \- Imran Abbas, https\://imranabbas.dev/writing/android-security-hardening 26\. Ferrostar \- Routing \- Make with MapLibre, https\://makewithmaplibre.com/routing/ferrostar/ 27\. Rusqlite \- Lib.rs, https\://lib.rs/crates/rusqlite 28\. zapfast/Cargo.toml at b48299fc57da1c451c843309139fbf677063f452, https\://git.evandro.dev.br/evandro/zapfast/src/commit/b48299fc57da1c451c843309139fbf677063f452/Cargo.toml 29\. @ubjs/core \| Yarn, https\://chore-update--yarnpkg.netlify.app/en/package/@ubjs/core 30\. hc\_uniffi \- Rust \- Docs.rs, https\://docs.rs/hc\_uniffi 31\. terrakernel/tk-mdpos: Turn a formatted template string into ESC/POS, https\://github.com/terrakernel/tk-mdpos 32\. GitHub \- holochain/android-service-runtime: Android app for, https\://github.com/holochain/android-service-runtime 33\. react-native-tracker \- fieldtrack360 \- GitHub, https\://github.com/fieldtrack360/react-native-tracker 34\. Mobile apps \- Maptoolkit Documentation, https\://docs.maptoolkit.com/mobile/ 35\. MapLibre Newsletter February 2026, https\://maplibre.org/news/2026-03-03-maplibre-newsletter-february-2026/ 36\. Android 15 Boot Completed receiver is not able to launch a, https\://stackoverflow.com/questions/78664990/android-15-boot-completed-receiver-is-not-able-to-launch-a-foreground-service 37\. react-native-step-tracker-pro \| Yarn, https\://chore-update--yarnpkg.netlify.app/pt-BR/package/react-native-step-tracker-pro 38\. Rust in Android, Part 2: One-Click Builds with cargo-ndk and Gradle, https\://medium.com/@ali.alacan/rust-in-android-part-2-one-click-builds-with-cargo-ndk-and-gradle-83a27042cf79 39\. Userspace ntsync implementation for Android (shm \+ futex) \- GitHub, https\://github.com/GameNative/ntsync-android 40\. Play Integrity Attestation: The Real-World Implementation Guide, https\://medium.com/@vaibhav.shakya786/play-integrity-attestation-the-real-world-implementation-guide-d27bef048677 41\. Android Device Integrity (Grade A) \- Claude Skill \| Skills Directory, https\://www\.skillsdirectory.com/skills/talissonvitorino-android-device-integrity 42\. Android Security Expert (Grade A) \- Claude Skill \- Skills Directory, https\://www\.skillsdirectory.com/skills/anubhavg-icpl-android-security-expert 43\. Hermes-iOS/docs/IOS\_CAPABILITIES.md at master · dylan-buck, https\://github.com/dylan-buck/Hermes-iOS/blob/master/docs/IOS\_CAPABILITIES.md 44\. ActivityKit \- Forums \- Apple Developer, https\://developer.apple.com/forums/tags/activitykit?page=5\&sortBy=newest 45\. Push Notifications API Reference \| S... · LobeHub, https\://lobehub.com/es/skills/comeonoliver-skillshub-axiom-push-notifications-ref 46\. skillshub/skills/CharlesWiltgen/Axiom/axiom-push-notifications-diag, https\://github.com/ComeOnOliver/skillshub/blob/main/skills/CharlesWiltgen/Axiom/axiom-push-notifications-diag/SKILL.md 47\. App Store Guideline 2.5.1 Rejection: Fix Non-Public APIs (2026), https\://www\.appsubmitter.io/app-rejection-guides/app-store-guideline-2-5-1-software-requirements/ 48\. iOS VoIP Notifications \- Medium, https\://medium.com/@durgavundavalli/ios-13-voip-notifications-d653890dd9ac 49\. iOS: Push notifications \- Voximplant Voice AI, https\://docs.voximplant.ai/platform/sdks/push-notifications/push-notifications-ios 50\. skillshub/skills/CharlesWiltgen/Axiom/axiom-push-notifications, https\://github.com/ComeOnOliver/skillshub/blob/main/skills/CharlesWiltgen/Axiom/axiom-push-notifications/SKILL.md 51\. What memory limit for Apple Notifications service extension, https\://stackoverflow.com/questions/50764003/what-memory-limit-for-apple-notifications-service-extension 52\. Handling Push Notifications in iOS Apps: From Basics to Advanced, https\://reintech.io/blog/handling-push-notifications-ios-apps-basics-advanced 53\. No longer getting thumbnail preview images in notifications ... \- Reddit, https\://www\.reddit.com/r/wyzecam/comments/1wk6587/no\_longer\_getting\_thumbnail\_preview\_images\_in/ 54\. Push Images \| Shiny Platform \- Shiny.NET, https\://shinylib.net/client/push/images/ 55\. Offline login in an iOS or Android app: design it as offline unlock, https\://www\.eghuro.cz/posts/offline-login-is-offline-unlock/ 56\. Reduce app size for more installs: iOS and Android guide \- AppRanker, https\://appranker.net/blog/reduce-app-size 57\. h2hc-linker \- Holo-Host \- GitHub, https\://github.com/Holo-Host/h2hc-linker 58\. hdi \- crates.io: Rust Package Registry, https\://crates.io/crates/hdi 59\. holochain\_secure\_primitive \- crates.io: Rust Package Registry, https\://crates.io/crates/holochain\_secure\_primitive/range/%5E0.5.1 60\. Cryptographic Autonomy License 1.0 \- SPDX, https\://spdx.org/licenses/CAL-1.0.html 61\. Cryptographic Autonomy License \- Open Source Initiative, https\://opensource.org/license/CAL-1.0 62\. Debating the Cryptographic Autonomy License \- LWN.net, https\://lwn.net/Articles/797065/ 63\. options/license/CAL-1.0 \- GitLab, https\://jugit.fz-juelich.de/m.risse/gitea/-/blob/53384c2fef1ec9127f6cc51b34daf837f926aec6/options/license/CAL-1.0 64\. cargo-deny \- Lib.rs, https\://lib.rs/crates/cargo-deny 65\. cargo-ndk \- Build Rust code for Android \- Lib.rs, https\://lib.rs/crates/cargo-ndk 66\. rewrite README and living docs to match the tree · f95c1e7ca7, https\://forgejo.siriusdevops.com/sirius/onionwire/commit/f95c1e7ca732be720cb1704f0fad57b963aabe13?style=split\&whitespace=ignore-change\&show-outdated= 67\. Releases · ValiChord/ValiChord \- GitHub, https\://github.com/ValiChord/ValiChord/releases 68\. awesome-ios-interview/articles/ios-advanced/Instruments详解.md at, https\://github.com/ChaselAn/awesome-ios-interview/blob/main/articles/ios-advanced/Instruments%E8%AF%A6%E8%A7%A3.md 69\. Releases · jhugman/uniffi-bindgen-react-native \- GitHub, https\://github.com/jhugman/uniffi-bindgen-react-native/releases 70\. OxiKT (websites/oxikt\_dev) \- Context7, https\://context7.com/websites/oxikt\_dev 71\. KeyProtection.Builder \| API reference \- Android Developers, https\://developer.android.com/reference/android/security/keystore/KeyProtection.Builder 72\. How to answer Apple's encryption question honestly \- ShotCanvas, https\://shotcanvas.app/blog/apple-encryption-question 73\. \`get\_links\` with \`GetStrategy::Network\` fails with an iroh connect, https\://github.com/holochain/holochain/issues/6012 74\. 教程- 【AI开发之Rust】第23 课：附录A：Rust 移动端共享核心方案, https\://segmentfault.com/a/1190000048328297 75\. Zeroize — Rust crypto library // Lib.rs, https\://lib.rs/crates/zeroize 76\. "std::vec" Search \- Rust \- Docs.rs, https\://docs.rs/sd-jwt-payload/latest/sd\_jwt\_payload/trait.Hasher.html?search=std::vec 77\. Prior art: the work Phasal Matter builds on, https\://matter.phasal.science/prior-art 78\. MapLibre Native \- Interactive vector tile maps for iOS, Android and, https\://github.com/maplibre/maplibre-native 79\. Privacy Manifest Validation: The Complete iOS Guide, https\://appcompliance.io/blog/privacy-manifest-validation-ios/ 80\. How do you bypass Export Compliance in App Store Connect? \- PTKD, https\://ptkd.com/journal/how-to-bypass-export-compliance-in-app-store-connect 81\. App Review Guidelines \- Apple Developer, https\://developer.apple.com/app-store/review/guidelines/