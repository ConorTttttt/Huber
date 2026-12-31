# Stabilisation report

2026-12-31. `main` at `0cc1a2e91a359a7c1350c34269bf2f8e2eda3b5f`. Synthetic data only. Nothing was merged, deployed or approved by this work.

**Result.** The open pull requests merge together without conflict, except #13. The first combined code passed the Rust, web, browser and real-conductor tests, but a later review found defects those tests do not cover. **Five drafts need fixes before merging**, and the combined test must then be repeated. **It does not make Huber safe for independent participants.** See the [blocker register](SECURITY_BLOCKERS.md).

## Merge readiness

Updated after the [external review](#external-review-2026-12-31) of 31 December. It found defects in #27, #28, #30 and #35 that this report's first version missed when it called #27, #28 and #30 ready.

"Ready" means no known defect blocks a merge after the maintainer's review. All are drafts.

| PR | State | Note |
|---|---|---|
| [#32](https://github.com/ConorTttttt/Huber/pull/32) original R05 and R05B | **Ready** | Already contained in #33 |
| [#21](https://github.com/ConorTttttt/Huber/pull/21) unused web packages | **Ready** | Then mark the unused-package line in the independent review as fixed |
| [#25](https://github.com/ConorTttttt/Huber/pull/25) optional Paris demo | **Ready as opt-in** | Lancaster stays the default. Use a fresh database for each city |
| [#29](https://github.com/ConorTttttt/Huber/pull/29) MOBILE-01 feasibility | **Ready** | Its decision is ADR-016. No physical phone was used |
| [#34](https://github.com/ConorTttttt/Huber/pull/34) GEO-03 package 1 | **Ready as an isolated crate** | Decide the phone takeover rule before connecting it |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) REL-01 workload | **Changes needed** | Findings M2 and M3. Repeat the conductor campaign after them |
| [#27](https://github.com/ConorTttttt/Huber/pull/27) AUTH-01 package 3 | **Changes needed** | Finding H2. Does not detect a restored database, as it states |
| [#28](https://github.com/ConorTttttt/Huber/pull/28) SEC-02 design | **Changes needed** | Finding H3 and two design gaps. Merging does not approve its open decisions |
| [#35](https://github.com/ConorTttttt/Huber/pull/35) SEC-02 package 2a | **Changes needed** | Findings H3 and M1. Nothing calls it yet, so blocker B1 stays open |
| [#37](https://github.com/ConorTttttt/Huber/pull/37) RT-01 package 1 | **Changes needed** | Findings M4 and M5. Synthetic only: no network, encryption or phone |
| [#33](https://github.com/ConorTttttt/Huber/pull/33) this integration branch | **After #27, #28 and #29** | Its ADR index links to their files |
| [#20](https://github.com/ConorTttttt/Huber/pull/20) register and handoff guide | **After #33** | Its links then change to `main` |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) GEO-02 benchmark | **Separate review** | Valencia work is still being added |
| [#38](https://github.com/ConorTttttt/Huber/pull/38) GEO-02 package 4a | **Hold** | Finding M6, then #31, then ADR-005 accepted |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) RT-01 transport lab | **Do not merge** | Lab branch |
| [#13](https://github.com/ConorTttttt/Huber/pull/13) parallel session guide | **Close as superseded** | Conflicts with `main` |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) | **Leave open** | Pinned experiments |

[#26](https://github.com/ConorTttttt/Huber/pull/26) was merged by the maintainer during this work.

## Merge sequence

| Step | Pull requests | Condition |
|---|---|---|
| 1 | #32, #21 | None |
| 2 | #25, #29, #34 | Keep their stated experimental limits |
| 3 | #30 | Audit fixes, and a repeated campaign |
| 4 | #27 | Clock fix |
| 5 | #28, then #35 | Both agree on the founding policy |
| 6 | #37 | Memory and expiry fixes |
| 7 | #33, then #20 | Combined test repeated on the fixed branches |
| 8 | #31, then #38 | Valencia review, then ADR-005 accepted |

Use merge commits. If a branch changes after the combined test, repeat the test before merging it.

## External review, 2026-12-31

The maintainer supplied a review of 13 drafts. This table records whether each finding was reproduced here. The owners of each branch are making the fixes.

| ID | Pull request | Finding | Checked here |
|---|---|---|---|
| H1 | #27, #35 | Ride commands still need no participant signature. This is blocker [B1](SECURITY_BLOCKERS.md#b1-unsigned-ride-commands) | **Reproduced** by running the worker |
| H2 | #27 | The clock is read before waiting for the database lock, so an expired offer could be judged with an old time | **Confirmed** in `retained.rs`. **`main` does the same** in `crates/int01/src/main.rs`, which matters only when two processes share one database |
| H3 | #28, #35 | The marketplace identity fixes the founding members but not the approval policy, so a different policy would be accepted | **Confirmed** in `verify.rs` |
| M1 | #35 | An enrolment checked earlier can expire before admission and still be admitted | **Confirmed** in `verify.rs` |
| M2 | #30 | The audit opens only the two expected vaults, so a receipt stored by any of the other three goes unseen | **Confirmed** in `audit.mjs` |
| M3 | #30 | A signature with extra text after it still passes | **Reproduced** with the same Node decoding |
| M4 | #37 | The test grant issuer keeps every grant for ever | **Confirmed** in `synthetic.rs` |
| M5 | #37 | Open connections and new grants measure expiry with different clocks | **Confirmed** in `synthetic.rs`. No test run |
| M6 | #38 | Health checks skip the request limits | **Confirmed**. The code says this is intended, so it needs a separate limit |
| M7 | #25 | The database does not record its city | **Reproduced** earlier. **Required before Valencia becomes the default** |

**Also needed in the SEC-02 design:** who may suspend a participant and how that person is identified, and how a decision reaches both parties if the Market withholds it.

**Effect on the REL-01 evidence.** The 120 runs, and the 24 combined runs below, stay valid for what they measured. They cannot show that no receipt reached the wrong vault, or that every signature had the exact form, until they are repeated with the fixed audit.

## Conflicts found and resolved

| Conflict | Resolution |
|---|---|
| #27 and #29 both used **ADR-013** | #27 keeps 013, #28 keeps 014 and 015, #29 is renumbered to **016** with its links. Next free: **017** |
| #27, #28 and #29 added rows at the same place in the ADR index | All three dropped the row. The integration branch adds 012 to 016 |
| R05 appears in both #31 and #32 | The files are identical (SHA-256 `13db4382…`), so Git merges them cleanly |
| #13 conflicts with everything in the roadmap | Superseded |
| The register in #20 described merged work as open | Refreshed |
| Milestone text said no work had started and R05 was missing | Corrected in the roadmap and specifications |
| "Changing the protocol crate changes the DNA hash" | Wrong, and corrected. Only the integrity zome, HDI and DNA properties do |
| #25 and #26: every city uses the same default database | **Not fixed.** Required before Valencia becomes the default. Recorded with the [Valencia change](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25) |

#25, #26 and #27 all edit `crates/int01`, and #25, #30 and #31 all edit CI. Both sets merge cleanly and pass together. Format 2 and format 3 databases refuse each other.

## Test evidence

**Before the review fixes.** #34, #35, #37 and #38 were not part of it.

Combined commit `ca167f8f3cdab7d723da80d2af7a35ca21e43c34`: `main` before #26, plus #20, #21 and #25 to #31. #31 has changed code since, and the review fixes will change more, so this will be repeated.

| Kind | What ran | Result |
|---|---|---|
| Unit and integration | Rust format, lint and 91 workspace tests | Passed |
| Unit | Web type check, 20 tests, build | Passed |
| Unit | Protocol vector, vault, recovery, session and workload tests | Passed |
| Unit | Mobile library tests and dependency boundary. No device | Passed |
| Contract | 49 benchmark tests and 11 contract tests, on samples | Passed |
| Browser, no conductor | INT-01, GEO-01 and Paris journeys in Chromium | Passed |
| **Real conductors** | [INT-02, normal and delayed](https://github.com/ConorTttttt/Huber/actions/runs/53004062310) | Passed |
| **Real conductors** | [SEC-01, first ride and repeat](https://github.com/ConorTttttt/Huber/actions/runs/53004064652) | Passed |
| **Real conductors** | [REL-01 workload, 6 cases, 4 runs each](https://github.com/ConorTttttt/Huber/actions/runs/53004112457) | 24 of 24 passed |
| Security control | `tests/sec02_unsigned.mjs` on `main` and combined | [Gap confirmed](SECURITY_BLOCKERS.md#b1-unsigned-ride-commands) |

The conductor runs use real Holochain 0.7.2 on GitHub machines with synthetic riders, all on one host each.

**Not run:** any physical phone, two hosts with separate administrators, a multi-hour run, network partitions, slow disk, and independent road distances or timed drives. The browser tests used no real map tiles.

## Research intake

- [R05B checked against the code](../research/summaries/R05B-Realtime-Networking.md). Ten security gaps in the tracking design need answers before encryption code. The original is unchanged.
- [GEO-03 dependencies](specs/GEO-03.md) and [RT-01 dependencies](specs/RT-01.md#required-before-each-step).
- [Valencia as the primary test location](VALENCIA_GEOGRAPHY.md). The map file has been downloaded and its checksum recorded. Coverage of the candidate areas is not checked yet.
- **First real routing evidence, from #38:** [241 Valencia trips](https://github.com/ConorTttttt/Huber/actions/runs/53012988951) on real roads through the Rust adapter to Valhalla 3.9.3. It accepted 210 with a 250 m snap limit and 110 with 50 m. The run was checked here to have passed. Photon's Valencia figures, 15 of 16 known places first, come from its author's machine only.
- **This does not select a provider or a snap limit.** Many test pins are landmarks, not kerbs, so a looser limit only hides poor pins. Route legality, distances and times are measured in #31, which is not reviewed here.
- [Work ownership](WORK_OWNERSHIP.md) and the shared-file procedure.

## Decisions for the maintainer

| Decision | Recommendation | Blocks |
|---|---|---|
| Merge the ready drafts | Steps 1 and 2 now, the rest as fixes land | AUTH-01 package 4 |
| Close #13 | Yes | Nothing |
| Sign every ride command (SEC-02 package 2c) together with AUTH-01 package 4 | Yes. Neither alone stops the operator acting for a participant | Any independent participant |
| Paris after Valencia lands | Keep it as an opt-in second-city test, not the default | The Valencia demo change |
| Valencia service area, snap limit and accuracy limits | Wait for #31's results with kerbside pins. Do not choose 250 m because it accepts more trips | GEO-02 provider choice |
| When a second phone may take over a driver's shift | Decide before connecting #34. Today a phone that sends rejected positions still keeps its shift | GEO-03 package 2 |
| R05B's six open policy questions, and its changes to ADR-003 and ADR-006. Deferring MoQ is **decided** | Leave the rest proposed | GEO-03 and RT-01 beyond synthetic work |
| The 12 open decisions in #28 | Start with the five that unblock package 4a | SEC-02 packages 4 and 5 |
| Licence | Maintainer's choice | Any release |

## Next checkpoint

**When:** the owners have pushed their fixes to #27, #28, #30, #35, #37 and #38.

1. Repeat the combined build and full tests with every mergeable draft, including the conductor suites.
2. Repeat the REL-01 campaign with the stronger audit.
3. After the merges, agree one design for AUTH-01 package 4 and SEC-02 package 2c before either is coded, because both change `crates/int01`.
4. Check that no draft adds a second default city, a second signed-statement format or its own copy of the presence rules.
5. Review Valencia results in #31 and settle ADR-005.
