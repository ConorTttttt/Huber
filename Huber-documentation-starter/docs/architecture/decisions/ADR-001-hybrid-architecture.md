# ADR-001 — Hybrid agent-centric architecture

Status: **Proposed** (2026-12-19). Sources: R01 pp. 45–54, R02 pp. 19–24, R03 pp. 1–15.

## Context
The DHT provides shared validation and verifiable authored data, not a global real-time dispatch lock or mobile OS wake mechanism. Ride-hailing has immediate coordination, mobile background, local operations and high-frequency location needs.

## Decision
Use agent-controlled keys/private agreements and minimal Holochain public evidence alongside replaceable regional discovery, booking, mapping and push services. Start with one local operator and a local testbed. Separate logical authority from ownership; allow independent markets and versioned interfaces.

## Alternatives
- Entirely P2P/DHT: appealing sovereignty; unproven booking and mobile responsiveness and unacceptable hot-state exposure.
- Conventional single corporate backend: simpler operational path; weak portability and user control if all truth and identity live there.
- Federated operators from day one: desirable direction; coordination, trust and interoperability complexity before basic ride flow works.

## Consequences and gates
Regional services remain an availability dependency. Define authority and trust boundaries; do not claim full decentralisation. Prove one market and a small real two-conductor minimal data flow before federation. Revisit if practical native capabilities or partner requirements alter boundaries. Maintain separation from transport and payment providers.
