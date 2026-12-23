# MAIN-01 — application consolidation

Branch `claude/main01-consolidation`, from `main` at `43709d5`. Decision: [ADR-010](../architecture/decisions/ADR-010-main01-baseline.md). Findings: [independent review](INDEPENDENT_CODE_REVIEW.md). Release view: [readiness](RELEASE_READINESS.md).

## Ancestry, verified with Git

Every revision below matched its open PR head on 2026-12-23. No earlier MAIN-01 work existed.

```text
main 43709d5 ─ Phase 1 0083bb7 ┬─ BASE-01 1975a29 ─ GEO-01 d2831cb ─ INT-02 fdc8a0a ─ SEC-01 d7ecc91 ─ MAIN-01
                               └─ HC-01 c7aa363 ─ HC-02 ad1797c ─ HC-03 9a5b863 ─ HC-04 da83db1 ─ INT-01 dacebfb
```

- `git merge-base --is-ancestor` confirms each arrow. `main` is an ancestor of SEC-01, so no change on `main` could be lost.
- No HC commit is an ancestor of SEC-01.
- `git cherry` shows INT-01's two code commits (`5b10afa`, `cd5efcd`) are patch-identical to commits in BASE-01. Outside `experiments/`, INT-01 and BASE-01 differ only in documentation.
- SEC-01 was merged with `--no-ff`. The merge tree was identical to `d7ecc91`.

## Changes after the merge

| Change | Files |
|---|---|
| Rejected retention acknowledgements stay retryable | `crates/int01/src/main.rs`, `tests.rs` |
| Seeded exclusivity schedules | `crates/int01/src/tests.rs` |
| Unknown `int01`/`geo01` actors stop instead of showing the simulation | `src/App.tsx`, `src/services/useBooking.ts`, `tests/int01.mjs` |
| Simulated receipt and split labels | `VerifiedReceiptView.tsx`, `SplitFareDrawer.tsx` |
| Independent canonical-bytes vector | `int02/protocol/src/lib.rs` |
| CI, compiler pin, environment template | `.github/workflows/`, `rust-toolchain.toml`, `.env.example` |
| Documentation | listed in the [changelog](../../CHANGELOG.md) |

No dependency, lockfile, database schema or wire format changed. The packaged DNA hash is the same before and after: `uhC0k5iA3LNc3ZBHUQSvuKfDx54yu7KJeuQaY8nOR93e4qyfzISYA`.

## Test environment

Ubuntu 24.04 cloud VM, Linux 6.18.44, 4 vCPU, 15 GiB. Rust 1.100.1, Bun 1.5.0, Node 22.24.0, Vite 8.4.2, Playwright 1.66.1 with its bundled Chromium, Python 3.13.18, SQLCipher 4.12.0, Docker 29.10.1 rootless, OpenSSL 3.0.13. Holochain, `hc` 0.7.2 and relay 0.5.4 came from `bootstrap-linux.sh` with matching checksums. HDK 0.7.2, HDI 0.8.2, JavaScript client 0.21.2.

The original evidence used Node 24.22.3 and Python 3.12.14.

## Results

"Before" is the unmodified merge. "After" includes the changes above.

