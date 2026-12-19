# ADR-006 — Replaceable private realtime transport

Status: **Proposed** (2026-12-19). Sources: R04 pp. 30–38 and holochain-moq README.

## Decision
Separate transient, scoped live position updates from durable ride events. Implement a simple synthetic latest-value adapter first. Compare authenticated WebSocket or Holochain Direct Signals where supported against optional MoQ (QUIC) using the existing holochain-moq project. Keep client session scope, expiry, access revocation, freshness and degraded/offline indicators provider-independent. Use OS-appropriate push for notification and an authorised bounded delivery path for durable events.

## Alternatives
MoQ-first lock-in before testing; persistent DHT GPS; or relying on push/stream as reliable booking commit. Not selected. Avoid unnecessary media features.

## Consequences and tests
A non-delivered position is tolerable with visible staleness; a lost authoritative commit must be recovered from durable storage. Measure latency, loss, reconnect, latest-only semantics, access expiry and mobile lifecycle with identical synthetic event sources. Require real-device and relay/NAT evidence before production selection. See [reuse assessment](../REUSE_ASSESSMENT.md).
