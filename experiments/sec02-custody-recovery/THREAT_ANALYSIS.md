# Threat analysis: custody, enrolment and abuse

Status: **research, nothing approved.** Checked against `main` at `b0909f4` and [PR #45](https://github.com/ConorTttttt/Huber/pull/45) at `a80da14`. It builds on the [package 1 threat model](../../docs/architecture/INDEPENDENT_CUSTODY_THREAT_MODEL.md) and lists what that model missed.

## What the running code does

| Party today (SEC-01) | Holds | Can already do |
|---|---|---|
| Participant container | Agent key, its password, vault key, TLS key, all in one folder | Sign for itself |
| Market container | TLS key, public certificates | Relay, delay, withhold, read every route |
| Witness container | Booking store, clock, receipt key, head key, network seed, suspension file | Decide every booking, suspend or resume anyone, choose the founding keys |
| **Host administrator** | **All of the above** | **Everything. This is B3** |

## Findings

P1 to P7 run against the unmodified witness with [probes.mjs](probes.mjs). F8 and F9 come from reading the code.

| # | Finding | Why it matters | Needed |
|---|---|---|---|
| P1 | **A suspended participant cannot record a dispute.** The refusal stores nothing | Package 1 says a returning person "defeats" a pending release by acting. They cannot: they were suspended in step 1. A passenger in danger has no way to object | A signed objection that the witness accepts from a suspended participant and that blocks a release |
| P2 | **A lifted suspension leaves no record** of who, when or why. Only the state digest changes | Recovery cannot be audited | Signed, numbered standing records that are never deleted |
| P3 | **Lifting a suspension revives commands signed before it.** Steps after confirmation never expire. A held `Acknowledge` closed the ride and released both people | A thief signs, the Market keeps the bytes, the phone is recovered, the suspension is lifted, and the thief's command works. For an honest retry this is intended | Reinstatement must make earlier signatures invalid |
| P4 | **Founding binds any five keys its host supplies.** Nobody is shown an admission | The witness operator can bind a key of its own. The real person only sees refusals, and the other party cannot tell | Admissions at founding, and proof of the other party's admission |
| P5 | **The witness's host can free a driver mid-ride** by editing rows and signing the next head. A history floor accepts it, because the history still links | Floors detect an *older* history, not a *false newer* one. A later `Resolve` could be skipped entirely | A release must carry its cause: a signed closing command or an approved resolution |
| P6 | A second key version for one participant makes the store refuse to open | Safe, but succession needs a new store format | New format, owned by AUTH-01 |
| P7 | **A replacement device with an empty floor believes a restored witness.** With the other party's floor copied in, it refuses | Recovery is exactly when a floor is missing | Seed the floor during recovery. The proposed file format already allows it |
| F8 | Offline steps wait **unsigned** in the browser's session storage ([useBooking.ts](../../src/services/useBooking.ts)) | If a phone is destroyed offline, no signed trace of travel survives. The recorded phase may say `Confirmed` during a journey | Never treat the phase as proof of no travel. Sign offline steps when they are made |
| F9 | The placeholder marketplace has only an `admit` rule, and its approver's key was thrown away ([authority.mjs](../../int02/authority.mjs)) | It can never admit anyone or change approvers. The rules are part of the marketplace's identity | Real enrolment means founding a **new** marketplace, after the thresholds are decided |

P5 needs the witness's own head key. It is **not** open to the Market operator, and B1 is not reopened.

## Custody options

"Operator" means whoever administers the Market. "Witness admin" is a different person only where stated.

| Question | A. One machine, containers | B. Two machines, different admins | C. Participants' own devices, remote witness | D. Phone keys, remote conductor | E. Conductor on the phone |
|---|---|---|---|---|---|
| Who holds signing keys | Host admin, in effect | Each machine's admin | Each participant | The phone, **if** a signing bridge existed | The phone |
| Who controls the machine | One person | Two people | Each participant, the operator, the witness admin | Participant, plus a conductor operator | Participant, plus the phone maker and app publisher |
| Who can impersonate whom | Host admin: everyone | Each admin: everyone on that machine | A device's holder: only themselves | As C. The conductor operator too, if it can request signatures | As C |
| Who can approve a new participant | Host admin | Witness admin today (P4). An approver, once built | Same | Same | Same |
| Who can revoke access | Host admin | Witness admin, by file. The Market can also just refuse service | Same. Signed suspension is proposed | Same, plus the conductor operator can switch off | As C |
| Who can restore backup state | Host admin, all of it together | Each admin, its own part. Floors expose an older witness | Witness admin: store. Participant: own vault | As C, plus the conductor operator: source chain | As C. Phone backups must exclude keys |
| An admin disappears | Everything stops. Holds stay | That machine's people stop. If it held the witness, all bookings stop | Operator: replaceable relay, new pin needed. Witness admin: **all stops, no successor designed** | As C. Losing the conductor operator loses the chain | As C |
| Market compromised | Total | Market **with** witness: history can be falsified (P5), signatures cannot. Market alone: delay, withholding, route exposure | Market alone: as left | As C | As C |
| Works during network loss | Nothing new is committed | Same | Same. Already confirmed steps queue | Less: the phone cannot reach its own conductor | Same as C. Local checks work |
| Independent custody | **No** | Only between those two people | **Yes**, with separate software signing | Not shown. No bridge exists | Not shown. Never run |

**Two containers on one host are never independent custody.** Nor are two virtual machines in one person's cloud account.

### Recommendation

**Aim for C, and prove it on ordinary computers first.** It needs **three** administrators: Market, witness and participant. With two, the witness has to sit with someone who gains from changing it.

- Use B only as the first step, and say which boundary it tests.
- Keep A for development.
- Do not choose D or E yet. See [mobile](README.md#mobile).
- C does not solve the witness. One person still decides bookings and holds the head key. P5 is reduced by proof of cause and by outside audit, not removed.

### Auditing the witness

The store keeps every signed command. Someone independent with a copy could check that each closed ride has a signed `Acknowledge`, `Dispute` or approved resolution, and that each confirmed ride was reached by both consents. That would expose P5. The copy contains routes and the whole ride history, so it needs privacy review first.

## Enrolment

### Procedure

Proposed. It keeps [ADR-015](../../docs/architecture/decisions/ADR-015-enrolment-rules.md) and the [package 1 protocol](../../docs/architecture/PARTICIPANT_ENROLMENT.md), with the additions in bold.

1. The approver gives the participant the marketplace digest directly, not through the Market.
2. The participant checks the software digest, then creates agent, device and vault keys locally.
3. The witness issues a one-use challenge. The participant signs one request: marketplace, DNA, purpose, role, agent key, certificate fingerprint, optional recovery key, challenge, expiry. Each named key signs it.
4. Both sides read the 100-bit comparison code over another channel. It covers the whole request, certificate fingerprint included.
5. The approver checks the person, looks for duplicates in private, and signs the admission. The Market operator cannot approve.
6. The witness checks everything and commits the number, role and keys once.
7. The participant verifies the signed outcome. **It also receives its own admission and a signed recent head, and starts its floor from that head.**
8. **Each booking shows both parties the other's admission**, so a key bound without an approver is visible.

| Requirement | State |
|---|---|
| Keys created locally | **Implemented** in SEC-01. Not independent on one host |
| Possession proofs, role, marketplace and number binding, expiry, approver check | **Library only**, tested in `huber-statements`. No running mode uses it |
| Challenge used once, keys never reused | **Proposed.** Needs storage in the witness |
| Comparison code | Computed in the library. No user flow |
| Revocation | Suspension by file is **implemented**. Signed suspension is library only. Ending a key for good is **proposed** |
| Re-enrolment after a device change | **Proposed.** D20 is open, so the new design refuses it |
| Audit evidence | Missing (P2) |

### Problems in the existing proposals

1. **Founding is a side door.** The proposal protects joining but not the first five participants (P4). Found a marketplace with nobody in it, or require admissions at founding.
2. **The other party learns nothing.** Package 1 says a dishonest Market and witness cannot produce an approval. True, but nobody is shown that one is missing.
3. **Thresholds freeze at founding** (F9). D2, D5 and D12 block the first real marketplace, not only later packages.
4. **A restored witness forgets used challenges, suspensions and ended keys.** An old admission would work again. Enable revocation only with history floors, and have approvers keep a floor too.
5. **An objection must not be a veto.** Package 1 lets the old device object to a succession. A thief holds the old device. Its objection should raise the case to two approvers, not stop it.
6. **The DNA hash depends on the build folder** ([register](../../docs/development/SECURITY_BLOCKERS.md#lower-severity)). Participants should compare the digest of one distributed file, not rebuild.
7. **One approver is a single insider.** Accepted in D6. Proposed check: a second person samples admissions later.

The Market may never approve, impersonate or silently replace a participant. Nothing here relaxes that.

## Abuse cases

| # | Attacker | Abuse | Stops it | State | Left over |
|---|---|---|---|---|---|
| 1 | Market | Completes a ride for a passenger | Command signatures | Implemented, tested | Delay, withholding |
| 2 | Market | Holds a signed step and delivers it later | Revision. **Nothing after a suspension is lifted** (P3) | **Gap** | Race between two genuine steps |
| 3 | Market | Hides steps, then claims the trip never started | Evidence from both people, never the phase alone | Proposed | A missing person's side stays unknown |
| 4 | Market | Enrols its own key | Approver signature | Library only | Approver collusion |
| 5 | Witness host | Binds its own key at founding (P4) | Admissions shown to parties | **Gap** | Collusion with an approver |
| 6 | Witness host | Releases a hold silently (P5) | Proof of cause, audit | **Gap** | Seen after the fact |
| 7 | Witness host | Restores older history | Floors | PR #45 | Blank devices (P7) |
| 8 | Witness host | Starts a new epoch, so every floor is refused and no longer compares | Approved epoch change naming the last head | **Unresolved** | |
| 9 | Thief with the phone | Acknowledges arrival during a ride | Local re-authentication | Proposed | The signature is genuine |
| 10 | Thief | Claims to be the owner, or objects to the real owner | People decide. An objection escalates | Proposed | Social engineering |
| 11 | Thief | Uses an old vault or recovery file as identity | A vault holds no signing key. A recovery key only supports a claim | Proposed | |
| 12 | Participant | Re-enrols under a new number to lose a hold | Private duplicate check | Proposed | Cannot be proved by cryptography |
| 13 | Driver | Signs "no travel" with a passenger in the car | Only the passenger's statement may lower a threshold | Proposed | |
| 14 | Approver | Approves own or a friend's case | Conflict rules, two organisations | Key check in library only | Hidden ties |
| 15 | Anyone with `suspend` | Freezes a rival or a person in danger | Signed record, fast review, objection path | **Gap** (P1, P2) | Service denial |
