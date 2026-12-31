# SEC-02 — independent credential custody and recovery

Status: **Proposed**. Package 1 is a [design for review](../SEC02_WP01_DESIGN.md) with [decisions still open](../../architecture/SEC02_OPEN_DECISIONS.md). Depends on: AUTH-01, because a decision to release a hold must not be reversible by a restore. Addresses findings H3 and H4.

## Problem

- One host administrator can read every participant's keys and act as any of them.
- A lost Holochain signing identity cannot be recovered.
- If a participant never returns, both holds stay forever.
- Participant and Market certificates last seven days and nothing renews them.
- Anyone with the network seed can join the DNA.

## Goal

A participant run by someone else, on another machine, cannot be impersonated by the Market operator. A lost identity has a documented successor. A stuck hold can be released once, by an authorised independent person.

## Out of scope

Legal identity checks, driver licensing, phone hardware keys (MOBILE-01), automatic release by timeout, and a real safety team.

## Design

1. **Remote enrolment.** The participant creates its keys locally and sends a signed request: agent key, certificate fingerprint, market, nonce and expiry. The request proves possession of both keys. The operator compares a short fingerprint through another channel, then approves. No private key or seed leaves the participant.
2. **Membership proof.** The DNA requires a proof signed by the marketplace for that agent key. This changes the integrity zome and the DNA hash. Revocation still happens at the Market, because a join proof cannot be recalled.
3. **Identity succession.** A new key gets a new chain. A succession record names old key, new key, slot, effective epoch, reason and approver. The Market stores it through AUTH-01. Old agreements verify against the old key. Unfinished obligations move to the successor and are never erased. After suspected theft, a signature by the old key alone is not enough.
4. **Adjudication.** Add one Rust transition, `Resolve`, accepted only with a signature from a pinned adjudicator key:
   - bound to market, epoch, ride, revision, decision and case digest
   - applied at most once, and only from phases where a release is allowed
   - refused if the adjudicator is a party to the ride or the Market signer
   - never triggered by time

   A ride where travel may have started needs evidence that it physically ended. Settlement stays blocked.
5. **Certificate renewal.** Overlapping certificates with a stated window, for participants and the Market. Expiry during a ride must not lose the hold or the session's evidence.
6. **Recovery envelope.** Keep the current encrypted vault export. Add an authenticated signature over the archive, so swapping both files is detected.

## Decisions needed first

| Question | Who |
|---|---|
| Who may adjudicate, and is one person enough? | Maintainer. Recommend two approvals for a ride in progress |
| What evidence shows a ride ended safely? | Maintainer with safety advice, before any code for that case |
| Who approves identity succession? | Maintainer. Recommend not the same person who receives the new key |

## Work packages

1. Threat model and written policy for the three questions.
2. Signed enrolment and a two-host test setup.
3. Certificate renewal.
4. `Resolve` transition in `huber-core` and `int01`.
5. Succession records.
6. Membership proof. Last, because it changes the DNA.

The [design](../SEC02_WP01_DESIGN.md#work-packages-from-here) splits packages 2, 4 and 5, and proposes one addition: a participant signature on **every** ride command. Today only consent and retention are signed.

## Acceptance tests

- Two machines with different administrators. From the Market machine, attempts to read a participant's keys, forge consent or retention, and enrol a substitute all fail.
- Enrolment requests that are altered, replayed, expired or for another market are refused.
- A participant is lost at **every** ride phase. The result matches the [recovery table](../../architecture/AGREEMENT_RECOVERY.md#sec-01--permanent-participant-loss). No hold is released without `Resolve`.
- `Resolve` that is replayed, stale, for another ride, self-signed or from a revoked adjudicator is refused. After a valid one, the other party can book again.
- Succession: old evidence verifies, the old key can no longer consent, and the successor cannot book while an obligation is open.
- Certificates renew during a live ride.
- An agent without a valid proof cannot join.

## Risks

Social engineering of recovery, adjudicator collusion or absence, and passenger safety if a hold is released wrongly. Software cannot settle these alone. Two machines owned by one person do not demonstrate independent custody.

## Rollback

Packages 2 to 5 can be disabled without invalidating agreements, but recorded resolutions and successions must be kept. Package 6 starts a new DNA network.
