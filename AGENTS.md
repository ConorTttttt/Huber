# Huber — repository instructions for coding agents

## Mission
Build an original, reliable ride-hailing marketplace with a familiar rider/driver workflow, using Holochain as an agent-centric trust and accountability foundation. Start with one local marketplace, synthetic data, and a working end-to-end prototype. Do not assume decentralisation means every subsystem must run on the DHT.

## Read before editing
1. [README](README.md) — actual repository status and setup.
2. [Active work register](docs/development/ACTIVE_WORK.md), checked against the open pull requests, then the [roadmap](docs/development/ROADMAP.md) — choose the first unfinished, unblocked and unclaimed work. The [handoff guide](docs/development/AGENT_HANDOFF.md) covers claiming, handing over and conflicts.
3. [System architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) and [open questions](docs/architecture/OPEN_QUESTIONS.md).
4. [Research integration](docs/research/RESEARCH_INTEGRATION.md), [research index](docs/research/README.md), and relevant [ADRs](docs/architecture/decisions/README.md). Read individual report sections when needed; do not load all long reports indiscriminately.
5. Inspect current source, tests, lockfiles, Git state and any nested AGENTS.md. Implementation records under docs/development state what exists; the roadmap and ADRs are proposals.

## Engineering boundaries
- Retain the existing React/Vite/Tailwind/MapLibre web prototype and original UI assets. Refactor behind its adapter interface; do not replace it wholesale. The product name is Huber. Real Android/iOS shells are later gated work.
- Separate UI, pure domain/protocol logic, persistence, booking coordination, discovery, Holochain and realtime adapters. Keep Holochain APIs out of pure domain logic.
- Keep exact location, passenger identifiers, contact/vehicle details, push tokens, credentials and private receipts out of public DHT entries, link tags, action metadata where applicable, telemetry, and Git. Never publish continuous presence/GPS history to the DHT. Public data must be deliberately minimised and reviewed for linkability.
- Booking is an explicit state machine. Offer/acceptance is not confirmation. Atomically reserve both the driver and request; guard the passenger's active ride separately or make one-active-request creation a coordinator invariant. Enforce idempotency, epochs/fences, expiry, cancellation, and durable recovery. No new confirmed bookings offline or without the authority. Never infer exclusivity from gossip, source-chain timestamps or a cache.
- Allow offline continuation only for an already-confirmed trip within its authorized transitions. Separate trip completion from financial settlement, and release locks through a defined authoritative transition. Never fabricate signatures, payment finality, receipts or verification.
- Keep replaceable ports for discovery, routing, notifications, realtime tracking, booking witness, wallet/payment and Holochain. MoQ is an experimental data-plane adapter; never a source of contractual or payment truth.
- Do not introduce unstable Holochain capabilities or pin dependencies solely because a report proposes a version. Verify against current upstream release/compatibility information, local toolchain and license. No real payment, personal data, live deployment or production credentials in prototype work.
- Reuse HoloHomes and holochain-moq only after inspecting source, license and tests at a recorded commit. Borrow pure logic and interfaces first, not whole product DNAs or unproven transport assumptions.

## Workflow
1. Describe a small scope, assumptions, dependencies, tests and affected docs. Prefer incremental, reviewable changes.
2. Run available baseline checks before changing behaviour. Use the existing package manager and lockfile. Avoid unrelated formatting or dependency upgrades. Add actual tests, not just mock assertions.
3. For each changed invariant: write unit/contract tests and negative cases; add integration tests against real independent conductors when implementing Holochain. Label simulation vs real integration vs physical-device test. Use deterministic clock, IDs and fault injection.
4. Run relevant lint/typecheck, build, tests, Rust fmt/clippy/test when available. Report commands and outcomes honestly; distinguish unavailable tests. Do not claim production-ready, fully decentralised or secure without evidence.
5. Update README status and research integration matrix when evidence changes; record decisions as ADRs, including rejected alternatives and gates. Proposed ADRs are not approval to implement every dependency.
6. Never commit credentials, environment files, generated build artifacts, private datasets or live location logs. Do not deploy, publish packages, merge to main, enable real payment, or change licensing without explicit maintainer approval.

## Definition of done
A reproducible slice, tested success and failure paths, no regression to original UX, privacy boundary respected, no false claims, documented limitations, migration/rollback implications noted, and a small reviewable diff. If implementation conflicts with a proposed research recommendation, pause to record the trade-off instead of silently hardcoding it.

## Current baseline

- `main` is the authoritative application baseline. Branch from it, not from the milestone branches.
- Read the [independent review](docs/development/INDEPENDENT_CODE_REVIEW.md) for open findings and the [README](README.md) for modes, commands and the repository map.
- Use Bun with the frozen lock and the compiler in `rust-toolchain.toml`. Run the README checks in both languages when shared fixtures change.
- Bookings are decided only by `crates/int01` over `huber-core`. Do not add booking rules to TypeScript, the bridge or a zome.
- Every mode fails closed. Never substitute the simulation for a named mode, and never describe simulated data as signed, verified or settled.
- `int02/protocol` is a frozen wire format. Changing signed bytes needs a new version and continued support for verifying old agreements.
- Do not journal a transient rejection under a command ID that a client retries.
- HC-01 to HC-04 are [pinned experiments](experiments/README.md). Do not copy them into the application or delete their branches.
- Tests with real conductors, containers or devices are separate evidence. Never report a mock or skipped run as one of them.
