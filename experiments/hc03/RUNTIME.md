# HC-03 runtime investigation · 2026-12-19

The HC-02 reproduction still showed contention. The new full-arc observations show late integration within 70 seconds in these samples. The cause of either delay or SQLite contention remains open. No issue submitted.

## Reproduce

Use the [HC-01 bootstrap](../hc01/README.md) with its official release binaries, Node 24, two suitable CPU IDs and Linux taskset. From the repository root run

```sh
cd experiments/hc01
./bootstrap-linux.sh
export PATH="$PWD/target/bin:$PATH"
./build.sh
umask 077
mkdir -p ../hc03/target/control
HC01_VERBOSE=1 timeout 220 node ../hc02/workload.mjs 2 1 "$PWD/../hc03/target/control/rows.json" >../hc03/target/control/local.log 2>&1
timeout 420 taskset -c 0,1 node ../hc03/runtime.mjs "$PWD/../hc03/target/default.json"
cd ../hc03
./runtime.sh target/one 0
./runtime.sh target/pair 0,1
python3 metrics.py target/one
python3 metrics.py target/pair
python3 ../hc02/analyze.py evidence/{control,default,one,pair}.json
```

Use new private output directories on every run. Keep logs and metric files local. They can identify hosts, paths, agents and DNA. The meter wrapper enables official local Influxive file export every second and includes warning and integration debug output. No database settings change. The original launcher in the control and default run sets error-level logging. No external metric service.

## Coverage

The [unchanged control](evidence/control.json) on two conductors logged two SQLITE_BUSY_SNAPSHOT messages. CreateRecord and AgentActivity for joining author sequence 5 were missing on the first peer after both 20.018 and 20.477 s. The control uses the HC-02 all-peer hypothesis.

runtime.mjs verifies each conductor's own signed AgentInfo with Ed25519 against its installed public key, checks the space, expiry and tombstone, and reads storageArc before and after each phase. Each signed arc was [0,4294967295]. For each expected operation the basis is action address for CreateRecord, author for AgentActivity and entry hash for public CreateEntry. Use the last four HoloHash bytes as little-endian u32 per holo_hash 0.7.2. Inclusive and wrapped ranges are supported. Stable outside-arc observations and changed membership are separate categories. Intermediate arc changes and what every peer believed at the time were not measured. No partial-arc run.

Reused HC-02 signature and operation-kind matching with first stage times for validation limbo, integration limbo and integration. Polls approximately every 500 ms, capped at 70 seconds plus dump overhead. The 20 s comparison uses the first observed integration timestamp, including workload duration. Waiting ends on complete all-peer coverage. A stage can be skipped between polls. The control has separate windows. Each extended row below is one new two-process network per column, same five phases in order. Durations in seconds.

| Phase | Expected op-target pairs | Missing at 20 s per run | [Default 2 CPU](evidence/default.json) | [Metered 1 CPU](evidence/one.json) | [Metered 2 CPU](evidence/pair.json) |
|---|---:|---:|---:|---:|---:|
| First policy before peer install, then sync | 58 | 2 | 60.201 | 60.367 | 60.399 |
| Four serialized same-author policy calls | 82 | 0 | 1.172 | 1.160 | 1.399 |
| Four concurrent same-author policy calls | 88 | 0 | 0.606 | 0.117 | 0.780 |
| Two signing grants on each independent author | 104 | 8 | 62.235 | 59.335 | 55.040 |
| Clean peer stop, one policy, restart and sync | 110 | 0 | 6.810 | 7.898 | 6.904 |

All three late joins missed the same pair as the control at 20 s. Each independent grant workload missed eight remote header operations at 20 s. All 15 extended samples ended with zero unresolved, outside-arc or changed targets. Three of four concurrent calls were rejected on every run. Counts cover only successful writes. Serializing committed all four. Independent policy writes would violate HC-01 policy authorization, so admin-created private signing grants provide a different independent-author workload. No causal comparison of their speed with policy calls.

Published counts are aggregate. Both metered runs observed 31 + 13 marked published when all 52 expected grant-phase operations were integrated everywhere. Neither counts nor remote visibility establish individual publication paths. The pinned dump groups by stage and omits individual rejected verdicts. Negative zome calls are distinct from DHT rejection. The local relay may allow direct Iroh paths. No packet-level partition was imposed on the shared host, which lacks CAP_NET_ADMIN. Only peer outage and restart were exercised here.

## Official binary telemetry

| Observed metric | One CPU | Two CPUs |
|---|---:|---:|
| SQLITE_BUSY / BUSY_SNAPSHOT | 4 / 3 | 2 / 3 |
| DHT write transactions sampled | 3159 | 2969 |
| Mean / maximum committed DHT write, ms | 0.395 / 44.309 | 0.647 / 85.999 |
| Integration delay samples / maximum, s | 58 / 1.070285 | 61 / 1.070511 |
| Nonempty integration batches / largest | 12 / 16 | 18 / 16 |
| Nonempty workflow elapsed range, ms | 0.737–13.062 | 0.947–14.723 |
| NoPeersForLocation log matches | 23 | 23 |

[One CPU reduction](evidence/one.metrics) · [Two CPU reduction](evidence/pair.metrics). Default two-CPU diagnostic count was 1 / 3. All lock matches were associated with integrate_dht_ops_consumer. The two metered runs overlapped other work within a two-CPU quota. Affinity constrains execution and does not reserve cores.

metrics.py uses the last cumulative histogram per process and label set, without summing repeated exports. Tail data at process exit may be missing. DHT write metric covers successful TxWrite commits across workflows, excluding failed transaction timings. Integration delay measures when_received to integration start, not end-to-end publication latency. It includes synthetic zero samples on local flush. Reported validation attempt totals were zero, not a count of SQLite retries. Nonempty batch durations are inferred from changed divided by ops_ps in integrate_dht_ops_workflow. In one CPU logs two errors at 14:13:36.577 and .673 UTC preceded successful batches of seven and sixteen at 14:13:37.582 and .681. The source retries nonfatal failures after one second. Merged logs cannot tie these successes to a particular failed transaction. No lock-to-delay attribution.

The official build reports revision 257e49d5c5cb9b413f76dba2fe657e39e6c60449, Rust 1.96.1. Inspected that exact source archive. An offline locked build stopped on uncached test-case. Online locked dependency resolution subsequently succeeded. With about 1.7 GiB free, a 917-package workspace lock, Wasmer/Cranelift and native dependencies including CMake tooling absent from PATH, a second release build was judged impractical here. No claim of a compiler failure after dependency resolution. The stock binary already exposes the metrics above. On a provisioned builder use that revision and cargo build --release --locked -p holochain. Instrument crates/holochain_state/src/dht_store.rs integrate_ready_ops around begin, ready-set read, first mutation and commit, plus retry correlation in core/queue_consumer.rs. Retain anonymous attempt IDs and elapsed times only. Compare against the same workload before proposing any upstream change.
