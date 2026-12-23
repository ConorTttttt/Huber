# Release readiness — proposed Huber v0.1.0-alpha.1

Provisional. No tag, release or deployment has been made. Subject to maintainer approval.

**Assessment:** suitable for review as a **development alpha** on one trusted machine with synthetic data. **Not** ready for real passengers, drivers, locations or money.

## Release blockers

| Blocker | Owner |
|---|---|
| **No license.** Others have no clear right to use or contribute | Maintainer |
| Approve publishing, then tag a `main` commit with passing CI | Maintainer |

Resolved: MAIN-01 and MAIN-02 are merged with passing CI. The maintainer approved the name Huber and development version 0.1.0-alpha.1 on 2026-12-23. That is not approval to publish.

Accepted for a synthetic, single-machine alpha, but blocking any wider use: findings H2 to H4 in the [review](INDEPENDENT_CODE_REVIEW.md#high).

## Proposed release notes

> **Huber v0.1.0-alpha.1** is the first consolidated development build. It runs a complete synthetic ride from request to completed-but-unpaid.
>
> - Try the original interface as a simulation with only Bun and Node.
> - Run a Rust booking authority that keeps each driver and passenger to one active ride and recovers after restarts and lost replies.
> - Find nearby synthetic drivers with H3.
> - Sign ride agreements with two genuine Holochain agents and keep encrypted private copies.
> - Run each participant in its own container with revocable sessions, backups and vault rotation.
>
> Use synthetic data only. No real payments, live location, navigation or mobile apps.

## Supported development modes

Simulation, INT-01, GEO-01, INT-02 and SEC-01. See the [README](../../README.md#choose-a-mode). INT-02 and SEC-01 support Linux x86-64 only.

## Versions

Huber's web package and root Rust crates are `0.1.0-alpha.1`. The crates in `int02/` stay at their existing versions: they are part of the pinned hApp build, and a version change could alter the DNA hash for no benefit.

| Component | Version | Pinned by |
|---|---|---|
| Holochain, `hc` | 0.7.2 | checksums in `int02/bootstrap-linux.sh` |
| HDK, HDI | 0.7.2, 0.8.2 | `int02/Cargo.lock` |
| Holochain JavaScript client | 0.21.2 | `int02/package-lock.json` |
| Bootstrap and relay | 0.5.4 | checksum |
| Rust | 1.100.1 | `rust-toolchain.toml` |
| Bun, Vite, Playwright | 1.5.0, 8.4.2, 1.66.1 | `bun.lock`, CI |
| h3o, ed25519-dalek, rusqlite | 0.11.2, 2.2.0, 0.37.0 | `Cargo.lock` |
| sqlcipher3-binary, SQLCipher | 0.6.0, 4.12.0 | `int02/requirements.txt` |

## Verification

[Post-merge results](MAIN02_VERIFICATION.md), without the earlier IPv6 workaround. [Pre-merge results and what was not run](MAIN01_INTEGRATION.md#results). [Review findings](INDEPENDENT_CODE_REVIEW.md).

## Known limitations

Consolidation resolved none of these.

- All SEC-01 participant services share one host administrator.
- A lost Holochain signing identity cannot be fully recovered.
- Booking-authority history can be rolled back completely without detection.
- HC-04 fencing is not integrated.
- Permanent loss of a participant can keep booking holds forever.
- Holochain SQLite contention is unresolved.
- Transport connection errors need investigation.
- Live GPS and road navigation are incomplete.
- Native mobile compatibility is unverified.
- Real financial settlement is unsupported.
- Production safety, regulatory and operational readiness are not established.

## Migration

- Coming from `main`: documentation moved from `Huber-documentation-starter/` to the repository root. `.env.example` no longer lists unused AI Studio keys.
- Coming from a milestone branch: the database schema and signed format are unchanged since SEC-01. State is still disposable. Use fresh state and never open it in another mode.
- A SEC-01 ride already stuck by finding H1 is not repaired, because its rejection is already stored.

## Publishing, once approved

1. Add the license chosen by the maintainer.
2. Check that CI passes on the `main` commit to be tagged, and run the manual Holochain workflow on it.
3. Move the changelog entry from proposed to released, with the date.
4. Tag `v0.1.0-alpha.1` and create a GitHub **pre-release** with the notes above.

## Rollback

- **Undo the consolidation:** `git revert -m 1 1a5cf63` on a new branch. This restores the old tree and keeps history. To bring the work back later, revert that revert.
- **Running services:** stop them and keep their state directories. Do not open that state with older code. Unfinished rides stay held.
