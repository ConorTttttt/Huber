# Identity succession and lost-device recovery

Status: **Proposed**. It adds the succession step that [credential revocation](CREDENTIAL_REVOCATION.md) leaves open, and uses the vault procedure in [device recovery](DEVICE_RECOVERY.md) unchanged. Exact bytes are in the [message formats](SEC02_MESSAGE_FORMATS.md).

## Two different procedures

| | Device recovery | Identity succession |
|---|---|---|
| Question | Is this the same agent key on working equipment? | Is this the same **person**, with a new key? |
| Decided by | Cryptographic proof, plus approval when the device key changed without the old one | People. Never automatic |
| Agent key | Unchanged | Replaced, on a new chain |
| Old agreements | Verified as before | Verified against the old key |
| Open rides | Continue | Stay held. The successor may read and give statements |

A program may complete the first. **No program may complete the second**, and no proof made only with the old key is enough after suspected theft.

## Which case applies

| Situation | Procedure | Approval |
|---|---|---|
| Certificate near expiry, device fine | Renew | None proposed |
| Device key lost or expired, agent key safe | Replace the device key | One approver |
| Device destroyed, sealed agent seed backup exists, no sign of theft | Restore the same agent, replace the device key | One approver, and the restore rule below. Not offered in the first version, [D18](SEC02_OPEN_DECISIONS.md) |
| Agent key lost, no backup | Succession, reason `lost` | See [D5](SEC02_OPEN_DECISIONS.md) |
| Theft, unlocked phone or unexplained activity | Suspend at once, then succession, reason `compromised` | Two approvers. The recovery key is supporting evidence only |
| Planned key change | Succession, reason `planned` | One approver, and no open obligation |
| Vault lost, keys safe | Recover evidence, no identity change | None |

If it is unclear whether a loss was a theft, treat it as theft.

