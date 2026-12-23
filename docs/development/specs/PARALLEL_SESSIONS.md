# Running AUTH-01 and REL-01 side by side

Prepared 2026-12-23. **Neither milestone has started.** Read the [shared rules](README.md#rules-for-every-milestone) and your own specification: [AUTH-01](AUTH-01.md) or [REL-01](REL-01.md).

## Start

- Branch from the latest `main`, in a separate checkout or cloud session for each milestone.
- Use one branch and one draft pull request per work package. Stop for review after each.
- Run the [README checks](../../../README.md#checks) first and record any failure that exists before your change.

## Who changes what

The two milestones meet in the participant services, so ownership is by file.

| Files | Owner |
|---|---|
| `crates/huber-core`, `crates/int01`, root `Cargo.toml` and `Cargo.lock` | AUTH-01 |
| `int02/bridge.mjs`, `int02/sec01/market.mjs`, `int02/sec01/fleet.sh` | AUTH-01 |
| `int02/runtime.mjs`, `int02/bootstrap-linux.sh`, `int02/package.json` and its lock | REL-01 |
| `int02/coordinator`, `int02/integrity`, `int02/Cargo.lock` | REL-01, for the version upgrade only |
| `.github/workflows/holochain.yml`, new diagnostics and workload scripts | REL-01 |
| `int02/participant.mjs`, `int02/sec01/agent.mjs`, `tests/int02.mjs`, `tests/sec01.mjs` | **Shared.** See below |
| `int02/protocol` | **Neither.** The v2 format is frozen |
| `src/`, `int02/vault.py`, `int02/sec01/recovery.py` | Neither, unless the maintainer agrees |

AUTH-01's new signed head belongs in its own crate, not in `int02/protocol`.

**Shared files:** keep each edit small and in its own commit. Say in the pull request that a shared file changed. AUTH-01 needs them only from work package 5. REL-01 should add its call identifiers inside `Agent.call` in `runtime.mjs`, which every zome call already uses, and so avoid them where possible.

**If you need a file you do not own,** describe the change in your pull request and ask. Do not make it quietly.

## Merge order

1. AUTH-01 packages 1 and 2, and REL-01 packages 1 and 2, can merge in any order.
2. Merge REL-01's diagnostics before AUTH-01 package 5, so new failures are visible.
3. Do not upgrade Holochain (REL-01 package 5) while an AUTH-01 pull request touching `int02/` is open.
4. After either side merges, the other merges `main` into its branch. Do not rebase or force-push.
5. After AUTH-01 package 4 merges, REL-01 repeats its baseline. Earlier timings no longer compare.

## Records

| | AUTH-01 | REL-01 |
|---|---|---|
| Implementation record | `docs/development/AUTH01_IMPLEMENTATION.md` | `docs/development/REL01_IMPLEMENTATION.md` |
| Reserved ADR | ADR-011 | ADR-012 |

Put detail in your own record. Limit changes to the roadmap, changelog, threat model and research matrix to your own lines.

## Test environment

- **One browser or conductor suite per machine at a time.** They share fixed ports 3000, 4317, 4318 and 4321 to 4325, and SEC-01 uses fixed container names. Separate cloud sessions do not collide.
- **Check IPv6 first:** `grep lo /proc/net/if_inet6`. With no output, Holochain 0.7.2 exits at startup. Some cloud sessions are like this. Run conductor suites with the manual **Holochain integration** workflow instead: choose your branch and a suite.
- Never use the [preload workaround](../MAIN01_INTEGRATION.md#ipv6-disabled-hosts) for REL-01 measurements.
- AUTH-01 packages 1 to 3 can be developed without a conductor. Run the full INT-02 and SEC-01 workflow before each merge.
- Leave 30 seconds between a SEC-01 run and its `--repeat`, or drivers are still online.
- Keep state, keys and logs outside the repository.

## Decisions for the maintainer

The specifications recommend an answer to each. The starting prompts below accept those answers, so edit a prompt to choose differently.

| Milestone | Decision | Recommended |
|---|---|---|
| AUTH-01 | Witness storage | Single-node SQLite |
| AUTH-01 | Witness location | Separate container and volume |
| AUTH-01 | Witness unavailable | Refuse new bookings, keep holds |
| AUTH-01 | Existing databases | Start fresh |
| AUTH-01 | How long to keep outcomes of finished rides | **No recommendation yet.** Needed before package 6 |
| REL-01 | Machine for timings and the four-hour run | **None available yet.** Needed before packages 2 and 4 can finish. GitHub runners are enough for pass or fail |
| REL-01 | Posting issues to Holochain's repository | Ask each time |

## Starting prompts

Paste one into each new session.

### AUTH-01

```text
Start AUTH-01 for Huber: https://github.com/ConorTttttt/Huber

Read AGENTS.md, docs/development/specs/PARALLEL_SESSIONS.md and
docs/development/specs/AUTH-01.md. Branch from the latest main.

I accept the recommended decisions in the specification.
Implement work package 1 only: one shared rule in huber-core for
which phases hold a driver, including Disputed, with negative tests.
Do not change storage or signed formats.

REL-01 is running in parallel. Follow the file ownership table.
Open a draft pull request, then stop and report. Do not merge.
Synthetic data only. No release or license.
```

### REL-01

```text
Start REL-01 for Huber: https://github.com/ConorTttttt/Huber

Read AGENTS.md, docs/development/specs/PARALLEL_SESSIONS.md and
docs/development/specs/REL-01.md. Branch from the latest main.

Implement work package 1 only: correlated diagnostics, off by
default, and a log classifier with its own tests. Record no payloads.
Do not upgrade Holochain, patch its binary or use a preload library.

AUTH-01 is running in parallel. Follow the file ownership table.
Open a draft pull request, then stop and report. Do not merge or
post to other repositories. Synthetic data only. No release or license.
```
