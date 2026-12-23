# MAIN-02 — merge and post-merge verification

2026-12-23. Synthetic data only. No release, tag, license or deployment was created.

## Before merging

| Check | Result |
|---|---|
| Pull request #11 | Open, mergeable, head `fd9fac2904f343b7ff8b380931a5c1858758c4e8`, unchanged since review |
| CI on that commit | web, rust, protocol and browser passed |
| `main` | Still `43709d5`. Nothing new had landed |
| Critical or consolidation-blocking findings | None open. Three High limitations remain, listed in the [review](INDEPENDENT_CODE_REVIEW.md#high) |

## Merge

Merge commit `1a5cf63945f9260c94a64a7f4c908077a7eda803`, parents `43709d5` and `fd9fac2`. Its tree is identical to the reviewed commit. Phase 1, BASE-01, GEO-01, INT-02 and SEC-01 commits are all ancestors.

| Pull requests | State | Checked |
|---|---|---|
| #1, #7 | Merged, recognised by GitHub | Heads are ancestors of `main` |
| #8, #9, #10 | Closed as superseded | No commits outside `main` |
| #6 | Closed as superseded | Both code commits are patch-identical to commits on `main`. Its documentation commit differs only in README and research-matrix links. Its remaining commits are HC-01 to HC-04 |
| #2 to #5 | Open | Experiments, not part of the application |

#8 and #9 were closed within two seconds of the merge, without a separate request. GitHub shows them as closed, not merged, because their base branches were not `main`. All branches remain at their original commits.

## After merging

| Check | Where | Result |
|---|---|---|
| CI on `1a5cf63` | [run 51217352049](https://github.com/ConorTttttt/Huber/actions/runs/51217352049) | web, rust, protocol, browser passed |
| INT-02 on `1a5cf63`, normal and delayed discovery | [run 51217462121](https://github.com/ConorTttttt/Huber/actions/runs/51217462121) | Both passed |
| SEC-01, six rootless containers, vault rotation and a second ride | [run 51218664705](https://github.com/ConorTttttt/Huber/actions/runs/51218664705), follow-up branch at `6fdaab3` | Passed. The same run repeated both INT-02 journeys, which passed |

SEC-01 had no GitHub job before MAIN-02, so it ran from the follow-up branch. That branch differs from `main` in names, versions and documentation, not in booking, protocol or container code.

The [first SEC-01 attempt](https://github.com/ConorTttttt/Huber/actions/runs/51217773096) completed the first ride, then failed at the start of the second. The fleet restarted within the 30-second driver shift lease, so drivers were already online and the harness could not press **Go Online**. Leases surviving a restart is intended behaviour. The job now waits for them to lapse, and no assertion changed.

These ran on GitHub's Ubuntu 24.04 runners with the checksum-verified Holochain 0.7.2 release, unmodified and with **no preload library**. The [IPv6 workaround](MAIN01_INTEGRATION.md#ipv6-disabled-hosts) was therefore specific to the MAIN-01 machine.

SQLite lock and connection messages still appeared: 9 and 40 in the normal run, 2 and 62 in the delayed run. No receipt was lost. The cause is open in [REL-01](specs/REL-01.md).

## Final merge

The maintainer approved this milestone, the name Huber and version 0.1.0-alpha.1. Pull request #12 was merged as `9e2229ed612d5eb4c1c6444a2f49f8215d6e7abe`, with a tree identical to its reviewed head `8d57f9c`. No other branch moved.

On that commit, [CI](https://github.com/ConorTttttt/Huber/actions/runs/51380054448) passed, and so did [INT-02 normal, INT-02 delayed and both SEC-01 rides](https://github.com/ConorTttttt/Huber/actions/runs/51380053682), again with the unmodified Holochain release.

## Naming and versions

- Visible names, page metadata, accessibility labels, CSS and map identifiers, and simulated invite links now say Huber. A browser comparison with `main` at desktop and phone width found identical element positions.
- The page description no longer says the app is "powered by" Unyt, because no Unyt integration exists.
- The simulation's browser storage key keeps its old name so existing demo state still loads. Historical records keep their original wording.
- The web package and root Rust crates are `0.1.0-alpha.1`. `int02/` versions are unchanged to keep the DNA hash stable.

## Not verified

Physical phones, separately administered hosts, map tiles, load, long runs, the HC-01 and HC-02 conductor campaigns, and the HC-04 etcd cluster test. GitHub runners share one administrator, so SEC-01 there still does not show independent custody.