**Seed restore is possible but not offered.** R04 proposes a sealed seed bundle. [Tests on Holochain 0.7.2](SEC02_OPEN_DECISIONS.md#v2-in-detail) restored the same agent from one, but only its public history, and the current `retain` function then fails. Until that is fixed and [D18](SEC02_OPEN_DECISIONS.md) allows it, a lost Lair store means succession.

**Restore rule**, if it is ever offered: use either the whole stopped data directory at its last action, or a seed made before installation plus recovery from peers. Sync before anything is written. The old device must never start again. An older copy forks the chain **by itself**, because starting the app writes to it. Holochain peers can notice a fork, but both copies keep signing, so the booking authority must refuse the retired device.

## Succession procedure

```mermaid
stateDiagram-v2
  Active --> Suspended: one authorised signature
  Suspended --> Active: independent reinstatement
  Suspended --> Claimed: enrolment with purpose succeed
  Claimed --> Suspended: objection or refusal
  Claimed --> Restricted: approvals commit, ride still open
  Claimed --> Active: approvals commit, nothing open
  Restricted --> Active: last open ride closed
```

1. **Suspend** the participant number. The next authority step already cancels an offer or a reservation that is not yet confirmed. Confirmed rides freeze with both holds.
2. **Check welfare first** if any ride may be in progress. Identity work waits. See [emergencies](ADJUDICATION_POLICY.md#emergencies-and-manual-review).
3. **Claim.** The claimant enrols new keys with purpose `succeed` and the existing participant number. The claim itself grants nothing.
4. **Notify** the old device, the counterparty of any open ride and every contact recorded at enrolment. Each may object. An objection stops the claim until a person resolves it.
5. **Wait** for the objection period ([D8](SEC02_OPEN_DECISIONS.md)). The period can only delay a succession. When it ends, nothing happens without signatures.
6. **Approve.** Approvers sign one succession statement naming old key, new key, participant, reason, open obligations, case digest and expiry.
7. **Commit.** The authority applies it once, in one transaction.

The authority must check all of these before committing:

- the participant is suspended, and `from_version` and the old key are current
- the new keys were never bound to anyone, and both prove possession
- the obligation digest equals the digest it computes from its own open rides
- no ride of this participant is Offered or ReservationPending
- the approvals meet the threshold, and no approver key belongs to this participant, the Market signer or the witness
- the roster is current and the statement has not expired
- the head the approvers saw is an ancestor of the current head

## Effects

- **Participant number stays.** Holds are stored against the number, so the uniqueness rules on [passenger and driver holds](../development/AUTH01_STORAGE.md#durable-data) apply across the change with no copying. A successor asking for a ride while one is held gets `Busy`, as the old key would.
- **Key versions.** The old key becomes `retired` or `compromised`, with the head sequence at which it ended. It is never deleted or reused.
- **Obligations stay.** Transfer means the same number remains bound. Ride terms, holds, disputes and blocked settlement are not rewritten, and the successor does not re-sign old terms.
- **New consent** uses the new key only, in new v2 terms that name it.

### What a successor may do on an open ride

Proposed, [D10](SEC02_OPEN_DECISIONS.md): **read and give signed statements, nothing that moves or closes the ride.** If a wrong person has been enrolled, allowing them to acknowledge completion would release a passenger who may be in danger. The ride closes through [adjudication](ADJUDICATION_POLICY.md), where the successor's statement is evidence.

A ride in Recording is a special case. If the old key had not acknowledged retention, nobody can: the v2 terms name the lost key. It can close only through adjudication. A future agreement version could change this. v2 will not.

## Historical verification

An agreement stays valid when all of these are true:

1. The terms, both consents and the Market seal verify against the keys named **in the terms**.
2. The binding history shows those keys belonged to those participant numbers when the ride was committed.
3. The committed outcome is in the retained history, at a sequence no later than the old key's cutoff.

Sequence in the retained history decides order. Timestamps on devices do not. An old-key signature that was **not** in the history by the cutoff proves nothing, because a thief could have made it afterwards. That includes delayed consents and acknowledgements.

After a `compromised` succession, evidence committed before the cutoff stays valid but may be challenged. The theft may have come earlier than the report. An approver can record the suspected start time in the case. It does not change the ledger.

The successor's own zome cannot check these agreements, because the coordinator accepts only agreements naming its agent. A verifier outside the zome, using the same protocol crate and the binding history, is needed. The zome's identity check should not be loosened to do this.

## Vault recovery

| Available | Result |
|---|---|
| Archive and separate key | Restore to an empty directory and re-verify each record. Follow [device recovery](DEVICE_RECOVERY.md) |
| Archive without key | Unreadable. Do not try to weaken it |
| Key without archive | Suspected exposure. Rotate the live vault |
| Neither, counterparty or Market available | Request the sealed evidence again and verify its signatures. The source need not be trusted for authenticity, only for availability |
| Nothing at all | The evidence is lost for this party. **The ride, its hold and the other party's copy are unaffected** |

Proposed addition: the agent signs each archive with participant, key version, generation, archive digest and last verified head. Replacing both the archive and the digest file is then detected. An old but genuine archive is still genuine, so the head shows how stale it is.

**A vault never proves identity.** Holding a restored vault, a receipt, a participant number or an email address does not entitle anyone to a new key.

### No backup

The participant loses its private evidence copy, chain and old signing ability. It keeps its number, obligations and history at the authority. Recovery depends entirely on approvers identifying the person. If they cannot, the number stays suspended, and any open ride goes to adjudication without the claimant's identity being assumed.

## Preventing double booking during succession

| Risk | Control | Test |
|---|---|---|
| Old and new key both consent | Exactly one current key version, changed in the same transaction as the cutoff | SU-06 |
| Successor enrolled under a new number | Claim must name the old number. Duplicate-person check by the approver | SU-09 |
| Pending reservation confirms mid-change | Suspension cancels it first. Commit refuses if one remains | SU-05 |
| A ride commits between approval and commit | Obligation digest no longer matches | SU-04 |
| Two succession claims race | `from_version` lets only one win | SU-07 |
| Restored store revives the old key | AUTH-01 witness and floors | RB-02 |
