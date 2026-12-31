# Stabilisation report

2026-12-31. `main` at `0cc1a2e91a359a7c1350c34269bf2f8e2eda3b5f`. Synthetic data only. Nothing was merged, deployed or approved by this work.

**Result.** The open pull requests now merge together without conflict, and the combined code passes the Rust, web, browser and real-conductor tests. That makes them a sound base for more synthetic work. **It does not make Huber safe for independent participants.** See the [blocker register](SECURITY_BLOCKERS.md).

## Merge readiness

"Ready" means no known defect blocks a merge after the maintainer's review. All are drafts.

| PR | Commit | State | Note |
|---|---|---|---|
| [#32](https://github.com/ConorTttttt/Huber/pull/32) original R05 and R05B | `68e5047` | **Ready** | Already contained in the integration branch |
| [#21](https://github.com/ConorTttttt/Huber/pull/21) unused web packages | `b60a281` | **Ready** | Then mark the unused-package line in the independent review as fixed |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) REL-01 workload | `61cbb34` | **Ready** | 120 of 120 runs passed on its branch. With 20 runs for each case, a failure rate up to about 14% could still go unseen, so REL-01 is not complete |
| [#25](https://github.com/ConorTttttt/Huber/pull/25) optional Paris demo | `8e975e7` | **Ready as opt-in** | Lancaster stays the default. Use a fresh database for each city |
| [#27](https://github.com/ConorTttttt/Huber/pull/27) AUTH-01 package 3 | `f2ff4b3` | **Ready** | Not connected to any mode, and does not detect a restored database. Both stated correctly |
| [#28](https://github.com/ConorTttttt/Huber/pull/28) SEC-02 design | `8536f65` | **Ready** as a proposal | Merging it does not approve its 12 open decisions |
| [#29](https://github.com/ConorTttttt/Huber/pull/29) MOBILE-01 feasibility | `ea334ed` | **Ready** | Its decision is now ADR-016. No physical phone was used |
| Integration branch | `claude/integration-r05b-stabilisation` | **After #27, #28 and #29** | Its ADR index links to their files |
| [#20](https://github.com/ConorTttttt/Huber/pull/20) register and handoff guide | See the pull request | **After the integration branch** | Its register links to documents in it |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) GEO-02 benchmark | `0c37cc7` | **Wait** | Merges cleanly, but Valencia commits are coming. Test again when they land |
| [#13](https://github.com/ConorTttttt/Huber/pull/13) parallel session guide | `234e287` | **Close as superseded** | Conflicts with `main`. Its corrections are here and its ownership table is replaced |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) | Pinned | **Leave open** | Experiments |

[#26](https://github.com/ConorTttttt/Huber/pull/26) was merged by the maintainer during this work.

**Opened after the combined test.** Each only adds files, takes no ADR number and is outside the evidence below.

| PR | State |
|---|---|
| [#34](https://github.com/ConorTttttt/Huber/pull/34) GEO-03 package 1, `crates/huber-presence` | Not reviewed here. Merges cleanly |
| [#35](https://github.com/ConorTttttt/Huber/pull/35) SEC-02 package 2a, `crates/huber-statements` | Not reviewed here. Merges cleanly. Nothing calls it yet, so blocker B1 stays open |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) RT-01 transport comparison | Lab branch. **Do not merge** |

## Merge sequence

1. #32, #21, #30 and #25, in any order.
2. #27, then #28, then #29.
3. The integration branch, then #20.
4. #31 whenever its Valencia work is reviewed. It does not block the others.

Use merge commits. If a commit in the table changes, repeat the combined test before merging it.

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
| #25 and #26: every city uses the same default database | **Not fixed.** Low severity, recorded with the [Valencia change](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25) |

#25, #26 and #27 all edit `crates/int01`, and #25, #30 and #31 all edit CI. Both sets merge cleanly and pass together. Format 2 and format 3 databases refuse each other.

## Test evidence

Combined commit `ca167f8f3cdab7d723da80d2af7a35ca21e43c34`: `main` before #26, plus #20, #21 and #25 to #31. Later changes to these branches were documentation only, so the code results still apply. The exception is a CI step for the new control, which was run locally.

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

**Not run:** any physical phone, two hosts with separate administrators, a multi-hour run, network partitions, slow disk, any router on real roads, and any Valencia measurement. The browser tests used no real map tiles.

## Research intake

- [R05B checked against the code](../research/summaries/R05B-Realtime-Networking.md). Ten security gaps in the tracking design need answers before encryption code. The original is unchanged.
- [GEO-03 dependencies](specs/GEO-03.md) and [RT-01 dependencies](specs/RT-01.md#required-before-each-step).
- [Valencia as the primary test location](VALENCIA_GEOGRAPHY.md). The map file has been downloaded and its checksum recorded. Coverage of the candidate areas is not checked yet.
- [Work ownership](WORK_OWNERSHIP.md) and the shared-file procedure.

## Decisions for the maintainer

| Decision | Recommendation | Blocks |
|---|---|---|
| Merge the ready drafts | In the sequence above | AUTH-01 package 4 |
| Close #13 | Yes | Nothing |
| Sign every ride command (SEC-02 package 2c) together with AUTH-01 package 4 | Yes. Neither alone stops the operator acting for a participant | Any independent participant |
| Paris after Valencia lands | Keep it as an opt-in second-city test, not the default | The Valencia demo change |
| Valencia service area, snap limit and accuracy limits | Wait for the first real routing run | GEO-02 provider choice |
| R05B's six open policy questions, and its changes to ADR-003 and ADR-006. Deferring MoQ is **decided** | Leave the rest proposed | GEO-03 and RT-01 beyond synthetic work |
| The 12 open decisions in #28 | Start with the five that unblock package 4a | SEC-02 packages 4 and 5 |
| Licence | Maintainer's choice | Any release |

## Next checkpoint

**When:** #27 to #30 and the integration branch are merged, and #31 has its Valencia commits.

1. Repeat the combined test on the new `main` with every open draft. Include `huber-presence`, the SEC-02 statement library and the holochain-moq audit, which started on 2026-12-31.
2. Agree one design for AUTH-01 package 4 and SEC-02 package 2c before either is coded, because both change `crates/int01`.
3. Check that no draft adds a second default city, a second signed-statement format or its own copy of the presence rules.
4. Review the first real Valencia routing results from #31.
