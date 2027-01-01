# Decisions for the maintainer

Status: **nothing here is decided.** Recommendations are proposals from research. Record each answer in an ADR before the package it blocks.

Numbers starting with D are from the [existing list](../../docs/architecture/SEC02_OPEN_DECISIONS.md). D6, D7, D9, D16, D17 and D18 are settled and not reopened. M1 to M11 are new.

## Answer first

These four unblock the most work and risk the least.

| # | Question | Recommendation | Blocks |
|---|---|---|---|
| **M1** | Is the custody target "participants' own devices, remote witness", with **three** administrators? | Yes. Two cannot protect booking history | Custody test, 2b |
| **M2** | Must a reinstated key's earlier signatures stop working? | Yes, by a new key version. After a theft, always replace the key | 5, and any real suspension |
| **M3** | May a suspended person record an objection that stops a release? | Yes. It can only delay | 4a |
| **M5** | Must a marketplace start with no participants, or with admitted ones only? | Yes | 2b |

## All new questions

| # | Question | Recommendation | Cost or risk | Blocks |
|---|---|---|---|---|
| M1 | Above | | Two other people must run machines | |
| M2 | Above | | New store format. Acknowledgements in progress are signed again | |
| M3 | Above | | A thief can delay too, so an objection needs quick human review. **Safety advice** | |
| M4 | May a safe passenger be released alone while the driver stays held? | Yes in principle, after safety advice | New booking state | 4a |
| M5 | Above | | Every current synthetic store is refounded | |
| M6 | Who runs the witness, and who replaces them if they disappear? | A named person who is not the operator or an approver. Design a successor before a pilot | One person still decides bookings | Custody claim |
| M7 | Must the app show a ride as released only with its signed cause? | Yes | The Market and witness must pass more evidence | 4a |
| M8 | May an independent auditor hold a copy of the signed history? | Yes, after privacy review | The copy contains routes | Pilot |
| M9 | After a rollback, who may restart booking, on what evidence? | Two approvers, naming the last known head, with every provable hold imported first. Same question as WP5b | Wrong restart books a driver twice | Any restart, and 4a |
| M10 | May an approver or the other party supply a new device's starting floor? | Yes, one approver, recorded. Never silently | Shares one signed head, which contains unsalted digests | 5 |
| M11 | May an objection from the old device stop a succession? | No. It raises the case to two approvers | Slower recovery for some owners | 5 |

## Existing open questions, with what this research adds

| # | Question | Package 1 | This research |
|---|---|---|---|
| D1 | Who adjudicates? | Independent named people | Agree. The maintainer appoints and does not serve |
| **D2** | How many approvals? | C: one if the reachable party signs "no travel" | **D: always two, for a first pilot.** If C is kept, count only the passenger's statement |
| D3 | Evidence that a ride ended safely | None offered | Still none. **Safety adviser.** Keep it out of the code |
| D4 | Evidence that a ride never started | Statement, contact attempt, no contradiction | Add: ask both devices for unsent steps. The phase is not evidence |
| D5 | Who approves succession? | One plus recovery key for a loss, two for theft | Agree. Treat an unexplained loss as theft |
| D8 | Objection period | 24 hours | Agree, with M11 |
| D10 | What may a successor do? | Read and give statements | Agree, plus objections (M3) |
| D11 | Who responds to emergencies? | Must be staffed | Unchanged. **Before any real passenger** |
| D12 | All approvers lost | Two of three offline keys | Agree. **Needed before founding**, because the rules freeze then |
| D13 | How long are records kept? | Key history as long as agreements | Include signed suspensions. Privacy advice |
| D14 | Ordinary path for no-shows | Yes, separate | More urgent if D2 is "always two" |
| D15 | Should a dispute say whether travel ended? | Yes | Agree |
| **D19** | May the operator suspend? | **You chose to decide later** | Still open. New fact: P2 and P3 show that suspension needs a record and a safe way to end, *whoever* may use it |
| **D20** | Who approves a new certificate when only the device key is lost? | **You chose to decide later** | Still open. Until then the new design refuses it. Certificates last seven days, and the Market and witness have no renewal command at all |

## Not recommended, whatever the workload

- Release by timeout.
- Operator override or direct database edits.
- Reinstating a device because it was found.
- One person who recovers an identity and releases its ride.
- Treating "two approvers" as met by two keys in one organisation.
