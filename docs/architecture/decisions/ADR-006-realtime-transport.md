# ADR-006 — Replaceable private realtime transport

Status: **Proposed** (2026-12-19). Sources: R04 pp. 30–38 and holochain-moq README.

## Decision
Separate transient, scoped live position updates from durable ride events. Implement a simple synthetic latest-value adapter first. Compare authenticated WebSocket or Holochain Direct Signals where supported against optional MoQ (QUIC) using the existing holochain-moq project. Keep client session scope, expiry, access revocation, freshness and degraded/offline indicators provider-independent. Use OS-appropriate push for notification and an authorised bounded delivery path for durable events.

## Alternatives
MoQ-first lock-in before testing; persistent DHT GPS; or relying on push/stream as reliable booking commit. Not selected. Avoid unnecessary media features.

## Consequences and tests
A non-delivered position is tolerable with visible staleness; a lost authoritative commit must be recovered from durable storage. Measure latency, loss, reconnect, latest-only semantics, access expiry and mobile lifecycle with identical synthetic event sources. Require real-device and relay/NAT evidence before production selection. See [reuse assessment](../REUSE_ASSESSMENT.md).

## Maintainer decision, 2026-12-31: MoQ deferred

RT-01 starts with a WebSocket relay. MoQ is not built now. The [source audit](https://claude.ai/artifact/Kpm88ThTGFCeMoT7iLiV3d) gives the reasons: no relay server exists, and a driver's phone would have to accept incoming UDP.

**Reopen if** tests on real phones show that WebSocket reconnects too slowly. No limit for "too slowly" is set yet, so set it before those tests.

This settles only the order of work. The rest of this ADR stays **Proposed**, and so does R05B's wider change to it, including its encryption and grant design. Holochain signals remain a possible comparison.
