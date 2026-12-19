# R01 — foundational architecture: engineering digest

Source: *Holochain Ride-Hailing Architecture.pdf*, 103 PDF pages, December 2026. References below are PDF page numbers (1-based). This digest summarises report claims, not independent verification.

## Useful findings
- The familiar ride-hailing lifecycle is decomposed across 22 stages, from onboarding and availability to price, dispatch, pickup, trip completion, settlement and ratings (pp. 15–28). Use it for user journeys and the test catalogue.
- Conventional systems separate real-time spatial caches, durable transactions and analytical streams (pp. 29–34). This motivates a hybrid split rather than synchronising every signal through a chain.
- Sequential ETA-ranked matching is the simplest baseline to compare against batching and distributed matching; spatial cell search only narrows candidates (pp. 35–42). Compare H3, geohash and S2 before production.
- The recommended Architecture D combines city Holochain networks with replaceable geo/push, maps/routing, payments and human-operated safety services (pp. 45–54).
- The report favours H3, MapLibre, Protomaps and Valhalla and discusses privacy-sensitive location cadence (pp. 40–44). Treat quantities and resolution/cadence settings as starting hypotheses.
- It catalogues data boundaries, mobile constraints, payment options, safety and cooperative examples (pp. 60–80), MVP features and engineering metrics (pp. 81–88), risks and questions (pp. 89–92).

## Superseded or unproven
- Driver-only local source-chain locks (pp. 55–59) are insufficient for the complete booking invariant; follow R03 instead.
- Dual-DNA/private-vault design and earlier Tauri-first mobile proposal (pp. 68–71, 83–84) have been revised by R03/R04.
- Proposed targets and modelled DHT storage, battery, latency and economics are not measured Huber performance. Holochain version, OS and regulatory claims require fresh verification.

## Engineering use
Translate ride stages into domain state transitions and acceptance tests, design the off-DHT presence port, preserve basic rider/driver journeys, and defer pooling, scheduling and payment complexity. See [ADR-001](../../architecture/decisions/ADR-001-hybrid-architecture.md), [ADR-003](../../architecture/decisions/ADR-003-location-privacy.md) and [roadmap](../../development/ROADMAP.md).
