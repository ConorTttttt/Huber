# REL-01 WP2 — repeatable workload

Work package 2 of [REL-01](specs/REL-01.md), on `main` `0cc1a2e`, 2026-12-31. It repeats INT-02 journeys with real conductors and synthetic data, checks every receipt independently, and reports every run. It uses the [WP1 diagnostics](REL01_IMPLEMENTATION.md).

**Result with signed ride commands (AUTH-01, [#41](https://github.com/ConorTttttt/Huber/pull/41)): 120 of 120 runs passed, 20 for each of six configurations. All 240 receipts were held once and verified, all 600 vaults were read, and all 2,040 stored commands carried their own participant's signature. No receipt was lost, duplicated or conflicting.** That is not proof of long-term reliability: with no failure in 20 runs, the true failure rate of one configuration could still be about 14%, and about 2.5% if all 120 are pooled (95% confidence). WP3 to WP6 are not started and the milestone is not complete.

## Run it

Prepare the machine with the [INT-02 guide](INT02_IMPLEMENTATION.md): locked packages, `cargo build --locked -p int01`, `bootstrap-linux.sh`, `build.sh` and the Python environment. `normal` and `delayed` also need Vite on port 3000 and Chromium. From `int02/`, with the environment active and `target/bin` on `PATH`:

```sh
# Everything, 20 runs each. Several hours on one machine.
node workload/run.mjs --out ../target/rel01/full

# One quick scenario, keeping private state if a run fails.
node workload/run.mjs --out ../target/rel01/try --scenarios lost-response --runs 1 --keep-failed

# Pool campaigns from several machines and require 20 runs of every scenario.
node workload/report.mjs --out ../target/rel01/pooled --expect 20 <campaign directory>...
```

On GitHub, start **Holochain integration (manual)** with the `workload` suite, tick **diagnostics** and choose 20 runs. Or:

```sh
gh workflow run holochain.yml --ref <branch> -f suite=workload -f diagnostics=true -f runs=20
```

| Option | Default | Meaning |
|---|---|---|
| `--scenarios` | all six | Comma-separated names from the table below |
| `--runs`, `--first` | 20, 1 | How many, and the first index. Machines use this to share a matrix |
| `--seed` | `rel01` | Recorded, and decides the choices described below |
| `--timeout` | 420 | Seconds before a run is killed and recorded as a timeout |
| `--no-diagnostics` | off | Runs without the WP1 recorder |
| `--keep-failed` | off | Keeps the private state of failed runs and prints where. Never share it |

Exit codes: `0` everything planned ran and passed, `2` a safety invariant was violated, `1` anything else, including a missing run.

## Scenarios

| Name | Journey | Covers |
|---|---|---|
| `normal` | `tests/int02.mjs`, unchanged, in Chromium | Market kill, two conductor restarts, three dropped replies, eight forged requests |
| `delayed` | The same with `--delayed` | Conductors that know no peer until late |
| `restart` | Protocol | A signer's conductor stops and reopens between the two signatures |
| `clean-restart` | Protocol | All five conductors and the witness stop and reopen mid-ride. The relay stays up |
| `conductor-kill` | Protocol | `SIGKILL` for the second signer's conductor straight after it signs. The other signer must see **Recording**, never a confirmation |
| `lost-response` | Protocol | The reply to a request and a signature is dropped, then the same bytes are sent again. A retention is repeated too |

Every run is a fresh-state run: new process, empty directory, new keys and a new network seed. Protocol journeys use the same loopback bridge as the browser, without a browser, so a process can be stopped at an exact step.

The seed, scenario and index decide who rides, who drives, who signs first, a pause and the command identifiers. Keys and network seeds stay random, because sharing them would make the runs dependent. Timing is not reproducible.

To add a fault for WP3, add a row to `workload/scenarios.mjs` and a step to `workload/protocol.mjs`.

## What counts as a receipt

A receipt is one participant's durable proof: the encrypted vault row, the private source chain marker, and the acknowledgement stored by the witness, the process that decides bookings. Each journey should leave two. After each journey, and before the conductors stop, the audit reopens the witness from disk, reads all five vaults read-only and counts markers on all five chains.

| Result | Meaning |
|---|---|
| Lost | The witness or a completed journey says the receipt is held, and a part is missing |
| Duplicate | More than one marker or vault row for one agreement |
| Conflicting | Copies differ, the evidence fails the protocol check, or someone else holds a marker or row |
| Unsettled | The journey stopped first and nobody claimed the receipt. The run has already failed |

`workload/evidence.mjs` rebuilds the canonical terms and checks both consents and the Market seal with Node's crypto, not the Rust or zome code. A test ties it to the frozen vector in `int02/protocol`.

## Signed commands

Each participant's own agent signs every command, and the witness stores that signature beside its decision. The audit reads `witness.sqlite` read-only after the witness has reopened it. `workload/commands.mjs` uses no Rust, zome or application code. The run fails as `unproven-command`, exit code `2`, unless:

- every decided command, accepted or refused, has exactly one stored signature, and no signature lacks its command;
- the stored command is in its one canonical form and matches its digest, and its epoch and market match the `founding` file;
- the statement names the right marketplace, participant, role, agent version, command ID and command digest;
- the signature verifies with that participant's agent key, taken from their conductor and never from the store;
- the completed ride has each of its 13 accepted commands exactly once, from the right person: Request, Accept, both Sign, both Retain, Approach, Arrive, Verify, Start, Progress, Report and Acknowledge.

If the store cannot be read, the run fails as `unaudited`. Results hold counts and the names of failed checks. A unit test ties the check to the frozen [signed command vectors](../../crates/huber-statements/vectors/v1.json).

The check covers what the store holds. It cannot see a command that the witness refused without storing, such as one with a wrong signature.

## Results format

```text
<out>/campaign.json            plan, seed, commit, versions, host. Written before the first run
<out>/runs/<id>/run.json       huber.rel01.run/3
<out>/runs/<id>/events.jsonl   WP1 events, when diagnostics are on
<out>/report.json, report.md   huber.rel01.report/3
```

| `run.json` field | Contents |
|---|---|
| `id`, `scenario`, `index`, `sequence` | Identity and order. An existing results directory is refused |
| `outcome`, `failures`, `failure`, `lastStep`, `exit` | Verdict, reasons, and the kind of error with its line in this repository. No error text |
| `receipts`, `falseConfirmations`, `audited` | Counts described above. A run without an audit fails |
| `commands` | Decided, accepted and verified commands, completed rides checked, and problem counts |
| `faults`, `commandRetries` | Recovery times in ms. A complete journey that skipped its fault fails |
| `processes` | Unexpected, injected and left-over processes |
| `diagnosticsSummary`, `logMatches`, `zomeCallMs` | WP1 summary, raw lock and close counts, call durations by function and result |
| `timings`, `publication` | The runtime's own timers, and delay until another conductor integrates a marker |
| `resources` | First, highest and last memory, open files and database size of each conductor |

A run is recorded as interrupted before it starts and replaced when it ends, so a crash of the runner is visible. Missing runs appear as not run. Percentiles are nearest rank with sample counts, and p95 is left blank under 20 samples. Durations from failed runs are included and counted. Campaigns with different commits, seeds or Holochain versions cannot be pooled, and neither can runs in an older format.

## Measured

[GitHub run 53045183270](https://github.com/ConorTttttt/Huber/actions/runs/53045183270), commit `3a4fd9d`, seed `rel01`, 24 Ubuntu 24.04 machines with five runs each, Holochain 0.7.2 unmodified, no preload library, diagnostics on. Later commits on the branch change documentation only. The [full report](evidence/rel01-wp2/report-signed-commands.md) has every table. Per-run files are in the run's artifacts until GitHub expires them.

| Configuration | Passed | Receipts | Commands verified | Locks p50 / p95 / max | Closed connections p50 / p95 / max |
|---|---:|---:|---:|---:|---:|
| normal | 20 of 20 | 40 of 40 | 380 of 380 | 13 / 17 / 18 | 39 / 41 / 42 |
| delayed | 20 of 20 | 40 of 40 | 380 of 380 | 3 / 5 / 5 | 53 / 65 / 65 |
| restart | 20 of 20 | 40 of 40 | 320 of 320 | 7 / 12 / 12 | 64 / 81 / 93 |
| clean-restart | 20 of 20 | 40 of 40 | 320 of 320 | 6 / 9 / 12 | 37 / 38 / 40 |
| conductor-kill | 20 of 20 | 40 of 40 | 320 of 320 | 12 / 14 / 15 | 61 / 81 / 82 |
| lost-response | 20 of 20 | 40 of 40 | 320 of 320 | 7 / 13 / 15 | 36 / 38 / 39 |

| Milliseconds | n | p50 | p95 | Max |
|---|---:|---:|---:|---:|
| Marker reaches another conductor, `lost-response` | 160 | 1,327 | 5,920 | 10,420 |
| The same, `clean-restart` (measured before its restart) | 160 | 811 | 5,905 | 6,408 |
| The same, `restart` | 160 | 4,853 | 113,301 | 122,466 |
| The same, `conductor-kill` | 160 | 3,926 | 110,742 | 122,132 |
| Killed conductor to agreement established | 20 | 6,144 | 6,906 | 6,913 |
| All five conductors and the witness reopened | 20 | 8,380 | 10,047 | 10,094 |
| Dropped reply to confirmed exact retry | 60 | 22 | 33 | 36 |
| Agent signs a command, `normal` | 340 | 12 | 29 | 394 |
| The same, `lost-response` | 320 | 4 | 6 | 14 |

- All 120 completed rides had each of the 13 steps once, from the right person. 40 of the 2,040 commands were refused by the witness, one in each browser run, and were signed too.
- All 240 planned recoveries happened. No conductor exited unexpectedly and no process was left behind.
- 4,440 zome calls were made. The 320 failures are the forged requests the browser journeys send on purpose. The harness saw no zome retry, because nothing in Huber retries a zome call on its own.
- Peak memory was at most 372 MiB per conductor. Database growth is over minutes and says nothing about a soak.

GitHub machines are shared, so use the times as a guide, not a benchmark. Publication values can be up to one polling round too long. The browser scenarios do not wait for publication: at the end, `normal` had 200 of 200 marker copies and `delayed` had 120 of 200. Receipts do not depend on it.

### Earlier campaigns

Both also passed 120 of 120, before signed commands. They are kept unchanged, use an older format and are not pooled with the figures above.

- [Run 53016349063](https://github.com/ConorTttttt/Huber/actions/runs/53016349063) at `7476197`, [report](evidence/rel01-wp2/report.md): the same receipt audit as now, no command audit.
- [Run 52956419181](https://github.com/ConorTttttt/Huber/actions/runs/52956419181) at `8535f72`, [report](evidence/rel01-wp2/report-first-audit.md): a weaker receipt audit. An external review found that it skipped the vaults of the three participants outside the ride, and accepted signature text with trailing characters or capitals. Both are fixed, and extra evidence fields are refused.

### Controls

`node workload/control.mjs --out <new directory>` causes damage with real conductors running and passes only if the audit reports it. All three were caught in the GitHub run above.

| Damage | Reported as | Caught |
|---|---|---|
| A record in an uninvolved participant's vault | `conflicting-evidence` | Yes |
| A deleted vault | `lost-receipt` | Yes |
| Another real agent's signature on the passenger's completion | `unproven-command` | Yes |

The last one is planted after the witness reopens, because the witness refuses to open such a store itself. Duplicate markers and altered consents are covered by unit tests only, because the zome and the witness refuse to create them.

### Other checks

| Check | Result |
|---|---|
| INT-02 normal and delayed, SEC-01 first and repeat journey, [run 53043899757](https://github.com/ConorTttttt/Huber/actions/runs/53043899757) at `3a4fd9d` | Pass |
| Diagnostics and workload tests, no conductor | 36 pass |
| SEC-01 session, vault, recovery and vault audit contracts | Pass |
| Web, Rust, protocol and browser checks in CI | Pass |
| All six scenarios once on the development VM, which needs the [IPv6 preload workaround](MAIN01_INTEGRATION.md#ipv6-disabled-hosts) | Pass, not in the figures above |
| `lost-response` once there with diagnostics off, before signed commands and the audit changes | Pass |

Not executed: a 20-run matrix with diagnostics off, and SEC-01 inside the workload.

## Privacy audit

- Results hold counts, classes, durations, function names and repository line numbers. They never hold inputs, replies, error text, console output or log text.
- Before writing, the runner searches each result for the run's own passwords, session codes, vault keys and seeds, and for anything shaped like a key, digest, Holochain hash, coordinate or test marker. A match withholds the content, fails the run and exits with `2`. The report gets the same shape check.
- Vaults, keystores, chains and the witness's store stay in a private temporary directory, deleted after each run. GitHub receives only the results directory.
- The chain dump holds capability secrets. The audit reads it in memory and keeps counts.
- Diagnostics stay opt-in for the application. Only this runner turns them on, and `--no-diagnostics` turns them off.
- Limits: a pattern search cannot prove absence. Times and host details are published, and are synthetic here.

## Findings

| Finding | Where | Basis |
|---|---|---|
| Closed connections come from another conductor starting | Upstream, probably harmless | All 4,786 dropped connections outside `delayed` were logged while a different conductor was starting. In `delayed`, 758 of 1,075 were. Reading kitsune2 0.5.4, a conductor that dials a peer before its own agent has joined drops the connection without a close code, and the other side logs an error. The timing fits. The dial itself was not observed |
| A marker can take about two minutes to reach a peer after its author restarts alone | Upstream default, relevant to Huber | p95 of 111 to 113 s in `restart` and `conductor-kill`, 6 s elsewhere. The default gossip interval is 120 s. 35 of those 40 runs logged four connection timeouts, one for each peer. Peers may be dialling the old address, which WP3 should test |
| SQLite locks | Upstream, no effect seen | 947 locks, all in Holochain's workflow queue. Seven overlapped a call and none a failed call |
| Eight failed dependency fetches at `sys_validation_workflow.rs:529` | Upstream | `dependency-fetch-failed`, only in `restart` and `conductor-kill` |
| Two gossip errors | Upstream, no effect seen | `gossip-error`, both in one `normal` run |
| One connection error was unclassified in the previous campaign | Unknown | `normal`, `connection_context.rs:470`. Not seen in this one |
| No Huber fault found | – | Within these scenarios |

The restarted conductor does not get fresh peer records from the harness in `restart` and `conductor-kill`. That is deliberate, because a real participant has no helper either. Huber must not treat a missing DHT operation as a missing agreement. It does not today.

## Limits

- One ride per run, five conductors on one host, every conductor holding everything. No partial arcs.
- Locks and closes are matched by time, which is a lead and not proof.
- The witness is always stopped with `SIGKILL`, also in `clean-restart`.
- An unexpected witness exit is seen through the journey failing, not as a process count.
- The relay is never restarted.

## Next

**WP3, faults.** Relay loss, partition and slow disk each fit as a scenario. Start with the two-minute delay: repeat `restart` with peer exchange afterwards, and with a shorter gossip interval, to separate the causes.

**WP4, soak.** Reuse the sampler with a longer interval on a dedicated machine, several rides per state directory, and write samples as they arrive so a crash keeps them. The current sampler keeps only first, highest and last.

**Upstream.** The error-level log for a normal early dial is a candidate report, after a minimal reproduction. Nothing has been posted.

## Rollback

Delete `int02/workload/`, the `workload` jobs and the added CI lines, and revert the small additions to `runtime.mjs` and `diagnostics.mjs`. No stored state, signed format, zome or dependency changes.
