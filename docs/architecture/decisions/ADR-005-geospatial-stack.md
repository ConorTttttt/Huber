# ADR-005 — Geospatial interfaces and candidate stack

Status: **Proposed / pending R05** (2026-12-19). Sources: R01 pp. 40–44; R04 mapping/navigation proposals; HoloHomes README.

## Decision
Introduce DiscoveryPort and RoutingPort independent of the chosen implementation. Begin synthetic cell discovery and deterministic ETA fixtures. Evaluate H3/h3o, in-memory/Valkey, MapLibre, Protomaps and Valhalla; compare S2/geohash, OSRM/GraphHopper, alternatives for geocoding/traffic/navigation and commercial providers if required. Reuse geographic utilities from HoloHomes only after tests/license audit.

## Alternatives
Single global marketplace database, DHT live spatial index, straight-line-only dispatch, or commercial lock-in. None is an initial requirement; only the chosen regional solution must meet reliability goals.

## Gate
R05 comparison plus reproducible neighbouring-cell/pentagon/antimeridian search, stale presence, coverage tests, real road ETA versus straight-line baseline, pilot map quality, licences/attribution and cost measurements. Define accuracy, latency and offline behaviour before provider selection. No fixed production H3 level or update frequency yet.
