# HC-03 results · 2026-12-19

**The single-writer crash and actor recovery slice passed under a surviving guard and trusted operator. Restoring every local authority file defeated rollback protection.** These are small synthetic campaigns. They establish neither distributed durability nor production reliability.

[Reproduction](README.md) · [Decision](ADR-HC03.md) · [Runtime and convergence](RUNTIME.md)

Linux x86_64, CPU quota 200000/100000, 8 GiB cgroup memory. Rust and Cargo 1.100.1 for the worker, Python 3.12.14, cryptography 50.0.0, SQLite 3.53.1 and SQLCipher 4.12.0 Community via sqlcipher3-binary 0.6.0. Node 24.22.3, Bun 1.5.0, Holochain and hc 0.7.2, HDK 0.7.2, HDI 0.8.2 and client 0.21.2. Shared quota with overlapping regression work. Measurements report one final run per campaign and exclude development iterations.

## Authority

[Recorded campaign](evidence/crash.json) ran in 47.058 s with 28.409 child CPU seconds and 21116 KiB largest child RSS. 80 reserve envelopes constructed across fault, adversarial and negative-control tests, including losing attempts. This counts proposals, not retries or confirmed bookings. Each fresh schedule injected exactly one SIGKILL, required no reply from the killed process, then retried the original command in a separate process. All 13 recovered. Median first retry 137.098 ms, range 80.261–303.483 ms, including interpreter startup and verification.

| Kill boundary | Outcome on recovery |
|---|---|
| Before command, after uncommitted journal insert, before allocation | Retry reserved exactly once |
| Outcome insert, checkpoint insert, guard preparation | SQLite rolled back the unfinished transaction. Retried against the last committed head |
| Reservation commit, confirmation commit | Recovered the committed outcome with prepared guard |
| Before signing, after signing before delivery | Regenerated the identical authorized receipt from the committed result |
| Cancellation, eligibility update | Retried to one cancelled or eligible outcome |
| During recovery after guard and schema checks | Reopened and verified the intact prefix, then processed confirmation |

All 13 schedules rechecked successful command responses byte-for-byte and scanned every saved Market snapshot for driver and passenger overlap. The audit checked uniqueness of confirm versus cancel and agree versus dispute per request. Zero overlapping holds, conflicting successful outcomes, duplicate eligibility decisions or missing replayed acknowledgments in those schedules. Successful replies were independently signature checked. Uncommitted journal inserts are deliberately retriable. Tests kill the process at the stated boundaries and do not simulate power loss, storage controller faults or torn filesystem writes.

Additional tests covered altered request envelopes, signatures, expiry, marketplace and role, command ID reuse with a changed expiry, oversized messages, stale revision, clock regression, duplicate processes racing on a single confirmation, terminal replay, ledger rollback, altered checkpoint, wrong signing seed and changed authority epoch. An authenticated lookup recovered a confirmed trip after rotation. A pre-rotation command and a receipt checked against the new key failed. A fresh status check prevented historical confirmation from being treated as current after completion. In a deliberate failure control, replacing **both** the ledger and guard with their original copies allowed the previously confirmed request to be replayed and cancelled instead. The test client also reverted to the old pin. This demonstrates an incompatible history when no independent witness survives.

## Actor and vault recovery

One final run took 4.993 s, 4.307 child CPU seconds and 23580 KiB largest child RSS. The scheduler killed the passenger after persisting proposal, confirmation command and evidence, and the driver after persisting consent and acknowledgement. Each step used a new process. Both actors had lost all process memory before either resumed. This is a deterministic schedule, not a simultaneous OS power failure.

The two participants' matching audit digests were checked after losing a confirmation reply, missing peer acknowledgement, duplicate consent, expired offer, premature retain and partial bilateral retention. Both recorded the signed dispute and later conflicting agreement together with the authority's stale rejection. The driver restored the same verifiable history after device directory replacement, including fresh wrapping and database keys. Corrupt backup, missing device credential and unavailable recovery credential were rejected. A surviving backup is itself sensitive. The lab does not demonstrate secure revocation of an earlier copy.

During development a lint auto-fix removed a key import and a follow-up subprocess edit failed parsing. The campaigns were restarted after correction. No failed setup was counted as a crash recovery.

## Formal results

OpenJDK 21.0.13 and TLC from the v1.8.0 asset. The supplied R03 Markdown embeds a complete escaped module. reproduce.py removes markup escapes and configures INIT and NEXT for safety. It uses one worker and disables terminal deadlock checking. All four searches exhausted their queues and matched the report's distinct counts.

| Drivers / requests | Max epoch / time | Concurrent | Distinct states | Maximum depth |
|---|---|---|---:|---:|
| 1 / 2 | 2 / 4 | Yes | 40,777 | 17 |
| 2 / 1 | 2 / 4 | Yes | 349,056 | 23 |
| 2 / 2 | 1 / 3 | No | 70,250 | 16 |
| 2 / 2 | 1 / 2 | Yes | 26,787 | 15 |

TTL 2 throughout. No failure of the five supplied invariants numbered 1, 2, 3, 4 and 6. The published module has no INV5 or separate INV2b definition. Its passenger predicate is keyed by request, so it cannot establish exclusivity for one identity with two different requests. Fairness, terminal cleanliness and liveness claims were not reproduced.

model.py separately explored 1,902 reachable states and 4,900 edges for three fixed requests across two drivers and two passengers, clock 0–2 and two epochs. The model assumes atomic commits, durable command results abstracted as stuttering duplicates, a retained epoch, crash/recovery preserving the durable tuple and outstanding confirmations surviving rotation. Cancellation and expiry terminate pending reservations. A historical response is a read and cannot mutate state. 2,312 historical observations were classified as stale across the state space. A driver-only negative control admitted requests 1 and 3 for one passenger. The Rust regression tests the corresponding serialized Market state. Neither model verifies the filesystem protocol, implementation equivalence, clients' ability to detect every stale message or distributed consensus.

## Regression record

- Existing application passed 20 TypeScript and nine Rust simulator tests, root formatting, strict Clippy, typecheck and build. Vite warned about large chunks.
- One unchanged HC-01 run passed including driver restart, with eight lock matches. HC-02 passed four native and three Node tests plus one live two-conductor run with four lock matches. No repeat ten-run series.
- HC-03 passed Rust build, unit regression, fmt, strict Clippy, Python lint, crash, actor and model checks. Runtime evidence passed the HC-02 per-operation consistency checker. [Runtime details](RUNTIME.md) include unresolved diagnostics and the limits of the official telemetry.
