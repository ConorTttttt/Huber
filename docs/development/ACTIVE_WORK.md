# Active work register

**Snapshot: 2026-12-31, evening**, `main` after #33. GitHub is current and this page is not: refresh before relying on it.

**On `main` now:** AUTH-01 packages 1 to 3, REL-01 package 1, SEC-02 design and statement library, GEO-02 contract and harness, and synthetic first packages for GEO-03 and RT-01. **No milestone is complete.** The SEC-02, GEO-03 and RT-01 crates and AUTH-01 package 3 are **not connected to the running Market**.

Merged on 2026-12-31 in the evening: [#21](https://github.com/ConorTttttt/Huber/pull/21), [#25](https://github.com/ConorTttttt/Huber/pull/25), [#27](https://github.com/ConorTttttt/Huber/pull/27), [#28](https://github.com/ConorTttttt/Huber/pull/28), [#29](https://github.com/ConorTttttt/Huber/pull/29), [#32](https://github.com/ConorTttttt/Huber/pull/32), [#33](https://github.com/ConorTttttt/Huber/pull/33), [#34](https://github.com/ConorTttttt/Huber/pull/34), [#35](https://github.com/ConorTttttt/Huber/pull/35), [#37](https://github.com/ConorTttttt/Huber/pull/37), [#39](https://github.com/ConorTttttt/Huber/pull/39).

## Open work

| PR | Work package | Branch | State |
|---|---|---|---|
| [#30](https://github.com/ConorTttttt/Huber/pull/30) | REL-01 package 2: repeatable workload. Touches `int02/runtime.mjs`, `int02/workload`, workflows | `claude/rel01-wp02-workload` | Merge when its repeated campaign passes |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) | GEO-02 package 3: provider benchmark in Valencia. Touches `tools/geo-benchmark`, `infra/geo-experimental`, `fixtures/geo-02` | `claude/project-thread-7tzj8i` | Waiting for review |
| [#38](https://github.com/ConorTttttt/Huber/pull/38) | GEO-02 package 4a: Valhalla and Photon adapters. Touches `crates/huber-geo-providers` and `crates/huber-geo` | See the pull request | **Hold** until #31 is reviewed and ADR-005 is accepted |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) | RT-01 transport comparison lab, in `experiments/rt01-transport` | See the pull request | **Not for merge.** MoQ is deferred, and RT-01 starts with a WebSocket relay |

- [#13](https://github.com/ConorTttttt/Huber/pull/13) is **superseded**. Its useful corrections are on `main`, and its ownership table is replaced. It conflicts with `main`.
- [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) are [pinned experiments](../../experiments/README.md). Leave them open and unmerged.
- The [stabilisation report](STABILISATION_REPORT.md) has the test evidence, readiness and the recommended merge order. No remaining draft conflicts with another in Git, except #13.

## Primary test location

The maintainer chose **Valencia, Spain** on 2026-12-31 for new demonstrations and geospatial benchmarks. Lancaster fixtures stay as regression tests, and Lancaster is still the default in the code. This is a technical choice, not approval to operate in Spain. See the [geography record](VALENCIA_GEOGRAPHY.md).

## Ownership

The [work ownership table](WORK_OWNERSHIP.md) lists files, owners and how to change a shared file. In short:

- AUTH-01 has `crates/huber-core`, `crates/int01`, `crates/huber-authority` and the root Cargo files.
- REL-01 has `int02/runtime.mjs`, conductor setup, workloads and the Holochain workflow.
- GEO-02 has separate benchmark and provider-adapter owners. Neither edits the Market.
- Nobody changes `int02/protocol`.

**ADR numbers:** 001 to 016 are on `main`. **Start at ADR-017.** Do not edit the ADR index in a feature branch. Add the row in a separate documentation change after the ADR merges.

## Evidence still missing

| Evidence | State |
|---|---|
| Provider comparison on real roads | Three routers measured on 241 Valencia trips in #31. Awaiting review, and no provider is selected |
| Independent road distances and timed drives | One official source tried in #31 and not good enough to judge accuracy. No drives. No distance or arrival-time accuracy can be claimed |
| Address search in Valencia | Photon passed 25 of 26 lookups in #31. No official address list was compared |
| Physical phone of any kind | None |
| Multi-hour run, network partition, slow disk | Not run. REL-01 packages 3 and 4 |
| Two hosts with separate administrators | Not run. Containers on one host do not show independent custody |

## Waiting for the maintainer

| Decision | Blocks |
|---|---|
| Review #31, then ADR-005 | #38 and GEO-02 package 4b |
| **License.** The repository has none | Any release or outside contribution |
| Service area, snap limit and pass limits, proposed in #31 | GEO-02 package 4b |
| 12 open policy decisions in #28 | SEC-02 packages 4 and 5 |
| R05B's six open policy questions, and its other proposed changes to ADR-003 and ADR-006 | GEO-03 and RT-01 beyond synthetic work |
| Dedicated machine for timings and a four-hour run | REL-01 package 4 |

## Next packages

| Package | Waits for |
|---|---|
| AUTH-01 package 4: separate witness process | One agreed design with SEC-02 package 2c |
| SEC-02 package 2c: signature on every ride command | AUTH-01 package 4, same owner's agreement |
| GEO-02 package 3b: real Valencia routing run | Results in #31, waiting for review |
| GEO-02 package 4b: Market endpoints | #38 merged. The Valencia default also needs the database to record its city |
| RT-01 package 2: encryption | A reviewed design |
| REL-01 package 3: faults | #30 merged, and its campaign repeated with the stronger audit |

## Updating this page

Change it in a documentation pull request after work merges or a new package starts. Do not edit it from every feature branch, because that would make every branch conflict. Update the date and commit, and say when an owner is inferred.
