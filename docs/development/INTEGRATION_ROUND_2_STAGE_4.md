# Integration round 2, stage 4: final baseline check

2027-01-01. Synthetic data only. Nothing was deployed or released, and no product feature was added. [Stage 3](INTEGRATION_ROUND_2_STAGE_3.md) came before this.

**Result.** `main` is a consistent, tested synthetic baseline. No defect in booking, signatures or Holochain was found. Two weaknesses in the checks themselves are fixed: a real-road run could pass with a broken road rule, and repeating a run relied on files that their publishers delete. **Huber is still not safe for independent real participants:** B2 to B6 are open.

## 1. Commits

| | Commit |
|---|---|
| `main` at the start | `598b9d9e970d758fe56968e4fd3a158dcaf6e460` |
| #43 as reviewed and merged | `303dc8ada9c6a059d9a305017590ccb1e0fa2e3a` |
| **`main` at the end, after #43** | `b0909f4aecef06cece8e92fb3e84a8ed27a31c73` |
| Code checked for the stage 4 pull request | `5e5dc66c041ccaaa0a08adb1c32ecc86379036de` |

The stage 4 pull request waits for the maintainer. **The baseline becomes final when it merges.** Later commits on it change only documents.

Merged before this stage, confirmed on GitHub: #20 `77f4c1b`, #30 `144ab57`, #31 `ff8f6d2`, #38 `598b9d9`, #40 `986d3e6`, #41 `7e1fec8`, #42 `a8c0d46`.

## 2. Pull request #43

