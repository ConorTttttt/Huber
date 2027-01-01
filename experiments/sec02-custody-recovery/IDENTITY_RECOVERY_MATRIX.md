# Identity recovery and device replacement

Status: **proposed rules. None is implemented or approved.** Today nothing can be recovered: a lost agent key stops that person for good and holds stay. Per-phase results are in the [package 1 matrix](../../docs/architecture/RECOVERY_MATRIX.md). Findings P1 to P7 are in the [threat analysis](THREAT_ANALYSIS.md#findings).

**D19** (may the operator suspend) and **D20** (who approves a new certificate) are open. The tables do not assume an answer. **D5** (who approves a succession) is also open, so its thresholds below are the proposal.

## Rules for every case

1. Restricting needs one authorised signature. Restoring needs independent people.
2. Holds belong to the participant **number**. A new key inherits them and cannot drop them.
3. A successor with an open ride cannot book, drive or appear as a candidate.
4. No vault, recovery file, receipt, number or email proves identity. A recovery key supports a claim and never decides one.
5. An agreement is checked against the key that signed it. Ending a key does not weaken what was committed before.
6. The old key ends at a history sequence, not at a time on someone's clock.
7. If evidence, approver, history or floor is missing, nothing changes and holds stay.
8. If anyone may be travelling or in danger, welfare comes before identity.

## Who decides, and which keys count

| # | Case | Evidence required | Approvers | Keys trusted | Identity revoked |
|---|---|---|---|---|---|
| 1 | Lost phone | Report through a contact recorded at enrolment. A person checks identity. **Treat as theft until shown otherwise** | Suspend: one. Succeed: two, or one plus the recovery key if theft is ruled out | Old key for history only | Device and agent key, at succession |
| 2 | Destroyed phone | As 1, plus something that shows destruction. The claim alone does not lower the threshold | As 1 | As 1 | As 1 |
| 3 | Forgotten credentials | Which one? Session code: reissue locally. Device key: D20. **Agent key password: same as a lost key**, even with the phone in hand | None for a session code. Otherwise as 1 | Agent key, only if it can still sign | Only what cannot be opened |
| 4 | Compromised key | Any credible sign. No proof needed to suspend | Suspend: one. Succeed: **two**, recovery key not enough | None, from the suspected time. Earlier signatures are marked disputed, not undone | Agent, device and recovery key if stored together |
| 5 | Old device found again | Where it was, and whether it was unlocked | Already succeeded: none, it stays ended. Only suspended: an independent reinstatement | If succeeded: never again. If reinstated: **only signatures made after** (P3) | Stays revoked after succession |
| 6 | Replacement device | New possession proofs and comparison code. Agent keys are never copied, so this is a new key | As 1. Only the device key changed: **D20, refused until decided** | New keys, after commit | Old device and agent key |
| 7 | Driver is booked | As the cause above, plus the open ride listed in the statement | As above. Different people from any release of that ride | New key may read and give statements | As above |
| 8 | Passenger mid-journey | **Find the person first.** Then as above | As above, after welfare | Objection from the old or new key is recorded, never an arrival | As above |
| 9 | Both unavailable | Separate evidence for each person | Separate succession for each. Release needs two approvers | None can act | Each, separately |
| 10 | Market operator gone | Proof of who now runs the relay | Roster and witness admin. No rule exists yet | All participant, approver and witness keys | The Market's TLS certificate |
| 11 | Witness restored to older history | The `Rollback` or `Fork` record and newest signed head anyone holds | Nobody may resume today. Decision M9 | Signatures stay valid. The **history** is not trusted | None, until the true history is known: an ended key may look active |
| 12 | Own history floor unavailable | The device says `Missing` or `Corrupt`. A newer signed head from an approver or the other party | One approver, proposed | The person's keys are unaffected | None |

## What happens to bookings

| # | New bookings | Existing holds | Old agreement still verifies | Audit trail | If something is missing |
|---|---|---|---|---|---|
| 1, 2 | No, until succession commits and nothing is open | Offers and pending reservations cancel. Confirmed rides freeze, both held | Yes, by the other party, or from any copy of the evidence | Report, suspension, claim, notices, approvals, outcome | Stays suspended |
| 3 | Yes for a session code. Otherwise as 1 | As 1 | Yes. Lost vault key: fetch the evidence again and verify it | Which secret, and who confirmed | As 1 |
| 4 | No | As 1 | Yes, with a disputed mark from the suspected time | As 1, plus suspected time and what was signed since | Stays suspended |
| 5 | Only if reinstated | Unchanged | Yes | Where found, condition, decision | Old device stays refused |
| 6 | No, until commit, then only if nothing is open | Unchanged and inherited | Yes, against the old key. The app needs a verifier outside the zome, which accepts only its own agent | Old and new fingerprints, approver, starting floor | Old device stays ended, new one not active |
| 7 | **No.** The number is busy, so no second driver appears | Both stay | Yes | Obligation list in the signed statement | Statement refused as `Stale` if a ride is left out |
| 8 | No, for either person | Both stay. Never released by succession | Yes | Welfare log, kept outside the ledger | Escalate to a person |
| 9 | No | Both stay | Yes, from the witness or any vault | Two separate cases | Holds stay with no time limit |
| 10 | No | Stay. Travel continues, steps queue | Yes, without the Market | Who replaced the relay, old and new pin | No bookings |
| 11 | **No**, and no succession, release or reinstatement | Keep every hold any signed evidence shows | Yes. The signatures do not depend on the store | Both conflicting heads, kept | All stays stopped |
| 12 | No, on that device | Stay at the witness | Yes | Source of the new floor and approver | Device stays stopped. Never recreate a floor silently |

## Replacing a device

```mermaid
stateDiagram-v2
  Active --> Suspended: one signature
  Suspended --> Claimed: new keys, possession proved
  Claimed --> Claimed: objection raises it to two approvers
  Claimed --> Suspended: refused
  Claimed --> Restricted: approved, ride still open
  Claimed --> Active: approved, nothing open
  Restricted --> Active: last ride closed
```

1. **Suspend.** Pending offers cancel. Confirmed rides freeze.
2. **Create new keys** on the new device, and send a `succeed` request naming the existing number.
3. **Notify** the old device, the other party and every recorded contact. Waiting never approves anything.
4. **Approve.** The statement names both keys, all open rides, and the history the approvers saw.
5. **Commit once.** In one transaction the old key ends, the new one starts, and every hold stays.
6. **Start the floor.** Copy a signed head from the approvers or the other party to the new device *before* first contact. Otherwise it believes whatever it is shown (P7).
7. **Evidence.** Restore the vault or fetch evidence again. Neither gives the device any right.

### Why no second available driver appears

| Path | Control | State |
|---|---|---|
| Old and new key both active | One current key version per number | The store accepts only version 1 today (P6) |
| New key, same number, old ride open | Unique hold per number, and busy drivers are left out of search | Implemented |
| Same person, new number | Duplicate check by the approver | Proposed, and it can fail |
| Old key's delayed step | Key version is signed into every command | Version check implemented. Ending a version is not |
| Restored witness revives the old key | Floors held by participants and approvers | PR #45, participants only |

### Lifting a suspension without a new key

P3 means this is not harmless. Three ways to invalidate earlier signatures:

| Option | For | Against |
|---|---|---|
| **New key version, same agent key** | Every signed command already names the version. No signed format changes | The store requires unique agent keys, so it needs the new store format. `Retain` must be re-signed under the new version |
| Raise the revision of open rides | Simple | Breaks a ride in Recording, whose `Retain` is fixed to revision 5 |
| Never reinstate, always succeed | Safest after a theft | Heavy for a false alarm, and blocks an open ride |

Recommended: the first for a false alarm, the third whenever the device was out of the owner's control.

## Limits

- Identity checking is human work and can be fooled.
- A genuine signature made before the report cannot be told from a thief's.
- Recovery proves nothing about where anyone is. It never ends a ride.
