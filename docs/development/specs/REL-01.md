# REL-01 — Holochain runtime reliability

Status: **Proposed**. Depends on: MAIN-01. Can run alongside AUTH-01.

## Problem

Every conductor run logs SQLite lock errors and closed connections. No run has lost a receipt, but the causes are unknown.

| Run | SQLite lock matches | Closed connections |
|---|---:|---:|
| MAIN-01 development VM, normal | 12 and 17 | 39 and 40 |
| MAIN-01 development VM, delayed | 2 | 40 |
| MAIN-02 GitHub runners, normal, three runs | 9, 6 and 9 | 40, 39 and 42 |
| MAIN-02 GitHub runners, delayed, three runs | 2, 4 and 3 | 62, 55 and 63 |

The GitHub runs used neither the VM nor its preload workaround, so neither explains the errors. HC-03 also saw operations missing for over 20 seconds that arrived within about 70.

## Goal

Each class of error is traced to a cause or an upstream issue, and Huber behaves predictably when it happens.

## Out of scope

Patching the Holochain binary, making bookings depend on the DHT, and phone behaviour (MOBILE-01).

## Design

1. **Measure before changing.** Add an identifier to each zome call and retry. Record start, end, result and conductor, without payloads.
2. **Separate harmless from harmful.** For each logged lock, record whether Holochain retried it and whether a caller saw a failure. Match closed connections to the test's deliberate restarts first. Normal runs gave 39 to 42, but delayed runs gave 40 to 63, so restarts cannot be assumed to explain them all.
3. **Compare releases.** The pinned set is Holochain 0.7.2, HDK 0.7.2, HDI 0.8.2 and client 0.21.2. The registries listed 0.7.3, 0.7.3, 0.8.3 and 0.21.3 on 2026-12-23. Read their release notes, then run the same workload on both. Do not assume the newer one fixes anything.
4. **Two upgrade steps.** The conductor binary and JavaScript client can change with the DNA held constant. HDI is compiled into the integrity zome and will probably change the DNA hash. HDK affects only the coordinator, but HDK 0.7.3 requires HDI 0.8.3 exactly, so they move together. Upgrade them separately from the conductor.
5. **Report upstream** with a minimal reproduction and no private data. Start with the known one: Holochain 0.7.2 exits when the kernel has IPv6 disabled, because the error is `EAFNOSUPPORT` rather than `EADDRNOTAVAIL`. Check first whether 0.7.3 changed it. The maintainer approves anything posted publicly.

## Work packages

1. Correlated diagnostics and a log classifier with its own tests.
2. Repeatable workload: 20 runs for each configuration.
3. Fault runs: conductor kill, relay loss, late peers, network partition, slow disk.
4. Soak run of at least four hours.
5. Release comparison and upgrade decision (ADR).
6. Upstream reports.

## Acceptance tests

- At least 95% of lock and connection messages fall into a named class. The rest are listed.
- No lost, duplicated or conflicting receipt in any run. **One** failure blocks the milestone.
- Publication delay is reported as p50, p95 and maximum with sample counts, including partial storage arcs.
- After a partition heals, both parties hold identical evidence.
- Memory, open files and database size are plotted over the soak, and growth is explained.
- A failed zome call gives the user a retryable state, never a false confirmation.
- INT-02 and SEC-01 run on hosts with IPv6 enabled and disabled. An expected failure is documented as one.

## Risks

The cause may be inside Holochain. Shared CI machines distort timing, so use them for pass or fail and a dedicated machine for measurements. An upgrade may bring new faults.

## Rollback

Diagnostics are off by default. Checksums in `bootstrap-linux.sh` and the lockfiles return the previous versions. State created by a newer conductor must not be opened by an older one.
