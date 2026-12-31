# R05 review and GEO-02 WP3 status

2026-12-31, on `main` at `fe96dfc7167fa1800d935faf995b2eb5d6fcc3a8`. PRs #14 to #19 and #22 to #24 are merged. At the time, #2 to #5, #13, #20, #21, #25 and #26 were open.

> **Superseded in part.** On 2026-12-31 the maintainer made Valencia the primary area, and the routers were then measured on real roads there. For results, decisions and next steps, read the [Valencia benchmark](GEO02_VALENCIA_BENCHMARK.md). This page keeps the R05 review and the Lancaster evidence. Lancaster routing itself was never measured.

**Verdict.** R05's direction holds: self-hosted Valhalla and Photon behind the Rust ports, no straight-line fallback, limits set before measuring. Its versions, tags, paths and pull request states are unreliable, and it has no measurements. Geocoding has now been measured on Lancaster data. **Routing on Lancaster roads has not been measured**, because Geofabrik reset every connection from the test host. No provider has been selected.

## Corrections to R05

| R05 says | Checked | Result |
|---|---|---|
| Use Valhalla 3.8.3 | GHCR tags, release list | Outdated. 3.9.3 (November 2026) is the newest release tag and stays pinned |
| `osrm-backend:v26.11.0` image | GHCR | No such tag. The image is `v26.11.0-debian`. The repository's own note that none existed was also wrong |
| GraphHopper 11.2, date unconfirmed | GitHub JAR and Maven Central | Real, built 29 December 2026. Adopted. [Security reasoning](../../infra/geo-experimental/provenance.md#version-changes-on-2026-12-31) |
| `graphhopper:11.2` and `photon:1.3.0` images | Repository | The stack runs the publishers' JARs on a pinned Java image |
| GraphHopper handles turn restrictions natively | Ran 11.1 and 11.2 | Only if the profile sets `turn_costs`. Ours did not, so it drove a banned turn |
| Providers can be stateless, with no request logging | Ran all four | Not by default. OSRM and GraphHopper log trip coordinates, Valhalla logs GET URLs |
| `/v1/geocode/*`, `/v1/quote`, `traffic_mode` | `contracts/geo-02` | The contract has `/v1/geo/route`, `/v1/geo/search` and `/v1/geo/reverse`, and rejects extra fields. No quote endpoint exists |
| `infra/geo/docker-compose.yml`, `huber-geo-bench`, `lancaster-112.jsonl` | Repository | None exist. Use `infra/geo-experimental`, `tools/geo-benchmark` and `fixtures/geo-02` |
| Service area is a polygon | `crates/huber-geo` | `ServiceRules.area` is a bounding box. A polygon needs a Rust change |
| PRs #18 and #23 await merge, wait for #14 and #16 | GitHub | All merged |
| Hosting prices, memory and capacity | Not checked | Estimates. Do not budget from them |

## Reconciliation

1. **Already implemented:** Rust ports, recorded adapters, integer rounding, 17 fixed error codes, no quote on failure, H3 discovery in memory, 110 directed trip candidates, loopback-only provider stack.
2. **Partly implemented:** provider comparison (tools complete, Lancaster routing not run), fault injection (real outages covered, adapter faults need WP4), attribution (contract field only).
3. **Not supported by measurement:** Valhalla's lower memory, better snapping or fitness for Lancaster. A €9 server being enough. Any arrival-time accuracy.
4. **Outdated or wrong upstream facts:** see the table above.
5. **Conflicts with the repository:** endpoint names, extra response fields, polygon area, file paths.
6. **Missing from R05:** engine log defaults, the GraphHopper code execution advisory, expiry of dated Geofabrik files, the JARs' bundled notices, wrong-town search results.
7. **Remaining for GEO-02:** see [next packages](#next-packages).

## Defects found and fixed

| Defect | Effect | Fix |
|---|---|---|
| Valhalla admin database given as a bare file name | The builder aborts, so the committed Valhalla service could never start. The earlier disk-space failure hid this | Path with a parent directory |
| GraphHopper profile without `turn_costs` | Routes through banned turns, distances biased short | `turn_costs` set, shown on a map with one banned turn: 883 m became the legal 1,759 m |
| OSRM and GraphHopper log coordinates | Breaks the logging rule | Log levels changed, checked after every run |
| Graph caches not tied to the engine version | An upgrade could silently reuse an old graph | Version in the cache name |
| Benchmark default ports differed from the stack | Commands failed as written | Aligned |
| Benchmark and contract tests were not in CI | Regressions unseen | New `geo` CI job, no downloads |

## Measured: Photon 1.3.0 on Lancaster

Data: the pinned 20 December 2026 British Isles dump, SHA-256 verified, clipped to Lancaster (36,203 places). Host: 4 CPUs, 15 GiB, Docker 29.10.2. 19 fixed lookups, 3 runs after 1 warm-up. One host, one sequential client.

| Measure | Result |
|---|---|
| Lookups passed | 18 of 19, identical on all runs |
| Search latency p50 / p95 | 25 ms / 100 ms (45 requests) |
| Reverse latency p50 / p95 | 18 ms / 58 ms (12 requests) |
| Peak container memory | 423 MiB |
| Index size | 13 MiB |
| Start to first answer | 6.0 s. After a kill: 5.8 s |
| Search terms or coordinates in the log | None found |

**The failure matters.** "Morecambe railway station" returns Lancaster station first and a correct Morecambe result lower down. A passenger could be sent to the wrong town, so WP4 must show the town and need an explicit confirmation.

Address coverage: 22,247 of the 36,203 places have a house number. How many real addresses are missing is unknown. Landmark positions come from Wikipedia, whose independence from OpenStreetMap is unproven, so this shows the right place was found, not kerb accuracy.

## Rehearsed on synthetic streets only

All three routers ran the full procedure on an invented street grid laid over the same coordinates. This checks the tooling. **It says nothing about Lancaster, and its distances, times and memory are not reported as results.**

- Valhalla 3.9.3, OSRM 26.11.0 and GraphHopper 11.2 each passed 110 of 110 trips, three times, at concurrency 1 and 4.
- No route went the wrong way down a one-way street. Every metre of every route matched a mapped road.
- All 330 exported answers passed `huber-geo` and produced a quote.
- A frozen router gave a timeout and a killed one a refused connection, with no route in either case. Each recovered after restart.
- No benchmark coordinate reached any engine's log.

## Measurement framework

| Measure | Tool | Status on Lancaster |
|---|---|---|
| Route success, latency p50/p95, snaps, memory, storage, restart, outage | `measure.py` | Ready, needs the map file |
| One-way, closed-road and banned-turn violations | `osm_roads.py`, `audit-routes.py` | Ready, needs the map file |
| Agreement with the Rust port | `export-contract.py`, `check_routes` | Ready, needs the map file |
| River crossing, one-way pair, unreachable point | `network_reference` in fixtures | Mechanism ready. References must be reviewed in the pinned map |
| Distance error p50/p95 beside straight line | `compare-runs.py --ledger` | **Pending.** No independent distances |
| Arrival-time error | `compare-runs.py --ledger` | **Pending.** No timed drives. An engine's duration is a prediction |
| Geocoding | `benchmark-geocoding.py` | Measured above |
| Slow, malformed and failing upstreams through Huber | `fault-cases.jsonl` | 14 direct cases pass. 14 adapter cases need WP4 |

To finish the routing run on any host that can reach Geofabrik, follow [the stack guide](../../infra/geo-experimental/README.md#measure-all-four-providers).

OS Open Roads, from Ordnance Survey under the Open Government Licence, is a candidate source for independent distances. It has not been downloaded or assessed.

## Decisions for the maintainer

| Decision | Recommendation | Why |
|---|---|---|
| Coverage | `city-and-bay`: Lancaster, the university, Morecambe and Heysham | Keeps all 110 trips. `city` leaves 90, below the required 100. [Both candidates](../../fixtures/geo-02/candidate-service-areas.json) are experimental |
| Boundary rule | Edges count as inside. Check both the chosen and the snapped point | What `huber-geo` does now. A box includes sea and open country, which the snap limit must reject |
| Maximum snap | Decide after the routing run. Keep 50 m as a test value | No real snap data yet. The demo's infirmary pin is about 140 m from the published position, so the demo pins cannot set the limit alone |
| Pass limits, before accuracy is measured | No wrong-way, closed-road or banned-turn routes. Distance error p50 3%, p95 10%. Route latency p95 500 ms | 3% follows an earlier R02 target. The others are proposals |
| Arrival-time limit | None yet. Show "estimate, excludes traffic" | No timed drives exist |
| Quote expiry | 120 seconds, then a new route and quote | R05 suggests 60 to 120. Long enough to confirm a pin |
| Map pin | Move to the 1 January 2027 extract once published | Geofabrik deletes the current dated file |

## Next packages

| Package | Work | Depends on | Suits |
|---|---|---|---|
| **WP3b** Lancaster routing run | Run `measure.py`, review references for the three pending road cases, report snaps, finish ADR-005 | The map file | Claude |
| **WP3c** Independent distances | Assess OS Open Roads, or measure 100 paths. Build the ledger | Pass limits approved | Codex |
| **WP4a** Provider adapters | Valhalla and Photon behind `Router` and `Geocoder`, in a new crate. POST only, deadlines, no redirects, size limits, no `Debug` of points. Enable the 14 adapter fault cases | ADR-005 accepted | Codex |
| **WP4b** Market endpoints | Authenticated `/v1/geo/*`, rate limits, quote with identity and expiry. Booking accepts only a live Market quote | WP4a, area, snap and expiry decisions, PRs #25 and #26 settled | Claude |
| **WP4c** Request screen | Search, town shown, pin confirmation, route line, estimate label, attribution, visible offline and error states | WP4b, PR #25 settled | Claude |
| **WP5** Private route commitment | v3 terms with a salted route digest, independent vector, v2 still verified, DNA hash change reviewed | WP4 accepted and **explicit approval** | Not started |

**WP4 is accepted when** a stopped, slow or malformed provider gives an error and no quote, a changed or expired quote cannot be booked, no address or coordinate appears in logs, the browser journal or shared caches, and all current exclusivity and idempotency tests pass.

WP3c and WP4a can run in parallel with WP3b. WP4a can be developed first and merged after the ADR decision.

## Privacy, security and licences

- All inputs are synthetic pins or public landmarks. Reports stay in ignored directories and geocoding reports hold no returned addresses.
- Providers stay on loopback. No Market, frontend, Holochain, agreement or booking code changed.
- Map and address data: © OpenStreetMap contributors, ODbL 1.0. Engine licences are in [provenance](../../infra/geo-experimental/provenance.md). OSRM's image label and GraphHopper's bundled licence files were re-checked for the new versions. No image or JAR is redistributed.

## Rollback

Revert the pull request. Nothing in the application depends on it. Remove local graphs with `docker compose -f compose.experimental.yaml --profile '*' down -v`. Do not go back to GraphHopper 11.0 or earlier.
