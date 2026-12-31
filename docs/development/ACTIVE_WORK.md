# Active work register

**Snapshot: 2026-12-31**, `main` at `9e2229ed612d5eb4c1c6444a2f49f8215d6e7abe`. Branches, bases, changed files and CI results were read from GitHub. GitHub is current and this page is not: refresh before relying on it.

Everything below is an **open draft** or has only just started. None of it is on `main`, and no milestone is complete.

## Open work

| PR | Work package | Branch at commit | Base | CI |
|---|---|---|---|---|
| [#13](https://github.com/ConorTttttt/Huber/pull/13) | Parallel guide for AUTH-01 and REL-01, specification corrections | `claude/blissful-sagan-xkxcvw` at `234e287` | `main` | Passed |
| [#14](https://github.com/ConorTttttt/Huber/pull/14) | AUTH-01 package 1: one hold rule | `codex/auth01-wp01-hold-rules` at `133a767` | `main` | Passed |
| [#16](https://github.com/ConorTttttt/Huber/pull/16) | AUTH-01 package 2: relational storage | `codex/auth01-wp02-relational-storage` at `7f35731` | **#14** | Passed |
| [#15](https://github.com/ConorTttttt/Huber/pull/15) | GEO-02 package 2: fixtures and benchmark harness | `codex/geo02-benchmark` at `eed8f32` | `main` | Passed |
| [#17](https://github.com/ConorTttttt/Huber/pull/17) | GEO-02: review of the Gemini research pack | `codex/geo02-research-intake` at `2a06a52` | `main` | Passed |
| [#18](https://github.com/ConorTttttt/Huber/pull/18) | GEO-02: routing and geocoding contracts, input to package 1 | `codex/geo02-contracts` at `d3dec87` | `main` | Passed |
| [#19](https://github.com/ConorTttttt/Huber/pull/19) | GEO-02: local provider stack, input to package 3 | `codex/geo02-infrastructure` at `3a9ecfe` | `main` | Passed |

- **Owner:** inferred from branch prefixes, Claude for #13 and Codex for the rest. No pull request names a responsible person.
- **CI** means the four jobs in `ci.yml`: web, Rust, protocol and browser. They start no conductor and do not run the Python tests in #15 and #18.
- **Holochain:** #14, #16 and #18 report passing INT-02 and SEC-01 runs on their authors' machines. The manual Holochain workflow has no recorded run on their head commits.
- [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5) are [pinned experiments](../../experiments/README.md). Leave them open and unmerged.

## Started, no pull request yet

The project coordinator started these on 2026-12-31, each in its own Claude session. No branch or pull request existed at the snapshot, so look for one before starting anything similar. Files are the assigned scope, not an observed diff.

| Package | Base | Assigned files | Depends on |
|---|---|---|---|
| AUTH-01: independent review of #14 and #16 | Those branches | None, read-only | Nothing |
| REL-01 package 1: diagnostics and log classifier | `main` | `int02/runtime.mjs`, new diagnostics files, `REL01_IMPLEMENTATION.md`, ADR-012 | Nothing |
| GEO-02: align the benchmark with the contract | #15 | `tools/geo-benchmark/`, `fixtures/geo-02/` | Contract in #18 |
| GEO-02 package 1, first part: routing rules in a separate crate | `main` | New `crates/huber-geo/`, root `Cargo.toml` and `Cargo.lock` | Contract in #18. AUTH-01 owns the root Cargo files |
| Remove unused web packages | `main` | `package.json`, `bun.lock` | Nothing |

## Shared files and next actions

| PR | Shared-file risk | Before merging | Next action |
|---|---|---|---|
| #13 | `ROADMAP.md` **conflicts** with #14 and #16 | Maintainer review | Review. Its "neither milestone has started" line is out of date |
| #14 | `ROADMAP.md` with #13. Shares core and Market files with #16 | Independent review, Holochain workflow | Review has started |
| #16 | Contains all of #14 | #14 merged, then retarget to `main` | Review after #14 |
| #15 | None in Git. **Disagrees with #18**, see below | Agree one contract | Alignment with #18 has started |
| #17 | None | Maintainer review | Review |
| #18 | None in Git. Disagrees with #15 | Decide whether an HTTP facade is wanted | Review |
| #19 | None | Valhalla never started on the author's host | Run Valhalla on a larger machine |

A trial merge of every pair of these branches found only the `ROADMAP.md` conflict.

**#15 and #18 describe different interfaces.** The harness has a provisional Huber mode that the contract would reject:

| | Harness, #15 | Contract, #18 |
|---|---|---|
| Path | `/v1/route` | `/v1/geo/route` |
| Point | `[longitude, latitude]` | `{ "lat", "lon" }` |
| Distance and time | `metres`, `travel_seconds` | `road_distance_metres`, `estimated_duration_seconds` |
| Error code | `OUTSIDE_SERVICE_AREA` | `outside_service_area` |

## Ownership

[Pull request #13](https://github.com/ConorTttttt/Huber/blob/234e2877895a6bd7ffe30e8a05697c2d99fc4025/docs/development/specs/PARALLEL_SESSIONS.md) proposes file ownership for AUTH-01 and REL-01. It is **not merged**, but #14, #16 and #18 already follow it. In short:

- AUTH-01 has `crates/huber-core`, `crates/int01`, root Cargo files and the Market services in `int02/`.
- REL-01 has `int02/runtime.mjs`, conductor setup and the Holochain workflow.
- Nobody changes `int02/protocol`.
- GEO-02 changes to the Market need agreement with AUTH-01.

**ADR-011** is reserved for AUTH-01 and **ADR-012** for REL-01. Start other decisions at ADR-013.

## Statuses on `main` that are out of date

These sit in files that open pull requests already edit, so they are recorded here instead of being changed.

| Statement | Correction | Fix in |
|---|---|---|
| [Roadmap](ROADMAP.md#next-milestones): "none has started" | AUTH-01 and GEO-02 have open drafts | #14 already removes it |
| [Specifications](specs/README.md): "No work has started" | Same | #13, which edits that line but keeps the claim |
| [Specifications](specs/README.md#rules-for-every-milestone): changing the protocol crate changes the DNA hash | #13 reports that it does not. Rely on the golden vector, not the hash | #13 already corrects it |

## GEO-02 evidence still missing

**R05 has not been supplied.** #17 reviews a Gemini design note, and #15, #18 and #19 are engineering inputs. Together they are not a provider evaluation.

| Evidence | State |
|---|---|
| Independently sourced coverage of the region | None |
| Authorised service-area boundary | None. The fixture in #15 is marked unresolved |
| Provider comparison | Not run. #15 reports all 147 live cases as unexecuted |
| Road distance and arrival-time accuracy | No independent reference and no agreed error limit |
| Address search quality | One smoke test of Photon in #19 |
| Benchmark on real providers | Not run. #19 reports smoke tests of OSRM and GraphHopper only |
| Privacy | Requirements drafted in #17 and #18. Nothing tested |
| Licences | Software and data licences recorded in #17 and #19. No redistribution review |

## Waiting for the maintainer

| Decision | Blocks |
|---|---|
| Review and merge #13, #14, #16 | AUTH-01 package 3 |
| **License.** The repository has none | Any release or outside contribution |
| Supply R05 or record a waiver in [ADR-005](../architecture/decisions/ADR-005-geospatial-stack.md) | GEO-02 provider choice |
| Service area, reference method and error limits | GEO-02 comparison |
| Dedicated machine for timings and a four-hour run | REL-01 packages 2 and 4 |
| How long to keep outcomes of finished rides | AUTH-01 package 6 |
| Who may release a stuck ride, on what evidence | SEC-02 |

## Next packages

None of these can start yet.

| Package | Waits for |
|---|---|
| AUTH-01 package 3: signed head, in process | #14, then #16 merged |
| GEO-02 package 1, second part: quotes from routes inside the Market | #16 merged and the routing crate. Uses `crates/int01`, so do not run it beside AUTH-01 package 3 |
| REL-01 package 2: repeatable workload | REL-01 package 1, and a dedicated machine for timings |

## Updating this page

Change it in a documentation pull request after work merges or a new package starts. Do not edit it from every feature branch, because that would make every branch conflict. Update the date and commit, and say when an owner is inferred.
