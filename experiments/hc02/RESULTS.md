# HC-02 measurements · 2026-12-19

**Result.** A single-writer Market allocation can gate a verifiable receipt for two independent conductors. Both agents verified and retained it without writing any new chain actions until explicitly asked to archive a copy. The DHT had unresolved operations in multiple bounded observations. SQLite contention remains open.

[Reproduction and versions](README.md) · [per-operation evidence](evidence/) · [SQLite issue draft](SQLITE.md) · [decision](ADR-HC02.md)

## Method and controls

Linux x86_64, cgroup cpu.max 200000/100000 and memory.max 8589934592. Rust 1.100.1, Holochain and hc 0.7.2, HDK 0.7.2, HDI 0.8.2, client 0.21.2, Node 24.22.3, Bun 1.5.0 and Python 3.12.14. Separate local conductor roots and embedded Lair, randomized network seeds and keys, loopback bootstrap/relay and manual agent info exchange. No public network deployed. Baseline runs were serial relative to each other. Some overlapped compilation and other experiments within the same quota. Timing comparisons are descriptive only. Raw outputs stayed local.

### Unmodified HC-01

Ten consecutive fresh three-conductor runs of HC01_VERBOSE=1 ./run.sh with a 160 second outer deadline passed, including private record recovery and signal reconnection. [Per-run results](evidence/base.jsonl) include warm builds. Total 655.27 s, range 41.67–104.51 s. Lock matches in order were 9, 4, 6, 6, 11, 6, 6, 8, 8, 9. All 73 were associated with integrate_dht_ops_consumer, including 27 SQLITE_BUSY and 46 SQLITE_BUSY_SNAPSHOT. No literal matches for the seven HC-01 canaries in captured output. The baseline had no per-operation convergence assertion. The reusable wrapper now gives all series a 250 second outer limit and collects child resource usage. Earlier runs lack those counters.

### Individual operation coverage

The observer derives expected operations from actual authored records using 0.7.2 action_to_op_types. It matches kind plus SHA-256 of the signed action's signature, and stores a hash of the action address, author index, sequence and first observed stage times by target. CreateRecord and AgentActivity are expected for each modeled action. Public creates also need CreateEntry. Local private CreateEntry operations are excluded from cross-peer expectations. The final live observer matched these explicitly to their authors, with zero unknown operations. Earlier files count unclassified extras as unknown. Missing rows give author, sequence, kind and target. Read ms as elapsed time to the first complete sample or deadline sample, including dump and polling overhead. Each check starts afresh. Stage transitions between 500 ms polls can be missed.

For these tiny cohorts the test targets all peers including self, with target_arc_factor 1. Actual signed storage arcs were not verified. Treat misses as failures of that coverage hypothesis. A partial-arc test must project each operation's basis onto the target's time-specific storage arc before requiring integration. The public full-state dump groups validation limbo, integration limbo and integrated operations. It does not expose per-operation publication time or separate rejected status. Published counts are aggregate and remote integration is independent evidence of replication. No inference of validity from integration alone. Zome-call rejection is counted separately.

| Conductors / concurrent calls | Wall s | 5 / 517 | Calls rejected | Late join missing / targets | After calls missing / targets |
|---|---:|---:|---:|---:|---:|
| 1 / 1 | 30.08 | 0 / 0 | 0 | 0 / 16 | 0 / 19 |
| 2 / 1 | 97.44 | 0 / 1 | 0 | 2 / 58 | 2 / 64 |
| 2 / 4 with faults | 134.81 | 1 / 1 | 3 | 2 / 58 | 2 / 64 |
| 3 / 4 | 133.18 | 2 / 5 | 3 | 8 / 126 | 4 / 135 |

One fresh run per row. All bursts target the same author. Only one of four concurrent creates committed in each burst. No classification of those rejected calls as DHT failures. Single-conductor samples completed in 26 and 36 ms. Multi-peer windows with misses ended at 20.179–20.600 s. Missing operations were the seq 5 CreateRecord and AgentActivity of joining peers. For example the two-peer burst had 19 and 11 published counts for 32 expected operations. Later samples recovered the pair. Three-peer residuals were unresolved at shutdown. See [profiles](evidence/profiles.jsonl) and c*w*.json. A preliminary independent 2/4 run also missed two then reached complete samples after resume, clean restart and kill in 18.081, 8.126 and 11.490 s with one lock.

