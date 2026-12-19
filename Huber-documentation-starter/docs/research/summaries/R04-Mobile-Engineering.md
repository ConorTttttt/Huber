# R04 — mobile Holochain engineering

Source: *Huber Mobile Holochain Engineering.pdf*, 69 PDF pages, December 2026.

## Recommended direction
Native Android Kotlin/Compose and iOS Swift/SwiftUI over a shared Rust core with a coarse UniFFI interface; candidate embedded single city DNA and local SQLCipher vault with a pre-designed non-custodial remote-conductor fallback (pp. 1–14, 62–64). This updates the earlier R01 Tauri-first and R02 dual-DNA approaches. The existing web UI remains useful as a simulator, design reference and implementation surface; do not delete it in anticipation of native shells.

- Shared pure protocol types and state machines, isolated runtime adapter, vault and FFI boundary (pp. 14–21).
- Android driver shift foreground/location lifecycle; iOS execution and notification limitations; explicitly visible push wake-ups and graceful fallback (pp. 22–27).
- Device-bound key sealing and private vault; preserve custody, recovery and encryption boundaries (pp. 28–29, 35–37).
- Separate best-effort realtime location from reliable trip events; direct delivery with a bounded encrypted mailbox for recoverable messages where appropriate (pp. 30–38). Latest-only GPS must not become a durable movement history.
- MapLibre Native and Ferrostar are candidate mobile map/navigation components; verify versions, platform support and dependency licences first.
- Proposed dependency and mobile distribution/licensing analysis (pp. 38–41); not a legal conclusion.
- Physical-device MBENCH experiments and minimal mobile PoC (pp. 42–50); implementation backlog and risks (pp. 51–61).

## What remains unproven
The report's RAM savings, battery, bandwidth, cold-start, RTT and reliability targets are estimates/proposed gates. A stage of bounded coordination modelling does not establish actual handset survival, background processing, remote-signing interoperability, OS approval or device security. Benchmark on real low-memory devices with process death, lock screen, intermittent networks and foreground/background shifts. Check store policies and legal obligations independently.

## Engineering use
Implement the shared domain, adapter contracts and deterministic simulator in the existing repo first. Next prove minimal real Holochain integration on desktop and build diagnostic native shells. Decide embedded vs remote placement only after measured benchmarks and licensing review. See [ADR-004](../../architecture/decisions/ADR-004-mobile-platform.md).
