# ADR-003 — Off-DHT presence and data minimisation

Status: **Proposed** (2026-12-19). Sources: R01 pp. 40–44, 60–67; R03 pp. 3–6, 13–17, 29–32; R04 pp. 28–38.

## Context
Location and movement history are sensitive and time-dependent. Public immutable replication, metadata and linkability are incompatible with routine presence updates and many privacy/retention needs.

## Decision
Keep coarse availability in a short-lived off-DHT index; exact coordinates are private and disclosed only to authorised consumers when needed for an active ride. Realtime transport is bounded and scoped. Private agreements/events are local encrypted vault candidates. Public records use an explicit, reviewed allow-list; exclude passenger identities and public passenger authorship when unlinkability is a requirement. Investigate rating proof design and correlation risk.

## Alternatives
Static geographic DHT indexing (useful for listings but inappropriate for live presence), public encrypted GPS records (persistent metadata and retention), or indefinite central history (unnecessary collection) are not adopted for MVP.

## Consequences and gates
Presence expiry means some unavailable results during connection gaps. Use freshness in matching and UI. Test expiry, permission expiry/revocation, no shared GPS or PII, public action/link metadata and logs using synthetic data. Verify backup and retention policy before pilot. Do not assert anonymous or legally compliant based solely on design.
