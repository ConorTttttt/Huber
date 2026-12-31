# INT-01 · One local ride

This opt-in development mode connects two browser sessions to one Rust Market. Only use synthetic data on a trusted machine. The default URL still runs the original simulation with its advanced features.

## Run it

Use stable Rust, a C compiler for bundled SQLite, Bun and Node. From the repository root, run these commands in separate terminals after `bun install --frozen-lockfile`.

```sh
cargo run --locked -p int01
```

```sh
bunx vite --host 127.0.0.1 --port 3000 --strictPort
```

1. Open [Driver 1](http://127.0.0.1:3000/?int01=1) and go online. Leave this tab open.
2. In a second window open [Passenger 2](http://127.0.0.1:3000/?int01=2). Choose two different Lancaster places. The fixed £12.95 quote uses the Rust price sheet and the 5.2 km, 14 minute fixture for every pair. Map geometry and travel estimates are illustrative.
3. Request a ride and accept it in Driver. Both screens show **Reservation pending**. Allow about five seconds for the service to confirm. Compare the ride numbers. [Passenger 3](http://127.0.0.1:3000/?int01=3) can submit a competing offer.
4. In Driver choose **Drive to pickup**, then **Mark arrived**. In Ride verify the synthetic pickup. This button records a passenger action without checking a real PIN or identity.
5. In Driver start the journey, reach halfway and report completion. Passenger acknowledgement releases the booking as **Completed · Unpaid**. Dispute keeps the pair blocked for review. There is no adjudicator or timeout release in this slice.

The role links select synthetic actors. Keep one writing tab per actor. Navigation between Ride and Driver changes the actor in that window. The wallet is a separate simulation. Use [the original demo](http://127.0.0.1:3000/) for simulated selection, scheduling, split fares, messages, receipts and settlement. No command connects the Market to that wallet.

## Decision and boundaries

Proposed for local development only. PRs #1–#5 were open in a stack at review. Main was at 43709d5. This branch is based on #5 at da83db1329d4464a9108e32259ea0be9259330aa for a reviewable diff. The only runtime dependency from that stack is the Phase 1 foundation including huber-core, the web provider and Lancaster fixture. No lab code runs here. After review, replay the INT-01 commits on the approved foundation and re-run the suite. The labs can be assessed independently.

React keeps the simulation provider for presentation, synthetic places and route previews. The integrated booking sheet, live trip panel and Driver Console instead render the same Market projections via [BookingPortV1](../../src/services/booking.ts) and [the browser journal](../../src/services/useBooking.ts). Demo trip events and manual advance controls cannot change a local booking. Polling over loopback HTTP keeps the transport small and gives reconnects a fresh snapshot without a separate stream catch-up protocol.

[The service](../../crates/int01/src/main.rs) serializes commands and snapshots in SQLite immediate transactions. A staged [Rust adapter](../../crates/int01/src/authority.rs) calls the existing Market. A failed transition discards the entire candidate, including any partial acceptance. The clock, checkpoint and immutable command result commit before reply. This borrows HC-03's transactional outcome pattern. Importing its Python processes, experimental keys or HC-04's retained witness and etcd would add a different trust model and operational requirements. There is **no witness mode or failover** here.

## V1 protocol

Send JSON by POST to http://127.0.0.1:4317. Browser origins are limited to localhost or 127.0.0.1 on port 3000. This is development plumbing. Any local caller can select any identity.

| Endpoint | Message and effect |
| --- | --- |
| /v1/status/{actor} | Snapshot of current trips for the actor, availability, clock, quote, expiry and role-specific next steps. Driver polling refreshes an existing 30-second availability lease. |
| /v1/command | Command with UUID id, actor, market, epoch, request, revision, expiry, action and quote_digest. Request also supplies two allowlisted place IDs. Outcome includes the id, historical snapshot and nullable error. |
| /v1/outcome/{id} | Original Outcome or Unknown. Resubmit only the original command on Unknown. Reusing an ID with different contents returns Conflict. |

Snapshots include the stable terms, passenger, driver, request, deadline in Unix seconds, agreement and quote SHA-256 digests, phase and revision. Digests identify serialized data. They are unsigned. The database creation timestamp in milliseconds identifies the local epoch. It survives normal restart and provides no distributed fence. Errors include Busy, Stale, Invalid, Unknown, Conflict, Unavailable and Offline. Transport failure leaves delivery uncertain.

- Available and Away control synthetic presence. Request checks the active passenger and quote, then advances through Searching to Offered. Offer expiry is at most 90 seconds from the quoted snapshot. Decline and Cancel are terminal for an offer.
- Accept runs Accepted and ReservationPending in one transaction. Market checks competing driver and passenger holds. On the first service operation at least five clock seconds later, the service advances expiry first and confirms eligible pending rides with fresh presence. No browser Confirm command exists. Cancellation wins only before this commit. The clock advances on traffic and never goes backwards within an intact database.
- Approach, Arrive, Verify and Start follow Market travel transitions. Progress and Report add revisioned milestones while Market stays InProgress. Only the passenger can Acknowledge or Dispute after Report. The latter atomically enters Completed then Disputed and the adapter blocks reassignment. No payment API is exposed.

## Recovery and limitations

The UI polls serially every 500 ms after the previous operation finishes. It saves commands before sending and checks durable outcomes before retry. The latest snapshot and outbox cursor share one localStorage write per actor. Refresh reopens that journal. A rejected action clears dependent steps and surfaces the error. An unavailable service cannot confirm a new booking. A pending booking may still commit on reconnect before expiry.

Try stopping the Rust process after confirmation. The last known view allows only consecutive travel actions offered by Rust for that actor, such as approach and arrival. Queued actions stay provisional. Restart against the same database. Each step is revalidated against the current epoch, party, request and revision. The other actor must reconnect to see it. Offline operation assumes the web app is loaded or Vite remains reachable. There is no offline asset cache.

The default file is int01-format2.sqlite in the working directory, ignored by Git. Builds from before format 2 default to int01.sqlite, so switching branches does not open one format with the other. Set INT01_DB to a private path outside the web root for isolation. Plaintext browser and SQLite storage, unbounded history, whole-state serialization, clock trust and a single honest writer limit this to small synthetic sessions. Storage deletion or restoring an old copy can lose decisions or fork history. Never run independent copies as one market. To reset a disposable test, stop the service, use a fresh database path and fresh browser profiles. To roll back, return to the default URL and stop the service. No existing demo data migration is needed.

## Future adapters

AgreementPort is an unimplemented private handoff for a confirmed trip. HC-01's bilateral agent messaging and HC-02's canonical Terms, role-bound consent Intent, authority Seal and Evidence are candidates. Adapt identity mapping, canonical bytes and epoch binding before using HC-03 Ed25519 command and outcome envelopes or its post-commit receipt checks. Require actual signatures and independently pinned authority keys. Keep agreements, receipts and precise locations in private storage. Publish no passenger or tracking data to the DHT. HC-04's independently retained state and reviewed release policy remain separate gates.

GeoPorts separates candidate discovery, freshness, ranking, routing, ETA and per-ride private tracking. MapLibre uses synthetic locations and route interpolation. Future ephemeral samples can inform discovery but cannot grant a booking. No live GPS, conductor, private vault, realtime network or payment integration runs in INT-01.

## Reproduce checks

```sh
bun install --frozen-lockfile
bun run test
bun run lint
bun run build
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked
cargo build --locked -p int01
```

For the browser test keep Vite running on 127.0.0.1:3000 and stop the manual authority. The test owns port 4317 and kills only its own disposable service. Use `bunx playwright install chromium` then `node tests/int01.mjs`, or use an installed browser as below.

```sh
CHROMIUM=/usr/bin/chromium node tests/int01.mjs
```

Linux checks at cd5efcd used Bun 1.5.0, Node 24.22.3, Rust 1.100.1 and Chromium 156. All 20 web tests, nine core tests, six adapter tests and the two-context browser scenario passed. Frozen install, typecheck, build, fmt and strict Clippy passed. Vite warned about native configuration loading and bundle size. Browser tests blocked external HTTPS, so basemap rendering was outside the check.

[Adapter tests](../../crates/int01/src/tests.rs) exercise both cancel orderings, expiry, competition, overlap, duplicate commands, delayed and lost results, stale epochs, role checks and dispute. [Chromium](../../tests/int01.mjs) drops a committed request reply, checks pending during an outage, restarts the process twice, reloads both roles, recovers queued travel and checks the same completed unpaid ride. No distributed failure or physical-device claims follow from these tests.

Separate native regressions also passed with `cargo test --manifest-path experiments/hc03/Cargo.toml --locked` (one test) and `cargo test --manifest-path experiments/hc02/Cargo.toml -p hc02_authority --locked` (four tests). The conductor and etcd campaigns were not rerun.
