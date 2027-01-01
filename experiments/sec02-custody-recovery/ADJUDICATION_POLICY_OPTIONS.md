# Adjudication and stuck rides: options

Status: **options for the maintainer. No policy is approved and `Resolve` is not implemented.** Today a confirmed ride ends only by the passenger's signed `Acknowledge`. Everything else holds both people for as long as it takes. That stays the safe default.

**Time alone never releases a ride.** D3, what shows that a ride ended safely, needs a safety adviser. This document does not answer it.

## Review of the proposed `Resolve`

The [package 1 policy](../../docs/architecture/ADJUDICATION_POLICY.md) is sound on its main points: one authority, a new final phase, exact ride, revision and phase in the signed bytes, refusals not stored, and settlement blocked. Six things need changing first.

| # | Problem | Proposed change |
|---|---|---|
| 1 | The policy relies on a returning person moving the ride. A suspended person cannot (P1) | Accept a signed objection, `not-ended` or `unsafe`, even while suspended. It blocks release until people look again |
| 2 | One signed "no travel" from the reachable party lowers the threshold to one approver. That party may be a **driver** with the passenger in the car | Only the **passenger's** statement may lower it |
| 3 | The phase can lag. The Market can withhold steps, and offline steps wait unsigned in a browser (F8) | Approvers ask both devices for unsent steps. "Confirmed" is never evidence of no travel |
| 4 | The witness's host can free a driver without `Resolve` (P5) | Show a ride as released only with its signed cause |
| 5 | Lifting a suspension during a case revives old steps (P3) | No reinstatement while a case is open, and invalidate earlier signatures |
| 6 | Both people are always released together | Consider releasing the passenger alone. See below |

## Decision by ride state

"Release" means both holds unless stated. "Two" means two approvers from different organisations.

| State | Can a release be safe? | Independent evidence needed | Proposed path |
|---|---|---|---|
| Offered | Yes | None | Existing expiry, decline or cancel. Never adjudicated |
| ReservationPending | Yes | None | Existing expiry or cancel. Never adjudicated |
| Recording | Perhaps. Travel without both receipts is possible | Both people's accounts, or one plus failed contact by another channel | `NoStart`, two. One only with the passenger's own statement |
| Confirmed | Perhaps. **Not proof that nobody travelled** | As above, plus unsent steps on both devices | As above |
| DriverEnRoute | Perhaps | As above | As above |
| DriverArrived | Doubtful. They may have met | Passenger reached directly | `NoStart`, two, always |
| PickupVerified | **Not today.** The passenger signed that they met | The passenger's safety, confirmed independently | Hold until D3 |
| InProgress, Halfway | **Not today** | Same, and where each person is | Hold until D3 |
| Reported | **Not today.** The driver's word only | The passenger, or someone who has seen them safe | Ordinary `Acknowledge` or `Dispute`. Otherwise hold until D3 |
| Disputed | **Not today.** The dispute may mean danger or price | First, which kind it is (D15) | Hold until D3 |
| Completed or otherwise closed | No hold exists | None | `Resolve` refused |

## Situations

| Situation | Do | Do not |
|---|---|---|
| Passenger disappeared | Welfare first. Use the state table | Believe the driver alone |
| Driver disappeared | Help the passenger travel another way. Consider releasing the passenger alone | Put the driver back on offer |
| Trip never started | `NoStart` with evidence from both sides | Use arrival time or missing GPS as proof |
| Trip may have started | Treat as started. Hold | Go by the phase shown |
| Passenger alleges unsafe completion | Emergency procedure. Keep both holds | Treat a signed `Acknowledge` as the end of the matter. It may have been forced |
| Driver alleges non-payment | Separate money question. Never a reason to hold or release | Delay a safe passenger's release |
| Disputed evidence | Hold. Record both accounts | Let the majority of documents decide |
| Operator compromise | Approvers read the ride from signed evidence, and submit without the Market | Use the Market's screen |
| Conflicting signed reports | Hold. Two genuine signatures may still disagree | Prefer the newer one |
| Long network outage | Hold. Travel already confirmed may continue | Read silence as absence |
| After a witness rollback | **No release at all** until the true history is back | Repeat a release on the older history |

## How many approvers

| Option | Gain | Abuse it allows |
|---|---|---|
| A. One, always | Fast, small team | One bribe, mistake or stolen key frees a driver with someone in the car |
| B. One before travel, two after | Cheap for no-shows | Relies on the phase, which the Market can hold back |
| C. Package 1's choice: one if the reachable party signs "no travel", otherwise two | Cheap when someone answers | **A dishonest driver plus one approver** |
| C+. As C, but only the passenger's statement counts | Closes that path | A forced or stolen passenger phone plus one approver |
| **D. Two, always, from two organisations** | Simplest to check. No exceptions to argue about | Needs collusion across two organisations |

**Recommendation: D for a first pilot.** Package 1 recommended C. D costs more time per case, but the first pilot has few cases and the reasons for an exception are unproven. Move to C+ only with evidence from real cases. Give ordinary no-shows their own signed path (D14), so they do not fill the queue.

More approvers do not help if they share an employer, a supervisor or a key store.

### Releasing the passenger alone

If a driver disappears, a passenger who is safe and can sign gains nothing by being held. If a driver is wrongly released, someone else gets into that car.

| | Both together | **Passenger first** |
|---|---|---|
| Passenger | Waits for the full case | Released on their own statement, plus an approver |
| Driver | Released at the same time | Stays held until the full case closes |
| Cost | No new state | New phase and hold shape. The store has no driver-only hold today |
| Risk | A mistake frees the driver | A forced passenger could be released, but the driver is not |

Worth a maintainer decision (M4). It changes booking rules, so AUTH-01's owner must agree.

## Conflicts of interest

| Person | Conflict |
|---|---|
| Market operator | Gains from free drivers |
| Witness admin | Would check its own approval |
| Either party, family, employer, creditor | Direct interest |
| Whoever approved a succession in the case | Could recover an identity, then free its ride |
| Driver association on a driver's case | Needs the second approver from elsewhere |
| The maintainer | May own the marketplace. Should appoint approvers, not be one |

Keys can be compared automatically. Friendship, pressure and shared ownership cannot.

## Still possible under any option

- Two colluding approvers release an unsafe ride. Both parties get the signed record, after the harm.
- Approvers refuse, leave or lose their keys. Holds stay, and the other person cannot work or travel through Huber. An offline way to replace approvers (D12) must exist before founding.
- The witness refuses to record a valid decision. Copies prove the decision, but nobody is released.

## What must be true before `Resolve` is enabled

1. D1, D2, D4, D12 and D13 are answered, and D3 if `EndedSafely` is ever added.
2. AUTH-01 WP5 is merged, and approvers keep a floor as well.
3. The objection, signed standing and reinstatement fixes exist (P1, P2, P3).
4. Approvers can read and submit without the Market.
5. Each screen that says "released" has checked the cause.
