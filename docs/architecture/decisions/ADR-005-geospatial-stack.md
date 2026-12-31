# ADR-005 — Geospatial interfaces and candidate stack

Status: **Proposed** (2026-12-19, update proposed 2026-12-31). Not accepted. Sources: R01 pp. 40–44; R04 mapping/navigation proposals; HoloHomes README.

## Decision
Introduce DiscoveryPort and RoutingPort independent of the chosen implementation. Begin synthetic cell discovery and deterministic ETA fixtures. Evaluate H3/h3o, in-memory/Valkey, MapLibre, Protomaps and Valhalla; compare S2/geohash, OSRM/GraphHopper, alternatives for geocoding/traffic/navigation and commercial providers if required. Reuse geographic utilities from HoloHomes only after tests/license audit.

## Alternatives
Single global marketplace database, DHT live spatial index, straight-line-only dispatch, or commercial lock-in. None is an initial requirement; only the chosen regional solution must meet reliability goals.

## Gate
R05 comparison plus reproducible neighbouring-cell/pentagon/antimeridian search, stale presence, coverage tests, real road ETA versus straight-line baseline, pilot map quality, licences/attribution and cost measurements. Define accuracy, latency and offline behaviour before provider selection. No fixed production H3 level or update frequency yet.

## Proposed update, 2026-12-31

For maintainer review. R05 has arrived and been [checked](../../development/GEO02_R05_REVIEW.md). This section records a leading candidate, not a selection.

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

**Accept only when** the maintainer has approved the area, the snap limit and the pass limits, has chosen fastest or shortest routes for fares, and has either seen distance error within limits against an independent source or accepted in writing that it is unmeasured. Arrival-time accuracy stays unclaimed until timed drives exist.

**Reconsider if** independent distances favour a comparator, an upgrade breaks the graph patch, or Photon keeps returning wrong places. Then use OSRM behind a proxy that never logs URLs, or test Nominatim or Pelias.
