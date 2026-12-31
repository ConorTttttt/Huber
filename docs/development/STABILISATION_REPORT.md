# Stabilisation report

2026-12-31. `main` at `0cc1a2e91a359a7c1350c34269bf2f8e2eda3b5f`. Synthetic data only. Nothing was merged, deployed or approved by this work.

**Result.** The open pull requests merge together without conflict, except #13. An external review then found defects in six drafts that the first combined test did not cover. All are fixed, and the fixed branches pass the Rust, web, browser and library tests together. **The Holochain runs on the fixed code are still in progress.** **It does not make Huber safe for independent participants.** See the [blocker register](SECURITY_BLOCKERS.md).

## Merge readiness

"Ready" means no known defect blocks a merge after the maintainer's review. All are drafts. Commits are the ones in the second combined test.

| PR | Commit | State | Note |
|---|---|---|---|
| [#32](https://github.com/ConorTttttt/Huber/pull/32) original R05 and R05B | `68e5047` | **Ready** | Already contained in #33 |
| [#21](https://github.com/ConorTttttt/Huber/pull/21) unused web packages | `b60a281` | **Ready** | Then mark the unused-package line in the independent review as fixed |
| [#25](https://github.com/ConorTttttt/Huber/pull/25) optional Paris demo | `8e975e7` | **Ready as opt-in** | Lancaster stays the default. Use a fresh database for each city |
| [#29](https://github.com/ConorTttttt/Huber/pull/29) MOBILE-01 feasibility | `ea334ed` | **Ready** | No physical phone was used |
| [#34](https://github.com/ConorTttttt/Huber/pull/34) GEO-03 package 1 | `137ca22` | **Ready as an isolated crate** | Decide the phone takeover rule before connecting it |
| [#39](https://github.com/ConorTttttt/Huber/pull/39) booking clock on `main` | `60655f5` | **Ready** | Merge before #27, which contains it |
| [#27](https://github.com/ConorTttttt/Huber/pull/27) AUTH-01 package 3 | `c19a356` | **Ready** | H2 fixed. Does not detect a restored database, as it states |
| [#28](https://github.com/ConorTttttt/Huber/pull/28) SEC-02 design | `0eb9f66` | **Ready** as a proposal | H3 fixed. Merging does not approve its open decisions |
| [#35](https://github.com/ConorTttttt/Huber/pull/35) SEC-02 package 2a | `3939ac8` | **Ready as an isolated crate** | H3 and M1 fixed. Nothing calls it yet, so blocker B1 stays open |
| [#37](https://github.com/ConorTttttt/Huber/pull/37) RT-01 package 1 | `b4459ab` | **Ready as an isolated crate** | M4 and M5 fixed. No network, encryption or phone |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) REL-01 workload | `7476197` | **Wait for its campaign** | M2 and M3 fixed. The 120 runs are being repeated with the stronger audit |
| [#33](https://github.com/ConorTttttt/Huber/pull/33) this integration branch | See the pull request | **After #27, #28 and #29** | Its ADR index links to their files |
| [#20](https://github.com/ConorTttttt/Huber/pull/20) register and handoff guide | See the pull request | **After #33** | Its links then change to `main` |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) GEO-02 benchmark | `3f50f08` | **Separate review** | Real Valencia results are in it |
| [#38](https://github.com/ConorTttttt/Huber/pull/38) GEO-02 package 4a | `c4d4fe4` | **Hold** | M6 fixed. Waits for #31 and ADR-005 accepted |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) RT-01 transport lab | | **Do not merge** | Lab branch |
| [#13](https://github.com/ConorTttttt/Huber/pull/13) parallel session guide | `234e287` | **Close as superseded** | Conflicts with `main` |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) | Pinned | **Leave open** | Experiments |

[#26](https://github.com/ConorTttttt/Huber/pull/26) was merged by the maintainer during this work.

## Merge sequence

| Step | Pull requests | Condition |
|---|---|---|
| 1 | #32, #21 | None |
| 2 | #25, #29, #34 | Keep their stated experimental limits |
| 3 | #30 | Repeated campaign passes |
| 4 | #39, then #27 | None |
| 5 | #28, then #35 | None |
| 6 | #37 | None |
| 7 | #33, then #20 | Steps 4 and 5 done, and #29 merged |
| 8 | #31, then #38 | Valencia review, then ADR-005 accepted |

Use merge commits. If a branch changes after the combined test, repeat the test before merging it.

## External review, 2026-12-31

The maintainer supplied a review of 13 drafts. This table records whether each finding was reproduced here. Each fix was made by the branch's owner and read here. Only M7 and B1 remain open.

| ID | Pull request | Finding | Checked here |
|---|---|---|---|
| H1 | #27, #35 | Ride commands still need no participant signature. This is blocker [B1](SECURITY_BLOCKERS.md#b1-unsigned-ride-commands) | **Reproduced** by running the worker |
| H2 | #27 | The clock is read before waiting for the database lock, so an expired offer could be judged with an old time | **Confirmed** in `retained.rs`. `main` did the same. **Fixed** in #27, and for `main` in #39 |
| H3 | #28, #35 | The marketplace identity fixes the founding members but not the approval policy, so a different policy would be accepted | **Confirmed. Fixed** in both, with a mismatch test |
| M1 | #35 | An enrolment checked earlier can expire before admission and still be admitted | **Confirmed. Fixed** |
| M2 | #30 | The audit opens only the two expected vaults, so a receipt stored by any of the other three goes unseen | **Confirmed. Fixed.** A new control plants damage and must be caught |
| M3 | #30 | A signature with extra text after it still passes | **Reproduced. Fixed** |
| M4 | #37 | The test grant issuer keeps every grant for ever | **Confirmed. Fixed** |
| M5 | #37 | Open connections and new grants measure expiry with different clocks | **Confirmed. Fixed** with one expiry rule |
| M6 | #38 | Health checks skip the request limits | **Confirmed. Fixed** with a separate limit |
| M7 | #25 | The database does not record its city | **Reproduced** earlier. **Required before Valencia becomes the default** |

**Also added to the SEC-02 design:** the key an operator uses to suspend someone, and a route for decisions that does not depend on the Market.

**Effect on the REL-01 evidence.** The 120 runs, and the 24 combined runs below, stay valid for what they measured. They cannot show that no receipt reached the wrong vault, or that every signature had the exact form, until they are repeated with the fixed audit.

## Conflicts found and resolved

| Conflict | Resolution |
|---|---|
| #27 and #29 both used **ADR-013** | #27 keeps 013, #28 keeps 014 and 015, #29 is renumbered to **016** with its links. Next free: **017** |
| #27, #28 and #29 added rows at the same place in the ADR index | All three dropped the row. The integration branch adds 012 to 016 |
| #39 and #27 changed the same lines of `main.rs` | #27 now contains #39 |
| R05 appears in both #31 and #32 | The files are identical (SHA-256 `13db4382…`), so Git merges them cleanly |
| #13 conflicts with everything in the roadmap | Superseded |
| The register in #20 described merged work as open | Refreshed |
| Milestone text said no work had started and R05 was missing | Corrected in the roadmap and specifications |
| "Changing the protocol crate changes the DNA hash" | Wrong, and corrected. Only the integrity zome, HDI and DNA properties do |
| #25 and #26: every city uses the same default database | **Not fixed.** Required before Valencia becomes the default. Recorded with the [Valencia change](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25) |

#25, #26 and #27 all edit `crates/int01`, and #25, #30 and #31 all edit CI. Both sets merge cleanly and pass together. Format 2 and format 3 databases refuse each other.

## Test evidence

### Second combined test, after the review fixes

Commit `3957716e6f2d5edfe11a72a703b3da397095d21f`: `main` at `0cc1a2e` plus every draft in the readiness table except #13, #36 and the pinned experiments.

| Kind | What ran | Result |
|---|---|---|
| Unit and integration | Rust format, lint and 93 workspace tests | Passed |
| Unit | New crates: statements, live position, presence and provider adapters, with mock providers | Passed |
| Unit | Independent statement vectors, and agreement with the Market's own signature check | Passed |
| Unit | Web type check, tests and build | Passed |
| Unit | Protocol vector, vault, recovery and vault audit. 32 session, diagnostics and workload tests | Passed |
| Unit | Mobile library and dependency boundary. No device | Passed |
| Contract | 57 benchmark tests and 11 contract tests, on samples | Passed |
| Browser, no conductor | INT-01, GEO-01 and Paris journeys in Chromium, without real map tiles | Passed |
| Security control | `tests/sec02_unsigned.mjs` | Gap still present, as expected |
| **Real conductors** | [INT-02](https://github.com/ConorTttttt/Huber/actions/runs/53016715149), [SEC-01](https://github.com/ConorTttttt/Huber/actions/runs/53016717714), [REL-01 workload, 4 runs each](https://github.com/ConorTttttt/Huber/actions/runs/53016720313) | **In progress** |

### First combined test, before the review

#34, #35, #37, #38 and #39 were not part of it.

Combined commit `ca167f8f3cdab7d723da80d2af7a35ca21e43c34`: `main` before #26, plus #20, #21 and #25 to #31. Superseded by the second test.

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
- [Valencia as the primary test location](VALENCIA_GEOGRAPHY.md). The map file has been downloaded and its checksum recorded. The larger candidate area holds all 16 landmark pins.
- **First real routing evidence, from #31, not reviewed here in depth.** On real Valencia roads, Valhalla and OSRM answered all 241 trips and broke no road rule its audit can check. GraphHopper made three banned U-turns. **Distance and arrival-time accuracy are not established.** Details are in `GEO02_VALENCIA_BENCHMARK.md` on that branch.
- **#38 runs the same trips through the Rust adapter.** A 50 m snap limit accepts 110 and 250 m accepts 210. Many test pins are landmark centres, so accepting more is not a reason to raise the limit.
- [Work ownership](WORK_OWNERSHIP.md) and the shared-file procedure.

## Decisions for the maintainer

| Decision | Recommendation | Blocks |
|---|---|---|
| Merge the ready drafts | In the sequence above | AUTH-01 package 4 |
| Close #13 | Yes | Nothing |
| Sign every ride command (SEC-02 package 2c) together with AUTH-01 package 4 | Yes. Neither alone stops the operator acting for a participant | Any independent participant |
| Paris after Valencia lands | Keep it as an opt-in second-city test, not the default | The Valencia demo change |
| Routing provider (ADR-005), Valencia area and snap limit | Follow #31: Valhalla and Photon, still experimental, the larger area, and 50 m until there are kerbside pins | #38, GEO-02 package 4b |
| When a second phone may take over a driver's shift | Decide before connecting #34. Today a phone that sends rejected positions still keeps its shift | GEO-03 package 2 |
| R05B's six open policy questions, and its changes to ADR-003 and ADR-006. Deferring MoQ is **decided** | Leave the rest proposed | GEO-03 and RT-01 beyond synthetic work |
| The 12 open decisions in #28 | Start with the five that unblock package 4a | SEC-02 packages 4 and 5 |
| Licence | Maintainer's choice | Any release |

## Next checkpoint

**When:** steps 1 to 7 are merged.

1. Agree one design for AUTH-01 package 4 and SEC-02 package 2c before either is coded, because both change `crates/int01`. This closes blocker B1.
2. Make the database record its city, then make Valencia the demo default.
3. Bring the new crates into the root workspace in one change, now that #27 no longer holds it.
4. Check that no draft adds a second default city, a second signed-statement format or its own copy of the presence rules.
5. Settle ADR-005, then merge #38.
