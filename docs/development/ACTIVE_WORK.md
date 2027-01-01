# Active work register

**Snapshot: 2027-01-01**, `main` at `b0909f4`, after #43. GitHub is current and this page is not: refresh before relying on it.

**On `main` now:** AUTH-01 packages 1 to 4 with SEC-02 package 2c, REL-01 packages 1 and 2, SEC-02 design and statement library, and GEO-02 packages 1 to 4a. Also synthetic first packages for GEO-03 and RT-01, and MOBILE-01's feasibility library. **No milestone is complete.** INT-02 and SEC-01 use the witness, signed history and command signatures. The provider adapters and the GEO-03 and RT-01 crates are **not connected to a running mode**.

**Integration round 2:** [stage 1](INTEGRATION_ROUND_2.md), [stage 2](INTEGRATION_ROUND_2_STAGE_2.md) and [stage 3](INTEGRATION_ROUND_2_STAGE_3.md) are merged. [Stage 4](INTEGRATION_ROUND_2_STAGE_4.md) checks the whole baseline. **INT-02 and SEC-01 need fresh state** from before stage 2. See [migration and rollback](AUTH01_WITNESS.md#migration).

## Open work

| PR | Work package | Branch | State |
|---|---|---|---|
| [#45](https://github.com/ConorTttttt/Huber/pull/45) | AUTH-01 package 5, history floors | `claude/auth01-wp05-history-floors` | In review as a draft. Waits for stage 4, and for the maintainer to approve its two new formats. Reserves ADR-019 |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) | RT-01 transport comparison lab, in `experiments/rt01-transport` | See the pull request | **Not for merge.** MoQ is deferred, and RT-01 starts with a WebSocket relay |

- These branches have no open pull request and nothing that `main` needs: `claude/project-thread-5ijyqg` (trial merges), `codex/integration-int01` and `claude/blissful-sagan-xkxcvw` (replaced by later merges). `claude/project-thread-1x4e5r` (fare-rule candidate routes) and `research/gemini-valencia-geo02-source-bundle-20261231` (source bundle) hold work that is **only** there. Nothing was deleted.
- [#13](https://github.com/ConorTttttt/Huber/pull/13) is closed as **superseded**. Its useful corrections are on `main`, and its ownership table is replaced. It conflicts with `main`.
- [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) are [pinned experiments](../../experiments/README.md). Leave them open and unmerged.
- The [stabilisation report](STABILISATION_REPORT.md) has the test evidence, readiness and the recommended merge order. Round 2 covers what came later.

## Primary test location

The maintainer chose **Valencia, Spain** on 2026-12-31 for new demonstrations and geospatial benchmarks. Lancaster fixtures stay as regression tests, and Lancaster is still the default in the code. This is a technical choice, not approval to operate in Spain. See the [geography record](VALENCIA_GEOGRAPHY.md).

## Ownership

The [work ownership table](WORK_OWNERSHIP.md) lists files, owners and how to change a shared file. In short:

- AUTH-01 has `crates/huber-core`, `crates/int01`, `crates/huber-authority` and the root Cargo files.
- REL-01 has `int02/runtime.mjs`, conductor setup, workloads and the Holochain workflow.
- GEO-02 has separate benchmark and provider-adapter owners. Neither edits the Market.
- Nobody changes `int02/protocol`.

**ADR numbers:** 001 to 018 are taken and #45 reserves 019. **Start at ADR-020.** Do not edit the ADR index in a feature branch. Add the row in a separate documentation change after the ADR merges.

## Evidence still missing

| Evidence | State |
|---|---|
| Provider comparison on real roads | Three routers measured on 241 Valencia trips in #31, and repeated in stage 3 with the same answers. Valhalla and Photon chosen for experiments only |
| Independent road distances and timed drives | One official source tried in #31 and not good enough to judge accuracy. No drives. No distance or arrival-time accuracy can be claimed |
| Address search in Valencia | Photon passed 25 of 26 lookups in #31. No official address list was compared |
| Physical phone of any kind | None |
| Multi-hour run, network partition, slow disk | Not run. REL-01 packages 3 and 4 |
| Two hosts with separate administrators | Not run. Containers on one host do not show independent custody |

## Waiting for the maintainer

| Decision | Blocks |
|---|---|
| Final fare rule: cheapest route within 15% of the fastest (recommended), or shortest with a cap | GEO-02 package 4b |
| **License.** The repository has none | Any release or outside contribution |
| Signed status format, and who may restart booking after a rollback. [List](NEXT_PACKAGES.md#decisions-for-the-maintainer) | Merging AUTH-01 package 5, and recovery after it |
| [Lasting storage](../../infra/geo-experimental/provenance.md#keeping-the-files) for the December 2026 map and address files. The spare copies expire | Repeating the Valencia results later |
| 12 open policy decisions in #28 | SEC-02 packages 4 and 5 |
| R05B's six open policy questions, and its other proposed changes to ADR-003 and ADR-006 | GEO-03 and RT-01 beyond synthetic work |
| Dedicated machine for timings and a four-hour run | REL-01 package 4 |

## Next packages

| Package | Waits for |
|---|---|
| AUTH-01 package 5: detect a restored database | In review in #45 |
| GEO-02 package 4b: [quotes and endpoints](GEO02_WP04B_PLAN.md) | Package 5, approval to start, and the fare rule. [Order and store formats](NEXT_PACKAGES.md). The Valencia default also needs both booking stores to record their city |
| RT-01 package 2: encryption | A reviewed design |
| REL-01 package 3: faults | Nothing. Ready to start |

## Updating this page

Change it in a documentation pull request after work merges or a new package starts. Do not edit it from every feature branch, because that would make every branch conflict. Update the date and commit, and say when an owner is inferred.
