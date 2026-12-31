# ADR-015 — Rules for enrolling independent participants

Status: Accepted 2026-12-31, when the maintainer accepted these five rules in the project thread
Date: 2026-12-31
Decision owner: repository maintainer

## Context and sources

SEC-02 package 2 could not start without answers to D6, D7, D9, D17 and D18 in the [open decisions](../SEC02_OPEN_DECISIONS.md). [ADR-014](ADR-014-independent-custody.md) remains proposed.

## Decision

1. **Approval (D6).** One approver who is not the Market operator admits each participant, after a private check for duplicate people.
2. **Recovery key (D7).** An offline recovery key is optional but recommended.
3. **Renewal (D9).** Certificates renew automatically if the agent, old device and new device keys all sign and the participant is not suspended.
4. **Software (D17).** Someone other than the Market operator signs the participant software.
5. **Key backup (D18).** No backup of the signing key at first. A lost key means human-approved replacement.

## Not decided here

Who the approver and software signer are. Certificate life, renewal time and overlap, which stay at the proposed 7 days, 72 hours and 24 hours until reviewed with package 3. How the duplicate check works and what it stores, which needs privacy advice before real people are enrolled. Who approves a succession (D5).

## Alternatives considered

Market-operator approval, a mandatory recovery key, manual renewal and a sealed seed backup. The [enrolment design](../PARTICIPANT_ENROLMENT.md) and [test results](../SEC02_OPEN_DECISIONS.md#technical-assumptions-now-tested) give the reasons.

## Consequences and limits

Losing a phone always needs a person to help. Nothing is implemented. Until a real independent approver and signer exist, tests may use synthetic ones but cannot claim independent custody.

## Validation

EN, DV and TH tests in the [test plan](../../development/SEC02_TEST_PLAN.md).

## Reconsider if

Restoring an agent key becomes safe, or approvers cannot keep up with enrolment.
