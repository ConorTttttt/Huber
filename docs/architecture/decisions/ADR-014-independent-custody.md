# ADR-014 — Human-approved recovery under one booking authority

Status: Proposed
Date: 2026-12-31
Decision owner: repository maintainer

## Context and sources

[ADR-009](ADR-009-participant-custody.md) isolates participants under one administrator and leaves enrolment, succession and stuck holds open. Sources: [SEC-02](../../development/specs/SEC-02.md), HC-04 review policy, R03 and R04.

## Decision

1. Enrolment, succession, standing and resolution are signed statements committed by the retained booking authority. No second service can change a booking.
2. Holds stay with a permanent participant number. A new key inherits them and cannot shed them.
3. Every ride command carries its participant's signature, not only consent and retention.
4. Changing an agent key and closing a committed ride for an absent party always need independent people. Elapsed time never releases a committed ride.
5. Each approval binds marketplace, roster, exact state and expiry. The authority checks it. The marketplace digest binds the founding approvers and their approval policy.
6. Suspension needs one signature. Reinstatement needs independent approval.
7. No code decides that a journey ended safely. That path stays absent until a policy exists.

This does not choose who approves, how many approvals are needed or what evidence is enough. Those are [open decisions](../SEC02_OPEN_DECISIONS.md).

## Alternatives considered

- **Timed release, as R03 proposes.** Mistakes lost contact for a safe ending.
- **Operator override.** Simple, but gives one party control of every ride.
- **New participant number for a new key.** Drops open obligations.
- **Old key authorises its successor.** Fails after theft.
- **Separate adjudication ledger.** Two authorities could disagree about a hold.
- **Reuse `Completed` or `Cancelled` for a resolved ride.** Permits settlement, or hides possible travel.

## Consequences and limits

Holds may last a long time. Approvers must be recruited, separated by duty and covered for absence. A colluding threshold, or a Market operator who also controls the witness, can still cause harm. The feature cannot be enabled before AUTH-01 packages 4 and 5.

## Validation

The [test plan](../../development/SEC02_TEST_PLAN.md), including hosts with different administrators.

## Reconsider if

A safety adviser rejects the two-decision model, AUTH-01 adopts a different command boundary, or a later agreement version allows key succession inside a ride.
