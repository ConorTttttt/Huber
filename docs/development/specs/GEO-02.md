# GEO-02 — road routing and geocoding

Status: **In progress**. Package 4b is planned, not started. Depends on: MAIN-01. Addresses finding M9.

**Status, 2026-12-31:** packages 1 and 2 are merged. Package 3 is merged in [#31](https://github.com/ConorTttttt/Huber/pull/31). Package 4a, the unconnected adapters, is merged in [#38](https://github.com/ConorTttttt/Huber/pull/38). [ADR-005](../../architecture/decisions/ADR-005-geospatial-stack.md) selects Valhalla and Photon for experiments in Valencia only. Next is the [WP4b plan](../GEO02_WP04B_PLAN.md).

## Problem

Trips run between four fixed places at one fixed fare. Candidate distance is a straight line. Signed terms do not identify the route, so an agreement cannot prove the destination.

## Goal

For one chosen test area: search for an address, pick a pickup point, get a road route and arrival estimate, and quote from that route.

## Out of scope

Live traffic, turn-by-turn guidance (NAV-01), real driver positions (GEO-03), ranking by arrival time (MATCH-01), and more than one area.

## Design

1. **Two Rust ports owned by the Market side,** so a browser never decides a price:
   - `Router::route(from, to)` returns metres, seconds, geometry, and the data and engine versions.
   - `Geocoder::search(text, area)` and `reverse(point)` return labelled points.

   The existing `GeoPorts` in `src/services/booking.ts` is an unused sketch. Replace its `route` and `eta` with calls to the service.
2. **Deterministic fixtures first.** A recorded adapter is used in CI. A live adapter is selected explicitly. Neither silently replaces the other.
3. **Fail visibly.** Timeout, no route or a point outside the area gives no estimate and no quote. Never fall back to a straight line labelled as a road estimate.
4. **Quotes use the route.** Route metres and seconds, rounded up to integers, feed the existing `MeteredService` and `PriceSheet`. Fare arithmetic does not change.
5. **Private route commitment (v3 terms).** Add `route`: SHA-256 over a random 32-byte salt and canonical route data. Both parties receive the salt and route privately and check them before signing. The salt prevents guessing places from the digest. Freeze v3 with an independent vector and keep the v2 verifier.
6. **Candidates to compare:** Valhalla, OSRM and GraphHopper for routing; Photon, Nominatim and Pelias for addresses. Prefer self-hosting, because sending addresses to a third party reveals journeys. Verify versions and licences at the time.

## Decisions needed first

| Question | Recommendation |
|---|---|
| Test area | **Decided 2026-12-31:** Valencia and its immediate metropolitan area for new work. `valencia-city-and-airport` is accepted [for experiments](../VALENCIA_GEOGRAPHY.md#candidate-boundaries). Lancaster cases stay as regression tests |
| v3 now or later | In this milestone. A route-based price is only provable once the route is signed |

## Work packages

1. Ports, recorded adapter, failure states and quote calculation.
2. Comparison harness and a stated test set of synthetic trips.
3. Provider comparison and ADR.
4. Live adapter and address search in the existing request screen, without a redesign.
5. v3 terms, vector and coordinator zome change. The DNA hash changes only if the integrity zome does, so check signed bytes with the vector, not the hash.

## Acceptance tests

- At least 100 synthetic trips in the area. Report distance and time error against an independent reference as p50 and p95, beside the straight-line baseline. The maintainer sets the acceptable limit **before** the comparison runs.
- One-way streets, river crossings, unreachable points, points outside the area, and identical start and end.
- Provider stopped, slow or returning malformed data: no quote and a clear message.
- The same recorded route always gives the same integer fare in Rust and TypeScript.
- A changed route, salt or endpoint fails v3 verification. All v2 evidence still verifies.
- No address, coordinate or salt in DHT data, logs or Git. Attribution is visible on the map.

## Risks

Uneven map data, hosting memory and cost, share-alike obligations on OpenStreetMap-derived data, and address search revealing intent.

## Rollback

The recorded adapter keeps today's fixed places. Once v3 agreements exist, keep the v3 verifier even if the feature is removed.
