# Stabilisation report

**Continued in [integration round 2](INTEGRATION_ROUND_2.md),** which has the current merge order.

2026-12-31. The review started from `main` at `0cc1a2e91a359a7c1350c34269bf2f8e2eda3b5f`. Synthetic data only. The maintainer then authorised merging what was safe, and eleven drafts were merged. Nothing was deployed, and no policy was approved.

**Result.** The open pull requests merge together without conflict, except #13. An external review then found defects in six drafts that the first combined test did not cover. All are fixed, and the fixed branches pass the Rust, web, browser, library and real-conductor tests together. **It does not make Huber safe for independent participants.** See the [blocker register](SECURITY_BLOCKERS.md).

## Merge readiness

Commits are the ones in the second combined test, except #28, where a later commit only records two decisions as deferred.

| PR | Commit | State | Note |
|---|---|---|---|
| [#32](https://github.com/ConorTttttt/Huber/pull/32) original R05 and R05B | `68e5047` | **Merged** as `1753988` | Already contained in #33 |
| [#21](https://github.com/ConorTttttt/Huber/pull/21) unused web packages | `b60a281` | **Merged** as `cdfc4e1` | The unused-package line in the independent review can now be marked fixed |
| [#25](https://github.com/ConorTttttt/Huber/pull/25) optional Paris demo | `8e975e7` | **Merged** as `0b85de6` | Lancaster stays the default. Use a fresh database for each city |
| [#29](https://github.com/ConorTttttt/Huber/pull/29) MOBILE-01 feasibility | `ea334ed` | **Merged** as `2f16431` | No physical phone was used |
| [#34](https://github.com/ConorTttttt/Huber/pull/34) GEO-03 package 1 | `137ca22` | **Merged** as `62aedf8` | Decide the phone takeover rule before connecting it |
| [#39](https://github.com/ConorTttttt/Huber/pull/39) booking clock on `main` | `60655f5` | **Merged** as `d3f5148` | Merged before #27, which contains it |
| [#27](https://github.com/ConorTttttt/Huber/pull/27) AUTH-01 package 3 | `c19a356` | **Merged** as `d99c423` | H2 fixed. Does not detect a restored database, as it states |
| [#28](https://github.com/ConorTttttt/Huber/pull/28) SEC-02 design | `5df2e76` | **Merged** as `e5615f2` | H3 fixed. Merged as a proposal. Its open decisions are not approved |
| [#35](https://github.com/ConorTttttt/Huber/pull/35) SEC-02 package 2a | `3939ac8` | **Merged** as `ca6b980` | H3 and M1 fixed. Nothing calls it yet, so blocker B1 stays open |
| [#37](https://github.com/ConorTttttt/Huber/pull/37) RT-01 package 1 | `b4459ab` | **Merged** as `489499f` | M4 and M5 fixed. No network, encryption or phone |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) REL-01 workload | `f2e9111` | **Ready** | M2 and M3 fixed. Its [repeated campaign](https://github.com/ConorTttttt/Huber/actions/runs/53016349063) and [damage control](https://github.com/ConorTttttt/Huber/actions/runs/53016351880) passed on `7476197`. Later commits change only documents |
| [#33](https://github.com/ConorTttttt/Huber/pull/33) this integration branch | `9943984` | **Merged** as `8b74ad7` | Everything its ADR index links to is merged |
| [#20](https://github.com/ConorTttttt/Huber/pull/20) register and handoff guide | See the pull request | **After #33** | Its links then change to `main` |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) GEO-02 benchmark | `3f50f08` | **Separate review** | Real Valencia results are in it |
| [#38](https://github.com/ConorTttttt/Huber/pull/38) GEO-02 package 4a | `c4d4fe4` | **Hold** | M6 fixed. Waits for #31 |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) RT-01 transport lab | | **Do not merge** | Lab branch |
| [#13](https://github.com/ConorTttttt/Huber/pull/13) parallel session guide | `234e287` | **Close as superseded** | Conflicts with `main` |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) | Pinned | **Leave open** | Experiments |

[#26](https://github.com/ConorTttttt/Huber/pull/26) was merged by the maintainer during this work.

## Merge sequence

| Step | Pull requests | Condition |
|---|---|---|
| Done | #32, #21, #25, #29, #34, #39, #27, #37, #28, #35, #33, in that order | None |
| 1 | #20 | None |
| 2 | #30 | None |
| 3 | #31, then #38 | The maintainer's approval. ADR-005 is accepted for experiments |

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
| **Real conductors** | [INT-02](https://github.com/ConorTttttt/Huber/actions/runs/53016715149), [SEC-01](https://github.com/ConorTttttt/Huber/actions/runs/53016717714), [REL-01 workload, 4 runs each](https://github.com/ConorTttttt/Huber/actions/runs/53016720313) | Passed, 24 of 24 workload runs |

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
| Merge the remaining drafts | In the sequence above | GEO-02 and REL-01 |
| Close #13 | Yes | Nothing |
| Sign every ride command (SEC-02 package 2c) together with AUTH-01 package 4 | Yes. Neither alone stops the operator acting for a participant | Any independent participant |
| Paris after Valencia lands | Keep it as an opt-in second-city test, not the default | The Valencia demo change |
| Routing provider, Valencia area and snap limit | **Decided on 2026-12-31, for experiments only:** Valhalla and Photon, `valencia-city-and-airport`, 50 m. Recorded in #31 | GEO-02 package 4b still waits for #31 and #38 |
| When a second phone may take over a driver's shift | Decide before connecting #34. Today a phone that sends rejected positions still keeps its shift | GEO-03 package 2 |
| R05B's six open policy questions, and its changes to ADR-003 and ADR-006. Deferring MoQ is **decided** | Leave the rest proposed | GEO-03 and RT-01 beyond synthetic work |
| The 12 open decisions in #28 | Start with the five that unblock package 4a | SEC-02 packages 4 and 5 |
| Licence | Maintainer's choice | Any release |

## Next checkpoint

**When:** #20 and #30 are merged.

1. Agree one design for AUTH-01 package 4 and SEC-02 package 2c before either is coded, because both change `crates/int01`. This closes blocker B1.
2. Make the database record its city, then make Valencia the demo default.
3. Bring the new crates into the root workspace in one change, now that #27 no longer holds it.
4. Check that no draft adds a second default city, a second signed-statement format or its own copy of the presence rules.
5. Merge #31, then #38, with the maintainer's approval.
