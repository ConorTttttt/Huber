# Architecture decision records (ADRs)

Most are proposed decisions for maintainer review. The status column shows which are accepted. None is an implementation claim. They capture initial working boundaries and the experiments that must validate them.

| ADR | Decision | Status |
|---|---|---|
| [001](ADR-001-hybrid-architecture.md) | Hybrid agent-centric control/accountability and regional services | Proposed |
| [002](ADR-002-booking-coordination.md) | Atomic fenced booking authority | Proposed |
| [003](ADR-003-location-privacy.md) | Off-DHT presence and data minimisation | Proposed |
| [004](ADR-004-mobile-platform.md) | Retain web prototype; shared Rust, native candidate | Proposed |
| [005](ADR-005-geospatial-stack.md) | Geospatial ports and open-source candidate stack | Accepted for experiments and synthetic demonstrations only |
| [006](ADR-006-realtime-transport.md) | Replaceable realtime transport; MoQ experiment | Proposed |
| [007](ADR-007-payments.md) | Explicit simulated settlement and payment port | Proposed |
| [008](ADR-008-private-agreements.md) | Conditional signatures and bilateral retention for local rides | Proposed |
| [009](ADR-009-participant-custody.md) | Participant containers, device revocation and loss handling | Proposed |
| [010](ADR-010-main01-baseline.md) | Consolidate the application by merge, keep experiments pinned | Accepted |
| [011](ADR-011-booking-holds.md) | Classify booking holds in core | Proposed |
| [012](ADR-012-runtime-diagnostics.md) | Opt-in runtime diagnostics that never record content | Proposed |
| [013](ADR-013-signed-authority-head.md) | Sign one linked head per authority commit | Proposed |
| [014](ADR-014-independent-custody.md) | Human-approved recovery under one booking authority | Proposed |
| [015](ADR-015-enrolment-rules.md) | Rules for enrolling independent participants | Accepted |
| [016](ADR-016-mobile-ffi.md) | UniFFI over a read-only mobile library | Proposed |
| [017](ADR-017-separate-witness.md) | Check participant signatures in a separate witness | Proposed |
| [018](ADR-018-separate-cargo-workspaces.md) | Keep three crates out of the root Cargo workspace | Proposed, in effect |

[#45](https://github.com/ConorTttttt/Huber/pull/45) reserves 019. The next free number is **020**. Add the row here in a separate documentation change after an ADR merges, so that feature branches do not conflict. Numbers inside research reports are the reports' own and do not refer to this table.

## Decision lifecycle

Proposed → Accepted (maintainer approval and rationale recorded) → Implemented → Verified (evidence) or Superseded/Rejected. An accepted decision can still have unresolved implementation gates. Record author/date, decision, context, alternatives, trade-offs, test evidence and reconsideration criteria. Never rewrite an accepted ADR to erase history; create a superseding one.

## Template for next ADR

```markdown
# ADR-00X — Title
Status: Proposed
Date:
Decision owner:
## Context and sources
## Decision
## Alternatives considered
## Consequences and limits
## Validation / acceptance gate
## Reconsider if
## Approval / evidence
```