Merged after review, [CI](https://github.com/ConorTttttt/Huber/actions/runs/53060285316) and a [real-road run](https://github.com/ConorTttttt/Huber/actions/runs/53060279225). One commit was added first:

- It removed the committed `measure.cpython-313.pyc`. `__pycache__/` and `*.pyc` are now ignored everywhere. No other generated file is tracked: the only binary files are four avatar images.
- The log check removes clock times before looking for coordinates. A position directly after a comma, as in `23:20:39,39.5`, could have been removed with the time. It is now kept, with a test.
- A new test shows that a finding makes the run fail.

**Planted coordinate:** 300 normal requests to a real Valhalla 3.9.3 container gave no finding. One GET request with a benchmark position, which Valhalla logs, was found.

**The merged check still had one false alarm.** A [later real-road run](https://github.com/ConorTttttt/Huber/actions/runs/53061160508) stopped because of GraphHopper's log. That log was not kept, so the cause is inferred: GraphHopper prints elapsed seconds such as `39.47`, which look like a Valencia latitude. The same version run here on another map printed such times and no coordinate. The stage 4 pull request fixes this. One number alone now counts only with four or more decimals, and a latitude and longitude on one line always count. The check also prints what it found, with the digits hidden.

## 3. Road-rule gate

[`legality-gate.py`](../../tools/geo-benchmark/README.md#road-rule-gate) now decides whether the real-road workflow passes.

| Question | Answer |
|---|---|
| What fails | A banned turn, wrong way, way closed to cars, ferry, or river without a bridge, on any audited **Valhalla** route |
| What else fails | Missing, malformed or partial proof: an absent file, a case that never ran, a route not audited, repeats that differ, another map, or other case counts |
| OSRM and GraphHopper | Recorded and printed. GraphHopper's three banned turns stay in the results and do not fail the run |
| A hole closed on the way | One missing comparison report used to empty the audit for all three routers, and `\|\| true` hid it |
| Broken on purpose | Unit tests break each rule and remove or damage each piece of proof. In the workflow, the same Valhalla routes driven backwards must fail |
| Real result | [Passed on the real map](https://github.com/ConorTttttt/Huber/actions/runs/53062835971). Valhalla: 443 routes, no broken rule. OSRM: none. GraphHopper: three banned turns, recorded only. Driven backwards, the same Valhalla routes were rejected with 18,985 findings, almost all wrong way |

**Scope.** The audit and the routers read the same OpenStreetMap file. Passing shows that Valhalla followed the audited rules in that map. It does not show that the map is right, or that a route is legal. [What is not checked](../../tools/geo-benchmark/README.md#road-rule-gate).

The route-choice workflow had a similar `|| true`, which hid a crash. It is removed.

## 4. Valencia files

| | |
|---|---|
| Identity | Dated URL and SHA-256 in [`areas.json`](../../infra/geo-experimental/areas.json). Unchanged: December 2026 |
| First source | The publisher's dated file. Both could still be downloaded today |
| Second source | A verified copy, kept by a [new workflow](../../.github/workflows/geo-datasets.yml) as a GitHub artifact for 90 days |
| If neither has it | Setup stops with exit status 3. It never takes a newer map |
| Checked | [Run](https://github.com/ConorTttttt/Huber/actions/runs/53061160604): both files were downloaded from their publishers, matched their SHA-256 and were kept. A second machine then restored both from the copies only, and both matched again |
| **Still missing** | Lasting storage. The [proposal](../../infra/geo-experimental/provenance.md#keeping-the-files) is a data-only GitHub pre-release, which needs the maintainer |

Until that is decided, **the benchmark can be repeated for about 90 days, or as long as the publishers keep the files.** Commands, versions and licences are in the same record.

## 5. Rust workspaces

All three crates stay separate. [ADR-018](../architecture/decisions/ADR-018-separate-cargo-workspaces.md) has the measurements. In short, joining `huber-rt` would silently stop its 36 tests, and joining `huber-geo-providers` would make the test build of booking differ from the one that runs. CI now fails if booking gains the adapter, its HTTP client or its logging limit. The separate crates are now also tested when the compiler version changes, which was missing.

## 6. Tests

Kinds: **unit** includes local processes and mocks. **Conductors** means real Holochain 0.7.2. No physical device was used.

| Area | Kind | Result |
|---|---|---|
| Root Rust: format, Clippy, 114 tests | Unit | Passed |
| All 16 ride commands refused without the participant's signature, with forgery and replay | Local witness process | Passed |
| Signed-statement vectors, agreement v2 vector, zome format and Clippy | Unit | Passed |
| Older stores, an unknown version and a missing witness store are refused unchanged | Unit | Passed |
| Provider adapters 18, including all 14 upstream faults. Presence 40. Live position 36 | Unit, mock providers | Passed |
| Web: types, tests, build | Unit | Passed |
| INT-01, GEO-01 and Paris journeys | Chromium and Rust Market | Passed |
| Vault, recovery and audit tests, and 52 Node tests, with the REL-01 workload's own | Unit | Passed |
| Benchmark tools 73, GEO-02 contract 11, two OpenAPI files, Compose file | Unit | Passed |
| CI on the candidate | GitHub | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53062840550), all five jobs |
| INT-02, normal and delayed discovery | Conductors | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53061872013) at `251c718` |
| SEC-01, separate containers, two rides with a restart between | Conductors | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53061872013) at `251c718` |
| REL-01 workload, six configurations with four runs each | Conductors | [24 of 24 passed](https://github.com/ConorTttttt/Huber/actions/runs/53061873867) at `251c718` |
| Three routers, 241 trips and 202 road-rule trips | Real Valencia map | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53062835971). No coordinate in any of the three logs |
| Route choice, 272 trips | Real Valencia map | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53061160511) at `c692b70`. All 272 trips were usable |
| Valhalla and Photon through the adapters | Real providers | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53062840537), with a stop and restart and no journey text in the logs. In each language Photon answered all 22 searches and put the right place first in 15. It still misses one English landmark name |

Some runs used an earlier commit. `251c718` differs from the candidate only in the log check, its tests and one workflow line. `c692b70` has the same route-choice code.

The cloud machine has no IPv6, which Holochain 0.7.2 needs, and cannot reach the map's publisher. Conductor and real-map runs therefore used GitHub runners.

**Latency samples.** The published figures are right: 210 of 241 trips, three times each, so 630 requests for each router and load. The record now gives that number.

## 7. Evidence reused

The [120-run campaign](https://github.com/ConorTttttt/Huber/actions/runs/53045183270) ran at `3a4fd9d`. **No file** in `int02`, `tests`, `src`, the root crates, the lock files or the Holochain workflow has changed since. It was not repeated. Short conductor runs on the candidate confirm it instead.

## 8 and 9. What works, and what is not connected

| Runs today, synthetic only | On `main`, not connected to the application |
|---|---|
| Simulation, local booking, H3 driver discovery | Valhalla and Photon adapters. No crate depends on them, and every fare is one fixed quote |
| Signed rides through the separate witness with real conductors (INT-02) | `huber-presence`, `huber-rt` |
| The same with one container for each participant (SEC-01) | Mobile verification library |

The witness owns bookings, and the Market only relays. Checked again in the code: no booking path accepts a provider's answer, and there is no straight-line replacement for a failed route.

## 10. Security blockers

| | Status |
|---|---|
| B1 unsigned ride commands | Fixed for the synthetic INT-02 and SEC-01 paths. Retested. The local modes stay unsigned by design |
| B2 restored witness store | **Open.** A test still shows the undetected fork. Work has started in AUTH-01 package 5 |
| B3 independent custody | **Open** |
| B4 recovery and adjudication | **Open** |
| B5 driver positions before booking | **Open.** Search still returns exact synthetic positions |
| B6 live tracking | **Open.** Nothing is encrypted or connected |

The [register](SECURITY_BLOCKERS.md) gained three smaller items that were recorded elsewhere. None is new.

## 11. Limits that remain

- **Accuracy.** Repeating a run gives the same answers. It says nothing about true distances or arrival times, which are unmeasured.
- The 17 kerbside points are unverified drafts. The snap limit stays 50 m.
- A changed map or graph build under the same provider version is not detected.
- Lancaster stays the default, because neither store records its city.
- No test on any physical phone.

## 12 and 13. Documents and commits

Corrected: README modes and stop command, work register, ownership table, roadmap, blocker register, adapter, presence and live-position records, evidence index, and the experiment's setup and provenance pages. They still said that INT-02 and SEC-01 book in the Market, that ADR-005 was pending, or that crates would join the root soon. Historical reports are unchanged, except for one dated correction in the Valencia record. All relative links work.

**Pull requests:** #43 merged. #36 and #2 to #5 stay open as isolated experiments. No branch was deleted. The [register](ACTIVE_WORK.md#open-work) lists branches that are redundant and two that hold unique work.

## 14. What comes next

[The plan](NEXT_PACKAGES.md): **AUTH-01 package 5 first, without changing the witness's store. Then GEO-02 package 4b, which makes the one change, to format 5.** This corrects stage 3, which expected both to need a new format.

Decisions for the maintainer:

| Decision | Recommendation |
|---|---|
| Merge the stage 4 pull request | Yes, once its checks pass |
| Lasting storage for the two December files | A data-only GitHub pre-release |
| Signed status format for package 5 | Approve when its pull request shows the exact bytes |
| Who may restart booking after a rollback | Decide before recovery is built |
| Fare rule | Cheapest route within 15% of the fastest time |
| Quote lifetime, and how long a ride's two points are kept | 120 seconds, and until the ride ends, for synthetic data |
| License | Still none |

## 15. When to accept this baseline

Accept it when all of these hold:

1. The stage 4 pull request is merged, and CI passes on the merge commit.
2. Every row in section 6 is "passed" for a commit whose code is the same as the merge commit's.
3. B2 to B6 are still listed as open, and no document calls Huber ready for real use.
4. The lasting-storage decision is made, or the 90-day limit is accepted in writing.
5. New packages branch from that merge commit.
