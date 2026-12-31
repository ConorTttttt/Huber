# REL-01 WP1 — correlated runtime diagnostics

Draft for review against `main` `9e2229e`, 2026-12-31. Covers work package 1 of [REL-01](specs/REL-01.md) only. The decision is [ADR-012](../architecture/decisions/ADR-012-runtime-diagnostics.md).

## What was added

- [`int02/diagnostics.mjs`](../../int02/diagnostics.mjs): the event recorder, log classifier, call error classes and run summary.
- [`int02/diagnostics.test.mjs`](../../int02/diagnostics.test.mjs): 12 tests that need no conductor.
- [`int02/runtime.mjs`](../../int02/runtime.mjs): hooks around process launch and stop, peer exchange and `Agent.call`. No shared participant file changed.
- The manual Holochain workflow has a **diagnostics** option, off by default, and runs the tests above.

## Use

Set `INT02_DIAGNOSTICS=1` for any INT-02 command in the [README](../../README.md). Events go to `diagnostics.jsonl` in `INT02_HOME`, readable only by its owner, and a summary is printed at shutdown. On GitHub, tick **diagnostics** when starting the workflow.

| Event | Recorded |
|---|---|
| `call-start`, `call-end` | Identifier, conductor, function name, attempt, earlier failed identifier, result class, duration |
| `log` | Conductor, class, level, module, source line |
| `launch`, `ready`, `stop`, `exit`, `peer-exchange` | Process, exit code, whether the stop was deliberate |

A retry is the same function and input on the same conductor after a failure.

### Summary fields

- `duringCall`, `duringFailedCall`: a call was open on that conductor when the message was logged.
- `nearStop`: logged within five seconds of a deliberate stop of any process.
- `after`: the latest process event before the message.
- `named`: lock and connection messages with a named class, out of all of them. `untraced` lists the rest by source line.
- `markers`: test privacy markers found in the event file. It must be zero.

## Evidence

Real conductors, synthetic data, GitHub Ubuntu 24.04 runners, unmodified Holochain 0.7.2, no preload library. Every journey passed.

| Run | Diagnostics | Journey | Locks | Closed connections | Named | Zome calls (failed) |
|---|---|---|---:|---:|---:|---:|
| [52877233042](https://github.com/ConorTttttt/Huber/actions/runs/52877233042) | Off | Normal | 10 | 39 | – | – |
| 52877233042 | Off | Delayed | 4 | 54 | – | – |
| [52877230762](https://github.com/ConorTttttt/Huber/actions/runs/52877230762) | On | Normal | 15 | 41 | 56 of 56 | 25 (4) |
| 52877230762 | On | Delayed | 2 | 45 | 47 of 47 | 25 (4) |
| [52878567350](https://github.com/ConorTttttt/Huber/actions/runs/52878567350) | On | Normal | 10 | 40 | 50 of 50 | 25 (4) |
| 52878567350 | On | Delayed | 3 | 41 | 44 of 44 | 25 (4) |

The first two runs used `1b62edb`. The last used `e8b5064`, which split dropped connections from other unspecified closes and recognised wrapped zome rejections. It also passed SEC-01, its initial journey and the repeat, where diagnostics stay off.

Observed in all four journeys with diagnostics on:

- Every lock came from Holochain's workflow queue, which logs the error, waits one second and runs the workflow again. None overlapped a zome call and no caller saw one.
- The four failed calls match the four altered or wrong-party requests that the test makes deliberately. No call was retried, timed out or left open.
- No process exited unexpectedly, no event was lost and no privacy marker was found.

In run 52878567350 every closed connection carried code 0 and an empty reason, meaning the other side closed or dropped it without saying why. Only 4 of 40 in the normal journey and 24 of 41 in the delayed one fell within five seconds of a deliberate stop. **The rest are classified but not explained.**

### Other checks

Baseline on `main` before the change: TypeScript check, 20 web tests, build, Rust format, Clippy and workspace tests, and three SEC-01 Node tests passed. After it, the 12 new and three SEC-01 Node tests pass. No Rust, TypeScript, zome or dependency changed.

## Limits

- Four journeys are not a reliability measurement. WP2 needs 20 runs for each configuration.
- Overlap in time does not prove cause. That locks are retried comes from reading Holochain's source, not from observing the retry succeed.
- SEC-01 cannot enable diagnostics yet. `int02/sec01/fleet.sh` would have to pass the variable to participants, and AUTH-01 owns that file.
- The new tests run in the manual workflow only. Adding `node --test int02/diagnostics.test.mjs` to `ci.yml` would run them on every pull request.
- This development machine has no IPv6, so Holochain 0.7.2 exits at startup here. One classifier test uses the line it printed. Other test lines are built from upstream source.

## Rollback

Unset the variable, or revert the commits. No stored state, signed format or DNA changes.

## Next

WP2: repeat the workload 20 times for each configuration, and trace the unexplained closed connections first.
