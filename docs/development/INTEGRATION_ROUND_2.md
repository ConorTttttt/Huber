# Integration round 2, stage 1

2026-12-31. How to bring #41, #30, #31 and #38 onto `main`. Synthetic data only. **None of the four was merged in this stage, and no feature work was started.** The [first round](STABILISATION_REPORT.md) has the earlier evidence.

**Result.** The four branches merge together with no Git conflict, and the combined code passes its tests. #41 needs a security review before it merges. #30 then needs one small change and a repeated campaign.

## Baseline

| | Commit | Checks |
|---|---|---|
| `main` before | `8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e` | [CI passed](https://github.com/ConorTttttt/Huber/actions/runs/53019266374): Rust, web, protocol and synthetic browser journeys |
| `main` after #40 | `986d3e6ccfa0bde6190ccf917a330f872b1bca4a` | [CI](https://github.com/ConorTttttt/Huber/actions/runs/53031068275) and [live position tests](https://github.com/ConorTttttt/Huber/actions/runs/53031068196) passed |
| `main` after #20 | The merge that added this page | See GitHub |

## Every open item

| Item | Class | Reason |
|---|---|---|
| [#40](https://github.com/ConorTttttt/Huber/pull/40) RT-01 memory test | **Merged** | [Checked below](#40-the-memory-test) |
| [#20](https://github.com/ConorTttttt/Huber/pull/20) agent entry point | **Merged** with this page | Documents only |
| [#13](https://github.com/ConorTttttt/Huber/pull/13) parallel session guide | **Superseded** | [Where its content went](#13-the-parallel-session-guide) |
| [#41](https://github.com/ConorTttttt/Huber/pull/41) signed commands and witness | **Requires security review** | It changes who can commit a booking |
| [#30](https://github.com/ConorTttttt/Huber/pull/30) Holochain workload | **Requires reconciliation** with #41 | Its record of expected refusals and its timings describe the older protocol |
| [#31](https://github.com/ConorTttttt/Huber/pull/31) Valencia benchmark | **Ready for merge**, held in this stage | No application code. Independent of #41 |
| [#38](https://github.com/ConorTttttt/Huber/pull/38) Valhalla and Photon adapters | **Blocked** by #31 | Its live test uses #31's provider setup |
| [#36](https://github.com/ConorTttttt/Huber/pull/36) transport comparison | **Intentionally experimental** | Contains an unencrypted relay. Never merge |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) to [#5](https://github.com/ConorTttttt/Huber/pull/5), HC-01 to HC-04 | **Intentionally experimental** | [Pinned](../../experiments/README.md). They target each other, not `main` |
| `research/gemini-valencia-geo02-source-bundle-20261231` | **Superseded**, no pull request | One file that copies seven documents. Three are on `main` and four are from #31, at an older commit. Merging it would only duplicate them |
| `claude/project-thread-1x4e5r`, fare-rule check | **Intentionally experimental**, no pull request | #31 plus one script and one workflow. The fare rule is undecided |
| `claude/project-thread-5ijyqg` | **Test only** | The combined code below |

All other branches are already contained in `main`, except `codex/integration-int01`, which is history: #6 was replayed as #7.

## Merge order

| Step | Merge | Before it merges | After it merges |
|---|---|---|---|
| 1 | **#41** | An independent [security review](#security-review-of-41), and the maintainer's approval | INT-02 and SEC-01 need fresh state. Mark B1 closed only then |
| 2 | **#30** | Merge `main` into it, make the [change below](#conflicts-git-cannot-see), then repeat the campaign with 20 runs of each configuration | This is the new reliability baseline. Do not compare its timings with the old one |
| 3 | **#31** | Maintainer's approval | Update the [Valencia record](VALENCIA_GEOGRAPHY.md) and its candidate areas file, which still say "not approved" |
| 4 | **#38** | #31 merged. Its live test uses the checkout instead of the pinned commit `78103db` | Real routes stay unconnected until GEO-02 package 4b |

**#31 and #38 do not depend on #41 and #30.** They can merge while #41 is being reviewed. Merging #30 before #41 is possible in Git, but its new evidence would be out of date as soon as #41 merged.

Use merge commits. The branch that merges second takes `main` in and runs its checks again.

## Shared files

| File | #30 | #31 | #41 | Git result | Watch for |
|---|---|---|---|---|---|
| `.github/workflows/ci.yml` | ✓ | ✓ | ✓ | Clean | Three separate places: workload tests, a new `geo` job, one renamed step. Keep all three |
| `.github/workflows/holochain.yml` | ✓ | | ✓ | Clean | #41 starts a witness in SEC-01. #30 adds jobs. #30's jobs need no witness step, because INT-02 starts its own |
| `README.md` | ✓ | | ✓ | Clean | Different rows |
| `docs/development/ROADMAP.md` | | ✓ | ✓ | Clean | Different lines |

#38 shares no file with the other three. Each pair and the full set were merged to check this.

### Conflicts Git cannot see

| Between | Problem | Resolution |
|---|---|---|
| #30, #41 | The browser journey in #41 makes four more calls that must be refused. #30 still expects four refusals per run, so [its report](https://github.com/ConorTttttt/Huber/actions/runs/53032095716) lists 16 unexplained failed calls in 4 runs of each browser configuration. The runs still pass | #30's owner sets `rejections` to 8 for `normal` and `delayed` in `int02/workload/scenarios.mjs` |
| #30, #41 | Each command is now signed by a Holochain agent, so timings and call counts change | Repeat the campaign. Do not pool old and new runs |
| #30, #41 | #30's commands were expected to need rewriting | **They do not.** The workload uses the participant bridge, which now signs for it. All 24 combined runs passed unchanged |
| #31, #41 | #31's plan says the city must be stored with the database. #41 adds a second kind of store, the witness's format 4 | The later change must cover both stores, and the marketplace each participant pins |
| #31, #41 | The plan's quote service must sit beside the witness, not the Market | Already written in the plan. No change |
| #31, `main` | `fixtures/geo-02/README.md` and the Valencia record describe the candidate areas as unapproved | One small documents change after #31 |
| #38, #41 | #41 moves `huber-statements` into the root workspace. #38 adds another crate with its own | Leave it. Fold in `huber-presence`, `huber-rt` and `huber-geo-providers` in one later change |
| #41, `main` | #41 claims ADR-017 but leaves it out of the ADR index, as agreed | The integration owner adds the row after the merge |

## Combined test

Commit `9c36ef56f26cd974d28ab27cb9b0bdc08edb1145` on the test-only branch `claude/project-thread-5ijyqg`: `main` at `986d3e6` with #20, #41 at `7666ce5`, #30 at `f2e9111`, #31 at `ba149f9` and #38 at `cabd812`. The first combined commit, `c549c46`, had #41 at `ce6b1e7`. After #41's fare fix, the root Rust, signature, Node and conductor tests were repeated. The other rows were run on `c549c46`, and the fix does not touch their code.

| Kind | What ran | Result |
|---|---|---|
| Rust | Format, lint and all workspace tests | Passed |
| Rust, separate crates | Presence 40, live position 36 and its memory test, provider adapters 18 with mock providers, statements 11 | Passed |
| Signed formats | Independent statement vectors, stored command bytes, and v2 agreement vector | Passed |
| WebAssembly | HDK build lint, and the statement library | Passed |
| Web | Frozen install, type check, tests, build | Passed |
| Browser, no conductor | INT-01, GEO-01 and Paris journeys in Chromium. Map tiles were blocked by the test network | Passed |
| Python and Node | Vault, recovery, vault audit, 40 session, fare and workload tests, 62 benchmark tests, 11 contract tests | Passed |
| Mobile library | Tests and dependency boundary, on Linux only | Passed |
| Security | `tests/sec02_unsigned.mjs`: all 16 ride commands refused without the participant's signature | Passed |
| Security, planted fault | The signature check was made to accept anything | **Caught** by that script and by a Rust test |
| **Real conductors** | [INT-02 normal and delayed](https://github.com/ConorTttttt/Huber/actions/runs/53032091927), [SEC-01, two rides](https://github.com/ConorTttttt/Huber/actions/runs/53032093580), [REL-01 workload](https://github.com/ConorTttttt/Huber/actions/runs/53032095716) with 4 runs of each of six configurations | Passed, 24 of 24 workload runs, no receipt lost, duplicated or conflicting |
| Real map | #31's [routing](https://github.com/ConorTttttt/Huber/actions/runs/53031168910) and [route choice](https://github.com/ConorTttttt/Huber/actions/runs/53031168741) workflows, on `c549c46` | Passed |
| Real Valhalla and Photon through #38's adapters | Last run on #38's own branch | **Not run** on the combined code. GitHub can start it by hand only once #38 is on `main` |
| Physical phones, two hosts with separate administrators, long runs, network partition | | **Not run** |

### Commands to repeat it

```sh
git fetch origin && git switch --detach origin/main
for b in project-thread-su4032 rel01-wp02-workload project-thread-7tzj8i geo02-wp04a-live-adapters; do
  git merge --no-edit "origin/claude/$b" || break
done

cargo fmt --all --check && cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace && cargo build --locked -p int01
node tests/sec02_unsigned.mjs && node crates/huber-statements/vectors/vectors.mjs
for c in huber-presence huber-rt huber-geo-providers; do
  (cd "crates/$c" && cargo clippy --locked --all-targets --all-features -- -D warnings && cargo test --locked --all-features)
done
bun install --frozen-lockfile && bun run lint && bun run test && bun run build
python3 -m unittest discover -s tools/geo-benchmark

# Needs int02/requirements.txt installed. From int02/:
cargo test --locked -p int02_protocol && python vault_test.py
PYTHONPATH=. python sec01/recovery_test.py && PYTHONPATH=. python workload/vault_audit_test.py
node --test sec01/*.test.mjs diagnostics.test.mjs workload/*.test.mjs

# With Vite on port 3000. From the root:
node tests/int01.mjs && node tests/int01.mjs --geo && node tests/int01.mjs --paris
```

Real conductors need IPv6. Push the combined code to a test branch and start **Holochain integration (manual)** for `int02`, `sec01` and `workload`.

## Security review of #41

Read at `ce6b1e70b20358e43c61ec84ed59759592a60192`, then its fare fix at `7666ce580705b02707831c5adb3ba7cb2e02bada`. This is an integration review, not an independent security audit.

| Area | Finding |
|---|---|
| Who can commit | The witness checks the participant's signature under the write lock, against keys in its own committed rows. A refusal stores nothing |
| What a signature covers | Marketplace, participant, role, key version, command ID and the exact command, which names the ride, revision and epoch |
| Suspension | Committed by the witness's host. No request can carry it |
| Key custody | The Market container no longer has the booking store, booking program or signing keys. The witness holds the receipt and head keys. **One host administrator still controls every container** |
| Signed history | Each commit adds one signed head. Opening a store checks every head, outcome and signature |
| Storage | Format 4. Older stores are refused, not converted. Creating a store is a separate step, and a restart never creates one |
| Removed modes | `--int02` and `--sec01` are gone, and an unknown option stops the program. **The local INT-01 mode still accepts unsigned commands by design** |
| Frozen formats | v2 agreement bytes, `int02/protocol` and the integrity zome are unchanged. `huber.outcome` moves to version 2, which no running mode had used |

**One finding, fixed by its owner.** `Accept` must name the fare's digest, but the participant's side signed the digest the Market supplied and never recomputed it. A dishonest Market could display one fare and obtain a signature for another. The participant service now recomputes it and refuses the whole status on any mismatch, with tests for six ways to lie.

**Still trusted from the Market:** the displayed route, phase, other party and currency sign.

### Before #41 merges

1. Someone other than the author and this review checks the witness, transaction and coordinator function.
2. INT-02, SEC-01 and the workload pass on the final commit with real conductors. They pass today on `9c36ef5`.
3. The maintainer approves the new storage format and the removal of the two modes.

### Still open after #41

| Limit | Closed by |
|---|---|
| Restoring an old witness store is not detected. Participants keep no floor yet | AUTH-01 package 5 |
| One administrator for all containers | SEC-02 package 2b, on two hosts |
| A lost signing identity, and a stuck ride with no authorised release | SEC-02 packages 4 and 5, after policy decisions |
| The Market can delay, drop or misreport | AUTH-01 package 5 for reported history |
| Real people, physical phones and deployment | Not authorised |

[B1](SECURITY_BLOCKERS.md) stays **open** until #41 merges.

## #40: the memory test

| Check | Result |
|---|---|
| Runs as a plain program with one thread, so the standard test runner cannot allocate during the measurement | Confirmed |
| All `huber-rt` tests, format and lint | Passed |
| Repeated 100 times, 50 of them on one core | No failure |
| A one-byte allocation added to the test's publishing loop | Caught |
| A one-byte allocation added to the library's `publish` | Caught |
| One ride no longer revoked, plus one leaked byte for each ride | Caught |

## #13: the parallel session guide

| Its content | Now in |
|---|---|
| File ownership, shared files, how to ask for a change | [Work ownership](WORK_OWNERSHIP.md) |
| Branching, claiming, handing over, merge order | [Agent handoff guide](AGENT_HANDOFF.md) |
| Fixed ports, IPv6 check, container names | [Agent handoff guide](AGENT_HANDOFF.md#limits-of-a-test-machine) |
| Repeat REL-01's baseline after AUTH-01 package 4 | Step 2 above |
| Final merge record, DNA hash notes, two upgrade steps | [MAIN-02](MAIN02_VERIFICATION.md), [specification rules](specs/README.md), [REL-01](specs/REL-01.md) |
| AUTH-01 and REL-01 starting prompts, "neither has started" | Dropped. Both are under way |

## Recommendation for stage 2

**Go ahead**, starting with the review of #41. #31 and #38 can merge in parallel once approved. Start no feature package that edits `crates/int01` or `int02/` until #41 and #30 are both merged.
