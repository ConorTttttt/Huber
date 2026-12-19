# ADR-HC01 · Experiment with privately retained bilateral evidence

**Proposed for review.** Applies only to experiments/hc01. Complements [ADR-002](../../docs/architecture/decisions/ADR-002-booking-coordination.md), [ADR-003](../../docs/architecture/decisions/ADR-003-location-privacy.md) and [ADR-006](../../docs/architecture/decisions/ADR-006-realtime-transport.md).

## Context and choice

R01 motivates agent-owned agreements. R02 questions unilateral driver locks. R03 separates joint allocation from private fulfillment and warns that each per-ride capability or private chain write adds observable metadata. R04 makes lifecycle and recovery physical-device questions. R05 is outside this experiment.

Keep the external authority responsible for atomic driver, request and passenger allocation. Use one DNA with one public policy reference. Retain each party's copy of a signed agreement and driver completion statement in private entries only to measure recovery and exposure. Use a single receive grant per agent and remote signals for bounded proposal and acknowledgement probes. Select independent processes over Sweettest for this run to exercise release packaging, Lair, WebSockets and actual process restart. No license or hosting decision follows.

## Alternatives and consequences

- Public agreements or passenger-authored completion proofs would disclose associations. Even the private-entry variant reveals activity and hashes. Prefer a protected local vault and outbox for production evidence until a need for publicly observable actions is justified.
- Gossip cannot grant booking exclusivity. A successful retain operation records evidence on one chain only. Two unilateral commits are not atomic countersigning. A lost response requires an authority outcome lookup and acknowledgement protocol.
- Per-trip grants add linkable activity. The unrestricted receive endpoint here admits arbitrary attempts and is unsuitable for a pilot. Check prior authorisation, bounded work, abuse limits and revocation before production. No network grant permits signing, persistence or history.
- Best-effort signals need retries. Never derive a completed ride, release or payment from signal delivery. Keep MoQ optional behind RealtimePort for transient data with separate scoped access.

## Next integration experiment

In a separate adapter consume the Phase 1 core's immutable market, quote and request plus a real confirmed outcome and monotonic fence. Define a versioned private transcript with explicit asset, precision, expiry units, unpredictable nonce, party roles, market and authority domain. Version the integer widths and clock conversion explicitly. The toy request is u32, the simulator uses u64 and simulation seconds are not Unix milliseconds. Add Rust and client golden vectors before exchanging signatures. No HDK dependency belongs in huber-core.

Test both participant journals with a dropped acknowledgement, forked client, duplicate completion and one-sided failure. Compare observable actions against a vault-only baseline before choosing persistence. Preserve completed-unpaid status. Retire HC-01 by removing its isolated workspace and disposable lab data.
