# SEC-02 test plan

Status: **Proposed.** These tests are designed, not written. No result is claimed. Behaviour comes from the [enrolment](../architecture/PARTICIPANT_ENROLMENT.md), [succession](../architecture/IDENTITY_SUCCESSION.md) and [adjudication](../architecture/ADJUDICATION_POLICY.md) designs.

## Rules

- **Deterministic.** Injected clock, fixed request IDs, challenges and seeds. Ed25519 keys come from the test seeds in the [message formats](../architecture/SEC02_MESSAGE_FORMATS.md#example-bytes). No sleeping and no network in unit tests.
- **Every refusal** checks that phase, revision, holds, settlement, bindings and head are unchanged, that no success is stored, and that the valid version of the same step then works. The last check stops a test passing because everything is refused.
- **Every acceptance** repeats the identical bytes and gets the original outcome, then changes one field and is refused.
- **Tests are written first** and must fail when their guard is removed.
- **Label evidence**: simulated, real conductors, separate hosts, or physical devices. A run on one computer never counts as independent custody.

Expected errors use the meanings in the [recovery matrix](../architecture/RECOVERY_MATRIX.md#how-to-read-it).

## Enrolment

| ID | Given and when | Expect |
|---|---|---|
| EN-01 | Valid request, code and admission | One binding, one consumed challenge. Exact retry returns the original outcome |
| EN-02 | A different request reuses a consumed challenge | `Denied` |
| EN-03 | Commit at `expiry`, then at `expiry` minus 1 with fresh state | `Denied`, then accepted |
| EN-04 | Request for marketplace A sent to B, both with market number 1. Then the right marketplace with another DNA | `Denied` twice |
| EN-05 | Market submits its own keys with no approval, then with an approval signed by the Market key | `Denied` twice |
| EN-06 | Certificate fingerprint changed after signing, then re-signed by the agent key only | `Denied` twice |
| EN-07 | Every key replaced in transit and validly signed by the attacker | Codes differ. The approver test double refuses to sign, so no binding |
| EN-08 | Another person's public agent key without its proof | `Denied` |
| EN-09 | `join` request referenced by a succession | `Denied` |
| EN-10 | A consent, session or approval signature supplied as a possession proof, and the reverse | `Denied` or `Invalid` each time |
| EN-11 | Agent or device key already bound, current or retired | `Conflict` |
| EN-12 | Genesis with one changed field given to the participant | Participant stops before creating a request |
| EN-13 | Admission names the previous roster, or an approver lacks the `enrol` duty | `Denied` |
| EN-14 | Unknown field, missing field, reordered fields, whitespace, uppercase hex, number above the limit | Refused before any signature check |
| EN-15 | Genuine genesis and members, with a first roster naming another policy digest | Refused before a request is created, and by the authority |
| EN-16 | Policy text that does not match the roster digest, has repeated or unordered rules, zero approvals, or more organisations than approvals. Then an action with no rule and any number of valid approvals | Refused each time |
| EN-17 | Enrolment verified before its expiry, admission still valid, commit at the enrolment's expiry | `Denied`. One second earlier, accepted |

## Devices and standing

| ID | Given and when | Expect |
|---|---|---|
| DV-01 | Renew at each ride phase | Ride, revision and holds identical before and after. Both certificates work until the overlap ends, then only the new one |
| DV-02 | Renew missing any one of the three proofs | `Denied` |
| DV-03 | Old `active` statement replayed after a newer suspension | `Stale`, still suspended |
| DV-04 | Certificate expires during a ride | Access stops. Holds stay. Replacement with approval restores access at the same revision |
| DV-05 | Suspended participant renews, or signs its own reinstatement | `Denied` |
| DV-06 | Replace without an approver | `Denied` |
| DV-07 | Third certificate during an overlap | `Conflict` |
| DV-08 | Market certificate change missing the witness signature, or repeated sequence | Participant keeps the old pin |
| DV-09 | Old certificate removed while its connection is open, then its session resumed | `Denied` on the next request, both ways |
| DV-10 | Operator `suspend` key signs a suspension, then a reinstatement, admission, succession and resolution. Then a roster gives that member a second duty | Suspended with holds kept. Each other approval `Denied`. The roster is refused |

## Signed ride commands

| ID | Given and when | Expect |
|---|---|---|
| CM-01 | Each ride command sent by the Market with no participant signature | `Denied` for every one. **Today all but `Sign` and `Retain` succeed** |
| CM-02 | Driver signs a passenger-only command | `Denied` |
| CM-03 | Valid signature moved to another command ID, revision, request or epoch | `Denied` |
| CM-04 | Signed command by a retired key version | `Denied` |
| CM-05 | Front end changes any field after signing | `Denied` |

## Succession

| ID | Given and when | Expect |
|---|---|---|
| SU-01 | Valid succession, nothing open | New key current, old key retired, old agreement still verifies |
| SU-02 | Participant not suspended | `Invalid` |
| SU-03 | One approval short, one signer twice, or two approvers with the same person label | `Denied` |
| SU-04 | A ride's revision changes between approval and commit, or an open ride is omitted | `Stale` |
| SU-05 | An offer or reservation is still pending | `Invalid`. After the suspension step cancels it, a fresh statement succeeds |
| SU-06 | Old and new key both consent to a new ride | Only the new key is accepted |
| SU-07 | Two valid claims for the same `from_version`, both orders | First commits, second `Stale` |
| SU-08 | Claimant, Market, witness, or a past or present participant key signs as approver | `Denied` |
| SU-09 | Successor with an open ride requests another | `Busy` |
| SU-10 | Reason `compromised` with a recovery signature and one approval | `Denied` |
| SU-11 | Objection period ends with no approvals, clock +1 year | Nothing changes |
| SU-12 | Old key signature that is valid but absent from the history at the cutoff | Reported as unproven, never as valid evidence |
| SU-13 | Agent restored from an older copy, while the authority holds later actions by that key | Device `Denied` until replaced with approval. If a seed restore is ever offered: it syncs before writing, and `retain` works for a new ride |

## Adjudication

Tests marked † use `EndedSafely`. Before decision D3 the only expected result is that the decision does not exist.

| ID | Given and when | Expect |
|---|---|---|
| AJ-01 | `NoStart` in each allowed phase with the required approvals | Both holds released once. Settlement impossible. Both parties can book |
| AJ-02 | One approval where two are needed. One signer twice. Same person or organisation twice | `Denied` |
| AJ-03 | Approver is a party, former key of a party, Market signer or witness | `Denied` |
| AJ-04 | Approver removed from the roster, or without the `resolve` duty | `Denied` |
| AJ-05 | Any one field changed: marketplace, epoch, request, agreement, revision, phase, decision, expiry | `Denied`, `Stale` or `Invalid` |
| AJ-06 | Admission or succession approval reused for a resolution | `Denied` |
| AJ-07 | `NoStart` for PickupVerified, InProgress, Halfway, Reported, Disputed | `Invalid` |
| AJ-08 | Driver's signed `ended` statement submitted as a resolution | `Denied` |
| AJ-09 | Two different valid statements race, in both orders | Exactly one commits |
| AJ-10 | Refused once for a short threshold, then sent again with enough approvals | Succeeds. The refusal was not stored |
| AJ-11 | Settlement, dispute or any ride step after a resolution | `Invalid` |
| AJ-12 | Unrelated rides move the head before submission. Then an `observed` head from a fork | Succeeds. Then `Stale` |
| AJ-13 | Approver of a party's succession adjudicates that party's ride | `Denied` |
| AJ-14 | Committed outcome altered or withheld by the Market | Participant refuses the altered one, and shows the ride as unconfirmed, not released |
| AJ-15 | No reachable approvers, clock +10 years, repeated status reads and restarts, every committed phase | Holds identical. Ordinary rides still complete |
| AJ-16 † | `EndedSafely` with one approval, then two | `Denied`, then released |
| AJ-17 | Market drops every message about a case. An approver submits to the witness directly | Released once. Both parties can fetch and verify the outcome |
| AJ-18 | A party receives valid approvals with no outcome, or an outcome from another history | Shown as not recorded. Hold still shown |
| AJ-19 | Market and witness both withhold | Nothing released. The approver's follow-up is raised. Clock +1 year changes nothing |

**Property test.** Over seeded random schedules of commands, suspensions, successions, restarts, duplicates and clock jumps: no participant number is in two held rides, and every transition from held to released is one of the known steps, never time after confirmation.

## Vault

| ID | Given and when | Expect |
|---|---|---|
| VA-01 | Archive and digest file both replaced | Signature check fails, nothing restored |
| VA-02 | Archive signed by another participant, or for another marketplace | Refused |
| VA-03 | Older genuine archive | Restored only as evidence, with its generation and head shown as stale |
| VA-04 | Restored vault used to enrol or act | No access |
| VA-05 | Evidence re-obtained from the counterparty with one changed byte | Refused |
| VA-06 | Archive signed by a retired key before the cutoff | Verifies against the old key, using the binding history |

## Rollback

These need AUTH-01 packages 4 and 5.

| ID | Given and when | Expect |
|---|---|---|
| RB-01 | Restore the Market store from before a suspension | Refused or caught up. The suspended device stays out |
| RB-02 | Same, from before a succession | Old key stays retired |
| RB-03 | Same, from before a resolution, after the driver has a new ride | Refused. No participant in two rides |
| RB-04 | Restore the witness as well, with one participant floor surviving | That participant refuses the older head |
| RB-05 | **Negative control:** restore everything, floors included. Separately, start a new marketplace without importing open obligations | The old history does revive, and the hold is lost. The documents must keep saying so |

## Separate hosts

Two machines with **different administrators**, neither with an account on the other.

| ID | From the Market machine, as administrator | Expect |
|---|---|---|
| TH-01 | Search every file, process, log and backup it can reach for participant keys | None found. Seeded canary keys on the Market machine **are** found, proving the search works |
| TH-02 | Produce consent, retention or any ride command | Refused by the witness and the counterparty |
| TH-03 | Enrol a substitute device or key | Refused |
| TH-04 | Record, delay, reorder and replay all traffic of one ride | No additional state change |
| TH-05 | Serve altered participant software | Digest check stops the participant |

If the witness still runs on the Market's machine, TH-02 to TH-04 show only that signatures cannot be forged. They do not show that history cannot be rewritten.

## Recovery matrix

Each of the 56 rows, [RM-A1 to RM-G8](../architecture/RECOVERY_MATRIX.md), is one test.

| Rows | Can run |
|---|---|
| A, B and C, except A5, A7, A8, C8 | Against today's Market, as characterisation tests |
| D, except D5 and D7 | After signed ride commands |
| D5, D7, E and G | After succession |
| F, and A5, A7, A8, C8 | After `Resolve` |

## Gate for each package

| Package | Must pass before merge |
|---|---|
| 2a | EN-10, EN-14, example bytes reproduced in Rust |
| 2b | EN-01 to EN-13, EN-15 to EN-17, TH-01, TH-03, TH-05 |
| 2c | CM-01 to CM-05, TH-02, TH-04, RM-D rows except D5 and D7 |
| 3 | DV-01 to DV-09 |
| 4a | AJ-01 to AJ-15, AJ-17 to AJ-19, RM-A, B, C and F rows, RB-01, RB-03 to RB-05, the property test |
| 4b | AJ-16, and the tests the safety policy adds |
| 5 | SU-01 to SU-13, DV-10, RM-D5, D7, E and G rows, RB-02, VA-06 |
| 5b | VA-01 to VA-05 |
| 6 | Agent without a proof cannot join. Agent with another marketplace's proof cannot join. A suspended agent with a valid proof still cannot book |

All packages also keep the v2 golden vector, the seeded exclusivity schedules and the INT-01, GEO-01, INT-02 and SEC-01 journeys passing.
