# SEC-02 open policy decisions

Status: **D6, D7, D9, D17 and D18 are accepted** in [ADR-015](decisions/ADR-015-enrolment-rules.md). D16 follows from the maintainer's brief. **The other 14 are open.** Their recommendations are proposals from the design work, not decisions. Record each answer in an ADR before the package it blocks begins.

**Safety** means a qualified human safety adviser should advise before the maintainer decides. Legal and privacy advice is needed where stated.

## Decide later: suspension and device replacement

**On 2026-12-31 the maintainer chose to decide D19 and D20 later.** Neither recommendation is accepted.

| Still to decide | Until then | Decide before |
|---|---|---|
| **D19.** May the Market operator suspend a participant, and with which key? | No operator key is defined, and the statement library refuses the `suspend` duty. Today's local suspension file is unchanged | SEC-02 package 5, or moving suspension into the booking witness, whichever comes first |
| **D20.** Who approves a new certificate when the device key is lost but the signing key is safe? | The new design refuses replacement. Today's local `replace` procedure is unchanged | The replacement part of SEC-02 package 3. Renewal can go ahead |

## All decisions

| ID | Question | Recommendation | Decides | Blocks |
|---|---|---|---|---|
| D1 | Who may adjudicate? | Named people from a body independent of the Market, the witness and both parties | Maintainer | Package 4 |
| D2 | How many approvals? | [Option C](ADJUDICATION_POLICY.md#how-many-approvals): two whenever travel may have started, or when nobody reachable signs that it did not. Option D, always two, for a first pilot | Maintainer, **safety** | Package 4 |
| D3 | What evidence shows a ride ended safely? | None offered. Keep `EndedSafely` out of the code until answered | **Safety**, then maintainer | Package 4b |
| D4 | What evidence shows a ride never started? | Signed statement from the reachable party, contact attempt to the other, no contradicting record | Maintainer, **safety** | Package 4a |
| D5 | Who approves succession, and how many? | One approver plus the recovery key for a loss. Two approvers if there is no recovery key or theft is suspected. Never the claimant, never the Market alone | Maintainer | Package 5 |
| D6 | Who approves enrolment, and how is a duplicate person detected? | **Accepted.** One approver who is not the Market operator. A private duplicate check outside the ledger | Maintainer, privacy advice | Package 2 |
| D7 | Is an offline recovery key required? | **Accepted.** Optional but recommended. Requiring it excludes people who cannot store one safely | Maintainer | Package 2, because the format carries it |
| D8 | How long may others object to a succession? | 24 hours for a loss, with a shorter period only if a second approver agrees. It only delays | Maintainer | Package 5 |
| D9 | May certificates renew without a person? | **Accepted.** Yes. The mechanism is tested, see V4. Conditions: only if the agent, old and new device keys all sign, the participant is not suspended and the old certificate is valid. Proposed timings, not yet accepted: seven-day life, renew from 72 hours left, 24-hour overlap | Maintainer | Packages 2 and 3 |
| D10 | What may a successor do on an open ride? | Read and give statements only | Maintainer, **safety** | Package 5 |
| D11 | Who responds to emergencies, at what hours, how fast? | No recommendation. Must be staffed before any real passenger | **Safety**, maintainer | PILOT-01 and package 4b |
| D12 | What if every approver key is lost? | Sealed offline roster-recovery keys held by three separate people, any two able to replace the roster and nothing else. Otherwise retire the marketplace and carry every open obligation forward | Maintainer | Package 4 |
| D13 | How long are case files, resolutions and key history kept? | Resolution, succession and key history as long as any agreement must verify. Case files for a shorter, stated period | Maintainer, legal and privacy advice | Package 4, AUTH-01 package 6 |
| D14 | Should no-shows and unacknowledged arrivals have an ordinary path? | Yes, designed separately before a pilot, with both parties' signatures where possible. Not by timeout | Maintainer, **safety** | Pilot workload, not package 4 |
| D15 | Should a dispute say whether travel ended? | Yes. It is a booking change, so it belongs with AUTH-01's owner | Maintainer | Usability of package 4b |
| D16 | Is R03's timed termination adopted? | **Settled: no.** The brief for this package says a release must not happen merely because a timeout elapsed | Maintainer, 2026-12-31 | Nothing |
| D17 | How do participants get software the Market cannot alter? | **Accepted.** Reproducible build with a published digest, signed by someone other than the Market operator. The digest must cover the coordinator zome separately, because the DNA hash does not | Maintainer | Package 2 custody claim |
| D18 | Should participants be offered a sealed backup of the agent seed? | **Accepted.** Not in the first version. Use succession instead. A backup must be made before the key is first used, whoever opens it is the participant, private entries are not restored, and a wrong restart forks the chain. See V2 | Maintainer | Package 2, because the key is created there |
| D19 | May the Market operator suspend a participant, and with which identity? | **[Decide later](#decide-later-suspension-and-device-replacement).** Proposed: yes, with a roster key whose only duty is `suspend`. It can restrict and never approve or reinstate. It can deny service unfairly, so each suspension is signed and recorded | Maintainer | Package 5 |
| D20 | Who approves a new certificate when the device key is lost but the signing key is safe? | **[Decide later](#decide-later-suspension-and-device-replacement).** Proposed: one enrolment approver, who first checks that the loss was not a theft | Maintainer | Package 3, for replacement only |

## Smallest set to unblock work

- **Package 2** (enrolment): nothing further to start. Naming the approver and software signer is needed before claiming independent custody.
- **Package 4a** (`NoStart` only): D1, D2, D4, D12, D13.
- **Package 5** (suspension and succession): D5, D8, D10, D19.
- **Founding any real marketplace:** D12 and the thresholds in D2 and D5, because the [founding policy](SEC02_MESSAGE_FORMATS.md#approval-policy) is part of its identity.
- **Package 4b** (`EndedSafely`): D3 and D11. This may reasonably stay unanswered for a long time.

## Reference points from outside

These inform the choices. They do not decide them, and none is legal advice. No pilot location is chosen.

| Decision | Source | What it says |
|---|---|---|
| D5 | [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b/events), 4.2.2.2 | Recovery at its middle assurance level takes two recovery codes from different methods, one code plus a bound authenticator, or repeated identity proofing. One approver plus a recovery key has a similar two-part shape |
| D8 | Same, 4.2.3 | Every recovery must notify the subscriber. It supports the notice, not the 24 hours |
| D11 | [TfL notice 03/18](https://content.tfl.gov.uk/03-18-voice-contact-requirement.pdf) | London operators must have someone passengers can speak to during business hours and at all times during a journey |
| D13 | [DfT statutory standards](https://www.gov.uk/government/publications/statutory-taxi-and-private-hire-vehicle-standards/statutory-taxi-and-private-hire-vehicle-standards), 8.3 | Suggests keeping booking records for at least 6 months. It does not address adjudication files |

Nothing found answers D3. It still needs a safety adviser.

## Technical assumptions, now tested

Run on 2026-12-31 with Holochain 0.7.2, Lair 0.9.0 and Node 22.24 on **one machine**, with synthetic keys. The host has no IPv6, so every conductor used the [documented workaround](../development/MAIN01_INTEGRATION.md#ipv6-disabled-hosts). The scripts were throwaway and are not in the repository.

| ID | Assumption | Result |
|---|---|---|
| V1 | An enrolment statement can be signed through Lair before the cell runs | **Partly true.** A cell awaiting its membership proof refuses zome calls. The embedded Lair offers no way in while the conductor runs. A separate Lair server signed correctly while the app waited, and added no prefix. Anything that can reach that server can sign *any* bytes, so a trusted local signer must check the statement. Only package 6 needs this |
| V2 | A sealed seed can restore the same agent without forking its chain | **Partly true, and risky.** See below |
| V3 | A coordinator change leaves the DNA hash unchanged | **True.** Changing the integrity zome did change it. Installed participants keep the old coordinator until an explicit `UpdateCoordinators`, which kept the chain. The runtime never calls it, so an upgrade step is needed |
| V4 | Overlapping certificates work without restarting the Market | **True on a minimal server.** `setSecureContext` admitted the new certificate and kept the old one. After removal, an **already open connection still worked**. So did a resumed session when ticket keys were fixed. Checking the fingerprint on every request closed both gaps |

### V2 in detail

| Restored from | Result |
|---|---|
| Whole stopped data directory at the last action, original never started again | Same agent and chain. Works |
| The same directory with the original also running | The chain forks. A networked peer notices. **Both copies can still sign** |
| An **older** directory, started the normal way | **Forks with only one copy running**, because starting the app writes to the chain |
| An older directory, synced from a peer before any write | No fork. Later private entries are missing |
| Seed or keystore, then an ordinary reinstall | A second chain under the same key. Never do this |
| Seed or keystore, then `restore_from_dht` with two peers | Same key and public history. Private entries are lost |

After private entries are lost, the current `retain` function fails with `missing marker`, for new rides as well as old ones. A key generated through the admin interface cannot be exported, so a sealed seed has to exist before installation.