| Check | Command | Before | After |
|---|---|---|---|
| Web tests | `bun run test` | 20 pass | 20 pass |
| Type check, build | `bun run lint`, `bun run build` | pass | pass |
| Root format, Clippy | see [README](../../README.md#checks) | pass | pass |
| Root Rust | `cargo test --locked --workspace` | 28 pass (9 core, 13 authority, 5 spatial, 1 protocol) | 30 pass (15 authority) |
| Zome format, Clippy, protocol | run in `int02/` | pass | pass |
| WASM and hApp package | `./build.sh` | pass | pass |
| SQLCipher vault, recovery | `vault_test.py`, `recovery_test.py` | 1 + 1 pass | 1 + 1 pass |
| Session, retention contracts | `node --test sec01/*.test.mjs` | 3 pass | 3 pass |
| INT-01 browser | `node tests/int01.mjs` | pass | pass |
| GEO-01 browser, three drivers | `node tests/int01.mjs --geo` | pass | pass |
| INT-02, five real conductors | `node ../tests/int02.mjs` | pass | pass |
| INT-02 delayed discovery | `node ../tests/int02.mjs --delayed` | not run | pass |
| SEC-01, six rootless containers | `node ../tests/sec01.mjs` | not run | pass |
| SEC-01 second ride after reopening | `node ../tests/sec01.mjs --repeat` | not run | pass |

The INT-02 and SEC-01 runs each took a ride from request to **Completed · Unpaid** with genuine conductors, separate agent keys and two real signatures.

### What the live runs covered

- **INT-02:** rejected foreign sessions and actors, competing passengers for one driver, lost replies, wrong signer and altered terms, partial retention, a killed Market, and restart of both signing conductors. In the delayed run every conductor knew only itself until peers were exchanged late.
- **SEC-01:** one writable mount per container, single-use pairing, logout, revocation, suspension mid-ride and resume, refused unapproved device certificate, re-enrolment, and historical verification.
- **Vault recovery on live evidence:** the stopped passenger's real vault was backed up, restored elsewhere and rotated. Three keys, one identical row. The rotated vault then served the second ride.
- **Independent verification:** a separate script using only SQLCipher and OpenSSL checked passenger, driver and authority signatures on both copies from two INT-02 runs and both SEC-01 rides. All verified. Copies matched. A signature moved to the other role failed.
- **Privacy sampling:** no test marker, place ID, terms or seal appeared in sampled DHT operations, source chains, logs or raw vault files. Only signers held a private record. Sampling cannot prove absence.

Session expiry was tested with an injected clock, not a five-minute wait.

### Diagnostics

| INT-02 run | SQLite lock matches | Closed connections | Stale signals |
|---|---:|---:|---:|
| Normal, before | 12 | 39 | 0 |
| Normal, after | 17 | 40 | 0 |
| Delayed, after | 2 | 40 | 0 |

These errors remain unexplained. The delayed and final normal runs shared the machine with SEC-01, so do not compare them.

### IPv6-disabled hosts

This VM boots with `ipv6.disable=1`. Holochain 0.7.2 falls back to IPv4 only when binding IPv6 returns `EADDRNOTAVAIL`. This kernel returns `EAFNOSUPPORT`, so the conductor exits at startup. Setting `danger_bind_addr` does not help.

For **every** INT-02 and SEC-01 run above, a local preload library changed that single error code so Holochain's own fallback ran. The conductor binary was otherwise the unmodified, checksum-verified release. The library is not in the repository. Hosts with IPv6 loopback do not need it.

```c
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <sys/socket.h>
int socket(int d, int t, int p) {
  static int (*real)(int, int, int);
  if (!real) real = dlsym(RTLD_NEXT, "socket");
  int r = real(d, t, p);
  if (r < 0 && d == AF_INET6 && errno == EAFNOSUPPORT) errno = EADDRNOTAVAIL;
  return r;
}
```

### Experiments re-run

From a worktree at `da83db1`:

| Lab | Run | Observed |
|---|---|---|
| HC-02 | authority tests | 4 pass |
| HC-03 | `cargo test`, `crash.py`, `recovery.py`, `model.py` | pass. 80 reserve messages, 5 actor kills, 1,902 states and 4,900 edges |
| HC-04 | `campaign.py`, `coordination.py`, `review.py`, `network.py` | pass. 20,988 states and 113,139 edges per scenario |

Both negative controls reproduced: restoring the entire store still accepts incompatible history.

## Not run

State at MAIN-01. [MAIN-02](MAIN02_VERIFICATION.md) later ran the manual Holochain workflow.

- HC-01 and HC-02 conductor campaigns, HC-03 runtime metrics and TLC, and HC-04 `cluster.py` (needs etcd).
- Map tiles and any other external HTTPS. The browser tests block it on purpose.
- The [manual Holochain workflow](../../.github/workflows/holochain.yml). GitHub offers it only after it reaches the default branch.
- Physical devices, independent hosts, load, long duration, Firefox and Safari.

CI status belongs to the pull request, not this file.
