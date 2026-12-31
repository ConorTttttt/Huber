# Huber R05 / R05B — Research source index for engineering agents

**Source status:** Original research documents preserved verbatim on this branch. They are research inputs, **not approved architecture decisions or verified production functionality**.

| Report | Original document | Primary engineering area |
| --- | --- | --- |
| R05 — Geospatial Routing, Geocoding and ETA Engineering Research | [Huber R05 Geospatial Architecture Research.md](./Huber%20R05%20Geospatial%20Architecture%20Research.md) | GEO-02, road-network providers, routing and ETA |
| R05B — Live GPS, Authenticated Driver Presence and Private Real-Time Tracking Engineering Research | [Huber R05B Live GPS and Tracking.md](./Huber%20R05B%20Live%20GPS%20and%20Tracking.md) | GEO-03, RT-01, mobile location, privacy, holochain-moq reuse |

## Instructions for Claude Code and other engineering agents

1. Read **both original reports**, then inspect the latest actual repository code, approved ADRs and relevant open pull requests before implementing recommendations.
2. The source reports were compiled against Huber `fe96dfc7167fa1800d935faf995b2eb5d6fcc3a8` and holochain-moq `15d9fd39838fb8bc427a2483577719189d71fac6`; these are research snapshots, not permanent pins.
3. R05B explicitly states that Gemini **could not directly retrieve current source files** for either repository. Its proposed Rust types and APIs must be checked against real code, not copied blindly.
4. R05 and R05B recommend **Valhalla 3.8.3**, while the GEO-02 experimental infrastructure work in PR #31 uses **3.9.3**. Reverify provider versions and API compatibility.
5. R05B mentions an older possible holochain-moq Holochain 0.7.0 dependency; the actual holochain-moq `Cargo.lock` inspected on 31 December 2026 contained Holochain and HDK **0.7.3**. Huber's Holochain 0.7.2 compatibility remains to be tested.
6. `holochain-moq` has useful live-transport/admission implementation, but its current README still describes the full relay service and NAT traversal as incomplete. Do not publish ride-specific tracking metadata through its public Holochain DHT advertisements.
7. Pre-booking driver locations should not be broadly disclosed; live ride telemetry must remain off the public Holochain DHT, short-lived and authorised.
8. The Rust Market retains **exclusive booking authority**. Neither GPS nor live transport decides confirmation, cancellation, completion, holds or settlement.
9. PR #28's SEC-02 threat model documents **unsigned participant-sensitive ride commands**. Treat this as a blocker for any independent real-user rollout.
10. R05B's device-performance thresholds, encryption proposals, tracking grants, revocation guarantees and privacy policies require independent tests and the relevant maintainer approvals.

## Existing related GitHub work

- [PR #31 — R05 integration and GEO-02 benchmarks](https://github.com/ConorTttttt/Huber/pull/31) already introduces the **same original R05 document** alongside experiment and benchmark changes. Coordinate its merge so there is a single canonical R05 file, not competing edited copies.
- [PR #27 — AUTH-01 WP3](https://github.com/ConorTttttt/Huber/pull/27)
- [PR #28 — SEC-02 WP1](https://github.com/ConorTttttt/Huber/pull/28)
- [PR #29 — MOBILE-01 feasibility](https://github.com/ConorTttttt/Huber/pull/29)
- [PR #30 — REL-01 WP2](https://github.com/ConorTttttt/Huber/pull/30)

**Suggested sequence:** Stabilisation/integration and research intake; independent road-routing benchmark; holochain-moq audit; isolated GEO-03/RT-01 synthetic foundations; security-reviewed grant/transport implementation; controlled real-device testing. Keep reports separate from their eventual decision records.
