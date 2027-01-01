# Work ownership

2026-12-31. Replaces the table proposed in #13. [AGENTS.md](../../AGENTS.md) holds the engineering rules and wins if the two differ.

**A draft pull request is a claim on files, not finished work.** Never write that a draft is merged, implemented or on `main`. Say "in review in #N".

## Who owns what

| Owner | Files | Must not |
|---|---|---|
| **AUTH-01** | `crates/huber-core`, `crates/int01`, `crates/huber-authority`, root `Cargo.toml` and `Cargo.lock`, `int02/bridge.mjs`, `int02/sec01/market.mjs`, `int02/sec01/fleet.sh`. Also `int02/authority.mjs`, `int02/command.mjs`, `int02/witness.mjs`, `int02/sec01/witness.mjs`, `int02/sec01/link.mjs` and the coordinator's `author` function | Change v2 signed bytes |
| **GEO-02 benchmark** | `infra/geo-experimental`, `tools/geo-benchmark`, `fixtures/geo-02`, `GEO02_R05_REVIEW.md`, ADR-005 evidence | Add a provider to the application |
| **GEO-02 adapter** | `crates/huber-geo-providers`, behind the `huber-geo` traits | Edit the Market or select the provider |
| **SEC-02** | Signed statement library `crates/huber-statements`, enrolment, SEC-02 documents, ADR-014, ADR-015 | Edit `crates/int01` without AUTH-01's agreement |
| **GEO-03** | `crates/huber-presence`, synthetic tests, `specs/GEO-03.md` | Change `PresenceStore`, or use real positions |
| **RT-01** | `crates/huber-rt`, the holochain-moq audit, `specs/RT-01.md` | Touch booking state, or publish anything to the DHT |
| **REL-01** | `int02/runtime.mjs`, `int02/workload`, diagnostics, `int02/bootstrap-linux.sh`, `int02/package.json`, `.github/workflows/holochain.yml`. The coordinator, integrity zome and `int02/Cargo.lock` for a version upgrade only | Change versions while an AUTH-01 change to `int02/` is open |
| **MOBILE-01** | `mobile/`, its workflow, ADR-016 | Link the Market into an app |
| **Web demo** | `src/`, `package.json`, `bun.lock` | Decide bookings or prices |
| **Nobody** | `int02/protocol`, original reports in `docs/research/reports` | A new signed format needs a new version and approval |

One owner may hold several rows. Two sessions must never hold the same row.

## Shared files

| File | How to change it |
|---|---|
| Root `Cargo.toml`, `Cargo.lock` | AUTH-01 owns them. Three crates [stay outside on purpose](../architecture/decisions/ADR-018-separate-cargo-workspaces.md) |
| Store schemas in `crates/int01` | AUTH-01 owns them. One open change at a time. [Format numbers](NEXT_PACKAGES.md#store-formats) |
| `int02/participant.mjs`, `int02/sec01/agent.mjs`, `tests/int02.mjs`, `tests/sec01.mjs` | AUTH-01 and REL-01. Small edits in their own commit |
| `.github/workflows/ci.yml` | Add a separate job or step. Do not reorder others |
| `decisions/README.md` (ADR index) | **Never in a feature branch.** Reserve the number in the pull request description. The integration owner adds the row |
| `ROADMAP.md`, `specs/README.md`, `THREAT_MODEL.md`, `OPEN_QUESTIONS.md`, research index | Only the lines about your work |
| `ACTIVE_WORK.md` | Documentation pull requests only |

**To change a file you do not own:**

1. Describe the exact change and the reason in your draft pull request, and name the owner.
2. Wait for the owner's agreement in writing, or for the maintainer's. Silence is not agreement.
3. Put the change in its own commit so it can be reverted alone.
4. The owner's tests must pass, not only yours.
5. Changes to signed bytes, stored formats, the DNA, the licence or a default city always need the maintainer.

The second pull request to merge resolves a conflict, by merging `main`. Do not rebase or force-push a branch someone else may use.

## ADR numbers

001 to 018 are taken and [#45](https://github.com/ConorTttttt/Huber/pull/45) reserves 019. The next free number is **020**. Claim it by naming it in a draft pull request.
