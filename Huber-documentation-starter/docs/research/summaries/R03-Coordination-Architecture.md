# R03 — Minimum Viable Coordination Architecture (MVCA)

Source: *Huber Holochain Coordination Architecture.pdf*, 46 PDF pages, December 2026.

## Recommended change
R03 supersedes R01 and R02 coordination approaches with four clearly separate subsystems (pp. 1–6, 9–15):
1. Ephemeral, eventually consistent discovery/presence edge (Valkey candidate).
2. Regional linearizable witness: atomic driver and request exclusivity, fenced epochs, expiry, signed durable commit/termination outcomes; OpenRaft candidate, etcd or a properly fenced transactional database alternative.
3. Bilateral agreements and signed offline-capable events in an encrypted local SQLCipher vault with local keys.
4. Minimal shared accountability/reputation data in a single city DNA, zero-arc phones with available infrastructure peers as a candidate topology.

R02's per-driver model misses passenger/request contention. R03 requires both resources to participate in one authoritative atomic transition (pp. 2–3, 16–27). Also establish one-active-request semantics for a passenger across distinct request IDs; this is a Huber implementation guard to test, not assumed from the report's bounded request model.

## Evidence and limits
R03 reports model exploration of a revised HuberFencedBookingV2, including 349,056 states in one two-driver/one-request configuration and zero modelled safety violations in the listed bounded runs (p. 28). This is **report-claimed bounded analysis**, not independently reproduced here. It assumes an atomic witness log and does not prove Rust fidelity, partition recovery, mobile behaviour, privacy, or production readiness. Reproduce the model and VEXP-01–06 (pp. 33–37) before relying on it.

## Implementation implications
- Distinguish offers, reservation, commit certificate, bilateral agreement, trip events and settlement. Persist the epoch/high-water mark and outbox before sending.
- Fail closed on new confirmations during witness unavailability/uncertain state; show uncertainty rather than confirm offline. Reconcile authoritative state after reconnect.
- Confirmed trips may continue within an offline-authorised state machine; termination/dispute handling must free availability only when authorised.
- Avoid public passenger authorship, PII and per-trip public capability records if they undermine privacy. Minimise shared records; investigate linkage and revocation rather than assuming cryptographic anonymity (pp. 3–6, 13–17, 29–32).
- Use a deterministic in-process witness and fault tests first; select actual regional store after comparing operational costs and proving invariants.

References: formal state machine pp. 16–28; proposed zomes and entries pp. 29–32; backlog pp. 38–45. See [ADR-002](../../architecture/decisions/ADR-002-booking-coordination.md).
