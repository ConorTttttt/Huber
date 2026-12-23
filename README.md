# Huber

An agent-centric ride-hailing project exploring a familiar rider/driver experience, local marketplace operation, user-controlled identity and verifiable agreements using Holochain.

**Status:** experimental web application with opt-in local Rust and Holochain modes. Not a live transportation service, wallet, dispatch network or production hApp.

## Try isolated participant services

[Run SEC-01](docs/development/SEC01_IMPLEMENTATION.md) with five participant containers and one Rust Market under rootless Docker. Use fresh synthetic state. The host remains trusted. Review the [threat model](docs/architecture/THREAT_MODEL.md) before testing.

## Try signed ride agreements

[Run INT-02](docs/development/INT02_IMPLEMENTATION.md) on Linux with five local Holochain agents, GEO-01 discovery and one Rust Market. Use synthetic data only. The local operator controls all credentials.

## Try geospatial discovery

[Run GEO-01](docs/development/GEO01_IMPLEMENTATION.md) with three synthetic drivers and a passenger. Rust searches neighbouring H3 cells and ranks fresh candidates by straight-line distance. Only Market can confirm a ride. Use a separate disposable database when switching versions.

## Try a shared local ride

[BASE-01 integration and evidence](docs/development/BASE01_INTEGRATION.md)

[INT-01 setup, test evidence and limits](docs/development/INT01_IMPLEMENTATION.md) connect two browser sessions to one Rust Market. After `bun install --frozen-lockfile`, run `cargo run --locked -p int01` and `bunx vite --host 127.0.0.1 --port 3000 --strictPort` in separate terminals. Open [Driver](http://127.0.0.1:3000/?int01=1) and [Ride](http://127.0.0.1:3000/?int01=2). Use synthetic data only. Booking decisions persist locally. Completion stays unpaid. The default URL retains the original simulation.

## What exists

The initial Google AI Studio web interface is retained in `src/`. Phase 1 retains the CoRide interface and adds a separate Rust simulation.

- React/Vite with Tailwind and MapLibre GL JS; rider/driver views, booking simulation, fares, wallet-style views and optional scheduling/pooling/fare-sharing UX.
- `src/services/holochainAdapter.ts` defines a TypeScript adapter contract; `mockUnytAdapter.ts` implements demo behaviour; `unytPricing.ts` provides prototype pricing/route calculations.
- Demo peers, hashes, receipts, credentials, wallet balances and GBP-Credit examples are not evidence of actual cryptography, Holochain networking, Unyt settlement or validated market policy.
- `bun.lock` and package scripts for dev, build and TypeScript lint. The Rust workspace contains huber-core and the optional int01 service. No DNA is installed.

## Run the existing web demo

Use Bun 1.5.0 and Node 24.22.3 (tested), then from the repository root:

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local URL printed by Vite (the inspected script uses port 3000).

```sh
bun run lint
bun run test
bun run build
```

Use only synthetic data. The web provider defaults to simulation. No credentials are required. External basemaps and fonts need network access. The safety controls cannot summon help.

For the separate Rust simulation use stable Rust (tested 1.100.1). Run these commands from the repository root.

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo test --locked --test market offline_completion_recovery_and_payment
```

Read the [implementation audit and test results](docs/development/CURRENT_IMPLEMENTATION_AUDIT.md), [next engineering slice](docs/development/IMPLEMENTATION_PLAN.md) and [Unyt boundary](docs/architecture/UNYT_INTEGRATION.md). Browser and Rust share a fare test vector. The browser still uses legacy trip and wallet logic.

## Planned architecture

- Existing UI retained as the fast prototyping and testing surface.
- Shared Rust protocol/domain logic and replaceable adapters.
- Expiring, off-DHT geospatial presence and location streaming.
- A regional coordination service with authoritative exclusive booking (initially a test implementation).
- Local private trip agreements, signed events and eventually portable reputation via minimal Holochain records.
- Native mobile shells after runtime and operational evidence; payments and safety integrations only after their own gates.

See the [system architecture](docs/architecture/SYSTEM_ARCHITECTURE.md).

## Start contributing

Read [AGENTS.md](AGENTS.md), the [roadmap](docs/development/ROADMAP.md) and [open questions](docs/architecture/OPEN_QUESTIONS.md). Architecture choices remain proposed until maintainer-approved and tested. The [ADR index](docs/architecture/decisions/README.md) explains status. The [research index](docs/research/README.md) points to summaries and source reports.

## Related work

- [HoloHomes](https://github.com/ConorTttttt/HoloHomes): reusable geospatial primitives and Holochain testing patterns.
- [holochain-moq](https://github.com/ConorTttttt/holochain-moq): experimental control-plane/data-plane split and real-time transport.
- [Reuse assessment](docs/architecture/REUSE_ASSESSMENT.md): scope, limitations and proof gates.

Huber branding, repository license, commercial operating model, pilot geography and payment rail are open decisions. Existing demo labels and policies are not approved launch choices.
