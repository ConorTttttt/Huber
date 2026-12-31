# Independent custody threat model

Status: **Proposed** for SEC-02 package 1. Design only; nothing here is implemented. It extends the [SEC-01 threat model](THREAT_MODEL.md), which still describes what runs today.

Read next: [enrolment](PARTICIPANT_ENROLMENT.md) · [succession](IDENTITY_SUCCESSION.md) · [adjudication](ADJUDICATION_POLICY.md) · [recovery matrix](RECOVERY_MATRIX.md) · [open decisions](SEC02_OPEN_DECISIONS.md)

## What independent custody means

A participant has independent custody only when all four hold:

1. Its agent key, device key and vault key were created on a machine the Market operator cannot administer.
2. A different person administers that machine.
3. The participant software came from a source the Market operator cannot silently change, and its digest was checked.
4. Every action that can bind the participant or release a hold needs a signature from one of its keys.

**Separate containers on one computer meet none of these.** The host administrator can read every volume, replace the mounted code and drive every browser. Two machines owned by one person meet the first at most. They test the protocol, not custody.

## Findings in the current code

Read at `fe96dfc`. Findings 1 to 3 were also reproduced against the built `int01 --sec01` worker with synthetic keys.

| # | Finding | Why it matters |
|---|---|---|
| 1 | **Only `Sign` and `Retain` carry a participant signature.** Request, Accept, Cancel, pickup verification, travel steps, Report, Acknowledge and Dispute reach the worker as plain fields from [market.mjs](../../int02/sec01/market.mjs). A caller holding the pipe took a ride from Confirmed to Completed with no further signature. | Moving keys to another machine does not stop the Market operator from acknowledging an arrival for a passenger. That releases both holds. Signed commands are needed as well as separate keys. |
| 2 | **A successor cannot finish Recording.** The v2 terms name the original key, so an acknowledgement by a new key is `Invalid`. The [coordinator](../../int02/coordinator/src/lib.rs) also refuses to verify or retain an agreement that does not name its own agent. | A ride stuck in Recording after key loss needs adjudication. A successor needs a separate way to verify old evidence. |
| 3 | **Replacing any roster key makes the store refuse to open** with `market binding mismatch`, because the pin covers all five keys and the signer. | Succession needs versioned bindings, not an edited roster. |
| 4 | **Suspension is a file beside the database.** It is outside the transaction and has no history. | Restoring an old file reinstates a revoked participant. |
| 5 | Every deployment uses market number `1`. | The number does not identify a marketplace. Enrolment must bind something unique. |
| 6 | The Market generates the network seed and supplies the software mounted into each container. | A malicious operator could ship altered participant code. |
| 7 | The authority's receipt key is a DNA property. | Rotating it creates a new DNA. This is separate from rotating the AUTH-01 head key. |
| 8 | After confirmation there is no ordinary cancellation or no-show step, and only the passenger can close a reported ride. | Every no-show and every forgotten acknowledgement would go to adjudication. See [D14](SEC02_OPEN_DECISIONS.md). |
| 9 | **`retain` fails if any earlier private marker is missing**, even for a new ride. Reproduced on a real conductor after `restore_from_dht`. | A participant restored from peers could consent to a ride but never acknowledge it, leaving both people held in Recording. Fix it before any restore is offered. |
| 10 | The DNA hash does not cover the coordinator zome. | Two participants with the same DNA can run different signing code. The software digest must cover it separately. |

## Trust boundaries

```mermaid
flowchart LR
  subgraph PD["Participant device, own administrator"]
    PK["Agent, device and vault keys"]
    PF["Pinned marketplace, roster and head floor"]
  end
  subgraph MO["Market operator"]
    MF["Market front end"]
  end
  subgraph WO["Witness operator"]
    W["Retained authority: the only booking decision"]
  end
  subgraph AP["Independent approvers"]
    A1["Approver 1"]
    A2["Approver 2"]
  end
  RK["Recovery key, stored offline"]
  PD -->|"signed commands"| MF
  MF -->|"forwards, cannot author"| W
  AP -->|"signed approvals"| MF
  RK -.->|"supports succession only"| AP
  W -->|"signed head and outcome"| PD
```

