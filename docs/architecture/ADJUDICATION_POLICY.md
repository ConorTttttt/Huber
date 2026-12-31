# Independent adjudication

Status: **Proposed policy for maintainer review.** Nothing here is approved or implemented. Today a stuck hold [stays forever](AGREEMENT_RECOVERY.md#sec-01--permanent-participant-loss), and that remains the safe default until a policy is approved.

Per-phase outcomes are in the [recovery matrix](RECOVERY_MATRIX.md). Items marked **[safety]** need a qualified human safety adviser. All others need the maintainer. They are collected in [open decisions](SEC02_OPEN_DECISIONS.md).

## What it does

Adjudication lets independent people tell the booking authority that a committed ride is over, when its own parties cannot. It decides **whether to release the holds**. It does not decide fault, fares, refunds or criminal matters.

**No elapsed time releases a committed ride**, on its own or as a fallback when reviewers are slow. R03 proposes ending a trip 15 minutes after an unconfirmed completion and after a no-show timer. This policy deliberately does not adopt either rule. [D16](SEC02_OPEN_DECISIONS.md)

**There is no automated rule here for deciding that a ride has physically ended.** Software can show that evidence is missing or contradictory. People must decide what it means.

## Two decisions

| Decision | Meaning | May apply to |
|---|---|---|
| `NoStart` | The passenger never travelled in this ride | Recording, Confirmed, DriverEnRoute, DriverArrived |
| `EndedSafely` | Any travel is over and both people are accounted for | Any committed ride that has not closed |

- Offers and pending reservations are never adjudicated. They already expire or cancel.
- **The recorded phase can lag the real world.** Steps can be queued offline, and people can start travelling without pressing anything. `Confirmed` does not prove that nobody travelled. If travel happened, the decision is `EndedSafely`, whatever the phase says.
- "Not enough evidence" is not a third decision at the authority. The case file records it, and the holds stay.

## Who may adjudicate

| Candidate | Assessment |
|---|---|
| Either party, or its successor | Never. May give statements |
| Market operator or its staff | Not recommended. It gains from freeing drivers and can already suspend. Combining the two gives it full control of a ride |
| Witness operator | Not recommended. It would check its own approval |
| Named people from an independent body, such as a driver and passenger association or a safety organisation | **Recommended**, with published names and recorded conflicts |
| Automated service or AI model | Never as an approver. May collect and summarise |

Rules proposed for every adjudicator:

- a pinned key in the signed roster, with the `resolve` duty
- not a party, a relative, an employee or a creditor of a party, and required to step aside from any conflict
- did not approve a succession for either participant in the case
- does not submit booking commands

The authority can compare keys, people labels and organisation labels. It cannot see friendship, pressure or shared ownership. Those stay human checks.

## How many approvals

| Option | For | Against |
|---|---|---|
| A. One for every case | Fast, small team | One mistake, bribe or stolen key can release a ride with someone still in the car |
| B. One before travel, two once travel may have started | Matches the SEC-02 specification | Relies on the recorded phase, which can be wrong |
| **C. As B, but one is enough before travel only if the reachable party signs that no travel took place. Otherwise two** | Keeps simple no-shows quick and does not rely on the phase alone | Slightly more work. A dishonest survivor plus one adjudicator is enough to release |
| D. Two for every case | Strongest and simplest to check | Slow. Common no-shows compete with serious cases |

**Recommendation: C**, with two approvers from different organisations whenever two are needed. **D is the safer choice for a first pilot** if [ordinary no-shows](SEC02_OPEN_DECISIONS.md) get their own path and the case volume is low.

A single adjudicator is **not** sufficient for `EndedSafely` under any recommended option.

With identity and adjudication duties kept apart, C needs about four people: two adjudicators and two for succession. Cover for absence needs more. This is an operating cost to accept before enabling the feature.

## Evidence

### Never sufficient alone

Elapsed time. Loss of signal. Last GPS position. Arrival at the destination on a map. The driver's report. A payment. The Market's recorded phase. A device coming back online. A message from an unverified account. The same person's statements through two channels.

### To be decided [safety]

What **is** enough to establish a safe end is [D3](SEC02_OPEN_DECISIONS.md). A safety adviser should answer at least:

1. Must someone speak directly to both people? What if the missing person is the passenger?
2. Which third parties can confirm that a person is safe, and how is their identity checked?
3. How are pressure, impairment, children, and people who need assistance handled?
4. What happens when the evidence conflicts, or when one party is a suspect?
5. When must emergency services be involved before any release is considered?

Until D3 is answered, `EndedSafely` must be **absent from the code**, not merely switched off.

For `NoStart`, a proposed minimum for review ([D4](SEC02_OPEN_DECISIONS.md)) is: a signed statement from the reachable party, a contact attempt to the other through a channel recorded at enrolment, and no contradicting record. If the other person cannot be reached, the case needs two approvers.

### Case file

Kept outside the booking authority and the DHT, encrypted, with restricted access. The authority stores only a digest. The file holds the report, statements, contact attempts, approver names, conflicts declared, reasoning, and any appeal. How long to keep it is [D13](SEC02_OPEN_DECISIONS.md).

## Procedure

```mermaid
flowchart TD
  R["Report: participant cannot return"] --> S["Suspend. Both holds stay"]
  S --> W{"Could anyone be travelling or at risk?"}
  W -->|"Yes or unknown"| E["Welfare first: emergency procedure"]
  W -->|"No"| F["Open case, read a verified head"]
  E --> F
  F --> G["Collect statements, contact both parties"]
  G --> H{"Evidence meets the approved policy?"}
  H -->|"No"| K["Holds stay. Keep investigating"]
  K --> G
  H -->|"Yes"| A["Approvers separately sign the same statement"]
  A --> C{"Authority: threshold, ride, revision, phase all match?"}
  C -->|"No"| K
  C -->|"Yes"| D["Release once. Settlement blocked. Notify both parties"]
```

Approvers must read the ride from an authenticated head, not from a Market screen. Each signs after forming their own view. The second approver should see the evidence before the first approver's opinion.

## What the authority checks

`Resolve` is one new command to the existing authority. The adjudication service has no booking state and cannot release anything itself.

1. An exact repeat of a committed statement returns the original outcome.
2. The statement is canonical and names this marketplace, epoch and current roster, and has not expired.
3. Approvals come from distinct keys, people and organisations with the `resolve` duty, and meet the threshold.
4. No approver key has ever been a participant key, the Market signer or the witness key.
5. Request, agreement digest, revision and phase equal the current ride. **Any** ride change makes the approval `Stale`, so a person who returns and acts defeats a pending release.
6. The decision is allowed for that phase, and the ride has no offline steps awaiting reconciliation.
7. The head the approvers saw is an ancestor of the current head. Requiring the exact current head would fail whenever any other ride moved while people deliberated.

A refusal changes nothing and is **not** stored as a permanent result. Otherwise a brief failure could block a valid case forever, as [review H1](../development/INDEPENDENT_CODE_REVIEW.md) found for acknowledgements.

### Proposed effect

Move the ride to a **new terminal phase**, provisionally `Resolved`, that holds nobody and leads nowhere. Reusing `Completed` would permit settlement and later dispute. Reusing `Cancelled` would hide that travel may have happened. `Phase::holds` lists every phase explicitly, so the compiler will require a decision when it is added.

Both participants are released from this ride, because its end has been established for both. A missing or compromised participant **stays suspended** separately. No one-sided hold is needed.

### Delivering the result

The Market can withhold a message, so it must not be the only way a case reaches the authority or a result reaches the parties. The records prove themselves, so **any** route may carry them.

1. **To the authority.** An approver, or a service acting for them, can submit the signed statement to the witness without passing through the Market. The witness checks the same signatures whoever sends it. This needs a separate route in AUTH-01 package 4.
2. **Proof of commit.** Approvals alone prove a decision, not a release. The witness returns its signed outcome, with proof that it is in the current history, to whoever submitted.
3. **To both parties.** Each party can fetch that outcome from the witness. The approvers also send the statement, approvals and outcome to each party through the contact channel recorded at enrolment. They send digests, not case contents.
4. **On the participant's device.** Approvals without an outcome show as "decided, not yet recorded", and the hold still shows. Only a verified outcome shows as released. A copy that disagrees with the Market's view is kept and reported.
5. **Follow-up.** An approver who gets no outcome, or a party who gets no notice, escalates to the maintainer. Silence never counts as a release or a refusal.
6. **A missing participant** may be unreachable. Their record stays undelivered in the case and must be shown when they are reinstated or succeeded, before they can book again.

**Limit:** if the Market and witness act together, they can refuse to record a decision or hide it from later readers. Copies held by the approvers and parties then prove what was approved, and any outcome already issued. They cannot force a release.

## Settlement

Stays blocked after every resolution and for as long as a ride is open, suspended or disputed. A resolution never creates a fare, a receipt, an acknowledgement or a rating. Whether any payment can follow belongs to PAY-01, and would need its own approved process.

## Disputed rides

`Disputed` currently covers two different facts. HC-04 made the same distinction.

| Dispute | Treatment |
|---|---|
| Passenger confirms arrival but contests fare or conduct | Physical safety is not in question. The passenger's signed statement is strong evidence of an end. Still needs adjudication today, because the ledger cannot tell the two apart |
| Passenger says travel has not ended, or reports danger | Emergency procedure first. Never released on the driver's account |

Recommendation for a later booking change: ask the passenger which one it is. [D15](SEC02_OPEN_DECISIONS.md). Until then treat every dispute as the second kind.

An **appeal** can correct the case record, eligibility or settlement. It cannot restore released holds, because either person may already be in another ride.

## Abuse, collusion and duplicates

| Risk | Control | Limit |
|---|---|---|
| One corrupt or coerced approver | Two approvals, separate organisations | One suffices in option C with a signed no-travel statement |
| Two collude | Both parties get the signed record [directly](#delivering-the-result). Regular outside review. Removal through the roster | Accountability comes after the harm |
| Approver and Market collude | Market cannot supply the second signature | With a threshold of colluding approvers it succeeds |
| Same people recover an identity, then release its ride | Duties kept apart | Needs enough people |
| Stolen approver key | Threshold, roster change, statement expiry | A roster change must commit before misuse |
| Repeated or conflicting decision | First commit wins. An identical repeat returns the original. A different one is `Stale` | None known |
| Approval kept for later | Expiry, revision, phase and roster in the signed bytes | None known |
| Approvers refuse or disappear | Holds stay, escalate to the maintainer | Counterparty remains blocked |

An optional **notice period** between approval and release would give a missing person a chance to object. It can only add delay to an approved case.

## If the adjudication service fails

- Holds stay. Rides whose two parties can act continue normally.
- Partly signed cases remain valid until expiry, then need fresh signatures.
- If only the Market withholds a case or result, use the [direct route](#delivering-the-result).
- Losing the case files does not alter the ledger. Losing the authority stops all resolution.
- If too few approvers remain, a roster change is needed, itself signed by the current threshold. If that is impossible, follow [D12](SEC02_OPEN_DECISIONS.md).
- No operator override, database edit or temporary single approval is allowed. An override used under pressure would become the normal route.

## Emergencies and manual review

**This system is not an emergency service, and adjudicators are not responders.** [safety]

1. If anyone may be in danger, contact local emergency services first. Never wait for a signature, a case number or a system.
2. Suspend the ride's participants. This freezes progress and keeps both holds.
3. Preserve evidence. Do not delete, rotate or restore any store.
4. Share data with responders only under a procedure approved in advance, and record what was shared.
5. Leave the booking held. Freeing a driver is never urgent compared with finding a person.

Manual review needs a named duty person, an escalation contact, a response target and cover for absence. None of these exist. [D11](SEC02_OPEN_DECISIONS.md) must be settled before any real passenger relies on this.
