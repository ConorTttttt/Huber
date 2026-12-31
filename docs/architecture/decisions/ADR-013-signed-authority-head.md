# ADR-013 — Sign one linked head per authority commit

Status: Proposed for AUTH-01 WP3 review
Date: 2026-12-31

## Context

[AUTH-01](../../development/specs/AUTH-01.md) needs a history that a separate witness and its clients can compare. [ADR-011](ADR-011-booking-holds.md) already commits bookings and outcomes together. The v2 ride agreement is frozen.

## Decision

- Every commit that changes a booking row or journals an outcome appends exactly one head. It is signed and stored in that same transaction.
- A head's digest excludes the caller's nonce. The nonce is signed in a separate message, so reading never changes history.
- The state digest covers the mutable rows. Outcomes are bound one per head through the chain, so a commit does not rehash the journal.
- The new domain `huber.head` version 1 lives in its own crate, `huber-authority`. The v2 protocol crate is untouched.
- A store with history is SQLite format 3. It is created only by an explicit call. Formats 2 and 3 refuse each other and neither is converted.

## Alternatives

- **Add the tables to format 2.** Every existing store would stop opening, or need a migration that nobody approved.
- **Keep heads in a second file.** The booking and its head could then commit separately.
- **Put the nonce in the chained head.** Two readers would produce two competing versions of one revision.
- **Hash all outcomes into each state digest.** Commit cost would grow with the whole journal.

## Consequences

Any commit makes every other writer's expected head stale, so unrelated commands also contend. Opening a store verifies its full history, and outcome proofs grow with history length. A signature proves origin only. A restored store still signs a valid fork.

## Gate

Revisit before WP4 connects a process to it, with measured history sizes and a paging design. Key rotation needs its own authorised head transition in WP5.
