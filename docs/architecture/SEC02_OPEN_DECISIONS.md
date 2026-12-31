# SEC-02 open policy decisions

Status: **None of these is approved.** Recommendations are proposals from the design work, not decisions. Record each answer in an ADR before the package it blocks begins.

**Safety** means a qualified human safety adviser should advise before the maintainer decides. Legal and privacy advice is needed where stated.

| ID | Question | Recommendation | Decides | Blocks |
|---|---|---|---|---|
| D1 | Who may adjudicate? | Named people from a body independent of the Market, the witness and both parties | Maintainer | Package 4 |
| D2 | How many approvals? | [Option C](ADJUDICATION_POLICY.md#how-many-approvals): two whenever travel may have started, or when nobody reachable signs that it did not. Option D, always two, for a first pilot | Maintainer, **safety** | Package 4 |
| D3 | What evidence shows a ride ended safely? | None offered. Keep `EndedSafely` out of the code until answered | **Safety**, then maintainer | Package 4b |
| D4 | What evidence shows a ride never started? | Signed statement from the reachable party, contact attempt to the other, no contradicting record | Maintainer, **safety** | Package 4a |
| D5 | Who approves succession, and how many? | One approver plus the recovery key for a loss. Two approvers if there is no recovery key or theft is suspected. Never the claimant, never the Market alone | Maintainer | Package 5 |
| D6 | Who approves enrolment, and how is a duplicate person detected? | One approver who is not the Market operator. A private duplicate check outside the ledger | Maintainer, privacy advice | Package 2 |
| D7 | Is an offline recovery key required? | Optional but recommended. Requiring it excludes people who cannot store one safely | Maintainer | Package 2, because the format carries it |
| D8 | How long may others object to a succession? | 24 hours for a loss, with a shorter period only if a second approver agrees. It only delays | Maintainer | Package 5 |
| D9 | May certificates renew without a person? | Yes, if the agent, old and new device keys all sign, the participant is not suspended and the old certificate is valid. Seven-day life, renew from 72 hours left, 24-hour overlap | Maintainer | Packages 2 and 3 |
| D10 | What may a successor do on an open ride? | Read and give statements only | Maintainer, **safety** | Package 5 |
| D11 | Who responds to emergencies, at what hours, how fast? | No recommendation. Must be staffed before any real passenger | **Safety**, maintainer | PILOT-01 and package 4b |
| D12 | What if every approver key is lost? | Sealed offline roster-recovery keys held by three separate people, any two able to replace the roster and nothing else. Otherwise retire the marketplace and carry every open obligation forward | Maintainer | Package 4 |
| D13 | How long are case files, resolutions and key history kept? | Resolution, succession and key history as long as any agreement must verify. Case files for a shorter, stated period | Maintainer, legal and privacy advice | Package 4, AUTH-01 package 6 |
| D14 | Should no-shows and unacknowledged arrivals have an ordinary path? | Yes, designed separately before a pilot, with both parties' signatures where possible. Not by timeout | Maintainer, **safety** | Pilot workload, not package 4 |
| D15 | Should a dispute say whether travel ended? | Yes. It is a booking change, so it belongs with AUTH-01's owner | Maintainer | Usability of package 4b |
| D16 | Confirm that R03's timed termination is not adopted? | Yes. It conflicts with the rule that time never releases a committed ride | Maintainer | Package 4 |
| D17 | How do participants get software the Market cannot alter? | Reproducible build with a published digest, signed by someone other than the Market operator | Maintainer | Package 2 custody claim |

## Smallest set to unblock work

- **Package 2** (enrolment): D6, D7, D9, D17.
- **Package 4a** (`NoStart` only): D1, D2, D4, D12, D13, D16.
- **Package 5** (succession): D5, D8, D10.
- **Package 4b** (`EndedSafely`): D3 and D11. This may reasonably stay unanswered for a long time.

## Unverified technical assumptions

| ID | Assumption | How to test |
|---|---|---|
| V1 | An enrolment statement can be signed through Lair before the cell runs | Disposable conductor on the pinned 0.7.2 |
| V2 | A sealed seed can restore the same agent without forking its chain | Same, with old and restored copies |
| V3 | A coordinator change to sign new statements leaves the DNA hash unchanged. [PR #13](https://github.com/ConorTttttt/Huber/pull/13) reports this for the protocol crate | Compare hashes before and after |
| V4 | Overlapping client certificates work without restarting the Market. Today the roster loads at startup | Renewal test during a live ride |
