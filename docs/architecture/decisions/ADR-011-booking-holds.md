# ADR-011 — Classify booking holds in core

Status — Proposed for AUTH-01 WP1 review

## Context and decision

The driver lists in INT-01 and core diverged on disputes and unsynced completion. Under [ADR-002](ADR-002-booking-coordination.md), derive both participants' holds from phase and sync debt in core. Match every phase explicitly so adding a phase requires a decision. Keep the one-open-request check in the coordinator and joint acquisition in the state machine. A late dispute cannot displace a newer reservation.

## Alternatives and consequences

Separate lists already drifted. Persisting another flag in the JSON snapshot would add a consistency obligation. Deriving the classification preserves the stored and signed formats. Scans remain linear. An unresolved dispute or lost participant may block both parties indefinitely.

## Gate

See the [matrix and verification](../../development/AUTH01_IMPLEMENTATION.md). Revisit when WP2 backs the rules with unique transactional rows, or when SEC-02 defines adjudication. This decision gives no protection against database rollback.

## WP2 addendum — SQLite enforcement

Proposed for review. Persist the [format 2 projection](../../development/AUTH01_STORAGE.md) under BEGIN IMMEDIATE. The authority derives hold rows from the shared classification, validates them on every load and uses unique passenger and driver constraints as a second line of defence. A nullable driver represents passenger-only admission. Keeping membership in Rust avoids embedding another phase list in partial indexes or triggers. The alternative of retaining just the JSON checkpoint would leave SQLite unable to enforce party uniqueness directly.

This preserves the existing transaction boundary and replay contract at the cost of reading every ride. Revisit loading strategy with larger measured workloads. A complete restore still defeats exclusivity. Independent retention requires the later signed-history work.
