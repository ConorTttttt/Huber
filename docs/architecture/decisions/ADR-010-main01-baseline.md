# ADR-010 — Consolidate the application line by merge, keep experiments pinned

Status: Accepted 2026-12-23, when the maintainer approved merging pull request #11
Date: 2026-12-23
Decision owner: repository maintainer

## Context

Ten open draft PRs form two lines from the same Phase 1 commit: an application line (#1, #7, #8, #9, #10) and an experiment line (#2–#6). `main` had only the original upload. INT-01 (#6) was built on the experiment line, then replayed onto Phase 1 as BASE-01 (#7).

## Decision

1. The application baseline is SEC-01 `d7ecc91`. It already contains Phase 1, BASE-01, GEO-01 and INT-02 as ancestors.
2. Merge that head into a branch from `main` with a merge commit. No squash, rebase or force-push. Every original commit stays reachable.
3. Do not merge #6. Its two code commits have the same patch IDs as commits in BASE-01.
4. Keep HC-01–04 out of the application tree. [experiments/](../../../experiments/README.md) links to immutable commits.
5. Fix only defects that block consolidation. Everything larger becomes a [roadmap](../../development/ROADMAP.md) milestone.

## Alternatives considered

- **Merge all ten PRs.** Adds about 9,200 lines of Python, etcd and lab harness that the application never runs, and applies INT-01 twice.
- **Squash into one commit.** A tidier log, but the evidence documents cite individual commits and the stacked PRs would conflict.
- **Reorganise into the suggested directory layout now.** `int02/` paths appear in scripts, container mounts and recorded evidence. Moving them adds risk without changing behaviour.

## Consequences and limits

Milestone directory names (`int01`, `int02`, `sec01`) remain, and the README maps them to modes. Experiments depend on their branches being kept. Consolidation does not resolve any custody, rollback or safety limitation.

## Validation

[MAIN01_INTEGRATION.md](../../development/MAIN01_INTEGRATION.md) records ancestry and test evidence.

## Reconsider if

A lab component is adopted (AUTH-01), or a second DNA makes the current layout confusing.
