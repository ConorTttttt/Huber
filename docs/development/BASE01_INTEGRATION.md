# BASE-01 application baseline

Proposed for review against main at 43709d5. All six original PRs remain separate and open. Phase 1 already descends directly from that main. Retain its six commits through 0083bb7 and replay only 5b10afa, cd5efcd and dacebfb from INT-01. The research matrix conflict was documentation only. Its evidence links now target immutable lab files.

| PR and head | Changed files and dependency | Evidence and disposition |
|---|---|---|
| [#1](https://github.com/ConorTttttt/Huber/pull/1) 0083bb7 | 52 files over main, documentation move, web simulation, core and fixture | Keep original ancestry and both test suites |
| [#2](https://github.com/ConorTttttt/Huber/pull/2) c7aa363 | 23 HC-01 lab files over #1 | [Private conductor evidence](https://github.com/ConorTttttt/Huber/tree/c7aa3632bcbad6b170f69f5ef78aba18703ccf8d/experiments/hc01) with observable metadata and lock warnings |
| [#3](https://github.com/ConorTttttt/Huber/pull/3) ad1797c | 47 files over #2, HC-02 and documentation | Market receipt and encrypted retention on a trusted host |
| [#4](https://github.com/ConorTttttt/Huber/pull/4) 9a5b863 | 30 files over #3, HC-03 and documentation | Crash recovery depends on a surviving guard |
| [#5](https://github.com/ConorTttttt/Huber/pull/5) da83db1 | 12 files over #4, HC-04 and documentation | CAS and quorum failover leave full rollback unresolved |
| [#6](https://github.com/ConorTttttt/Huber/pull/6) dacebfb | 21 files over #5, React views, port, SQLite authority, manifests, tests and docs | Keep application and [journey instructions](INT01_IMPLEMENTATION.md) |

The [research matrix](../research/RESEARCH_INTEGRATION.md) preserves HC-02–04 results and decision links. No experiment, keys, conductor, separate Python process or etcd cluster is required. INT-01's isolated HC regression commands apply to the original lab branches only.

## Verification and integration

The [INT-01 checks](INT01_IMPLEMENTATION.md#reproduce-checks) on replay 52fffe1 matched the previous results. Frozen Bun install, 20 web tests, nine Rust core tests, six adapter tests, strict workspace Clippy, fmt, typecheck, production build and the two-context Chromium recovery journey passed. The Vite configuration and bundle warnings remain. External HTTPS was blocked in Chromium. No behavioural differences observed. Git comparison against dacebfb outside experiments showed only README and matrix link differences before adding this note.

Review this proposal as one application change. After maintainer approval, integrate the baseline once and retarget the geospatial diff onto that history. Avoid reapplying #1 or #6, and review any future lab extraction independently. No schema change relative to INT-01. To leave the local mode, stop the service and use the default simulation.
