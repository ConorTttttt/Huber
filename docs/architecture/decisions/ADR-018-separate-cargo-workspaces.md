# ADR-018 — Keep three crates out of the root Cargo workspace

Status: Proposed. In effect, because it keeps today's layout.
Date: 2027-01-01
Decision owner: maintainer, on the AUTH-01 owner's advice

## Context

`huber-presence`, `huber-rt` and `huber-geo-providers` each have their own `[workspace]` and lock file. Nothing in a running mode depends on them. Comments in their workflows called this temporary. Each was added to the root in a scratch checkout of `303dc8a` to see what would change.

| Crate | Root lock | Effect of joining |
|---|---|---|
| `huber-presence` | Its own entry only | None found. All its tests pass |
| `huber-rt` | Its own entry only | **Its tests silently stop.** All five test files need the `synthetic` feature, so `cargo test --workspace` runs 0 of 36 and passes |
| `huber-geo-providers` | 9 more packages, 8 of them an HTTP client and its parts | `cargo test --workspace` turns trace logging off in every crate, including booking. `cargo build -p int01`, which every mode runs, does not. Tests would cover a different build from the one in use |

`huber-geo-providers` turns trace logging off at compile time because `ureq` writes an address search and its coordinates at that level. That protects any program that **includes** the adapter. It must not depend on which packages were built together.

## Decision

1. **All three stay separate**, each with its own lock and workflow.
2. **The provider adapter stays a service-side dependency for good.** The quote service that WP4b adds will include it. Booking, the witness and the Market never do.
3. CI fails if the root dependency graph gains `huber-geo-providers`, `ureq` or a compile-time log limit.
4. The separate workflows also run when `rust-toolchain.toml` changes, and when the root `Cargo.toml` does if they build a root crate. Before this, a compiler upgrade would not have tested them.

## Alternatives considered

- **Join all three.** Rejected: it loses 36 tests and mixes logging settings, for no user of the crates.
- **Join `huber-presence` now.** Safe, but nothing uses it. Do it in the GEO-03 change that first connects it.
- **Join `huber-rt` and run `--all-features`.** Rejected: that also turns on provisional signed formats in `huber-statements`.
- **Filter ureq's logging at run time.** Rejected: any program that installs a logger could undo it.

## Consequences and limits

Four lock files must be updated for one security fix. `serde_json` is already 1.0.158 in the adapter and 1.0.157 elsewhere, which is harmless because they never share a program.

## Validation

Format, Clippy and tests pass in all four workspaces: 114, 18, 40 and 36 tests. The CI check passes at the root and fails when run inside the adapter's workspace.

## Reconsider if

A running mode needs `huber-presence` or `huber-rt`, or the adapter stops needing a compile-time log limit.