| Interruption with an additional policy write | Clock begins | First full sample | Missing / targets |
|---|---|---:|---:|
| Two-second peer SIGSTOP | SIGCONT | 18.659 s | 0 / 70 |
| Peer clean stop | start request | 9.017 s | 0 / 76 |
| Peer SIGKILL | start request | 9.661 s | 0 / 82 |
| Six-second bootstrap and relay SIGSTOP, separate 2/1 run | SIGCONT | 13.222 s | 0 / 70 |

These are snapshots of the whole cohort. Recovery includes older outstanding operations. Stopping a conductor freezes all its work. The [relay run](evidence/relay.json) had two code 5 and one 517, with two earlier misses per window. It interrupts network infrastructure but permits direct Iroh paths. No complete packet partition, forced mid-transaction crash or partial-arc population was tested.

## Two-conductor HC-02 and privacy

Three fresh sessions each exercised one confirmed completion and one disputed completion. Both parties agreed on all six audits. Neither outcome indicated payment. Each session used the actual Market with a separate process per command, discarded confirmation responses, duplicate requests, one-sided retention and driver lookup before bilateral retention. Restart reopened the driver store with the controller's credentials still in memory. The passenger restored an encrypted closed-file backup after logical deletion. Both reverified the two historical records. This does not test loss of both the vault and its key.

| Session | Lock matches | Expected operations after init / vault / archive | Missing pairs by stage | Archive sample |
|---|---:|---|---|---:|
| [Initial](evidence/live-first.json) | 2 | 26 / 26 / 30 | 2 / 2 / 0 | 1.557 s |
| [Redacted checkpoint](evidence/live-redacted.json) | 4 | 26 / 26 / 30 | 2 / 2 / 0 | 1.073 s |
| [Final](evidence/live.json) | 1 | 26 / 26 / 30 | 2 / 2 / 0 | 0.533 s |

The final run took 76.02 s, 53.345 child CPU seconds and 383212 KiB child high-water RSS (largest child, not aggregate). Redacted run took 73.28 s, 47.68 CPU seconds and 375420 KiB. Initial resource counters unavailable. Init and vault windows exhausted the 20 s budget. Final archive included 15 published per agent and all 60 expected target observations. No latency guarantee follows.

| Surface | Observed | Limits |
|---|---|---|
| Private source chain | Each archive added one salted action and two expected header operations per agent. Local entry readable, peer read returned a record without its body. Repeated archive returned same address. | Authors, action times, sequence, entry hashes and pre-existing grant headers remain correlatable. No app links. Append-only validation restricts updates/deletes, peers cannot verify hidden consent. |
| Vault | No additional authored action during either negotiation. One identical final record used 12288 bytes each in SQLite 3.53.1 and SQLCipher 4.12.0 Community. Redacted run single put times were 3095 and 2220 μs respectively, excluding startup and schema. Each encrypted two-ride journal used 20480 bytes. | One observation per control, no speed ranking. Key needed for restore. Wrong key and conflicting journal stage rejected. Deletion leaves backups. No secure erasure, sync or cross-device key recovery. |
| Canary | Synthetic note found in SQLite control and local archived body. Absent from sampled integration dumps, passenger encrypted file literal scan and captured runtime logs. First adapter stored note in plaintext. Revised checkpoint passed the negative scan. | Authority still receives terms in memory, stores identities and digests and can relate participants. Files and logs can contain encoded or indirect data. Network peers and timing may be observable. No anonymity or compliance result. |

## Regression status

Root cargo test --locked passed nine simulator tests including restart in a child process. Bun run test passed 20 TypeScript tests. Root fmt, strict Clippy, Bun lint and build passed with a Vite large-chunk warning. HC-02 release WASM compilation, DNA/hApp packing, four native authority tests, three Node tests, Rust fmt, native and WASM strict Clippy, Python lint and evidence consistency checks passed. Cargo locked metadata and npm ls checked dependency resolution. No independent supply-chain audit.

Both orderings of each competing driver and passenger case produced zero exclusivity violations in four deterministic single-writer schedules. Stale revisions, cancellation versus confirmation, expiry, tampered data, incorrect market or epoch, invalid signatures, schema mutations and cross-type replay were exercised across the native, JS and conductor suites. A second contradictory signed response was rejected by the authority. A second standalone audit cannot detect equivocation without retained state. No production consensus, device keystore, mobile lifecycle or payment tests.
