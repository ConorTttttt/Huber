# Huber

An agent-centric ride-hailing project. It explores a familiar rider and driver experience, locally operated marketplaces, user-controlled identity and verifiable agreements using Holochain.

**Status:** development alpha for synthetic data on one trusted machine. It is not a transport service, wallet, dispatch network or production hApp. No payment is taken in any mode. See [release readiness](docs/development/RELEASE_READINESS.md).

## Choose a mode

Each mode is chosen by the URL. A mode never falls back to another: an unknown actor or an unavailable service stops with a message.

| Mode | URL | What decides bookings | What is real | You need |
|---|---|---|---|---|
| Simulation (default) | `/` | Browser mock | User interface only | Bun, Node |
| Rust booking (INT-01) | `/?int01=<1-3>` | Rust Market, SQLite | Booking rules, exclusivity, recovery | + Rust |
| Driver discovery (GEO-01) | `/?geo01=<1-5>` | Same Market | + H3 search and ranking of synthetic drivers | + Rust |
| Signed agreements (INT-02) | `/?int02=<1-5>` | [Witness](docs/development/AUTH01_WITNESS.md), a separate process that checks signatures | + five Holochain conductors, two real signatures | + Linux x86-64, Python |
| Isolated participants (SEC-01) | `/?sec01=<1-5>` | Same witness, in its own container | + one container, vault and TLS identity per participant | + rootless Docker |

Actors 1, 4 and 5 drive. Actors 2 and 3 ride. INT-01 has actors 1 to 3 only.

## Quick start

Install [Bun](https://bun.sh) 1.5.0 and Node 22.24 or 24.22, then:

```sh
bun install --frozen-lockfile
bun run dev
```

Open http://127.0.0.1:3000. Nothing else is needed for frontend work. `bun run dev` listens on every network interface. On a shared network use `bunx vite --host 127.0.0.1 --port 3000 --strictPort` instead.

### Rust booking and driver discovery

[Booking holds and release rules](docs/development/AUTH01_IMPLEMENTATION.md) apply within one Market history. Restoring an older database can still break exclusivity. WP2 requires a [fresh format 2 Market database](docs/development/AUTH01_STORAGE.md). Preserve legacy databases separately.

`rustup` installs the compiler pinned in `rust-toolchain.toml`. Run these in two terminals:

```sh
INT01_DB="$PWD/target/local.sqlite" cargo run --locked -p int01
bunx vite --host 127.0.0.1 --port 3000 --strictPort
```

- One driver, two riders: open [driver 1](http://127.0.0.1:3000/?int01=1) and [rider 2](http://127.0.0.1:3000/?int01=2). [INT-01 guide](docs/development/INT01_IMPLEMENTATION.md)
- Three drivers with search: open [rider 2](http://127.0.0.1:3000/?geo01=2) and drivers [1](http://127.0.0.1:3000/?geo01=1), [4](http://127.0.0.1:3000/?geo01=4), [5](http://127.0.0.1:3000/?geo01=5). [GEO-01 guide](docs/development/GEO01_IMPLEMENTATION.md)

### Holochain modes

Follow the runbooks. Both build a pinned hApp and keep private keys in a directory you choose outside this repository.

- [INT-02 guide](docs/development/INT02_IMPLEMENTATION.md): one operator, five conductors
- [SEC-01 guide](docs/development/SEC01_IMPLEMENTATION.md): separate participant containers, revocation, backup and restore

Both can also run on GitHub from the manual **Holochain integration** workflow. Holochain 0.7.2 needs IPv6 loopback. [Details and workaround](docs/development/MAIN01_INTEGRATION.md#ipv6-disabled-hosts).

## Checks

The first block matches the CI `web` and `rust` jobs.

```sh
bun run lint && bun run test && bun run build
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
```

Browser journeys need Vite on port 3000 and a built Market. Set `CHROMIUM` or run `bunx playwright install chromium`.

```sh
cargo build --locked -p int01
node tests/int01.mjs
node tests/int01.mjs --geo
```

Repeated conductor journeys and their report are in the [workload guide](docs/development/REL01_WORKLOAD.md). Agreement, vault and conductor tests are listed in the [SEC-01 regression commands](docs/development/SEC01_IMPLEMENTATION.md#regression-commands). Recovery experiments are in [experiments/](experiments/README.md).

## Stop and clean up

1. Stop the browser tabs and Vite, then the Market or launcher with Ctrl-C.
2. For SEC-01: `docker stop sec01-1 sec01-2 sec01-3 sec01-4 sec01-5 sec01-market sec01-witness`.
3. Delete only the state you created: the `INT01_DB` file, or your `INT02_HOME` or `SEC01_HOME` directory. Those directories hold private keys. Deleting them permanently destroys those identities and vaults.
4. Clear site data for `127.0.0.1:3000`.

Use fresh state when switching modes or versions. Never open one mode's database with another.

## Repository map

| Path | Contents | Needed for |
|---|---|---|
| `src/` | React app, simulation adapter, booking client | every mode |
| `crates/huber-core/` | Fare and ride state machine, no I/O | Rust modes |
| `crates/huber-authority/` | Signed authority heads, receipts and verification, no I/O | INT-02, SEC-01 |
| `crates/huber-statements/` | Signed participant statements and strict verification, no I/O | INT-02, SEC-01 |
| `crates/int01/` | Local Market, and the [witness](docs/development/AUTH01_WITNESS.md) that checks every signed command | Rust modes |
| `int02/` | DNA, protocol, conductor runtime, vault | INT-02, SEC-01 |
| `int02/sec01/` | Participant and Market services, policy, recovery | SEC-01 |
| `tests/` | Browser journeys | verification |
| `experiments/` | Pointers to pinned labs HC-01 to HC-04 | research only |
| `docs/` | Architecture, runbooks, research | |

Folder names follow the milestones that introduced them.

## Read next

[System architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) · [Threat model](docs/architecture/THREAT_MODEL.md) · [Roadmap](docs/development/ROADMAP.md) · [Open questions](docs/architecture/OPEN_QUESTIONS.md) · [Research status](docs/research/RESEARCH_INTEGRATION.md) · [Independent review](docs/development/INDEPENDENT_CODE_REVIEW.md) · [Changelog](CHANGELOG.md) · [Contributor rules](AGENTS.md)

Related projects are covered in the [reuse assessment](docs/architecture/REUSE_ASSESSMENT.md). The repository has **no license yet**. Naming, operating model, pilot location and payment rail are also undecided.
