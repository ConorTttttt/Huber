# GEO-01 · Driver discovery

**Decision proposed for the local prototype.** Keep an in-memory spatial index behind [PresenceStore](../../crates/int01/src/lib.rs). Market alone can reserve and confirm a ride. This adds evidence for [ADR-005](decisions/ADR-005-geospatial-stack.md) without selecting a production routing or presence provider.

## Research and provenance

The supplied [report inventory](../research/reports/README.md) ends at R04 and marks R05 pending. No R05 text, contents, sections, figures, recommendations or results were available to check. The proposed ADR and roadmap cannot establish what the missing author recommended. Obtain the complete report before closing the comparison gate.

**Update, 2026-12-31:** R05 has since arrived. Its recommendations are [reviewed separately](../development/GEO02_R05_REVIEW.md). The analysis below predates it.

R01 discusses ephemeral H3 discovery and a mapping stack. R02 compares DHT indexing with temporary relays and identifies risks in unfenced booking. R03 separates volatile regional presence from strongly coordinated allocations. R04 discusses coarse beacons and mobile lifecycle constraints. GEO-01 tests that separation with synthetic actors on loopback. Frequencies, radius limits and ranking below are development choices.

Reviewed [HoloHomes geo_utils](https://github.com/ConorTttttt/HoloHomes/tree/54ff31d8eac20d3beb98bcf0ec2d3d487726342e/crates/geo_utils) at 54ff31d8eac20d3beb98bcf0ec2d3d487726342e. Its eight tests passed with `cargo test --locked -p geo_utils` in a separate checkout. They cover H3 and geohash reference values, coordinate checks, distance, antimeridian handling and search coverage. No applicable repository or geo_utils licence was found. No code, tests or fixtures were copied. The durable property links would expose vehicle movement over time.

[H3o 0.11.2](https://docs.rs/crate/h3o/0.11.2) is locked through Cargo, with the upstream BSD-3-Clause licence. Carry the upstream notice, conditions and disclaimer in applicable redistributions and review transitive dependencies before packaging. Geohash supports simple prefix lookup but still requires adjacent rectangular cells and latitude-sensitive coverage. H3 provides a neighbour disk, including pentagon handling, plus a spherical Haversine distance routine in the same library.

## Presence and query

1. Validate finite latitude in ±90° and longitude in ±180°. Optional accuracy must be finite and nonnegative. A sample carries market, driver, availability, coordinates, sample second and monotonic sequence. Reject future, expired, duplicate, lower-sequence and older-time updates.
2. Each market/driver has one sample. Moving or going away removes the old H3 resolution 8 membership and deadline. Expiry is exclusive at sample time plus 30 seconds. Every read checks TTL independently of cleanup. A deadline set supports lazy pruning on service traffic. Process-local sequence and time watermarks survive withdrawal and expiry to reject replay. Bound their lifetime with authenticated sessions before supporting arbitrary IDs.
3. Search a neighbouring disk with two extra rings plus one per 400 metres rounded up. Check the actual point-to-point spherical distance against the radius, including equality. Double the radius until enough eligible drivers are found or the configured cap is reached. The service seeks three within 1, 2, 4 then 8 km. The generic interface caps radius at 20 km. Ring padding is empirical. The tests and exhaustive regional comparisons do not prove global coverage.
4. Filter expired, unavailable, wrong-market and ineligible drivers before ranking. Nearest sorts by ascending unrounded metres, then newest sample, then lowest numeric driver ID. Accuracy is informational. Straight-line distance gives no road access or travel-time guarantee. No identity, payment, reputation or machine-learning score is used.

## Booking boundary

Available starts a synthetic shift. Driver status polling renews a live shift and produces a fresh fixture sample. The SQLite checkpoint retains a short-lived shift deadline, sequence counters and ride terms. The spatial index, sample coordinates and candidate lists stay out of the checkpoint, durable outcomes and browser journal. After process death the index starts empty. Only a driver heartbeat within the surviving lease or a new Available command can repopulate it. An unobserved expiry is pruned on the next operation.

The optional pickup suffix on POST `/v1/status/{actor}/{pickup}` adds candidates to that response. A Request can propose a driver ID. The service searches again for the specified pickup and rejects an absent choice. Older INT-01 callers omit the ID and get the first eligible result. Discovery takes no lock. Several offers can target one driver. Only the assigned driver can accept or decline. The service checks fresh presence and holds again, publishes a live sample into Market and runs the existing atomic reservation transitions. Confirmation requires fresh presence, no competing hold and a valid pending Market transition after the delay. Expiry or withdrawal before commit cancels unconfirmed work or expires the offer. Confirmed holds survive location loss. A dispute blocks its participants. Reassignment uses a new explicit request after a terminal decision. Never rewrite an existing agreement.

## Privacy and future adapters

Only synthetic points are accepted by this demo's fixture source. Local status responses expose precise synthetic positions to the browser. Actor IDs are unauthenticated and normal map tiles can reveal viewport information to a provider. No device GPS, live tracking or public DHT writes. Real use requires scoped coarse disclosure, consent, retention rules and independently reviewed access controls.

The TypeScript GeoPorts sketch remains a future boundary. Today BookingPortV1 transports the Rust ranking with the status snapshot so the UI never recomputes eligibility. A Valkey adapter could replace PresenceStore with TTL keys, atomic sequence checks, stale membership cleanup and bounded partitions. Test stale reads and partitions against this in-memory oracle. Keep final admission in Market. A later routing adapter should compare road matrices, errors and privacy costs with the straight-line baseline before showing road ETAs. Private vehicle tracking remains separate.
