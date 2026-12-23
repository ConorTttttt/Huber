# ADR-002 — Atomic fenced booking authority

Status: **Proposed** (2026-12-19). Sources: R03 pp. 1–6, 16–28, 33–37; supersedes reliance on R01 local locks and R02's incomplete witness model.

## Context
Simultaneous acceptance, cancellation, expiry, process death or delivery failure can leave driver and passenger with inconsistent states. Eventually consistent discovery or DHT knowledge is not sufficient exclusivity.

## Decision
Define a BookingPort backed initially by deterministic atomic test state. Treat each real market witness as authoritative for joint driver/request reservations and commits; enforce one-active-request per passenger policy across request IDs and devices. Durable outcome lookup, monotonically fenced leases, idempotency and authorised terminal transitions are required. Store verified agreement and events locally. Do not make new commitments when authority unavailable.

After simulator proof compare OpenRaft, etcd and transactional alternatives; require a linearizable design with failover/fencing. Do not implement distributed consensus from scratch.

## Alternatives
Per-driver DHT/source-chain locks, cache-based expiry, pure countersigning, or unfenced DB writes cannot establish full invariant under failures. Simple single service is acceptable for lab work, not assumed highly available in production.

## Acceptance gate
Rerun the bounded formal model, extending it for passenger active request semantics; property tests with competing drivers/requests, duplicate/delayed messages, cancellation/commit race, process restart, stale epoch, write uncertainty and offline authority. A single violation blocks real booking. Run real storage/failover tests before a distributed backend designation. Confirmed trips may continue offline but never be silently reallocated on lease expiry.

## Reconsider if
A tested alternative offers equivalent atomicity, auditability, operational simplicity and replaceability.

## Phase 1 experiment

The serial simulator fixes one driver per request and takes acceptance as intent before reserving. It can therefore decline an offer without holding the driver. Contention is resolved at reservation and the losing intent has no authority. Revisions reject delayed commands and checkpoints preserve committed outcomes. This simplifies testing at the cost of no rotating offers, durable log or writer succession. A true epoch and atomic storage tests remain acceptance gates. See [system boundaries](../SYSTEM_ARCHITECTURE.md).
