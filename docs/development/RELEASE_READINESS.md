# Release readiness — proposed Huber v0.1.0-alpha.1

Provisional. No tag, release or deployment has been made. Subject to maintainer approval.

**Assessment:** suitable for review as a **development alpha** on one trusted machine with synthetic data. **Not** ready for real passengers, drivers, locations or money.

## Release blockers

| Blocker | Owner |
|---|---|
| Maintainer review and approval of the consolidation pull request | Maintainer |
| All CI jobs passing on that pull request | Automated |
| **No license.** Others have no clear right to use or contribute | Maintainer |
| Decide the public name. The app shows CoRide, the repository says Huber | Maintainer |
| Set versions at release time. `package.json` is `react-example` 0.0.0 and crates are 0.1.0 | Maintainer approval, then a small commit |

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

[Results, commands and what was not run](MAIN01_INTEGRATION.md#results). [Review findings](INDEPENDENT_CODE_REVIEW.md). The Holochain runs needed an [IPv6 workaround](MAIN01_INTEGRATION.md#ipv6-disabled-hosts) specific to the test machine.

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

## Recommended merge

1. Review the draft pull request and wait for CI.
2. Use **Create a merge commit**. Do not squash or rebase: evidence documents cite the original commits.
3. GitHub should then mark #1 and #7 as merged, since their commits reach `main`.
4. Close #8, #9 and #10 with a link to the merged pull request. Their commits are included. Check that no new commits were added first.
5. Keep #2 to #5 and their branches as experiments. #6 duplicates BASE-01 but sits on the experiment line. Close it only if you want fewer open PRs, and keep its branch.
6. Run the manual Holochain workflow once from `main`.
7. Resolve the blockers above, then tag.

## Rollback

- **Before merging:** close the pull request. Nothing else changed.
- **After merging:** `git revert -m 1 <merge commit>` on a new branch. This restores the old tree and keeps history. To bring the work back later, revert that revert.
- **Running services:** stop them and keep their state directories. Do not open that state with older code. Unfinished rides stay held.
