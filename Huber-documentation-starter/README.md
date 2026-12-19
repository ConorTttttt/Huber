# Huber

An agent-centric ride-hailing project exploring a familiar rider/driver experience, local marketplace operation, user-controlled identity and verifiable agreements using Holochain.

**Status:** early frontend prototype and architecture research. Not a live transportation service, wallet, dispatch network or production hApp.

## What exists

The initial Google AI Studio web interface is retained in `src/`. Repository inspection (2026-12-19, default branch) showed:

- React/Vite with Tailwind and MapLibre GL JS; rider/driver views, booking simulation, fares, wallet-style views and optional scheduling/pooling/fare-sharing UX.
- `src/services/holochainAdapter.ts` defines a TypeScript adapter contract; `mockUnytAdapter.ts` implements demo behaviour; `unytPricing.ts` provides prototype pricing/route calculations.
- Demo peers, hashes, receipts, credentials, wallet balances and GBP-Credit examples are not evidence of actual cryptography, Holochain networking, Unyt settlement or validated market policy.
- `bun.lock` and package scripts for dev, build and TypeScript lint. No Rust workspace or DNA was visible at the root. Recheck current checkout before implementation.

## Run the existing web demo

Install Bun (use the version compatible with the checked-in lockfile), then from the repository root:

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local URL printed by Vite (the inspected script uses port 3000).

```sh
bun run lint
bun run build
```

Check `package.json` for current commands. At inspection it did not declare a test script; add a reproducible one in the first engineering milestone. No tests or build were executed as part of this documentation pack. Review `.env.example` for optional integrations; never commit populated secrets. External basemap availability may affect the demo.

## Planned architecture

- Existing UI retained as the fast prototyping and testing surface.
- Shared Rust protocol/domain logic and replaceable adapters.
- Expiring, off-DHT geospatial presence and location streaming.
- A regional coordination service with authoritative exclusive booking (initially a test implementation).
- Local private trip agreements, signed events and eventually portable reputation via minimal Holochain records.
- Native mobile shells after runtime and operational evidence; payments and safety integrations only after their own gates.

See the [system architecture](docs/architecture/SYSTEM_ARCHITECTURE.md).

## Start contributing

Read [AGENTS.md](AGENTS.md), the [roadmap](docs/development/ROADMAP.md) and [open questions](docs/architecture/OPEN_QUESTIONS.md). Architecture choices remain proposed until maintainer-approved and tested. The [ADR index](docs/architecture/decisions/README.md) explains status. The [research index](docs/research/README.md) points to summaries and source reports (maintainer adds the originals separately).

## Related work

- [HoloHomes](https://github.com/ConorTttttt/HoloHomes): reusable geospatial primitives and Holochain testing patterns.
- [holochain-moq](https://github.com/ConorTttttt/holochain-moq): experimental control-plane/data-plane split and real-time transport.
- [Reuse assessment](docs/architecture/REUSE_ASSESSMENT.md): scope, limitations and proof gates.

Huber branding, repository license, commercial operating model, pilot geography and payment rail are open decisions. Existing demo labels and policies are not approved launch choices.
