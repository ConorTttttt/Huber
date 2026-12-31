# ADR-005 — Geospatial interfaces and candidate stack

Status: **Accepted for experimental development and synthetic demonstrations only**, by the maintainer on 2026-12-31. Not accepted for real journeys, real payments or production. First proposed 2026-12-19. Sources: R01 pp. 40–44; R04 mapping/navigation proposals; HoloHomes README.

## Accepted decision, 2026-12-31

| # | Decision | State today |
|---|---|---|
| 1 | Self-hosted **Valhalla** for routes and **Photon** for addresses, behind the replaceable `Router` and `Geocoder` traits. OSRM stays as a benchmark comparator and possible alternative. GraphHopper is deferred | [Adapters](../../development/GEO02_WP04A_ADAPTERS.md) built. Not connected to the application |
| 2 | Experimental area **`valencia-city-and-airport`**. Boundary edges count as inside. Check both the requested and the snapped position | Rules built and tested in `huber-geo`. The area is not configured in the Market |
| 3 | **50 m** automatic snap limit. Beyond it, the passenger chooses and confirms a new pickup point, which must itself pass every check. Add kerbside fixtures and designated pickup points for large landmarks, the airport and restricted places | Limit built. 17 draft pickup points, not checked on the street. Confirmation not started |
| 4 | **Balanced routing** is the preferred fare policy: the shortest suitable route within 15% of the fastest estimated permitted route. Benchmark it before it is final | [Measured](../../development/GEO02_PACKAGE_A_RESULTS.md), not built. The maintainer has not finalised the rule |
| 5 | **Fixed upfront synthetic quotes.** GPS variation, traffic diversions and driver route changes never raise an accepted fare automatically. A new destination needs a new agreed quote | The Market has one fixed fare. Route quotes are not connected |
| 6 | Targets: routing latency p95 below **200 ms**. Distance error p50 within **3%** and p95 within **10%** | Latency met on one test host, also with two requests per quote. Distance not measured |
| 7 | **Independent distance accuracy is unmeasured.** The maintainer accepts this for experimental integration only. Arrival times are labelled as estimates without live traffic | Label not built |
| 8 | Add landmark names in several languages. Benchmark road travel-time matrices for driver matching | [Drafted and measured](../../development/GEO02_PACKAGE_A_RESULTS.md). Not in the application |
| 9 | No exact journey coordinates or address searches in any log, across routing, geocoding, proxies, diagnostics and monitoring | Provider logs checked. Gaps listed in the plan |

**Not covered.** Merging, deployment, real payments, changes to signed agreement bytes, and GEO-02 package 5 each need separate approval.

**Two consequences to know**

- **A balanced route is not always cheaper.** The fare charges for time as well as distance. See [the example](../../development/GEO02_WP04B_PLAN.md#1-balanced-routes).
- **A signed ride proves its fare, not its destination.** Agreement v2 covers the quoted distance, time and price. Binding the route is package 5.

**Next:** the [WP4b integration plan](../../development/GEO02_WP04B_PLAN.md).

**Reconsider if** independent distances miss the targets, a Valhalla upgrade breaks the graph patch, Photon keeps returning wrong places, or balanced routing needs routes Valhalla does not offer. Then use OSRM behind a proxy that never logs URLs, or test Nominatim or Pelias.

**Before any real journey** this record needs a new decision, with measured distance accuracy, timed drives, kerbside checks and Spanish legal advice.

## Original decision, 2026-12-19
Introduce DiscoveryPort and RoutingPort independent of the chosen implementation. Begin synthetic cell discovery and deterministic ETA fixtures. Evaluate H3/h3o, in-memory/Valkey, MapLibre, Protomaps and Valhalla; compare S2/geohash, OSRM/GraphHopper, alternatives for geocoding/traffic/navigation and commercial providers if required. Reuse geographic utilities from HoloHomes only after tests/license audit.

## Alternatives
Single global marketplace database, DHT live spatial index, straight-line-only dispatch, or commercial lock-in. None is an initial requirement; only the chosen regional solution must meet reliability goals.

## Gate
R05 comparison plus reproducible neighbouring-cell/pentagon/antimeridian search, stale presence, coverage tests, real road ETA versus straight-line baseline, pilot map quality, licences/attribution and cost measurements. Define accuracy, latency and offline behaviour before provider selection. No fixed production H3 level or update frequency yet.

## Evidence behind the decision, 2026-12-31

R05 has arrived and been [checked](../../development/GEO02_R05_REVIEW.md). This is the proposal the maintainer decided on. The accepted decision above wins where they differ.

**Leading candidate:** self-hosted Valhalla 3.9.3 for routes and self-hosted Photon 1.3.0 for addresses, each behind the existing `Router` and `Geocoder` traits. OSRM 26.11.0 and GraphHopper 11.2 stay as comparators only.

The primary area is now Valencia, by maintainer decision on 2026-12-31. [Results and method](../../development/GEO02_VALENCIA_BENCHMARK.md).

| Reason | Evidence | Strength |
|---|---|---|
| Valhalla obeys the mapped rules | 0 violations over 241 trips and 202 trips built to tempt one, after a graph fix | Measured on real roads. The map itself is not verified |
| Trips stay out of URLs and logs | Valhalla takes a POST body. OSRM has only a URL form | Observed |
| It is fast enough | p95 30 ms, 81 ms with four clients, 465 MiB while serving | One host |
| Photon finds real places | 25 of 26 lookups in Valencia, 18 of 19 in Lancaster | One host, few lookups |
| It can change vehicle type per request | Upstream documentation, R05 | Not tested |

**Against it:** OSRM was equally correct, about ten times faster and used half the memory. Choosing Valhalla rests on privacy and flexibility, not on better routes. Valhalla also needs a patched `graph.lua`, to be checked at every upgrade, and tends to pick longer, faster roads. GraphHopper made three banned U-turns.