| Party | May | Must not be able to |
|---|---|---|
| Participant device | Sign its own consent, retention, commands and statements | Act as another participant, approve its own recovery, release a hold alone |
| Market front end | Forward, delay, refuse, suspend | Sign as a participant, approve, resolve, reinstate |
| Witness | Check every signature, commit once, sign the head | Invent a participant command or an approval |
| Approver | Approve enrolment, succession or resolution, by duty | Submit a booking, approve a case it is part of |
| Recovery key holder | Support a succession claim | Sign rides, consent or reinstate |

The witness is AUTH-01 work. Until it has a separate administrator, the Market and witness rows collapse into one party and the last column is not enforced against them.

## Who the attacker controls

| Attacker holds | Can do | Cannot do under this design |
|---|---|---|
| **Market front end only** | Read routes and metadata, withhold or reorder messages, refuse service, suspend anyone | Forge consent, a travel step, an acknowledgement, an approval or a head |
| **Market and witness** | Also rewrite or fork history, ignore valid approvals, free a hold in its own store | Produce participant or approver signatures. Clients detect a fork only by comparing heads with a surviving floor or each other |
| **One participant device, unlocked** | Everything that participant can do until suspended: consent, acknowledge, read its vault | Act as the counterparty, change its identity, release a disputed ride |
| **Device after suspension commits** | Read local data, sign bytes nobody accepts | Change authoritative state |
| **Network path** | Delay, drop, replay, observe timing | Alter or reuse a message. TLS, signatures, revision and expiry each block it |
| **One approver** | Whatever a threshold of one allows | Meet a threshold of two, or adjudicate a ride it is a party to |
| **Approver threshold** | Approve a false recovery or release | Erase it from the retained history. The Market can delay the record, and [direct delivery](ADJUDICATION_POLICY.md#delivering-the-result) limits that |
| **Host of everything** | Everything | Nothing is protected. This is SEC-01 today |

An attacker with the Market sees everyone but should be able to forge no one. An attacker with a device can forge one person completely. The controls differ: the first needs signatures and an independent history, the second needs fast suspension and human recovery.

## Threats

Test references are in the [test plan](../development/SEC02_TEST_PLAN.md).

### T1. Malicious or compromised Market operator

- **Attack:** forges acknowledgements (finding 1), offers a first roster with weaker approval rules, enrols a key it owns as a participant, reinstates a stolen device, restores an old store, ships altered software.
- **Control:** signed ride commands checked by the witness. Approvals signed by roster keys the operator does not hold. Pinned marketplace digest, which covers the founding approvers and their approval policy. Suspension kept in retained history. Software digest checked by the participant.
- **Residual:** censorship, denial of service and metadata exposure. An operator who also runs the witness can fork history. Tests: EN-05, EN-15, EN-16, CM-01, CM-05, RB-01, TH-01 to TH-05.

### T2. Compromised driver device

- **Attack:** accepts rides, reports a false arrival or completion, sees passenger pickup details, keeps a passenger from leaving the booking.
- **Control:** a report alone never releases. Pickup needs the passenger's signed step. Suspension freezes the ride and keeps both holds. Evidence from the suspect device is not enough to end a ride.
- **Residual:** harm during travel is physical. No protocol step prevents it. Tests: CM-02, AJ-08, RM-B5.

### T3. Compromised passenger device

- **Attack:** requests rides, falsely acknowledges completion and so releases the driver, reads route history.
- **Control:** suspension, then succession. One open request per participant number limits the spread.
- **Residual:** a thief holding the unlocked phone during a ride can acknowledge arrival. The signature is genuine. This is a safety gap that local re-authentication (MOBILE-01) reduces and does not remove. Tests: DV-05, SU-06.

### T4. Lost signing key

- **Attack or fault:** no new consent is possible. Someone else may claim to be the owner.
- **Control:** human-approved [succession](IDENTITY_SUCCESSION.md) under the same participant number. The old key stays for verification only.
- **Residual:** identity proofing is a human judgement. Tests: SU-01 to SU-12.

### T5. Permanently unavailable participant

- **Fault:** both holds stay.
- **Control:** independent [adjudication](ADJUDICATION_POLICY.md). Time alone never releases a committed ride.
- **Residual:** the counterparty may be unable to work or travel for a long time. This is deliberate. Tests: RM-A3 to RM-B7.

### T6. Stolen backup or vault

- **Attack:** reads past routes and evidence, or swaps the archive and digest together.
- **Control:** separate high-entropy key, archive signed by the agent key, generation number. A vault holds no signing key, so it cannot enrol or consent.
- **Residual:** archive plus key reveals its contents permanently. A backup of the *agent seed* is far more dangerous: whoever opens it is the participant. Tests: VA-01 to VA-06.

### T7. Malicious replacement-device enrolment

- **Attack:** an impostor reports a loss and asks for the victim's number. An insider approves a friend.
- **Control:** notice to the old device and counterparty, an objection period, approvers who are not the claimant, no self-approval, a possession proof for every new key, no power to end open rides.
- **Residual:** convincing impersonation of a victim who does not see the notice. Tests: SU-03 to SU-08, EN-08.

### T8. Credential replay

- **Attack:** resubmits an enrolment, approval, reinstatement or old command, in the same or another marketplace.
- **Control:** marketplace digest, single-use challenge, expiry, sequence or revision, and separate signature domains.
- **Residual:** a browser bearer token stays usable for up to five minutes. Tests: EN-02 to EN-06, DV-03, AJ-05, AJ-06, CM-03.

### T9. Network interception and delay

- **Attack:** substitutes keys during enrolment, holds a message until it becomes harmful, drops a revocation notice.
- **Control:** comparison code over the whole request through a second channel. Revision and expiry refuse late messages. Enforcement is at the authority, so a dropped notice does not extend access.
- **Residual:** delay is indistinguishable from absence. It must never be read as loss. Tests: EN-07, RM-G1 to RM-G8.

### T10. Conflicting authority history

- **Attack or fault:** a restored store undoes a resolution or succession, so a stolen key works again or a released driver is held twice.
- **Control:** AUTH-01 witness and client floors. Succession and resolution stay disabled until both exist.
- **Residual:** restoring every trust root together cannot be detected. Tests: RB-01 to RB-05.

### T11. Adjudicator abuse or collusion

- **Attack:** approvers release an unsafe ride, favour a party, are coerced, or refuse to act.
- **Control:** threshold, separate people and organisations, conflict rules, signed records delivered to both parties [without relying on the Market](ADJUDICATION_POLICY.md#delivering-the-result), separation from identity recovery, later review.
- **Residual:** a colluding threshold can release a ride. The record makes them accountable afterwards and does not undo harm. Tests: AJ-01 to AJ-04, AJ-13, AJ-14, AJ-17 to AJ-19.

### T12. Loss of all independent recovery authorities

- **Fault:** no enrolment, succession, reinstatement or resolution is possible.
- **Control:** fail closed. Rides whose two parties can both act still finish normally. Holds stay. Replacing the roster needs a pre-arranged offline procedure, [D12](SEC02_OPEN_DECISIONS.md).
- **Residual:** if that also fails, the marketplace must be retired. **A new marketplace has no memory of old holds**, so it must import a signed list of every open obligation before it admits anyone on that list. Tests: AJ-15, RB-05.

## Rules every package must keep

1. **One booking authority.** Approvers sign statements. Only the retained authority changes a ride.
2. **Holds belong to a participant number, never to a key or device.** A new key therefore cannot shed a hold.
3. **Time may refuse, expire or delay. It never releases a committed ride.**
4. **Nobody approves their own case**, and the people who approve a new identity do not adjudicate that participant's rides.
5. **Old evidence verifies against the key that signed it**, permanently.
6. **The authority verifies every signature and threshold itself**, inside the committing transaction. A front end's word is not evidence.
7. **Restriction needs one signature. Restoring access needs independent approval.**
8. **Missing keys, history, approvers or evidence stop the operation** and leave holds in place.
