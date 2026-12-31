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

| Reason | Evidence | Strength |
|---|---|---|
| Self-hosting keeps searches and trips private | Runs on loopback, nothing found in the logs as configured | Measured locally |
| Photon finds Lancaster places | 18 of 19 lookups, p95 100 ms, 423 MiB peak | Measured on one host |
| Valhalla accepts trips in a POST body, so they stay out of URLs and logs. OSRM has only a URL form | Observed on all engines | Measured locally |
| Valhalla can change vehicle type per request | Upstream documentation, R05 | Not tested here |
| Valhalla obeys one-way streets and turn bans | Synthetic maps only | Weak until run on Lancaster |

**Against it:** all three routers behaved equally well on synthetic streets, so nothing measured yet prefers Valhalla on route quality.

**Accept only when** the Lancaster run shows no illegal routes, the maintainer has set the area, snap limit and pass limits, and distance error against an independent source is within them. Arrival-time accuracy stays unclaimed until timed drives exist.

**Reconsider if** Valhalla fails those limits where a comparator passes, or Photon keeps returning the wrong town first after query tuning. Then test Nominatim or Pelias.
