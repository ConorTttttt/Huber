# Current implementation audit

Inspected main at `43709d5a9591b5ad0f894a15e8aa421ed4f6c7b6` on 2026-12-19. The documentation pack, including four Markdown reports and seven proposed ADRs, was nested under Huber-documentation-starter. Installed its contents at root per INSTALL-DOCS. R05 was absent. No license change.

## Evidence and setup

Linux x86_64, Node 24.22.3, Bun 1.5.0. Before application edits, `bun install --frozen-lockfile` succeeded with two blocked lifecycle scripts. `bun run lint` (TypeScript noEmit) and `bun run build` passed. No test script existed. `node --import tsx --test src/services/unytPricing.test.ts` passed 13/13. Vite 8.4.2 warned about future native config loading of __dirname and a large JS chunk (1,611.34 kB minified). Both warnings remain. No dependency upgrades or secret values needed.

The web root is src/main.tsx. React state and effects in App.tsx hydrate via Promise.all, subscribe to adapter events and recalculate quotes. No server or conductor is started by package.json. Vite copies four image assets into dist/src/assets, excludes MapLibre from prebundling and supports DISABLE_HMR. The AI Studio environment example and metadata do not establish a deployed backend. Keep browser inputs synthetic, including names and messages.

## Capability matrix

| Surface and entry points | Baseline behavior | Evidence boundary after this increment |
|---|---|---|
| App, DesktopSimPanel, FloatingSimPill, AllianceSwitcherModal, PeerAvatar | Working tabs, themes, region selection, latency and manual demo controls | Local React UI. provider.ts selects simulation only and rejects unknown providers |
| PlanRideSheet, RideshareMap | Saved places, search, pin adjustment, recentring, stops, map markers and route animation | Functional UI and MapLibre rendering. CARTO styles/tiles and Google fonts are external. Local address list, interpolated geometry and corridor motion. No road graph, traffic, GPS or navigation service |
| RiderBookingSheet, unytPricing | Quick match or select driver, estimates, preferences, low supply, pooling, vouchers | Local drivers, eligibility and ETA. Distance uses a 1.28 factor and 0.4 km floor. Time is estimated. Floating point, rounded components, regional fee on top of subtotal. No binding quote, network dispatch or genuine attestations |
| ScheduleRideSheet, UpcomingRidesDrawer, SplitFareDrawer | Future reservations, windows, cancel/rebook controls, split invitations and allocation arithmetic | Stored demo reservations, simulated acceptances, no scheduled dispatcher or collection |
| LiveTripSheet and mockUnytAdapter | Search, cancel, approach, PIN display, stops, waiting, live meter, messaging, call and safety panels | Timers and manual steps. Offline interrupts search. Quick advance now preserves chosen driver. No actual PIN validation, private communications, recording, emergency dispatch, contact sharing or steward response. Safety actions explicitly labelled |
| VerifiedReceiptView | Automatic completion, breakdown, tips, ratings and endorsements | Local receipt and balance changes. Generated hashes, signature booleans and RAVE labels originally implied verification. New and restored demo receipts have false signature flags. Offline status can remain pending. No settlement evidence or portable reputation |
| DriverDashboard | Go online, timed offer, decline/accept, advance pickup and journey, pending earnings, batch payout | Independent synthetic job. Acceptance still advances directly to mock pickup, PIN check is a button. Offline/expired acceptance blocked. Duplicate concurrent batch calls tested. No connection to rider session or real credit |
| WalletIdentityView | Balance, units, QR, rider profile, attestation, sync and receipt history | Mock key, steward and zero-arc health, random peers and artificial delays. No Lair, real signing, Unyt, identity checks or Holochain calls |
| Local storage | coride_unyt_local_state_v1 stores market, preferences, wallet, earnings and reservations | Plain browser state shared across simulated regions. Active jobs, ride, timers and outbox do not survive reload. No vault or cross-tab isolation |
| Rust core | Absent at baseline | Separate executable tests now exercise synthetic authority, location freshness, pricing and settlement. No live bridge to the browser |

## Regression evidence

Code revision e9bb840, same host plus rustc 1.100.1. Frozen install, lint, production build, `bun run test` (20/20), `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked` (9/9 integration tests, including a child-process checkpoint replay) passed. Web coverage includes pricing, adapter timing, offline, duplicate clicks, legacy receipts and chosen-driver progression. The shared synthetic Lancaster vector gives 1,270 + 25 = 1,295 minor units. Rust tests enumerate event orders at a single writer, with explicit times and IDs. No stochastic sampling or network concurrency claim.

Chromium smoke check against local production preview at 390×900 and 1280×900 with external HTTPS blocked. Ride → Driver → Wallet → Ride displayed the simulation banner and expected sections. Map tiles, real services and full interactive journeys were outside this check. See [reuse tests](../architecture/REUSE_ASSESSMENT.md). No real conductor, Unyt sandbox, field or physical handset tests.

Next, project authority outcomes into the immediate ride workflow and show pending, declined, expired and completed-unpaid states. Preserve advanced screens as simulations. See [implementation plan](IMPLEMENTATION_PLAN.md).
