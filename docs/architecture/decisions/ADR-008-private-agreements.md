# ADR-008 — Conditional signatures and private ride evidence

Proposed for maintainer review on 2026-12-19. The scope is local development.

## Context and sources

[ADR-002](ADR-002-booking-coordination.md) requires exclusive allocation. HC-02 demonstrated signed conditional evidence. HC-03 exposed rollback risk. GEO-01 owns a short exclusive reservation before confirmation.

## Decision

Retain that hold while both agents sign the [same required outcome](../RIDE_AGREEMENT_PROTOCOL.md). Market verifies, commits and seals. Block travel until both participants verify and acknowledge private retention. See [trust boundaries](../HOLOCHAIN_APPLICATION_INTEGRATION.md).

## Alternatives considered

Committing before signatures can leave an unwilling participant booked. Asking for both signatures before the hold allows the candidate to disappear while negotiating. A public DHT lock cannot establish exclusive allocation during a partition. Full source-chain storage makes private itinerary retention difficult to limit.

## Consequences and limits

A participant can delay a hold until expiry or indefinitely block progress after commitment by withholding retention. Recovery needs the original authority history and credentials. There is no in-place migration of unsigned rides. Keep separate state for each mode. To roll back the application, stop the bridge, preserve its entire directory for recovery and return to GEO-01 with its own database. Never downgrade a signed database or reassign its outstanding rides.

## Validation and reconsideration

[Local tests](../../development/INT02_IMPLEMENTATION.md) cover partial delivery and restarts. Approval for wider use remains open. Revisit the ordering and custody model before introducing independent devices, permanent participant loss, new quote semantics, remote authorities or settlement.
