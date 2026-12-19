# Draft upstream issue · local only, unsent

**Holochain 0.7.2 integration consumer encounters SQLite 5 and 517 during small local full-coverage runs**

Linux x86_64, official 0.7.2 binaries and pinned relay from ../hc01/bootstrap-linux.sh, two CPU quota and 8 GiB cgroup. Each process uses its own data directory. No application or test SQL touches conductor stores. The baseline predates the vault. No runtime database options changed.

## Minimal reproduction

Follow [setup](README.md) through building HC-01. From experiments/hc01 with target/bin on PATH run

```sh
HC01_VERBOSE=1 timeout 250 node ../hc02/workload.mjs 2 1 "$PWD/target/two.json"
```

One author installs the existing DNA and writes a policy. A second conductor joins later and initializes, the runner exchanges agent info, then the first author writes one more policy. Inspect local stderr and the 20 second windows. Repeat fresh if needed. One sampled two-conductor run had a 517. A single-conductor control had none. The larger three-conductor HC-01 journey reproduced on 10/10 runs, 27 code 5 and 46 code 517 matches. This is a count of log messages. Aggregated output cannot identify a specific process, file or transaction. The relevant error pattern was

```text
workflow_name="integrate_dht_ops_consumer" err=StateMutationError(Sqlx(Database(SqliteError { code: 517, message: "database is locked" })))
```

Expected integration to complete without repeated database errors. Observed completed application assertions alongside error logs. Individual deadlines missed in the separate coverage profiles. No causal link established between a diagnostic, remote absence, concurrent zome-call rejection or data loss.

## Investigation

Reviewed published 0.7.2 sources. holochain_data/src/lib.rs configures WAL and 15 second busy timeout. Per-DNA DHT WAL and shared memory sidecars were observed. The integration workflow calls holochain_state/src/dht_store.rs integrate_ready_ops. It opens a transaction, reads up to 10,000 ready limbo operations, looks up actions and writes integration changes. This implicates the DHT integration path. The logs do not identify which SQL statement failed. More conductors add work through publication and incoming data, without sharing a SQLite file.

A writer can block a read-to-write upgrade (BUSY). A different commit after a read snapshot can require a new transaction (BUSY_SNAPSHOT). In wal.py two local connections using independent test data and 100 ms timeout reproduced codes 5 and 517 in 35 and 25 microseconds respectively in one run. Both allowed a fresh write after rollback and writer completion. These are control timings only. Waiting longer cannot repair an obsolete snapshot. holochain/src/core/queue_consumer.rs delays one second and retriggers nonfatal workflow errors. Actual transaction durations, retry counts, competing writers, queue ages and individual retry outcomes were not instrumented.

Please consider tracing anonymized DB kind, begin/read/promote/commit durations, batch sizes and queue age across retries. Compare early writer acquisition and smaller integration batches under fixed load before changing locking or retry policy. Check tail latency, starvation and shutdown recovery with isolated CPU allocation. Preserve diagnostics. The restart tests interrupt a peer outside a controlled SQLite commit and cannot establish crash durability.
