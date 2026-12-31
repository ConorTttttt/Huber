# Active work register

**Snapshot: 2026-12-31, evening**, `main` at `0cc1a2e91a359a7c1350c34269bf2f8e2eda3b5f`. GitHub is current and this page is not: refresh before relying on it.

Merged since the first snapshot: #14 to #19, #22 to #24 and #26. That covers AUTH-01 packages 1 and 2, REL-01 package 1, and the GEO-02 contract, harness, provider stack and `huber-geo` crate. **No milestone is complete.** Everything in the next table is an open draft and is **not on `main`**.

## Open work

| PR | Work package | Branch | Touches |
|---|---|---|---|
| [#20](https://github.com/ConorTttttt/Huber/pull/20) | This register, handoff guide, templates | `claude/project-thread-3zewnp` | `AGENTS.md`, new documents |
| [#21](https://github.com/ConorTttttt/Huber/pull/21) | Remove unused web packages | `claude/project-thread-stud8p` | `package.json`, `bun.lock` |
| [#25](https://github.com/ConorTttttt/Huber/pull/25) | Optional Paris demo for the local Market | `claude/project-thread-w0h1j4` | `crates/int01`, `src/`, `ci.yml` |
| [#27](https://github.com/ConorTttttt/Huber/pull/27) | AUTH-01 package 3: signed head, not connected to any mode | `claude/auth01-wp03-retained-authority` | `crates/huber-authority`, `crates/int01`, root Cargo files |
| [#28](https://github.com/ConorTttttt/Huber/pull/28) | SEC-02 package 1: security design | `claude/sec02-wp01-security-design` | Documents only |
| [#29](https://github.com/ConorTttttt/Huber/pull/29) | MOBILE-01 feasibility | `claude/mobile01-ffi-feasibility` | `mobile/diagnostics`, one workflow |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) | REL-01 package 2: repeatable workload | `claude/rel01-wp02-workload` | `int02/runtime.mjs`, `int02/workload`, workflows |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) | GEO-02 package 3: provider benchmark, moving to Valencia | `claude/project-thread-7tzj8i` | `tools/geo-benchmark`, `infra/geo-experimental`, `fixtures/geo-02` |
| [#32](https://github.com/ConorTttttt/Huber/pull/32) | Original R05 and R05B reports | `research/r05-r05b-reports-20261231` | `docs/research/reports`. Contained in the integration branch, and the same R05 file as #31 |
| Integration | R05B review, ownership, Valencia record, ADR index, corrected records | [`claude/integration-r05b-stabilisation`](https://github.com/ConorTttttt/Huber/tree/claude/integration-r05b-stabilisation) | Documents, one new test, one new fixture |

**Newer drafts, not in the combined test:**

| Package | Files | Pull request |
|---|---|---|
| GEO-03 package 1: observations and shift sessions | `crates/huber-presence`, with its own lock and workflow | [#34](https://github.com/ConorTttttt/Huber/pull/34) |
| SEC-02 package 2a: signed statement library | `crates/huber-statements`, with its own lock and workflow | [#35](https://github.com/ConorTttttt/Huber/pull/35) |
| RT-01: transport comparison lab | `experiments/rt01-transport` | [#36](https://github.com/ConorTttttt/Huber/pull/36), **not for merge**. The maintainer deferred MoQ. RT-01 starts with a WebSocket relay |

- [#13](https://github.com/ConorTttttt/Huber/pull/13) is **superseded**. Its useful corrections are in the integration branch, and its ownership table is replaced. It conflicts with `main`.
- [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) are [pinned experiments](../../experiments/README.md). Leave them open and unmerged.
- The [stabilisation report](https://github.com/ConorTttttt/Huber/blob/claude/integration-r05b-stabilisation/docs/development/STABILISATION_REPORT.md) has exact commits, test evidence and the recommended merge order. No remaining draft conflicts with another in Git, except #13.

## Primary test location

The maintainer chose **Valencia, Spain** on 2026-12-31 for new demonstrations and geospatial benchmarks. Lancaster fixtures stay as regression tests, and Lancaster is still the default in the code. This is a technical choice, not approval to operate in Spain. See the [geography record](https://github.com/ConorTttttt/Huber/blob/claude/integration-r05b-stabilisation/docs/development/VALENCIA_GEOGRAPHY.md).

## Ownership

The [work ownership table](https://github.com/ConorTttttt/Huber/blob/claude/integration-r05b-stabilisation/docs/development/WORK_OWNERSHIP.md) lists files, owners and how to change a shared file. In short:

- AUTH-01 has `crates/huber-core`, `crates/int01`, `crates/huber-authority` and the root Cargo files.
- REL-01 has `int02/runtime.mjs`, conductor setup, workloads and the Holochain workflow.
- GEO-02 has separate benchmark and provider-adapter owners. Neither edits the Market.
- Nobody changes `int02/protocol`.

**ADR numbers:** 001 to 012 are on `main`. 013 is reserved by #27, 014 and 015 by #28, 016 by #29. **Start at ADR-017.** Do not edit the ADR index in a feature branch. Add the row in a separate documentation change after the ADR merges.

## Evidence still missing

| Evidence | State |
|---|---|
| Real road routing, any provider, any city | **Not run.** The Valencia map file downloads on GitHub runners, and #31 is preparing the run |
| Independent road distances and timed drives | None. No distance or arrival-time accuracy can be claimed |
| Address search in Valencia | Not run. Lancaster was measured in #31 |
| Physical phone of any kind | None |
| Multi-hour run, network partition, slow disk | Not run. REL-01 packages 3 and 4 |
| Two hosts with separate administrators | Not run. Containers on one host do not show independent custody |

## Waiting for the maintainer

| Decision | Blocks |
|---|---|
| Review and merge the open drafts | AUTH-01 package 4 and everything after it |
| **License.** The repository has none | Any release or outside contribution |
| Service area, snap limit and pass limits | GEO-02 provider selection |
| 12 open policy decisions in #28 | SEC-02 packages 4 and 5 |
| R05B's six open policy questions, and its other proposed changes to ADR-003 and ADR-006 | GEO-03 and RT-01 beyond synthetic work |
| Dedicated machine for timings and a four-hour run | REL-01 package 4 |

## Next packages

| Package | Waits for |
|---|---|
| AUTH-01 package 4: separate witness process | #27 merged |
| SEC-02 package 2c: signature on every ride command | AUTH-01 package 4, same owner's agreement |
| GEO-02 package 3b: real Valencia routing run | In progress in #31 |
| GEO-02 package 4: provider adapter, new crate | Can be drafted now. Merge after ADR-005 is accepted |
| RT-01 package 1: synthetic port, new crate | Nothing for a draft. Not connected to the Market |
| REL-01 package 3: faults | #30 merged |

## Updating this page

Change it in a documentation pull request after work merges or a new package starts. Do not edit it from every feature branch, because that would make every branch conflict. Update the date and commit, and say when an owner is inferred.
