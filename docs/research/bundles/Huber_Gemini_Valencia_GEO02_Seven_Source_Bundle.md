# Huber — Valencia GEO-02 Benchmark and Architecture Sources for Gemini

**Compiled:** 31 December 2026  
**Repository:** https://github.com/ConorTttttt/Huber  
**Purpose:** One self-contained Markdown upload preserving the **full text of seven requested source files**, with original paths and pinned commits. The CSV, JSON and Rust sources are included verbatim as fenced code blocks.

## Source index

| # | Document / dataset | Purpose | Source path |
| --- | --- | --- | --- |
| 1 | Valencia Benchmark Report | Existing measured evidence and limitations | `docs/development/GEO02_VALENCIA_BENCHMARK.md` |
| 2 | ADR-005 — Geospatial Stack | Routing architecture decision (experimental use only) | `docs/architecture/decisions/ADR-005-geospatial-stack.md` |
| 3 | Valencia Trip Dataset | Per-trip numerical analysis: measured route distances and durations | `docs/development/evidence/geo02-valencia-2026-12-31/trips.csv` |
| 4 | Valencia Benchmark Summary | Machine-readable provider performance and comparison evidence | `docs/development/evidence/geo02-valencia-2026-12-31/summary.json` |
| 5 | Existing Rust Fare Logic | Current implementation compatibility and monetary rounding rules | `crates/huber-core/src/fare.rs` |
| 6 | R05 — Geospatial Architecture Research | Prior routing, geocoding and ETA research context | `docs/research/reports/Huber R05 Geospatial Architecture Research.md` |
| 7 | Huber Technical Architecture Review | Wider Holochain, authority and mobile architecture context | `docs/research/reports/Huber Technical Architecture Review.md` |

## Important instructions for interpreting this evidence

- Sources 1–4 were captured from the unmerged **GEO-02 Valencia benchmark branch / PR #31**, pinned to `c0a6188163e3acd66ff2d6997214156cd19ced5e`. Source 5–7 were captured from Huber `main` at `8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e`. Do not describe unmerged PR work as already available on main.
- The benchmark measures **real OpenStreetMap road-routing on synthetic trip selections**; it does not establish route-distance accuracy against independent ground truth or actual arrival-time prediction accuracy. Source 1 and Source 4 contain the exact measurement conditions, results and limitations.
- ADR-005 was accepted **for experimental development and synthetic demonstrations only**, not real rides or production operations.
- Provider outputs, route distances, durations, machine load, and service availability must not be confused with a production-ready quote or legal operation in Valencia.
- The current Rust fare code is authoritative only for what it actually implements; proposals in R05 and the technical architecture review are historical research, not necessarily merged code or approved decisions.
- Relative hyperlinks inside original research documents may not point to their intended files from this bundled document. Each section includes a pinned source URL.
- The original text of every requested source appears after this introduction. Do not infer that the documents were independently revalidated by the bundle creation process.

## Suggested Gemini research use

Analyse the Valencia empirical evidence, ADR-005, per-trip CSV, benchmark JSON, existing Rust fare implementation and previous research together. Clearly separate measured results, architectural decisions, unimplemented proposals, uncertain hypotheses and regulatory assumptions. Recommend concrete, dependency-aware GEO-02 next work packages that preserve Rust Market booking/fare authority and avoid fabricated ETA-accuracy claims.

## Original sources (full text)


---

## Source 1 of 7 — Valencia Benchmark Report

**Purpose:** Existing measured evidence and limitations  
**Original repository path:** `docs/development/GEO02_VALENCIA_BENCHMARK.md`  
**Pinned source commit:** `c0a6188163e3acd66ff2d6997214156cd19ced5e`  
**Original file blob SHA:** `363d4e2a91e435e2495a33975056872e2123cfde`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/c0a6188163e3acd66ff2d6997214156cd19ced5e/docs/development/GEO02_VALENCIA_BENCHMARK.md

# GEO-02 WP3b: real routing in Valencia

2026-12-31. Three routers measured on the real OpenStreetMap roads of the Valencian Community, and Photon on real Valencia addresses. [ADR-005](../architecture/decisions/ADR-005-geospatial-stack.md) records what the maintainer then decided, for experiments only.

**Result.** After two configuration fixes, Valhalla and OSRM answered every trip and broke no road rule we can check. GraphHopper made three banned U-turns. Distance accuracy is still undecided, because the independent source found is not good enough to judge it. Arrival-time accuracy is unmeasured.

## Real results

[Router run](https://github.com/ConorTttttt/Huber/actions/runs/53014024588) at commit `78103db`, on a 4-CPU GitHub runner. [All 241 trips](evidence/geo02-valencia-2026-12-31/trips.csv) and the [full summary](evidence/geo02-valencia-2026-12-31/summary.json) are kept. Each trip ran three times at concurrency 1 and again at 4, after a warm-up. Every repeat gave the same answer.

| | Valhalla 3.9.3 | OSRM 26.11.0 | GraphHopper 11.2 |
|---|---|---|---|
| Trips answered with a route | 241 of 241 | 241 of 241 | 241 of 241 |
| Wrong way, closed street, ferry, or river without a bridge | 0 | 0 | 0 |
| Banned turns, in 202 trips built to tempt a violation | 0 | 0 | 3 |
| Latency p50 / p95 / max, one client | 20 / 30 / 37 ms | 2 / 3 / 28 ms | 4 / 6 / 25 ms |
| Latency p50 / p95 / max, four clients | 48 / 81 / 114 ms | 7 / 11 / 35 ms | 10 / 20 / 36 ms |
| Peak memory while serving | 465 MiB | 243 MiB | 454 MiB |
| Peak memory while building | 1.64 GiB | 1.16 GiB | 1.06 GiB |
| Data on disk | 218 MiB | 356 MiB | 128 MiB |
| Build and first answer | 82 s | 95 s | 139 s |
| Restart after a kill | 0.8 s | 0.6 s | 3.1 s |
| Frozen / killed provider | Timeout / refused, no route | Same | Same |
| Trip coordinates in its log | None found | None found | None found |
| Median trip distance | 8.9 km | 8.6 km | 7.8 km |
| Median predicted time | 689 s | 752 s | 614 s |

"Answered" includes trips with bad pins: all three moved a point in the sea 1,090 m to a road and returned a route. Routers do not refuse such pins. Huber's snap limit must.

About 100 trips cross a mapped river, all by bridge or tunnel. The three banned U-turns are at OSM relations 8797491 and 15794185.

**Photon 1.3.0** passed 25 of 26 lookups on a different 4-CPU host: search p50 19 ms and p95 74 ms (66 requests), reverse p50 18 ms and p95 57 ms (12 requests), 412 MiB peak, 5.5 s restart. The failure is "City of Arts and Sciences" in English. The map data has only the Spanish and Valencian names.

## Two faults only the real map showed

| Fault | Before | Now |
|---|---|---|
| Valhalla opens `motor_vehicle=permit` streets to every car | 30 trips drove through the pedestrian squares by the cathedral | Closed in the graph build |
| Valhalla and GraphHopper can start on a ferry line | 30 harbour trips began on the Mostaganem ferry | Ferries left out of both graphs |

Both came from upstream defaults. The synthetic streets used earlier could not have shown them.

## Independent distances: not good enough yet

[CartoCiudad](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf) is Spain's official address and road service (CC BY 4.0 scne.es). It does not use OpenStreetMap. It gave a usable distance for 156 of 211 trips. The other 55 started or ended over 50 m from the router's road.

| Difference from CartoCiudad | Valhalla | OSRM | GraphHopper | Straight line |
|---|---|---|---|---|
| p50 / p95 | 18% / 69% | 16% / 67% | 13% / 48% | 19% / 46% |

**Do not read this as error.** CartoCiudad is a router too, and its documentation says it ignores traffic direction. Both directions of a trip agree within 33 m, which fits that. It also takes long detours: Burjassot to the port is 20.1 km there and 12 to 14 km in all three routers. Even a straight line looks closer at p95, which shows how little this comparison can settle. The gaps mix different route choices with map differences.

**What would settle it:** measure the router's own path on an independent road map, or drive it. The Valencian road catalogue from the Institut Cartogràfic Valencià records traffic direction and is the best candidate found. It has not been downloaded, and its licence needs checking. Ordnance Survey covers Great Britain only.

## Points that affect fares

The routers often choose different roads. Valhalla and OSRM differ by 4% at the median and 36% at p95. Valhalla prefers faster, longer roads, so a price per metre would cost riders more. The maintainer has since chosen a balanced rule, which still has to be [measured](GEO02_WP04B_PLAN.md#1-balanced-routes).

## Recommendations made to the maintainer

**Decided on 2026-12-31.** [ADR-005](../architecture/decisions/ADR-005-geospatial-stack.md) has the outcome. This table is what the decision was based on.

| Decision | Recommendation | Evidence |
|---|---|---|
| Provider | Valhalla for routes, Photon for addresses, still experimental | No rule broken, and trips travel in the request body. OSRM is as correct, about ten times faster and half the memory, but puts coordinates in URLs |
| Area | `valencia-city-and-airport` | `valencia-city` keeps at most 90 of 240 trips, under the 100 required |
| Boundary | Edges inside. Check the chosen and the snapped point | A snapped point can leave the small box when the chosen one is inside |
| Maximum snap | Keep 50 m. When a pin is further, show the nearest road point and let the rider confirm it | See below |
| Route latency | p95 under 200 ms on the production host | 81 ms with four clients here |
| Distance error | Keep the proposed p50 3% and p95 10%, measured along the same path | Not measurable yet |
| Arrival time | Label it an estimate without traffic. Set no limit | No timed drives |

**Snap limit.** A higher limit accepts more trips, but that is not a reason to raise it. In the larger box Valhalla's trips passing the Rust checks were 72 at 25 m, 110 at 50 m, 132 at 100 m, 182 at 150 m and 210 at 250 m. The rejected pins are landmark centres: the stadium is 73 m from an open road, the polytechnic 111 m, the cathedral 112 m, the port 214 m and the airport's published position 394 m or more. Nobody is picked up there. The terminal pin is 38 m away in Valhalla and 64 m in the others. The corpus needs kerbside pins before a final limit is chosen.

## Resources

One small region needs about 0.9 GiB of memory to serve Valhalla and Photon, 2 GiB free for a map rebuild, and under 1 GiB of disk after downloads. This is one host with at most four clients, not a capacity plan.

## Evidence still missing

| Missing | Needed |
|---|---|
| Distance accuracy | An independent map with traffic direction, or measured drives |
| Arrival-time accuracy | Timed drives, peak and off-peak |
| Kerbside pickup quality | Checked pins at real pickup places |
| Timed and conditional rules, restrictions through a middle road, private roads | Not audited |
| Whether OpenStreetMap itself is right | Local survey. The audit and the routers read the same map |
| Rules for restricted centre streets | Legal advice on who may drive on permit-only streets |
| Address completeness | An official address list |
| Unreachable places | Only 2 usable cases in the area, both handled |
| Load beyond four clients | A load test on production hardware |

A technical demonstration in Valencia is not approval to operate there. Spanish and Valencian transport licensing, insurance and privacy duties need separate advice.

## Run it again

Start the workflow by hand from the Actions page once it is on `main`, or on a Linux host that can reach Geofabrik:

```sh
export GEO_AREA=valencia GEO_STATE_DIR=/absolute/path/outside/the/checkout
cd infra/geo-experimental
./setup.sh routing && ./setup.sh graphhopper && ./setup.sh photon
./measure.py
```

[The workflow](../../.github/workflows/geo-routing.yml) has the exact audit, comparison and Rust check commands. [Provenance](../../infra/geo-experimental/provenance.md#valencia-inputs) has sources, dates, hashes and licences. The routers use the same map and each engine's car profile: Valhalla `auto`, OSRM's bundled `car.lua`, GraphHopper `car` with turn costs.

## For WP4

- Keep sending Valhalla trips by POST. The fixes are in the graph build, so the request does not change.
- Return the true snap distance. It is the only guard against a pin in the sea or on a runway.
- Give the airport and other large places a chosen pickup point.
- Show the town and the snapped point, and ask the rider to confirm.
- WP4a is in PR #38. WP4b has a [plan](GEO02_WP04B_PLAN.md). WP5 needs separate approval.


---

## Source 2 of 7 — ADR-005 — Geospatial Stack

**Purpose:** Routing architecture decision (experimental use only)  
**Original repository path:** `docs/architecture/decisions/ADR-005-geospatial-stack.md`  
**Pinned source commit:** `c0a6188163e3acd66ff2d6997214156cd19ced5e`  
**Original file blob SHA:** `bd97827805fe44368081eda2c6e6516c2e03d57e`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/c0a6188163e3acd66ff2d6997214156cd19ced5e/docs/architecture/decisions/ADR-005-geospatial-stack.md

# ADR-005 — Geospatial interfaces and candidate stack

Status: **Accepted for experimental development and synthetic demonstrations only**, by the maintainer on 2026-12-31. Not accepted for real journeys, real payments or production. First proposed 2026-12-19. Sources: R01 pp. 40–44; R04 mapping/navigation proposals; HoloHomes README.

## Accepted decision, 2026-12-31

| # | Decision | State today |
|---|---|---|
| 1 | Self-hosted **Valhalla** for routes and **Photon** for addresses, behind the replaceable `Router` and `Geocoder` traits. OSRM stays as a benchmark comparator and possible alternative. GraphHopper is deferred | Adapters in draft PR #38. Not connected to the application |
| 2 | Experimental area **`valencia-city-and-airport`**. Boundary edges count as inside. Check both the requested and the snapped position | Rules built and tested in `huber-geo`. The area is not configured in the Market |
| 3 | **50 m** automatic snap limit. Beyond it, the passenger chooses and confirms a new pickup point, which must itself pass every check. Add kerbside fixtures and designated pickup points for large landmarks, the airport and restricted places | Limit built. Confirmation, fixtures and pickup points not started |
| 4 | **Balanced routing** is the preferred fare policy: the shortest suitable route within 15% of the fastest estimated permitted route. Benchmark it before it is final | Not built or measured. The rule is provisional |
| 5 | **Fixed upfront synthetic quotes.** GPS variation, traffic diversions and driver route changes never raise an accepted fare automatically. A new destination needs a new agreed quote | The Market has one fixed fare. Route quotes are not connected |
| 6 | Targets: routing latency p95 below **200 ms**. Distance error p50 within **3%** and p95 within **10%** | Latency met on one test host for single routes. Distance not measured |
| 7 | **Independent distance accuracy is unmeasured.** The maintainer accepts this for experimental integration only. Arrival times are labelled as estimates without live traffic | Label not built |
| 8 | Add landmark names in several languages. Benchmark road travel-time matrices for driver matching | Not started |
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


---

## Source 3 of 7 — Valencia Trip Dataset

**Purpose:** Per-trip numerical analysis: measured route distances and durations  
**Original repository path:** `docs/development/evidence/geo02-valencia-2026-12-31/trips.csv`  
**Pinned source commit:** `c0a6188163e3acd66ff2d6997214156cd19ced5e`  
**Original file blob SHA:** `794f0dbcbd687ec96ae9117622709a7e3c0e9bbc`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/c0a6188163e3acd66ff2d6997214156cd19ced5e/docs/development/evidence/geo02-valencia-2026-12-31/trips.csv

```csv
trip,cartociudad_m,valhalla_m,osrm_m,graphhopper_m,valhalla_s,osrm_s,graphhopper_s
offshore-destination,,10941,11698,10282,1026,1332,1112
trip-airport-terminal-to-airport,,601,1530,1529,114,199,164
trip-airport-terminal-to-alboraya,,17597,13766,13802,1119,1113,933
trip-airport-terminal-to-arts-and-sciences,,15583,12285,12266,910,873,712
trip-airport-terminal-to-bioparc,,8208,7651,7642,573,493,394
trip-airport-terminal-to-burjassot,,14293,11494,9665,869,852,721
trip-airport-terminal-to-cathedral,,11881,10936,10454,911,856,726
trip-airport-terminal-to-malvarrosa-seafront,,20959,16064,15538,1331,1271,985
trip-airport-terminal-to-manises,,3052,2493,2490,338,173,138
trip-airport-terminal-to-mestalla,,12566,11614,11616,903,847,695
trip-airport-terminal-to-nord-station,,10725,10166,10149,776,758,592
trip-airport-terminal-to-paterna,,6551,6236,5987,728,535,450
trip-airport-terminal-to-polytechnic,,19151,13577,13299,1252,1111,826
trip-airport-terminal-to-port,,18486,17925,16334,1117,1226,1125
trip-airport-terminal-to-serranos-towers,,10328,9772,9757,722,649,543
trip-airport-terminal-to-torrent,,10354,9791,8214,820,674,631
trip-airport-to-airport-terminal,,601,1512,1699,108,229,148
trip-airport-to-alboraya,,18545,14472,14450,1222,1270,1044
trip-airport-to-arts-and-sciences,,16531,13633,13614,1012,1050,808
trip-airport-to-bioparc,,9156,9000,8989,675,669,490
trip-airport-to-burjassot,,15242,10643,9057,972,942,740
trip-airport-to-cathedral,,12829,12284,11801,1013,1033,821
trip-airport-to-malvarrosa-seafront,,21908,17412,16885,1433,1447,1080
trip-airport-to-manises,,4000,3842,3838,440,349,233
trip-airport-to-mestalla,,13514,12963,12964,1006,1024,790
trip-airport-to-nord-station,,11674,11515,11497,878,934,688
trip-airport-to-paterna,,7499,5384,5379,830,624,469
trip-airport-to-polytechnic,,20099,14925,14647,1354,1288,921
trip-airport-to-port,,19434,19274,17682,1219,1402,1221
trip-airport-to-serranos-towers,,11276,11120,11104,825,826,638
trip-airport-to-torrent,,11302,11139,9561,922,850,727
trip-alboraya-to-airport,,21821,14615,14512,1331,1200,937
trip-alboraya-to-airport-terminal,,21563,13943,13813,1276,1104,896
trip-alboraya-to-arts-and-sciences,6159,7168,6929,6930,606,590,459
trip-alboraya-to-bioparc,5808,8510,5989,5980,618,566,441
trip-alboraya-to-burjassot,5746,6115,6143,6133,530,625,497
trip-alboraya-to-cathedral,3654,5735,4327,4327,546,480,386
trip-alboraya-to-malvarrosa-seafront,5267,4283,6086,4278,422,574,478
trip-alboraya-to-manises,10801,12723,12631,11584,831,913,804
trip-alboraya-to-mestalla,3538,3823,3846,3846,350,353,277
trip-alboraya-to-nord-station,4591,6008,5882,4848,505,532,433
trip-alboraya-to-paterna,9585,10038,10058,10044,749,826,685
trip-alboraya-to-polytechnic,,4251,3599,3597,447,414,282
trip-alboraya-to-port,8298,9677,9680,9662,877,997,790
trip-alboraya-to-serranos-towers,3311,5395,4875,4869,471,476,372
trip-alboraya-to-torrent,16995,18899,15008,14633,1050,1174,956
trip-arts-and-sciences-to-airport,,16864,14322,14126,1042,1102,890
trip-arts-and-sciences-to-airport-terminal,,16606,13739,13428,987,1006,849
trip-arts-and-sciences-to-alboraya,6159,7791,7339,7318,629,731,608
trip-arts-and-sciences-to-bioparc,6329,8761,7442,7143,630,591,500
trip-arts-and-sciences-to-burjassot,8453,11564,9562,9408,889,806,664
trip-arts-and-sciences-to-cathedral,3507,4885,4096,4094,435,438,353
trip-arts-and-sciences-to-malvarrosa-seafront,4032,4681,4458,4457,358,474,343
trip-arts-and-sciences-to-manises,16968,14044,11508,11199,802,890,757
trip-arts-and-sciences-to-mestalla,3119,4153,3684,3512,325,292,225
trip-arts-and-sciences-to-nord-station,3042,4354,3842,3547,345,325,281
trip-arts-and-sciences-to-paterna,18602,15901,12926,12767,878,1001,825
trip-arts-and-sciences-to-polytechnic,,4913,4397,4398,422,502,379
trip-arts-and-sciences-to-port,4514,4820,4828,4811,447,607,458
trip-arts-and-sciences-to-serranos-towers,3810,6313,6458,6304,485,548,435
trip-arts-and-sciences-to-torrent,12750,14293,13397,13363,817,995,830
trip-bioparc-to-airport,,8745,8739,8844,616,647,498
trip-bioparc-to-airport-terminal,,8487,8155,8145,560,551,457
trip-bioparc-to-alboraya,5808,8253,7441,7487,668,726,615
trip-bioparc-to-arts-and-sciences,6329,7798,7003,6700,530,520,433
trip-bioparc-to-burjassot,3836,5380,5375,5377,437,484,393
trip-bioparc-to-cathedral,3391,5000,4610,4605,436,470,395
trip-bioparc-to-malvarrosa-seafront,7917,9739,9738,9612,735,884,691
trip-bioparc-to-manises,4982,5925,5925,5916,376,435,365
trip-bioparc-to-mestalla,4785,5686,5288,5448,429,460,377
trip-bioparc-to-nord-station,3287,5520,4884,4584,478,405,313
trip-bioparc-to-paterna,5352,8060,8484,8050,534,629,526
trip-bioparc-to-polytechnic,,7930,7251,7128,657,724,535
trip-bioparc-to-port,15661,11062,11794,10769,893,1028,845
trip-bioparc-to-serranos-towers,3320,3447,3446,3442,248,262,225
trip-bioparc-to-torrent,8580,9225,9220,9197,558,620,528
trip-burjassot-to-airport,,18468,11237,10002,1088,938,735
trip-burjassot-to-airport-terminal,,18211,11075,9896,1033,910,733
trip-burjassot-to-alboraya,5746,6645,6646,6637,569,723,634
trip-burjassot-to-arts-and-sciences,8453,17442,8912,8738,870,828,671
trip-burjassot-to-bioparc,3836,5157,4452,4451,375,418,339
trip-burjassot-to-cathedral,5236,7294,6108,5933,681,714,590
trip-burjassot-to-malvarrosa-seafront,9240,10007,10009,9997,781,911,729
trip-burjassot-to-manises,7509,9370,9253,8076,588,651,556
trip-burjassot-to-mestalla,6109,7771,6842,6836,605,681,541
trip-burjassot-to-nord-station,5899,7338,7325,7330,612,730,575
trip-burjassot-to-paterna,4329,6685,4892,4887,506,521,423
trip-burjassot-to-polytechnic,,8199,7522,7513,702,752,574
trip-burjassot-to-port,20107,20345,13603,12207,1077,1334,1062
trip-burjassot-to-serranos-towers,4643,5741,4944,4769,493,507,419
trip-burjassot-to-torrent,13703,15546,15541,13648,807,984,867
trip-cathedral-to-airport,,11889,11894,11993,956,1044,813
trip-cathedral-to-airport-terminal,,11631,11311,11294,901,948,772
trip-cathedral-to-alboraya,3654,6615,5111,5111,634,715,596
trip-cathedral-to-arts-and-sciences,3507,3811,3807,3806,354,428,332
trip-cathedral-to-bioparc,3391,5009,5013,5009,469,532,424
trip-cathedral-to-burjassot,5236,7177,6971,6966,678,777,629
trip-cathedral-to-malvarrosa-seafront,5328,6768,6577,6325,597,746,565
trip-cathedral-to-manises,10849,9069,9080,9065,716,831,680
trip-cathedral-to-mestalla,1580,1963,1990,1988,248,308,238
trip-cathedral-to-nord-station,1019,1414,1414,1414,211,266,205
trip-cathedral-to-paterna,9919,10291,10334,10325,858,972,790
trip-cathedral-to-polytechnic,,4960,4090,3946,519,586,409
trip-cathedral-to-port,6512,7284,8598,7276,708,936,723
trip-cathedral-to-serranos-towers,608,3881,3880,3879,393,494,398
trip-cathedral-to-torrent,10894,11254,11261,11232,830,998,802
trip-malvarrosa-seafront-to-airport,,20387,17404,16675,1314,1356,1055
trip-malvarrosa-seafront-to-airport-terminal,,20130,16820,15977,1259,1260,1014
trip-malvarrosa-seafront-to-alboraya,5267,5834,5833,5830,491,620,539
trip-malvarrosa-seafront-to-arts-and-sciences,4032,5045,4914,4913,388,440,345
trip-malvarrosa-seafront-to-bioparc,7917,9241,8602,8589,697,825,635
trip-malvarrosa-seafront-to-burjassot,9240,9608,9606,9595,751,886,713
trip-malvarrosa-seafront-to-cathedral,5328,6045,6044,6038,522,640,508
trip-malvarrosa-seafront-to-manises,14076,16215,14590,13748,1052,1144,922
trip-malvarrosa-seafront-to-mestalla,3845,4133,4135,4131,326,402,308
trip-malvarrosa-seafront-to-nord-station,5657,6319,6923,6096,481,579,447
trip-malvarrosa-seafront-to-paterna,12860,13530,13521,13505,971,1088,901
trip-malvarrosa-seafront-to-polytechnic,,2956,2956,2953,284,347,268
trip-malvarrosa-seafront-to-port,4732,5381,5392,5379,518,624,482
trip-malvarrosa-seafront-to-serranos-towers,5378,7457,7476,7478,571,730,565
trip-malvarrosa-seafront-to-torrent,22025,17816,16792,15915,1090,1276,1044
trip-manises-to-airport,,3744,3738,3850,432,400,275
trip-manises-to-airport-terminal,,3486,3155,3151,377,304,235
trip-manises-to-alboraya,10801,12621,12812,12600,822,1044,905
trip-manises-to-arts-and-sciences,16968,13170,12671,10432,752,888,828
trip-manises-to-bioparc,4982,6787,6786,5099,455,541,484
trip-manises-to-burjassot,7509,9317,8983,7377,573,716,591
trip-manises-to-cathedral,10849,10459,10070,8397,793,905,806
trip-manises-to-malvarrosa-seafront,14076,15983,16175,13404,1034,1232,1101
trip-manises-to-mestalla,11723,11145,10748,9239,786,896,787
trip-manises-to-nord-station,7355,9304,9301,8315,658,806,708
trip-manises-to-paterna,3617,3917,3724,3699,394,398,321
trip-manises-to-polytechnic,,14175,13688,10920,955,1072,946
trip-manises-to-port,15902,17065,17060,14500,999,1274,1240
trip-manises-to-serranos-towers,10257,8906,8906,7234,605,698,636
trip-manises-to-torrent,6330,9743,7898,6787,712,671,620
trip-mestalla-to-airport,,13414,13082,13007,967,1035,830
trip-mestalla-to-airport-terminal,,13156,12499,12309,911,939,789
trip-mestalla-to-alboraya,3538,4316,4314,4160,392,492,432
trip-mestalla-to-arts-and-sciences,3119,4233,3649,3649,338,315,235
trip-mestalla-to-bioparc,4785,5511,4799,4792,413,460,350
trip-mestalla-to-burjassot,6109,8090,6474,6469,652,602,494
trip-mestalla-to-cathedral,1580,1939,1938,1937,222,255,206
trip-mestalla-to-malvarrosa-seafront,3845,4470,4473,4469,355,451,327
trip-mestalla-to-manises,11723,10594,10268,10080,727,823,697
trip-mestalla-to-nord-station,1967,2995,2602,2599,233,258,207
trip-mestalla-to-paterna,10793,10680,9838,9828,797,797,654
trip-mestalla-to-polytechnic,,2661,1986,1984,277,291,171
trip-mestalla-to-port,5727,6847,6632,6612,627,786,590
trip-mestalla-to-serranos-towers,1756,3870,3370,3365,299,344,264
trip-mestalla-to-torrent,12135,13893,12449,12418,909,990,805
trip-nord-station-to-airport,,10496,10502,10601,763,801,625
trip-nord-station-to-airport-terminal,,10239,9919,9903,708,705,585
trip-nord-station-to-alboraya,4591,6793,6478,6474,596,709,610
trip-nord-station-to-arts-and-sciences,3042,4440,4434,3999,330,358,335
trip-nord-station-to-bioparc,3287,3616,3622,3618,276,289,236
trip-nord-station-to-burjassot,5899,5784,6320,5781,485,599,485
trip-nord-station-to-cathedral,1019,1728,1706,1705,251,325,248
trip-nord-station-to-malvarrosa-seafront,5657,7948,7955,7055,604,757,593
trip-nord-station-to-manises,7355,7677,7688,7674,523,588,492
trip-nord-station-to-mestalla,1967,4727,3784,2657,380,366,279
trip-nord-station-to-paterna,7928,8898,8890,8886,665,750,619
trip-nord-station-to-polytechnic,,6140,5468,4616,525,598,451
trip-nord-station-to-port,6399,8464,9225,7809,715,866,746
trip-nord-station-to-serranos-towers,1473,2489,2488,2487,200,250,210
trip-nord-station-to-torrent,10168,9861,9869,9841,637,755,614
trip-paterna-to-airport,,13587,5823,5764,961,727,513
trip-paterna-to-airport-terminal,,13329,5662,5659,906,698,512
trip-paterna-to-alboraya,9585,10451,10446,10433,760,942,813
trip-paterna-to-arts-and-sciences,18602,16065,11842,11775,830,946,777
trip-paterna-to-bioparc,5352,6589,6588,6586,430,491,401
trip-paterna-to-burjassot,4329,4198,4194,4191,370,427,332
trip-paterna-to-cathedral,9919,9692,8977,8970,778,848,697
trip-paterna-to-malvarrosa-seafront,12860,13814,13809,13138,972,1130,934
trip-paterna-to-manises,3617,4034,3839,3838,430,440,334
trip-paterna-to-mestalla,10793,11578,10132,9812,796,835,678
trip-paterna-to-nord-station,7928,9736,9723,9724,709,830,674
trip-paterna-to-polytechnic,,12005,11322,10654,893,970,779
trip-paterna-to-port,18301,18969,18957,15244,1037,1308,1169
trip-paterna-to-serranos-towers,9327,8139,7813,7807,590,641,526
trip-paterna-to-torrent,9571,14170,14160,10995,767,914,748
trip-polytechnic-to-airport,,15256,15047,15143,1181,1314,1018
trip-polytechnic-to-airport-terminal,,14998,14464,14445,1125,1218,977
trip-polytechnic-to-alboraya,,4090,4086,4086,433,565,485
trip-polytechnic-to-arts-and-sciences,,5734,5614,5614,524,594,437
trip-polytechnic-to-bioparc,,7497,6856,6845,639,770,581
trip-polytechnic-to-burjassot,,7863,7859,7851,693,831,659
trip-polytechnic-to-cathedral,,4301,4298,4294,464,585,454
trip-polytechnic-to-malvarrosa-seafront,,4625,4629,3908,443,568,387
trip-polytechnic-to-manises,,14471,12234,12216,994,1101,885
trip-polytechnic-to-mestalla,,2389,2388,2387,268,347,253
trip-polytechnic-to-nord-station,,4574,4567,4564,423,536,410
trip-polytechnic-to-paterna,,11786,11774,11762,913,1033,847
trip-polytechnic-to-port,,8243,8223,7489,795,992,740
trip-polytechnic-to-serranos-towers,,5712,5729,5734,513,675,511
trip-polytechnic-to-torrent,,20647,14414,14383,1213,1268,1007
trip-port-to-airport,,19592,19592,17725,1217,1540,1265
trip-port-to-airport-terminal,,19335,19009,17027,1162,1444,1225
trip-port-to-alboraya,8298,10486,10247,10244,936,1200,971
trip-port-to-arts-and-sciences,4514,5309,5304,5067,510,632,464
trip-port-to-bioparc,15628,13824,11044,10742,868,1106,876
trip-port-to-burjassot,20074,20901,12759,12751,1117,1317,1028
trip-port-to-cathedral,6512,8235,7698,7652,772,953,730
trip-port-to-malvarrosa-seafront,4732,5816,5803,5805,581,752,546
trip-port-to-manises,15869,16773,16778,14798,977,1327,1132
trip-port-to-mestalla,5727,7510,7286,6855,689,807,588
trip-port-to-nord-station,6399,7705,7444,7146,682,840,657
trip-port-to-paterna,18268,18617,18616,16110,1067,1427,1189
trip-port-to-polytechnic,,7608,7370,7367,729,927,699
trip-port-to-serranos-towers,6805,9664,9654,9646,822,1059,799
trip-port-to-torrent,18334,17021,17030,16993,992,1359,1074
trip-serranos-towers-to-airport,,12040,12040,12138,866,1004,771
trip-serranos-towers-to-airport-terminal,,11782,11457,11440,811,908,730
trip-serranos-towers-to-alboraya,3311,4304,4148,4146,397,478,424
trip-serranos-towers-to-arts-and-sciences,3810,3972,3968,3968,276,320,251
trip-serranos-towers-to-bioparc,3320,4138,3929,3923,313,394,291
trip-serranos-towers-to-burjassot,4643,6193,5604,5600,516,536,435
trip-serranos-towers-to-cathedral,608,1553,1164,1163,188,207,171
trip-serranos-towers-to-malvarrosa-seafront,5378,6291,6292,6140,488,621,477
trip-serranos-towers-to-manises,10257,9220,9226,9211,626,791,638
trip-serranos-towers-to-mestalla,1756,2238,1842,2006,181,198,152
trip-serranos-towers-to-nord-station,1473,2072,2921,2072,230,272,239
trip-serranos-towers-to-paterna,9327,9307,8967,8959,696,732,595
trip-serranos-towers-to-polytechnic,,4483,3805,3656,409,462,322
trip-serranos-towers-to-port,6805,7615,8759,7438,645,828,643
trip-serranos-towers-to-torrent,10991,12520,12521,12259,808,977,790
trip-torrent-to-airport,,11743,10670,9525,963,937,765
trip-torrent-to-airport-terminal,,11485,10087,8826,908,841,724
trip-torrent-to-alboraya,16995,20051,15179,14910,1148,1341,1124
trip-torrent-to-arts-and-sciences,12750,13598,13109,12389,765,928,787
trip-torrent-to-bioparc,8580,9474,9064,8750,597,720,586
trip-torrent-to-burjassot,13703,16748,13133,12819,898,1102,905
trip-torrent-to-cathedral,10894,13147,12349,11122,935,1084,847
trip-torrent-to-malvarrosa-seafront,22025,18280,17567,16206,1123,1402,1106
trip-torrent-to-manises,6330,7840,7832,6573,672,631,568
trip-torrent-to-mestalla,12135,13833,12298,12285,927,1047,816
trip-torrent-to-nord-station,10168,10845,10831,10818,732,923,713
trip-torrent-to-paterna,9571,14464,12859,9866,848,998,880
trip-torrent-to-polytechnic,,18511,13983,13968,1187,1278,947
trip-torrent-to-port,18367,16517,16516,16498,1037,1342,1138
trip-torrent-to-serranos-towers,10991,11594,11185,10865,747,877,734
```


---

## Source 4 of 7 — Valencia Benchmark Summary

**Purpose:** Machine-readable provider performance and comparison evidence  
**Original repository path:** `docs/development/evidence/geo02-valencia-2026-12-31/summary.json`  
**Pinned source commit:** `c0a6188163e3acd66ff2d6997214156cd19ced5e`  
**Original file blob SHA:** `997545da25ad8ac1678419066c0acc798f245501`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/c0a6188163e3acd66ff2d6997214156cd19ced5e/docs/development/evidence/geo02-valencia-2026-12-31/summary.json

```json
{
 "routers": {
  "run": "https://github.com/ConorTttttt/Huber/actions/runs/53014024588",
  "commit": "78103db",
  "host": "GitHub ubuntu-24.04 runner, AMD EPYC 7763, 4 CPUs, 16 GB, Docker 28.0.4",
  "area": "valencia",
  "host_cpus": 4,
  "results": [
   {
    "service": "valhalla",
    "first_start_to_answer_s": 82.44,
    "image": "ghcr.io/valhalla/valhalla:3.9.3@sha256:cf618ccafdead96829282acc81a70aa00947c2f28ddcf118f0194acf2fbc7e9d",
    "engine_version": "3.9.3",
    "pbf_sha256": "ac0959b9ec79fd317e3349edca0687445a90d7bd13fc0e0a6fc52c7c0fc8bc27",
    "dataset_version": "geofabrik-valencia-261201",
    "serial": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 19.803547,
      "p95": 29.543567,
      "p99": 34.202304,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9940923750646,
      "p50": 21.804537162232194,
      "p95": 394.3119127141453,
      "p99": 394.3119127141453,
      "samples": 482
     },
     "max_route_latency_ms": 36.981553,
     "unstable": 0
    },
    "concurrent4": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 47.548501,
      "p95": 80.996958,
      "p99": 88.879169,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9940923750646,
      "p50": 21.804537162232194,
      "p95": 394.3119127141453,
      "p99": 394.3119127141453,
      "samples": 482
     },
     "max_route_latency_ms": 114.356075,
     "unstable": 0
    },
    "legality": {
     "FAILED": 0,
     "PASSED": 202,
     "SKIPPED": 0,
     "UNEXECUTED": 0
    },
    "coordinates_in_logs": false,
    "memory_after_load": "338.4MiB / 2GiB",
    "peak_memory_bytes": 1759051776,
    "data_volume_kib": 223116,
    "frozen": {
     "error": "transport/TIMEOUT",
     "route_returned": false,
     "latency_ms": 2000.6
    },
    "killed": {
     "error": "transport/CONNECTION_REFUSED",
     "route_returned": false,
     "latency_ms": 1.3
    },
    "restart_after_kill_to_answer_s": 0.77,
    "serving_peak_memory_bytes": 487718912
   },
   {
    "service": "osrm",
    "osrm_build_s": 94.48,
    "osrm_build_peak_bytes": 1249402880,
    "first_start_to_answer_s": 0.69,
    "image": "ghcr.io/project-osrm/osrm-backend:v26.11.0-debian@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b",
    "engine_version": "26.11.0",
    "pbf_sha256": "ac0959b9ec79fd317e3349edca0687445a90d7bd13fc0e0a6fc52c7c0fc8bc27",
    "dataset_version": "geofabrik-valencia-261201",
    "serial": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 2.143674,
      "p95": 3.017109,
      "p99": 3.322319,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9606096113191,
      "p50": 21.804537162232194,
      "p95": 461.4314122671862,
      "p99": 461.4314122671862,
      "samples": 482
     },
     "max_route_latency_ms": 27.666641,
     "unstable": 0
    },
    "concurrent4": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 6.503957,
      "p95": 10.868431,
      "p99": 27.607966,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9606096113191,
      "p50": 21.804537162232194,
      "p95": 461.4314122671862,
      "p99": 461.4314122671862,
      "samples": 482
     },
     "max_route_latency_ms": 34.951564,
     "unstable": 0
    },
    "legality": {
     "FAILED": 0,
     "PASSED": 202,
     "SKIPPED": 0,
     "UNEXECUTED": 0
    },
    "coordinates_in_logs": false,
    "memory_after_load": "242.7MiB / 2GiB",
    "peak_memory_bytes": 255000576,
    "data_volume_kib": 364124,
    "frozen": {
     "error": "transport/TIMEOUT",
     "route_returned": false,
     "latency_ms": 2000.7
    },
    "killed": {
     "error": "transport/CONNECTION_REFUSED",
     "route_returned": false,
     "latency_ms": 1.3
    },
    "restart_after_kill_to_answer_s": 0.59,
    "serving_peak_memory_bytes": 254488576
   },
   {
    "service": "graphhopper",
    "first_start_to_answer_s": 139.49,
    "image": "docker.io/library/eclipse-temurin:21.0.11_10-jre-noble@sha256:b251c6e60516a48d6511a33b9afc2f8b1a427e53a598b16c1f29390c9bf916bd",
    "engine_version": "11.2",
    "pbf_sha256": "ac0959b9ec79fd317e3349edca0687445a90d7bd13fc0e0a6fc52c7c0fc8bc27",
    "dataset_version": "geofabrik-valencia-261201",
    "serial": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 4.234997,
      "p95": 6.271294,
      "p99": 8.050171,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9940923750646,
      "p50": 21.718728318225466,
      "p95": 461.4314122671862,
      "p99": 461.4314122671862,
      "samples": 482
     },
     "max_route_latency_ms": 25.281909,
     "unstable": 0
    },
    "concurrent4": {
     "counts": {
      "FAILED": 90,
      "PASSED": 633,
      "SKIPPED": 0,
      "UNEXECUTED": 0
     },
     "successful_route_latency_ms": {
      "p50": 9.810109,
      "p95": 19.588181,
      "p99": 29.296048,
      "samples": 630
     },
     "snap_distance_m": {
      "max": 1089.9940923750646,
      "p50": 21.718728318225466,
      "p95": 461.4314122671862,
      "p99": 461.4314122671862,
      "samples": 482
     },
     "max_route_latency_ms": 36.054949,
     "unstable": 0
    },
    "legality": {
     "FAILED": 0,
     "PASSED": 202,
     "SKIPPED": 0,
     "UNEXECUTED": 0
    },
    "coordinates_in_logs": false,
    "memory_after_load": "950.2MiB / 2GiB",
    "peak_memory_bytes": 1133510656,
    "data_volume_kib": 131168,
    "frozen": {
     "error": "transport/TIMEOUT",
     "route_returned": false,
     "latency_ms": 2000.6
    },
    "killed": {
     "error": "transport/CONNECTION_REFUSED",
     "route_returned": false,
     "latency_ms": 1.4
    },
    "restart_after_kill_to_answer_s": 3.06,
    "serving_peak_memory_bytes": 476098560
   }
  ]
 },
 "photon": {
  "host": "cloud container, 4 CPUs, 15 GiB, Docker 29.10.2",
  "area": "valencia",
  "host_cpus": 4,
  "results": [
   {
    "service": "photon",
    "first_start_to_answer_s": 5.67,
    "image": "docker.io/library/eclipse-temurin:21.0.11_10-jre-noble@sha256:b251c6e60516a48d6511a33b9afc2f8b1a427e53a598b16c1f29390c9bf916bd",
    "engine_version": "1.3.0",
    "dataset_version": "photon-dump-spain-release-261220-valencia",
    "lookups": {
     "cases": 26,
     "passed": 25,
     "stable": true,
     "latency_ms": {
      "reverse": {
       "p50": 18.136608,
       "p95": 57.265633,
       "p99": 57.265633,
       "samples": 12
      },
      "search": {
       "p50": 18.853755,
       "p95": 74.031261,
       "p99": 136.817032,
       "samples": 66
      }
     },
     "failed": {
      "landmark-arts-english": "NOT_FOUND"
     }
    },
    "coordinates_in_logs": false,
    "memory_after_load": "398.7MiB / 3GiB",
    "peak_memory_bytes": 431890432,
    "data_volume_kib": 43328,
    "restart_after_kill_to_answer_s": 5.45
   }
  ]
 }
}
```


---

## Source 5 of 7 — Existing Rust Fare Logic

**Purpose:** Current implementation compatibility and monetary rounding rules  
**Original repository path:** `crates/huber-core/src/fare.rs`  
**Pinned source commit:** `8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e`  
**Original file blob SHA:** `40778d48fc90ab6726e832cc2822a5175147092f`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e/crates/huber-core/src/fare.rs

```rust
//! All charges are non-negative minor units. Round each component half up.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type MarketplaceId = u64;
pub type AccountingAllianceId = u64;
pub type PriceSheetId = u64;
pub type PriceSheetVersion = u64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentUnit {
    pub index: u16,
    pub decimals: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServiceUnit {
    pub index: u16,
    /// Metres or seconds per billing unit, depending on the rate.
    pub size: u32,
    pub rate: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PriceSheet {
    pub market: MarketplaceId,
    pub alliance: AccountingAllianceId,
    pub id: PriceSheetId,
    pub version: PriceSheetVersion,
    pub payment: PaymentUnit,
    pub distance: ServiceUnit,
    pub travel: ServiceUnit,
    pub waiting: ServiceUnit,
    pub base: u32,
    pub minimum: u32,
    pub fee_bps: u16,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct MeteredService {
    pub metres: u32,
    pub travel_seconds: u32,
    pub billable_wait_seconds: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FareBreakdown {
    pub driver: u64,
    pub cooperative: u64,
    pub total: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FareQuote {
    pub sheet: PriceSheet,
    pub estimate: MeteredService,
    pub fare: FareBreakdown,
}

#[derive(Debug, PartialEq)]
pub enum FareError {
    InvalidSheet,
    Overflow,
}

impl PriceSheet {
    pub fn quote(self, estimate: MeteredService) -> Result<FareQuote, FareError> {
        let units = [self.distance, self.travel, self.waiting];
        if self.payment.decimals > 18
            || self.fee_bps > 10_000
            || units
                .iter()
                .any(|u| u.size == 0 || u.index == self.payment.index)
            || self.distance.index == self.travel.index
            || self.distance.index == self.waiting.index
            || (self.travel.index == self.waiting.index && self.travel.size != self.waiting.size)
        {
            return Err(FareError::InvalidSheet);
        }
        // Three u32 products and the basis-point multiplier fit in u128.
        let quantities = [
            estimate.metres,
            estimate.travel_seconds,
            estimate.billable_wait_seconds,
        ];
        let mut subtotal = u128::from(self.base);
        for (u, quantity) in units.into_iter().zip(quantities) {
            let size = u128::from(u.size);
            subtotal += (u128::from(quantity) * u128::from(u.rate) + size / 2) / size;
        }
        let driver = subtotal.max(u128::from(self.minimum));
        let cooperative = (driver * u128::from(self.fee_bps) + 5000) / 10000;
        let total = u64::try_from(driver + cooperative).map_err(|_| FareError::Overflow)?;
        Ok(FareQuote {
            sheet: self,
            estimate,
            fare: FareBreakdown {
                driver: driver as u64,
                cooperative: cooperative as u64,
                total,
            },
        })
    }
}

impl PaymentUnit {
    /// Proposed Unyt payment component only. No service indexes or signed inputs.
    pub fn unit_map(self, minor: u64) -> Result<BTreeMap<String, String>, FareError> {
        if self.decimals > 18 {
            return Err(FareError::InvalidSheet);
        }
        let scale = 10u64.pow(self.decimals.into());
        let amount = if scale == 1 {
            minor.to_string()
        } else {
            format!(
                "{}.{:0width$}",
                minor / scale,
                minor % scale,
                width = self.decimals as usize
            )
        };
        Ok(BTreeMap::from([(self.index.to_string(), amount)]))
    }
}
```


---

## Source 6 of 7 — R05 — Geospatial Architecture Research

**Purpose:** Prior routing, geocoding and ETA research context  
**Original repository path:** `docs/research/reports/Huber R05 Geospatial Architecture Research.md`  
**Pinned source commit:** `8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e`  
**Original file blob SHA:** `2fc10bd83c5035b6b28bc6e41e1542d43ef59cc8`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e/docs/research/reports/Huber%20R05%20Geospatial%20Architecture%20Research.md

# **Huber R05 — Geospatial Routing, Geocoding and ETA Engineering Research**

**Research date:** 31 December 2026 · **Repository:** https\://github.com/ConorTttttt/Huber · **Target milestone:** GEO-02 (Road Routing, Geocoding and ETA) · **Epistemic convention:** Every major claim is tagged as VERIFIED SOURCE FACT, REPOSITORY OBSERVATION, EMPIRICALLY MEASURED RESULT, ESTIMATE, ENGINEERING RECOMMENDATION, or UNVERIFIED ASSUMPTION. No unexecuted benchmark figures are fabricated.  
For Huber's next milestone (**GEO-02**), the engineering team should adopt a **self-hosted Valhalla 3.8.3 (MIT) \+ regional Photon 1.3.0 (Apache-2.0, OpenSearch) \+ MapLibre / Protomaps PMTiles (BSD-2/BSD-3)** geospatial stack operated behind the Rust Market's Router and Geocoder ports, starting with **Lancaster, England** as the sole controlled benchmark area and treating **Option A (Minimal Experimental Stack)** as the immediate build target leading into **Option B (Local Marketplace Technical Beta)**. This recommendation directly unblocks GEO-02 Work Package 3 (provider selection and ADR-005 update) while respecting the existing Rust boundary in crates/huber-geo (PR \#23), the contract discipline from PR \#18, and the privacy invariants established in R01–R04.  
Three explicit caveats bound this recommendation. First, direct repository inspection in this research environment was limited to the supplied project documents (ADR-005-geospatial-stack.md.txt, GEOSPATIAL\_DISCOVERY.md.txt, GEO-02.md.txt), the PR \#17 review summary (GEO02\_PACK\_REVIEW.md and MANIFEST.json), and the PR \#23 description for crates/huber-geo; files such as AGENTS.md, ADR-003-location-privacy.md, crates/huber-core/src/fare.rs, crates/int01/src/authority.rs, src/services/booking.ts, and fixtures/lancaster.json were not directly readable and are flagged where relevant. Second, no live routing engine, geocoding index, container stack, or Lancaster drive test was executed here; all performance thresholds are stated as reproducible test protocols and target acceptance criteria rather than measured results. Third, because open-source OpenStreetMap (OSM) extracts lack commercial live-traffic feeds, deterministic road-graph ETAs must be framed honestly to passengers as traffic-unaware estimates until empirical speed profiles or a licensed traffic overlay are validated.

## **1\. Executive summary and ranked recommendations**

The six ranked recommendations below prioritise replaceable interfaces, minimal operational footprint, strict location privacy, and measurable validation before real-device deployment.

| Rank | Recommendation | Label | Rationale and Primary Evidence | Immediate Action / Gate |
| :---- | :---- | :---- | :---- | :---- |
| **1** | **Select Valhalla 3.8.3 (MIT) as primary self-hosted routing engine**; keep OSRM v26.11.0 (BSD-2) as high-QPS matrix fallback | ENGINEERING RECOMMENDATION | Native dynamic runtime costing, tiled hierarchical graphs for low-RAM regional extracts, turn penalties, alternatives, matrices, and Meili HMM map matching in one MIT-licensed binary. Rust tile server valhalla/rati is also available in the Valhalla organisation. | Benchmark against OSRM v26.11.0 and GraphHopper 11.2 on 100+ directed Lancaster journeys before closing ADR-005. |
| **2** | **Select self-hosted regional Photon 1.3.0 (Apache-2.0) for autocomplete/search**; pair with Nominatim 5.2+/5.3+ during index builds if building entrances are needed | ENGINEERING RECOMMENDATION | Photon 1.3.0 (2026-08-07) runs on OpenSearch (Elasticsearch removed in 1.0.0), improved optional-space/dash postcode search and computed postcodes, and has weekly country dumps via GraphHopper. Nominatim 5.2.0+ added building/area entrances. | Confirm UK postcode and Lancaster entrance recall in WP2/WP3; never direct app traffic to public nominatim.openstreetmap.org or photon.komoot.io. |
| **3** | **Use Lancaster, England as the sole initial benchmark area** | ENGINEERING RECOMMENDATION | Existing synthetic fixtures (fixtures/lancaster.json) and PR \#23 quoting tests (5,200 m, 840 s → 1295 minor units) already target Lancaster. Keep Paris strictly segregated as a secondary sanity dataset. | Maintainer must freeze an authorised, reproducible Lancaster (+ Morecambe boundary decision) GeoJSON polygon before running WP2. |
| **4** | **Retain Rust Market as sole quote/booking authority via crates/huber-geo (PR \#23)** | ENGINEERING RECOMMENDATION | Preserves architectural invariants 1, 4, 5, and 6: browsers never price trips, failures fail visibly without straight-line fallback, and provider outputs are normalised into exact integer metres and seconds. | Merge PR \#18 (contract) and PR \#23 (huber-geo) after AUTH-01 PRs \#14/\#16 settle workspace boundaries. |
| **5** | **Retain in-memory H3 Res-8 (h3o 0.11.2, BSD-3) for single-city pilot discovery**; defer Valkey 9.2 until multi-process or multi-host scaling | ENGINEERING RECOMMENDATION | h3o 0.11.2 is already locked in Cargo, handles pentagons and spherical Haversine distance natively, and avoids unnecessary operational dependencies during single-city beta. | Introduce Valkey 9.2 (BSD-3) strictly as an ephemeral AP presence store (30 s TTL)—never as a linearizable booking lock. |
| **6** | **Implement Option A first (reproducible experimental stack), evolving into Option B (local technical beta)** | ENGINEERING RECOMMENDATION | Avoids premature multi-market federation (Option C) and avoids leaking user search/route intent to third-party APIs. One Hetzner CX33 (4 vCPU, 8 GB RAM, 80 GB NVMe, €8.99/mo incl. IPv4, excl. VAT) or CAX21 (€10.99/mo) provides a low-cost EU beta host. | Execute physical drive calibration before displaying minute-level ETAs to real passengers. |

## **2\. Huber's current architecture and integration gaps**

Huber remains a synthetic, single-machine alpha whose booking authority resides strictly inside the Rust Market. Distinguishing merged baseline functionality from unmerged draft PRs prevents accidental overwrites and keeps GEO-02 aligned with AUTH-01 ownership boundaries.

### **2.1 Verified repository state vs. draft PR work**

| Component / Artifact | Status | Label | Key Technical Details & Constraints |
| :---- | :---- | :---- | :---- |
| **GEO-01 In-memory driver discovery** (docs/architecture/GEOSPATIAL\_DISCOVERY.md) | Implemented on baseline (synthetic demo) | REPOSITORY OBSERVATION | Uses h3o 0.11.2 (BSD-3-Clause) at H3 Resolution 8 behind PresenceStore in crates/int01/src/lib.rs. Enforces finite coords, exclusive 30 s TTL (sample\_ts \+ 30), monotonic sequence watermarks, expanding ring disk (2 \+ ceil(r/400) rings), and ascending metres → newest sample → lowest driver ID ranking. Generic cap is 20 km; service searches 1, 2, 4, 8 km for 3 drivers. |
| **Booking authority & Holochain boundary** | Implemented on baseline (synthetic alpha) | REPOSITORY OBSERVATION | Only Rust Market confirms bookings and holds reservations; spatial index, coordinates, and candidates stay out of SQLite checkpoints, durable outcomes, browser journals, and the public DHT. Confirmed holds survive location loss; reassignment uses a new explicit request. |
| **docs/architecture/decisions/ADR-005-geospatial-stack.md** | Proposed / pending R05 (2026-12-19) | REPOSITORY OBSERVATION | Introduces DiscoveryPort and RoutingPort; lists H3/h3o, in-memory/Valkey, MapLibre, Protomaps, Valhalla, OSRM, GraphHopper, S2/geohash as candidates. Gates provider selection on R05 plus benchmark tests. |
| **docs/development/specs/GEO-02.md** | Proposed spec (depends on MAIN-01; M9) | REPOSITORY OBSERVATION | Defines Market-owned Router::route(from, to) and Geocoder::search(text, area)/reverse(point), recorded CI adapter, fail-visible semantics, MeteredService/PriceSheet reuse, and proposed v3 private route commitment (SHA-256(salt \|\| canonical\_route)). |
| **PR \#17 — GEO02\_PACK\_REVIEW.md & MANIFEST.json** | Draft review PR | REPOSITORY OBSERVATION | Statically reviews 14 inline Gemini sections against main and draft PRs \#13/\#14. Notes 0 imported original byte streams (null SHA-256 values) and flags the missing authorised Lancaster boundary plus Market quote and v2 agreement constraints. |
| **PR \#23 — crates/huber-geo** | Draft / open PR (base main at 9e2229e) | REPOSITORY OBSERVATION | Implements WP1 rules layer as an isolated crate (nothing calls it yet). Includes Router/Geocoder traits, recorded adapters, strict decoding of PR \#18 messages, exact decimal-text ceiling rounding to integer metres/seconds, and quote\_route validating market, service area, identical endpoints, snap distance (1% \+ 1 m), and geometry-to-snapped-point continuity. |
| **PR \#18 (contract), PR \#19, PR \#15, PR \#22** | Referenced draft PRs (contents not directly accessible here) | UNVERIFIED ASSUMPTION / REPOSITORY OBSERVATION | PR \#23 copies two sample files from PR \#18 commit d3dec87 and confirms git merges cleanly one-at-a-time with \#14, \#15, \#16, \#18, and \#19. PR \#22 was not present in the provided records and must be checked directly on GitHub before merging. |
| **Directly unread baseline files** | Not available in this environment | UNVERIFIED ASSUMPTION | AGENTS.md, ADR-003-location-privacy.md, crates/huber-core/src/fare.rs, crates/int01/src/authority.rs, src/services/booking.ts, and fixtures/lancaster.json require local verification before code edits. |

### **2.2 Key integration gaps identified**

Six concrete gaps separate Huber's current synthetic alpha from real road-aware quoting. First, there is no live routing/geocoding adapter or HTTP facade: crates/huber-geo (PR \#23) runs strictly on recorded fixtures, src/services/booking.ts retains an unused GeoPorts sketch, and the UI only consumes BookingPortV1 rankings across four fixed places at a fixed fare. Second, the authorised Lancaster boundary and snap limit remain unratified; both PR \#17 and PR \#23 note that the test polygon and 50 m snap-distance cap are invented placeholders awaiting maintainer sign-off. Third, GEO-01 still ranks drivers by ascending spherical Haversine metres, which ignores rivers (such as the River Lune in Lancaster), one-way city-centre loops, and road access barriers.  
Fourth, existing v2 agreements do not bind a canonical route digest, so a signed agreement cannot cryptographically prove the destination or quoted route; introducing v3 terms remains a WP5 change that alters the Holochain DNA hash while keeping historical v2 verification intact. Fifth, PR \#23 enforces three checks stricter than PR \#18's reference schema—rejecting requested-to-snapped drift exceeding 1% \+ 1 m, rejecting snapped road points outside the service area even when the requested point is inside, and refusing whole-number JSON floats written as 5200.0—which live adapters must normalise strictly. Sixth, root Cargo.toml and Cargo.lock fall under AUTH-01 ownership (PRs \#13, \#14, \#16), so wiring huber-geo into crates/int01 must wait for PRs \#14 and \#16 to merge.

## **3\. Ride-hailing geospatial architecture and data flows**

### **3.1 Adaptation of contemporary industry patterns**

Published engineering disclosures from incumbent ride-hailing platforms establish a consistent separation between **volatile spatial indexing** (AP, high-write, short-TTL) and **authoritative booking/fulfillment state** (CP, strongly consistent). Huber does not need to replicate centralised corporate clouds; it should adapt these bounded algorithms inside its hybrid Rust Market and Holochain architecture.

| Technical Problem | Documented Incumbent Practice | Publicly Documented vs. Inferred | Adaptation for Huber's Hybrid Architecture |
| :---- | :---- | :---- | :---- |
| **Spatial indexing & availability** | Uber uses **H3** hexagonal grids; Gojek uses **S2** cells; Namma Yatri uses **Redis Geo**. | Documented (VERIFIED SOURCE FACT via R01). | Keep **H3 Res-8** (h3o 0.11.2) in RAM for pilot, or ephemeral **Valkey 9.2** (BSD-3) when scaling horizontally. Zero DHT writes. |
| **Candidate discovery & ETA matrix** | Multi-stage funnel: coarse spatial cell filter (sub-10 ms) → top-K (e.g., K ≤ 12\) Haversine pre-filter → road-network 1-to-K travel-time matrix. | Documented pattern (VERIFIED SOURCE FACT via R01). | Keep GEO-01 H3 disk search as Stage 1 pre-filter; add Valhalla /sources\_to\_targets matrix for top-K candidates in MATCH-01. |
| **Matching & reassignment** | Grab (IKM), Lyft (Hungarian), DiDi (RL+KM), Uber (batched bipartite matching), Gojek (Jaeger); sequential 15–20 s exclusive offers with per-request exclusion sets. | Documented (VERIFIED SOURCE FACT via R01). | Pilot with sequential exclusive offers ranked by ETA plus bounded fairness credit; upgrade to pathfinding::kuhn\_munkres above \~300 active drivers. |
| **ETA prediction** | Uber **DeepETA** uses a linear-transformer ML post-processor atop shortest-path road-graph ETAs (replacing XGBoost). | Documented (VERIFIED SOURCE FACT via secondary summary citing Uber blog). | Without fleet telemetry or live traffic, start with deterministic Valhalla road-graph duration plus a transparent uncertainty note; add time-of-day speed profiles once empirical data exist. |
| **Pickup-point selection** | Commercial apps combine GPS fixes with POI/entrance snapping and explicit pin-drag confirmation to mitigate urban-canyon multipath drift (up to 53 m). | Documented (VERIFIED SOURCE FACT via R01). | Model four distinct coordinates: requested, geocoded, selected\_pickup, and snapped\_routable (Section 5.2). |
| **Route-based pricing** | Deterministic tariff applied to road-network distance and duration (base \+ d \* rate \+ t \* rate) bound to policy version. | Documented (VERIFIED SOURCE FACT via R01). | Normalise provider output to integer metres/seconds in huber-geo and pass directly into existing PriceSheet::quote(). |
| **Stale GPS & exclusivity** | Gojek DLOR (10–20 s cadence); Namma Yatri Rust LTS; Uber Fulfillment Supply on Cloud Spanner for atomic AVAILABLE \-\> LOCKED. | Documented (VERIFIED SOURCE FACT via R01). | Keep 30 s exclusive presence TTL in discovery; enforce exclusivity inside the Rust Market (and future 3-node openraft witness under R03 MVCA). |
| **Map matching & navigation handoff** | HMM road snapping (e.g., Valhalla Meili) plus handoff to a dedicated navigation SDK. | Documented (VERIFIED SOURCE FACT via R04). | Keep navigation out of GEO-02 scope (NAV-01); design route geometry output (GeoJSON/polyline6) to feed **Ferrostar 0.61.0** natively later. |

### **3.2 Target GEO-02 architecture and sequence flows**

flowchart LR  
    UI\["React/Vite/MapLibre UI\\n(Rider & Driver)"\]  
    MKT\["Rust Market\\n(int01 \+ huber-core \+ huber-geo)"\]  
    DISC\["In-Memory H3 Store\\n(GEO-01, 30 s TTL)"\]  
    VAL\["Self-Hosted Valhalla 3.8.3\\n(MIT, OSM Extract)"\]  
    PHO\["Self-Hosted Photon 1.3.0\\n(Apache-2.0, OpenSearch)"\]  
    PMT\["Protomaps PMTiles\\n(Static Vector Tiles)"\]  
    HC\["Holochain 0.7.2\\n(Agreements / Accountability ONLY)"\]

    UI \--\>\|"HTTPS POST /v1/\*\\n(no direct pricing)"\| MKT  
    UI \-.-\>\|"Viewport Tiles\\n(OSM attribution)"\| PMT  
    MKT \--\>\|"Router trait\\n(route / matrix)"\| VAL  
    MKT \--\>\|"Geocoder trait\\n(search / reverse)"\| PHO  
    MKT \--\>\|"PresenceStore\\n(coarse H3 Res-8)"\| DISC  
    MKT \--\>\|"Signed v2 (future v3 hash)\\nZero live GPS / addresses"\| HC

sequenceDiagram  
    participant R as Rider UI (MapLibre)  
    participant M as Rust Market (huber-geo)  
    participant G as Geocoder (Photon 1.3.0)  
    participant V as Router (Valhalla 3.8.3)  
    participant P as PriceSheet (huber-core)

    R-\>\>M: POST /v1/geocode/search (text, market\_id)  
    M-\>\>G: search(text, lancaster\_bbox)  
    G--\>\>M: Ranked candidate points (geocoded\_point)  
    M--\>\>R: Labelled candidates (no provider text leak)  
    R-\>\>R: User confirms pin \-\> selected\_pickup & dropoff  
    R-\>\>M: POST /v1/quote (selected\_pickup, dropoff, market\_id)  
    M-\>\>V: route(from, to, costing=auto)  
    alt Provider timeout / unreachable / outside area / malformed  
        V--\>\>M: Error / invalid payload  
        M--\>\>R: Explicit error code (NO quote, NO straight-line fallback)  
    else Valid route  
        V--\>\>M: distance\_m, duration\_s, snapped pts, geometry, versions  
        M-\>\>M: Verify service area, snap \<= limit, continuity, exact ceil()  
        M-\>\>P: quote(integer\_m, integer\_s)  
        P--\>\>M: Quote (total\_minor, quote\_id, expires\_at, provenance)  
        M--\>\>R: Authoritative Quote \+ Route Geometry  
    end

## **4\. Routing engine comparison matrix**

All release versions and licences below reflect upstream repositories and changelogs as of 31 December 2026 (VERIFIED SOURCE FACT). Note that GraphHopper's 11.2 tag date (29 December 2026\) is sourced from a secondary encyclopaedia entry rather than the upstream releases page and should be confirmed against GitHub tags before pinning. No theoretical throughput numbers are presented as measured benchmarks.

| Capability / Criterion | Valhalla (3.8.3, 2026-07-24) | OSRM (osrm-backend v26.11.0, 2026-11-01) | GraphHopper (11.2, 2026-12-29) |
| :---- | :---- | :---- | :---- |
| **Upstream Licence** | **MIT** (VERIFIED SOURCE FACT) | **BSD-2-Clause** (VERIFIED SOURCE FACT) | **Apache-2.0** (VERIFIED SOURCE FACT) |
| **Language / Runtime** | C++ library & HTTP service (valhalla\_service) | C++20 backend (osrm-routed) | Java library / standalone web server |
| **OSM Integration & Graph Model** | Native OSM PBF → tiled hierarchical graph | Native OSM PBF → CH or MLD graph (osrm-extract / partition / customize) | Native OSM PBF → CH / LM / flexible graph |
| **Turn Restrictions & One-Way Streets** | Native (dynamic edge/transition costing) | Native (compiled into Lua profile graph) | Native |
| **Turn Penalties & Intersection Costs** | Native & dynamically tunable per request (costing\_options) | Fixed at extract time via Lua profile (v26.10.0 improved driving-side turn costs, \#7725) | Native (custom models support dynamic rules) |
| **Road Class & Speed Profiles** | Native; supports historical speeds (note 3.6.0 removed old seasonal bit \#5156 / \#5087) | Compiled Lua profile; traffic speed overrides via osrm-customize | Native \+ custom weighting models |
| **Pickup / Drop-Off Snapping** | Native (/locate, radius, side\_of\_street, street\_side\_tolerance) | Native (/nearest, bearings, radiuses) | Native (edge snapping) |
| **Route Geometry & Alternatives** | Native (polyline6 / GeoJSON; configurable alternative\_iterations\_delta in 3.6.1) | Native (GeoJSON / polyline; alternatives) | Native |
| **Travel-Time Matrices** | Native (/sources\_to\_targets; CostMatrix::ReachedMap optimised in 3.6.1) | Native (/table; strong fit for high-QPS MLD matrices) | Native (matrix API; verify OSS vs commercial extensions) |
| **Map Matching** | Native **Meili** HMM (/trace\_route, /trace\_attributes) | Native (/match HMM) | Separate/addon module |
| **Data Update Procedure** | Tile tarball swap; 3.6.1 added remote tarball loading w/ HTTP basic auth; valhalla/rati (Rust S3 tile server) | Full rebuild for topology (CH/MLD) or osrm-customize for edge weights | Graph directory swap after rebuild |
| **Memory & Deployment Profile** | Low RAM footprint via tiled hierarchy; supports offline/mobile | Higher RAM for full graph in memory (CH/MLD); Docker migrated Alpine→Debian in v26.6.5 | JVM heap tuning required; higher baseline memory than regional Valhalla |
|  | **Build Time, Graph Size & Latency** | *Not measured here* — must be benchmarked on Lancaster/England extract | *Not measured here* — must be benchmarked on same extract |
| **Multi-Region Expansion** | Native tiled extracts & partial updates; graphs portable across Linux/macOS/iOS/Android | Per-region containers/extracts | Per-region graph instances |
| **Car, Motorcycle & Accessible Routing** | Native dynamic costing (auto, motorcycle, pedestrian, etc.) without graph rebuild | Requires separate compiled graph per Lua profile (e.g., car vs. motorcycle) | Native multi-profile / custom model support |

All three engines provide road routing, turn restrictions, snapping, and route geometry natively, and none includes live commercial traffic out of the box. Valhalla stands out for combining **dynamic per-request vehicle costing** (useful for future motorcycle, car, and accessible profiles), **low-memory tiled graphs**, **native Meili HMM map matching**, and **portable offline tile consumption** for mobile Ferrostar/offline fallback. Other open-source alternatives such as OpenRouteService or BRouter are only worth evaluating if specialised accessibility or cycling profiles exceed Valhalla's built-in costing.  
**Explicit recommendation for Lancaster:** Use **Valhalla 3.8.3** (VERIFIED SOURCE FACT, released 2026-07-24) for Lancaster GEO-02. **Reconsider** this choice only if the WP2 Lancaster benchmark reveals systematic snapping or turn-restriction defects on one-way streets or river crossings relative to OSRM v26.11.0, if matrix p95 latency exceeds 500 ms at target fleet density (in which case pair Valhalla /route with OSRM MLD /table), or if commercial live-traffic routing becomes a launch blocker requiring a licensed overlay (such as HERE Routing at \$2.92/1k after 5k free, or Stadia Maps traffic-influenced profiles at \+60 credits/request).

## **5\. Geocoding provider comparison matrix**

### **5.1 Provider comparison**

| Criterion | Photon (1.3.0, 2026-08-07) | Nominatim (5.x line, 2025–2026) | Pelias (MIT, active) | Managed Alternatives (Stadia / Mapbox / Google / Geolith) |
| :---- | :---- | :---- | :---- | :---- |
| **Licence** | **Apache-2.0** (VERIFIED SOURCE FACT) | Open-source (OSM ecosystem) | **MIT** (VERIFIED SOURCE FACT) | Commercial ToS; **permanent storage restricts Google (30 d) & Mapbox (\$5/1k)** |
| **Backend / Stack** | Java 21+ \+ **OpenSearch 3.x** (Elasticsearch dropped in 1.0.0, Feb 2026\) | Python package (since v5.0.0, Feb 2025\) \+ PostgreSQL/PostGIS | Node.js \+ **Elasticsearch 7/8** \+ Placeholder \+ PIP \+ libpostal \+ Interpolation | Hosted API (zero local ops) |
| **Forward & Reverse** | Native both; 1.1.0 added smaller reverse-only DB mode | Native both; 5.3+ improved reverse near overlapping POIs | Native both \+ /place | Native both |
| **Search Autocomplete** | **Primary design goal** (search-as-you-type) | **Not designed for autocomplete** (no typeahead; fuzzy matching stalled, \#759) | **Fast native autocomplete** (in-memory completion suggester) | Native autocomplete |
| **Address Normalisation & House Numbers** | Derived from Nominatim DB/JSON dump; 1.3.0 improved streetnumber exports | Canonical OSM source parser; 5.3.0 handles addr:interpolation with addr:housenumber | **libpostal** ML parsing \+ **Interpolation** service \+ OpenAddresses | High (commercial \+ government datasets) |
| **Landmarks, POIs & Pickup Entrances** | OSM POIs; **no full geometry output** in GraphHopper prebuilt dumps | **v5.2.0 (Oct 2025\) added building & area entrances** to aid routers | OSM \+ Who's On First \+ GeoNames \+ custom CSV venues | Highest POI coverage (Google benchmark) |
| **Multilingual & UK Postcodes** | Multilingual (en/de/fr/local in dumps); 1.3.0 improved optional-space/dash postcodes & computed postcodes | Free-form multilingual; v5.1.0 added pattern-based postcode parser | Multilingual; country-configurable outputSchema.json | Strong UK postcode coverage |
| **Geographic Search Bias** | Bounding box & countrycode filter (1.1.0) | viewbox / country restriction | Focus point, boundary circle/rect, country filters | Native bias |
| **Resource Requirements** | Planet: \~95 GB disk, ≥64 GB RAM (VERIFIED SOURCE FACT, 2026). Regional GB extract much smaller (ESTIMATE: 8–16 GB RAM, verify empirically). | Scales from city laptop to planet server; requires PostgreSQL maintenance | Multi-container stack; a core maintainer estimated \~32 GB RAM for a slow planet install | Zero local RAM/disk; API credit cost (Section 10\) |
| **Privacy & Usage Policy** | Self-hosted: zero third-party search leakage. Public photon.komoot.io: no SLA, throttled | Self-hosted: private. Public server strictly forbids heavy/generic-UA use (operations.osmfo\[span\_18\](start\_span)\[span\_18\](end\_span)undation.org/policies/nominatim/) | Self-hosted: private. Hosted via Geocode Earth | **Leaks rider search intent \+ IP/timestamps to external vendor** |

**Recommendation:** Use **self-hosted Photon 1.3.0** for rider search-as-you-type autocomplete and reverse geocoding, fed by a **Great Britain / England OSM extract** (or a Nominatim 5.3+ dump scoped to Lancaster/NW England). Use **Nominatim 5.2+/5.3+** strictly as the upstream import pipeline (or optional entrance-lookup sidecar) when building custom Photon dumps, because Nominatim 5.2.0's explicit building/area entrance support directly improves pickup placement. **Geolith** (\$19/mo for 500k requests, no temporary/permanent storage split) and **Stadia Maps** (\$20/mo Starter for 1M credits, temporary storage; \$80/mo Standard for persistent storage) remain transparent commercial fallbacks if self-hosting misses operational gates.

### **5.2 Four-point pickup workflow for inaccessible or unsafe addresses**

Addresses in UK city centres (such as pedestrianised shopping streets, rail stations, Lancaster Castle approaches, or large university campuses) frequently geocode to building centroids unreachable by car. Huber must never treat a raw geocoded coordinate as a routable pickup point.

| Stage | Field Name | Source | Validation / User Interaction | Privacy & Agreement Rule |
| :---- | :---- | :---- | :---- | :---- |
| **1\. Requested Point** | requested\_point | Rider search text, dropped map pin, or device GPS fix | Reject non-finite coords, invalid bounds (±90°/±180°), and mock flags on mobile. | Ephemeral UI/request input; never written to public DHT. |
| **2\. Geocoded Point** | geocoded\_point | Photon/Nominatim forward search result | Display label, postcode, and OSM entrance hint (if available). Rider may adjust pin explicitly. | Only label \+ coords sent back over HTTPS from Market. |
| **3\. Selected Pickup Point** | selected\_pickup | Explicitly confirmed draggable pin (+ optional structured entrance note) | Check strict point-in-polygon against authorised Market ServiceArea boundary. Reject if outside. | Input to authoritative Market /v1/quote request. |
| **4\. Snapped Routable Point** | snapped\_pickup | Valhalla /route or /locate nearest drivable road edge | Enforce: (a) snapped\_pickup inside ServiceArea; (b) geodesic distance(selected\_pickup, snapped\_pickup) ≤ max\_snap\_m (PR \#23 placeholder: 50 m; validate empirically for Lancaster); (c) provider-reported drift passes continuity check (1% \+ 1 m). If exceeded, **refuse quote** and prompt rider to move pin to an accessible kerbside. | Both selected\_pickup and snapped\_pickup feed canonical route provenance (and future v3 private route commitment). |

## **6\. Arrival-time estimation methodology**

Without commercial live-traffic feeds (such as Google Routes, HERE, or Stadia traffic-influenced profiles), an open-source routing engine computes **free-flow / road-class deterministic travel time** (duration\_s). As noted in R01 and R02, peak-hour urban ETAs based solely on static OSM road speeds risk systematic underestimation.

### **6.1 Five ETA scenarios and estimation tiers**

| ETA Component | Initial GEO-02 Logic (No Live Traffic) | Evolution Path (GEO-03 / Post-Pilot) | Display & Staleness Policy |
| :---- | :---- | :---- | :---- |
| **1\. Driver arrival at pickup (pre-booking & en-route)** | Deferred to MATCH-01 for ranking; once matched (GEO-03), call Valhalla /route(driver\_snapped, pickup\_snapped) | Add time-of-day speed multipliers per H3 cell / road class from consented anonymised fleet history, or licensed traffic overlay. | Display as a rounded minute range or clearly labelled *"Estimated (excludes live traffic)"*, never as a false-precision second countdown. |
| **2\. Passenger journey duration (after pickup)** | Valhalla /route(pickup\_snapped, dropoff\_snapped) normalised to integer duration\_s (ceil). | Hybrid ML post-processor (analogous to Uber DeepETA's graph-plus-model pattern) once sufficient local trip logs exist. | Bind exact integer duration\_s to the issued Quote for deterministic PriceSheet pricing. |
| **3\. Dynamic ETA updates as driver moves** | Recalculate only on material trigger: ≥150 m off-route deviation, ≥30 s elapsed since last calc, or driver entering final 300 m approach (ESTIMATE). | Map-match GPS breadcrumb trace with Valhalla Meili HMM to eliminate heading flip-flops on dual carriageways. | Rate-limit UI recalculations so ETA does not jitter every 3 s GPS tick. |
| **4\. Uncertainty & confidence** | Deterministic duration\_s paired with explicit traffic\_mode: "none" metadata flag. | Empirical p50/p90 residual bands derived from local drive tests (Section 11), conditioned on peak/off-peak bucket and weather flag. | Show an interval (e.g., *"6–9 min, traffic not included"*) rather than an invented confidence percentage. |
| **5\. Missing or stale GPS observations** | If now \- sample\_ts \> 30 s (matching GEO-01 presence TTL), mark ETA **STALE / UNAVAILABLE**. | Keep last known road-snapped marker greyed out with age indicator (*"Updated 45 s ago"*); alert if \>120 s offline. | **Hard invariant:** Never extrapolate a fictional moving car or fabricate an ETA during GPS loss. |

### **6.2 Empirical error-measurement protocol**

Because no Lancaster driving dataset was executed inside this research session, Huber must measure actual ETA error empirically before quoting confidence intervals.

> 1. Collect at least 100 consented reference journeys (or independently logged test drives) spanning peak (08:00–09:30, 16:30–18:00) and off-peak windows, recording start/end UTC timestamps, actual odometer/GPS-track metres, and actual elapsed seconds.  
> 2. Query Valhalla (and comparator engines) for each journey with identical endpoints and a pinned OSM snapshot date.  
> 3. Compute signed error e\_t \= t\_{\\text{pred}} \- t\_{\\text{actual}} (seconds) and relative percentage error \\text{APE}\_t \= \|t\_{\\text{pred}} \- t\_{\\text{actual}}\| / t\_{\\text{actual}}, reporting **median (p50)**, **p95**, **MAE**, and **bias (mean signed error)** separately for peak vs. off-peak and city-centre vs. outer Lancaster/Morecambe.  
> 4. Set Go/No-Go acceptance limits *before* running the comparison, per GEO-02.md. (As a reference benchmark design target—not a measured result—R02's proposed EXP-08 used ±3% odometer distance and ±15% off-peak ETA error.)

## **7\. Driver discovery and spatial-index recommendations**

Huber's existing GEO-01 PresenceStore uses **in-memory H3 Resolution 8** via h3o 0.11.2 (BSD-3-Clause). When transitioning from synthetic points to genuine device observations (GEO-03), that core index remains appropriate for a single-city marketplace.

| Design Dimension | GEO-01 Baseline (REPOSITORY OBSERVATION) | Real-GPS Transition Requirement (GEO-03 / MATCH-01) |
| :---- | :---- | :---- |
| **H3 Resolution** | Resolution 8 for lookup/membership. | Keep **Res-8** for dispatch candidate filtering (\~460 m edge length scale) and **Res-7** (\~1.22 km edge) for coarse public passenger supply display. |
| **Neighbouring Cells & Boundaries** | grid\_disk with 2 \+ ceil(r / 400\) rings, followed by exact spherical Haversine distance filter. | Retain pentagon-safe h3o disk lookup plus exact spherical filter; add antimeridian/polar regression tests as required by ADR-005. |
| **Candidate Expansion** | Doubling radius: 1 → 2 → 4 → 8 km seeking 3 drivers; generic cap 20 km. | Bound outer radius to Market ServiceArea extent; avoid querying outside Lancaster/Morecambe borders. |
| **In-Memory vs. Valkey 9.2** | Single-process Rust PresenceStore (no lock on discovery read; lazy TTL pruning). | Stay in-memory for single-node beta. Introduce **Valkey 9.2 (BSD-3-Clause)** only for multi-process HA edge discovery. **Never** use Valkey Sentinel for linearizable booking locks (async replication risks split-brain/wipe). |
| **Heartbeat, Expiry & Replay** | Exclusive 30 s TTL (sample\_ts \+ 30); process-local sequence \+ time watermarks. | Use 15 s driver heartbeat over persistent binary TLS WebSocket (not per-beacon HTTPS POST). Bind sequence watermarks to authenticated session keys (AUTH-01) so attackers cannot spoof or exhaust watermark maps. |
| **Multi-Device & Partitions** | Unauthenticated actor IDs. | Enforce **one active device session per driver** (device\_instance\_id lease) to prevent conflicting presence or Holochain source-chain forks. On partition, discovery self-heals on next heartbeat; **booking exclusivity stays strictly in Rust Market**. |
| **Matrix & Ranking** | Straight-line metres → newest sample → lowest driver ID. | Stage 1: H3 filter top K ≤ 12 by Haversine. Stage 2 (MATCH-01): 1-to-K Valhalla /sources\_to\_targets ETA matrix. Include per-request exclusion set for declined/expired offers and a bounded fairness idle bonus (R01's pseudocode caps this at 45 s). |
| **Position Spoofing** | Synthetic fixtures only. | Check Android location.isMock (API 31+) & iOS isSimulatedBySoftware, Play Integrity / App Attest, and server-side kinematic speed plausibility checks (Δd / Δt sanity). |

## **8\. GPS, privacy and security threat analysis**

H3 quantisation, TLS, and short-lived RAM storage reduce exposure **but do not alone solve location privacy**: de Montjoye et al. (2013) reported that four coarse spatiotemporal points uniquely identify 95% of individuals (VERIFIED SOURCE FACT via R02). Repeated H3 queries from the same authenticated rider session, reverse-proxy access logs, third-party map-tile viewports, and correlation of exact pickup/dropoff timestamps on the public DHT can all defeat naive anonymisation.

### **8.1 Privacy inventory across actors and services**

| Sensitive Field | Rider Device | Driver Device | Rust Market (int01 / huber-geo) | Self-Hosted Valhalla / Photon | Map Tile CDN (PMTiles) | Public Holochain DHT |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **Search text / destination address** | Knows | Never (pre-match) | Sees transiently (RAM); **zero disk logging** | Sees transiently (self-hosted, zero third-party egress) | Never | **Never** |
| **Coarse H3 Res-7/8 cell** | Sees nearby supply | Reports every 15 s | RAM index (30 s TTL) | Never | Sees tile Z/X/Y viewport | **Never** |
| **Exact pickup/dropoff coords** | Knows | **Only post-confirmation** | Validates quote & route (no durable log) | Computes route (stateless, no request logging) | Indirectly via high-zoom tile requests | **Never** (v3 uses salted SHA-256 digest only) |
| **Live driver GPS stream** | **Only post-confirmation** | Captures | Relays/validates availability (ephemeral) | Optional Meili HMM match (post-match) | Never | **Never** |
| **Route salt (32 B) & canonical route** | Receives privately (v3) | Receives privately (v3) | Generates/binds to quote | Never | Never | **Never** (digest only) |
| **Signed v2 / v3 agreement digest** | Stores in SQLCipher | Stores in SQLCipher | Issues quote | Never | Never | Stores hash/anchor only |
| **Network metadata (IP, WS timing)** | Originates | Originates | Reverse proxy (disable IP+path logging of coords) | Loopback / private VPC only | Sees client IP \+ requested tile coords | Iroh relay sees EndpointId pairs (\~10% relay sessions) |

### **8.2 Security controls and UK GDPR posture**

Four operational controls tighten Huber's location privacy boundary. First, enforce a **coarse-to-precise disclosure gate**: before booking confirmation, riders see only coarse/jittered supply markers (H3 Res-7/8) and drivers see only coarse pickup cells; exact coordinates and the pickup PIN are released strictly after Market confirmation (or MVCA CommitCertificate). Second, require **authenticated sessions and isolated caches**: all /v1/geocode/\* and /v1/quote endpoints require AUTH-01 session authentication with per-session rate limiting to deter H3 scraping, and routing/geocoding responses must never enter shared caches keyed on raw user text or exact coordinates across users.  
Third, enforce **coordinate-free logging and telemetry**: PR \#23 warns explicitly that Debug formatting of points and routes contains coordinates, so reverse proxies and Rust tracing spans must redact query strings, POST bodies, and coordinates while returning fixed error codes without provider text, addresses, or coords. Fourth, **self-host in UK/EU infrastructure** to avoid US/third-party transfers of rider searches: Hetzner's EU cloud states GDPR compliance with German/Finnish hosting (VERIFIED SOURCE FACT). Consistent with the 2025–2026 guidance reviewed in R02 (EDPB Guidelines 02/2025 v2.0 and CJEU *EDPS v SRB* C-413/23 P), keeping personal location traces strictly off-chain inside erasable local SQLCipher vaults with RAM-only presence (30 s TTL, zero search logs) directly supports data minimisation and Article 17 erasure.

## **9\. Mobile compatibility requirements**

GEO-02 runs on the existing React/Vite/MapLibre web prototype, but its API and data contracts must not block future native **Android (Kotlin/Jetpack Compose)** and **iOS (Swift/SwiftUI)** applications planned under MOBILE-01 (detailed in R04).

| Constraint Area | Verified Platform Reality (R04, Dec 2026\) | Requirement GEO-02 Must Accommodate Now |
| :---- | :---- | :---- |
| **Android Background GPS & FGS** | Driver shift tracking requires foregroundServiceType="location" launched from foreground. Google Play removed geofencing as an approved FGS justification effective **26 Aug 2026**, retaining ride-share navigation. | Keep pickup/dropoff service-area checks server-side in Market; never require client-side geofencing FGS for booking validity. |
| **iOS Background Location** | Requires UIBackgroundModes: \["location", "remote-notification"\], CLLocationUpdate.liveUpdates(.automotiveNavigation), and CLBackgroundActivitySession(). | Tolerate suspended/delayed mobile updates and mark \>30 s gaps visibly stale without breaking active bookings. |
| **GPS Accuracy & Anti-Spoofing** | Reject location.isMock (Android API 31+), isSimulatedBySoftware (iOS), and \>40 m urban-canyon fixes. | Include optional accuracy\_m, speed\_mps, bearing\_deg, observed\_at\_ms, and is\_mock fields in future GEO-03 presence schema. |
| **Native Map & Nav Portability** | **MapLibre Native** (Android 13.7.1/13.8.0 Vulkan default; iOS Metal; BSD-2/ISC) \+ **Ferrostar 0.61.0** (BSD-3, independent AAR/XCFramework to avoid UniFFI 0.28.2 vs. 0.32.2 ABI collision). | Return standard **polyline6 or GeoJSON LineString** geometry in Router::route, compatible with both MapLibre GL JS today and MapLibre Native / Ferrostar tomorrow. |
| **Intermittent Connectivity & Offline** | Mobile devices lose signal in garages/tunnels; Holochain 0.7.2 background signal handling remains unresolved on both OSes. | Make /v1/quote and booking requests **idempotent** (idempotency\_key \+ quote\_id \+ expires\_at) and safe to retry over flaky cellular handoffs. |
| **Key Custody & Sessions** | Hardware-backed StrongBox / Secure Enclave keys sign participant requests. | Authenticate routing/geocoding endpoints with existing Market session tokens rather than browser-only cookies so native clients reuse identical HTTP contracts. |

## **10\. Deployment, operational and cost analysis**

### **10.1 Verified vendor pricing snapshot (November–December 2026\)**

All prices below separate **verified vendor list prices** from unmeasured capacity assumptions. Note that Hetzner retired older CX22/CX32/CX42/CX52 plans for new orders on 1 January 2026; budgets referencing older €4.50 CX22 invoices are outdated.

| Option | Component / Tier | Verified Price & Vintage | What Is Included | Key Limitation / Note |
| :---- | :---- | :---- | :---- | :---- |
| **Self-Hosted VPS (Hetzner EU)** | **CX23** (x86, 2 vCPU, 4 GB RAM, 40 GB NVMe) | **€5.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included; €1.00/TB overage | Adequate for tiny Lancaster-only Valhalla \+ static PMTiles; tight for Photon OpenSearch heap. |
| **Self-Hosted VPS (Hetzner EU)** | **CX33** (x86, 4 vCPU, 8 GB RAM, 80 GB NVMe) | **€8.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | **Recommended baseline** for single-city beta (Valhalla \+ regional Photon \+ Rust Market \+ PMTiles). |
| **Self-Hosted VPS (Hetzner EU)** | **CAX21** (Arm64, 4 vCPU, 8 GB RAM, 80 GB NVMe) | **€10.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Verify ARM64 Docker images for Valhalla/Photon before choosing over x86 CX33. |
| **Self-Hosted VPS (Hetzner EU)** | **CX43** (x86, 8 vCPU, 16 GB RAM, 160 GB NVMe) | **€16.49/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Headroom for Great Britain / England extract plus concurrent Photon/Nominatim rebuilds. |
| **Self-Hosted VPS (Hetzner EU)** | **CX53** (x86, 16 vCPU, 32 GB RAM, 320 GB NVMe) | **€29.99/mo** incl. IPv4, excl. VAT (Dec 1, 2026\) | 20 TB EU traffic included | Multi-city UK/EU growth or HA standby build host. |
| **Managed: Stadia Maps** | Starter / Standard / Professional | **\$20 / \$80 / \$250 per month** (Dec 2026\) | 1M / 7.5M / 25M credits; route=20 cr, geocode=20 cr, traffic=+60 cr | Persistent storage only from Standard (\$80/mo); sends queries to third party. |
| **Managed: Geolith** | Free / Starter | **\$0 (50k) / \$19/mo (500k)** (Dec 20, 2026\) | Commercial use allowed; hard 429 cap; no storage split | Geocoding only (does not replace Valhalla routing). |
| **Managed: Mapbox Geocoding** | Temporary / Permanent | **\$0.75/1k** (temp, \>100k) / **\$5.00/1k** (perm) (Nov 23, 2026\) | Hosted global geocoding | Temporary results cannot be stored; poor fit for private trip records. |
| **Managed: Google Geocoding** | Pay-as-you-go | **10k free/mo, then \$5.00/1k** (Dec 20, 2026\) | Global POI benchmark | 30-day max cache; non-Google map ban lifted only in EEA (Apr 2025). |

### **10.2 Operational lifecycle and scaling profile**

| Operational Task | Single-City Beta (Dozens → Low Hundreds of Drivers) | Scaling Target (1,000+ Simultaneous Drivers) |
| :---- | :---- | :---- |
| **Graph & index preparation** | Pre-build Lancaster/NW England or England .osm.pbf extract from Geofabrik (download.geofabrik.de/europe/united-kingdom/england-latest.osm.pbf) off-box in CI/nightly job; atomic directory/tarball swap. | Automated weekly blue/green tile builds stored on S3-compatible bucket (valhalla/rati or tarball fetch); separate build host from serving node. |
| **Map tile hosting** | Single regional .pmtiles file served via Caddy/Nginx with HTTP Range requests (BSD-3/CC0 Protomaps stack). | CDN-fronted Protomaps PMTiles (EU traffic \~€0–€1/TB on Hetzner or cheap object storage). |
| **Health checks & monitoring** | Readiness probes hitting Valhalla /status and Photon /status (or canary route); Prometheus latency histograms (Photon 1.3.0 fixed missing Prometheus histogram buckets). | Alert on p95 latency spikes, error rate \>1%, stale OSM snapshot age (\>14 days), and disk free \<20%. |
| **Rate limiting & overload** | Per-session token bucket at Rust Market API gateway; circuit-breaker timeouts (e.g., 1,500 ms route, 800 ms search) failing visibly. | Horizontal stateless replicas behind load balancer; shed load cleanly with HTTP 503 rather than cascading queue delays. |
| **Backups & recovery** | Reproducible declarative Docker Compose \+ pinned OSM snapshot SHA-256 (routing/geocoding indexes are ephemeral derived artefacts rebuilt from OSM, not source-of-truth DBs). | Dual-AZ CX33/CX43 pair (\~€18–€33/mo excl. VAT) for zero-downtime routing/geocoding failover. |
| **Licence & attribution** | Visible map attribution: *© OpenStreetMap contributors (ODbL)* \+ Protomaps/MapLibre notices. | Maintain ODbL share-alike compliance for any publicly redistributed modified OSM-derived databases. |

*Unverified capacity note:* Exact peak QPS on a single CX33 running Valhalla 3.8.3 \+ Photon 1.3.0 is **unmeasured** in this environment; load-testing before exceeding 50 concurrent drivers is a mandatory operational gate.

## **11\. Geographic benchmark specification and reproducibility**

### **11.1 Test area selection and data provenance**

The primary benchmark area is **Lancaster, England** (and surrounding Morecambe / Heysham / Lancaster University corridor, pending explicit maintainer boundary approval). Existing repository fixtures (fixtures/lancaster.json) and PR \#23 quoting tests (5,200 m, 840 s → 1295 minor units) already use Lancaster. Any draft **Paris, France** demo must stay strictly isolated in a separate fixture namespace; never mix Paris and Lancaster metrics in aggregate p50/p95 tables.  
Use the Geofabrik England extract (https\://download.geofabrik.de/europe/united-kingdom/england-latest.osm.pbf, ODbL licence) clipped reproducibly via osmium extract against a versioned lancas\[span\_167\](start\_span)\[span\_167\](end\_span)ter-service-area.geojson polygon committed to the repository, recording the exact PBF download timestamp, byte length, and SHA-256 checksum.

### **11.2 Minimum 100-journey test corpus design**

| Category | Min Count | What It Tests | Expected Pass / Behaviour |
| :---- | :---- | :---- | :---- |
| **City-centre routes** | 20 | Dense junctions, pedestrianised zones, Market Square/Penny Street area | Valid drivable route; snaps outside pedestrian-only ways |
| **Residential routes** | 20 | House-number geocoding, cul-de-sacs, speed limits | Reasonable residential routing without cutting through footpaths |
| **One-way street pairs** | 15 | Directed pairs (A → B) vs (B → A) across Lancaster's one-way gyratory | Asymmetric distances/times confirming turn restrictions obeyed |
| **River & bridge crossings** | 10 | River Lune crossings (Skerton Bridge, Greyhound Bridge, Lune Millennium pedestrian bridge exclusion) | Routes strictly via vehicular bridges; never across footbridges |
| **Morecambe & surrounding area** | 10 | Inter-town arterial trips (Lancaster ↔ Morecambe, University, M6 J33/J34) | Accurate distance scaling vs. straight-line baseline |
| **Edge-of-service-area routes** | 10 | Inside-to-edge and just-outside polygon coordinates | Strictly accepts inside; rejects outside (even if snapped point drifts outside) |
| **Unreachable destinations** | 5 | Footpaths, islands, railway lines, walled campus interiors | Explicit NoRoute / SnapExceeded error; **zero quote** |
| **Identical endpoints** | 3 | from \== to (exact and sub-metre jitter) | Explicit rejection or zero-distance policy per contract (huber-geo tests both) |
| **Candidate pickup entrances** | 4 | Large venues (Lancaster Castle, Infirmary, Station, University) with distinct entrances | Distinguishes geocoded\_point vs snapped\_pickup within max\_snap\_m |
| **GPS offset & snapping errors** | 5 | Synthetic 25 m, 60 m, 150 m perpendicular offsets from kerbside | Accepts ≤ max\_snap\_m; rejects \> max\_snap\_m and continuity drift \> 1% \+ 1 m |
| **Fault injection (outages/malformed)** | 10 | Stopped container, TCP blackhole/timeout, HTTP 500, truncated JSON, NaN, 5200.0 float string, negative duration | Fixed error code, **no quote**, **no straight-line fallback**, zero coords logged |
| **Total distinct directed cases** | **112** | Exceeds GEO-02's ≥100-trip mandate | Segregated clean JSONL report with p50/p95 |

### **11.3 Reproducible evaluation procedure (p50 / p95)**

> 1. Pin engine images (valhalla:3.8.3, osrm-backend:v26.11.0, graphhopper:11.2, photon:1.3.0) and OSM .osm.pbf SHA-256 in the benchmark manifest.  
> 2. Warm up each engine with 10 untimed queries, then execute all 112 directed cases serially (recording wall-clock latency in ms) and under mild concurrency (4 workers).  
> 3. Compare each engine's distance\_m and duration\_s against both the straight-line Haversine baseline (GEO-01) and an **independently sourced reference** (manually measured road distances on an independent UK routing service or consented real odometer drive logs, recording reference source, date, and licence restrictions).  
> 4. Compute **p50** and **p95** for absolute distance error (m and %), absolute ETA error (s and %), and end-to-end HTTP latency (ms). Emit a CSV/JSON summary without committing proprietary third-party reference coordinates if licence terms restrict redistribution.

## **12\. Detailed GEO-02 implementation roadmap**

Following GEO-02.md work packages 1–5 and respecting AUTH-01 PR ownership (Cargo.toml/Cargo.lock boundaries noted in PR \#23):

> 1. **WP1 — Ports, Recorded Adapter & Quoting Rules (Largely complete in PR \#23):** Review and merge PR \#18 (contract) and PR \#23 (crates/huber-geo). Deduplicate PR \#23's copied fixture files once PR \#18 lands on main. *Independent of R05.*  
> 2. **WP2 — Benchmark Harness & Lancaster Corpus:** Ratify the authorised Lancaster ServiceArea GeoJSON and max\_snap\_m limit (PR \#17 finding). Author the 112-case directed corpus (no Paris mixing) and automated Rust/Python runner emitting p50/p95 tables alongside the straight-line baseline.  
> 3. **WP3 — Provider Comparison & ADR-005 Update (Unblocked by this R05 report):** Execute the WP2 harness locally against Valhalla 3.8.3, OSRM v26.11.0, GraphHopper 11.2, and Photon 1.3.0. Record *actual measured* p50/p95 figures in ADR-005 and obtain maintainer sign-off.  
> 4. **WP4 — Live Adapters, Market Integration & Existing UI Extension:** *Waits for AUTH-01 PRs \#14 and \#16 to merge*. Implement ValhallaRouter and PhotonGeocoder adapters implementing huber\_geo::{Router, Geocoder}. Wire Market /v1/geocode/search, /v1/geocode/reverse, and /v1/quote endpoints. Replace the unused GeoPorts sketch in src/services/booking.ts with Market calls. Extend the existing React/MapLibre request screen with search input, draggable pickup pin confirmation, visible failure states, and OSM attribution.  
> 5. **WP5 — Private Route Commitment (v3 Terms) & Zome Change:** Only after WP4 passes acceptance tests and maintainer approves agreement byte layout, introduce v3 terms adding \`route \= SHA-256(32-byte salt \|

\| canonical\_route)\`. Deliver salt \+ canonical route privately to both parties prior to signing, freeze an independent test vector, and **keep the v2 verifier intact**. Changing the zome modifies the Holochain DNA hash.

## **13\. Proposed ADR-005 decision update, including alternatives**

**Status:** Proposed update for maintainer review (superseding Proposed / pending R05 dated 2026-12-19).  
Standardise Huber's replaceable geospatial stack behind Market-owned Rust Router, Geocoder, and PresenceStore traits (crates/huber-geo \+ crates/int01): **Valhalla 3.8.3 (MIT)** for self-hosted road routing, matrices, and map matching; **Photon 1.3.0 (Apache-2.0, OpenSearch)** for self-hosted autocomplete/geocoding (optionally fed by Nominatim 5.2+/5.3+ dumps for building entrances); **MapLibre \+ Protomaps PMTiles (BSD-2/BSD-3)** for maps; and **in-memory H3 Res-8 (h3o 0.11.2, BSD-3)** for single-city driver discovery. Keep recorded adapters mandatory in CI. Fail visibly with fixed error codes on any routing, snapping, bounds, or timeout failure—never substitute straight-line distances as road estimates.

| Alternative Rejected / Deferred | Reason Not Selected as Primary | Reconsideration Trigger |
| :---- | :---- | :---- |
| **OSRM v26.11.0 (BSD-2)** | Lacks dynamic per-request vehicle costing (separate compiled graphs needed for car/motorcycle/accessible profiles) and built-in tile flexibility. Retained as matrix fallback. | Matrix p95 exceeds 500 ms at target fleet density, or WP3 finds Valhalla snapping/turn-restriction defects. |
| **GraphHopper 11.2 (Apache-2.0)** | Heavier JVM operational profile than regional tiled Valhalla and less natural fit for future offline mobile tile reuse. | Lancaster benchmark shows clearly superior routing accuracy over Valhalla and OSRM. |
| **Pelias (MIT)** | Strong modular address parsing (libpostal), but higher multi-container/Elasticsearch operational complexity than regional Photon 1.3.0. | Photon 1.3.0 fails UK house-number or postcode recall targets on Lancaster. |
| **Commercial APIs (Google / Mapbox / Stadia / HERE)** | Rider search/route privacy leakage, caching restrictions (Google 30 d; Mapbox \$5/1k permanent storage), and per-trip unit economics. | Pilot drive tests show unacceptable peak-hour ETA bias without commercial live traffic. |

**Consequences:** Self-hosting derived OSM artefacts requires one EU VPS (\~€8.99/mo excl. VAT for beta) and visible OSM/ODbL attribution.

## **14\. Open questions and explicit maintainer approval gates**

> 1. **Gate 1 — Authorised Lancaster Boundary & Snap Threshold:** Approve the exact GeoJSON polygon for Lancaster (deciding whether Morecambe, Heysham, and M6 junctions are inside) and confirm the real max\_snap\_m limit replacing PR \#23's invented 50 m placeholder.  
> 2. **Gate 2 — Acceptable Benchmark Error Limits (Pre-Run):** Per GEO-02.md, set numeric p50/p95 thresholds for distance error, ETA error, and latency *before* executing WP3 benchmarks.  
> 3. **Gate 3 — Identical Endpoint & Route-Drift Policy:** Confirm whether identical pickup/dropoff returns a fixed refusal error (current recommendation) and define the maximum fare/distance drift tolerated between /v1/quote issuance and booking confirmation before forcing re-quote.  
> 4. **Gate 4 — Quote TTL & Idempotency Window:** Confirm quote expiry (e.g., 60–120 s) and retry idempotency key retention window in Rust Market.  
> 5. **Gate 5 — v3 Agreement Byte Layout Timing:** Decide whether WP5 (v3 private route commitment, which changes the DNA hash) lands inside GEO-02 immediately after WP4 or is deferred to a dedicated milestone so historical v2 testing stays isolated.  
> 6. **Gate 6 — Regional OSM Extract Scope:** Choose between clipping a tiny Lancaster/Lancashire extract (fastest builds, smallest RAM) vs. full England/Great Britain extract (required for cross-county trips) for local Docker Compose.  
> 7. **Gate 7 — PR \#22 Inspection & AUTH-01 Coordination:** Verify contents of open PR \#22 and wait for PRs \#14/\#16 to merge before modifying crates/int01 or root Cargo.toml/Cargo.lock.

## **15\. Primary-source bibliography with working URLs**

> 1. Valhalla Releases (v3.8.3, 2026-07-24) — https\://github.com/valhalla/valhalla/releases  
> 2. Valhalla Changelog (v3.8.0, 2026-07-06; v3.6.1, 2025-11-14) — https\://github.com/valhalla/valhalla/blob/master/CHANGELOG.md  
> 3. Valhalla Repository & MIT Licence — https\://github.com/valhalla/valhalla  
> 4. Valhalla Ecosystem (valhalla/rati, valhalla/RAD) — https\://github.com/valhalla  
> 5. Valhalla Route API Overview — https\://valhalla.github.io/valhalla/api/route/overview/  
> 6. OSRM (osrm-backend) Releases (v26.11.0, Nov 1, 2026\) — https\://github.com/Project-OSRM/osrm-backend/releases  
> 7. GraphHopper Repository (Apache-2.0) — https\://github.com/graphhopper/graphhopper  
> 8. GraphHopper Release Summary (secondary; verify tag on GitHub) — https\://en.wikipedia.org/wiki/GraphHopper  
> 9. Photon Releases (v1.3.0, Aug 7, 2026\) — https\://github.com/komoot/photon/releases  
> 10. Photon Changelog (OpenSearch cutover 1.0.0, postcodes 1.3.0) — https\://github.co\[span\_80\](start\_span)\[span\_80\](end\_span)m/komoot/photon/blob/master/CHANGELOG.md  
> 11. Photon Repository & Hardware Requirements — https\://github.com/k\[span\_174\](start\_span)\[span\_174\](end\_span)omoot/photon  
> 12. OpenStreetMap Wiki — Photon — https\://wiki.openst\[span\_75\](start\_span)\[span\_75\](end\_span)reetmap.org/wiki/Photon  
> 13. Nominatim Releases (v5.0–v5.3+ entrances & postcodes) — https\://github.com/osm-search/Nominatim/releases  
> 14. Nominatim Usage Policy Redirect — https\://wiki.openstreetmap.org/wiki/Nominatim\_usage\_policy  
> 15. Pelias Repository (MIT) — https\://github.com/pelias/pelias  
> 16. OpenStreetMap Wiki — Pelias — htt\[span\_51\](start\_span)\[span\_51\](end\_span)ps://wiki.openstreetmap.org/wiki/Pelias  
> 17. Uber DeepETA Summary — https\://www\.louisbouchard.ai/uber-deepeta/  
> 18. Hetzner Cloud Cost-Optimized Plans & EU GDPR — https\://www\.hetzner.com/cloud/cost-optimized/ and https\://www\.hetzner.com/cloud/  
> 19. Hetzner Cloud 2026 Pricing Snapshot (Dec 1, 2026\) — https\://vpsdex.com/en/acti\[span\_53\](start\_span)\[span\_53\](end\_span)vity/hetzner-cloud-pricing-2026/  
> 20. Stadia Maps Pricing (2026) — https\://stadiamaps.com/pricing/  
> 21. Hosted Geocoding API Comparison & Permanent Storage Rules (Nov–Dec 2026\) — https\://geolith.app/compare and https\://geolith.app/features/permanent\[span\_45\](start\_span)\[span\_45\](end\_span)-storage  
> 22. h3o 0.11.2 Documentation — https\://docs.rs/crate/h3o/0.11.2  
> 23. Internal Huber sources inspected: ADR-005-geospatial-stack.md, GEOSPATIAL\_DISCOVERY.md, GEO-02.md, PR \#17 review, PR \#23 (crates/huber-geo), and R01–R04 reports.

## **Engineering handoff package (for Claude Code and Codex)**

> * **Recommended stack:** Valhalla 3.8.3 (MIT) \+ regional Photon 1.3.0 (Apache-2.0, OpenSearch, Java 21+) \+ Protomaps PMTiles (BSD-3/CC0) \+ existing h3o 0.11.2 (BSD-3).  
> * **Dependencies:** Keep huber-geo free of new third-party packages for core rules; add reqwest (rustls-tls, strict connect/read timeouts, no redirects) inside a separate live-adapter crate/module so recorded CI builds stay lean. Enforce cargo deny bans on RSALv2, SSPLv1, AGPL-3.0, and CC-BY-NC-SA-4.0.  
> * **Rust interfaces & adapters:** Reuse Router (route(from, to)) and Geocoder (search(text, area), reverse(point)) from crates/huber-geo (PR \#23). Implement ValhallaRouter (normalising float metrics into exact integer metres/seconds via ceil(), checking snap distance, attaching engine\_version \+ osm\_data\_version) and PhotonGeocoder (filtering to ServiceArea bbox, mapping properties to labelled candidate points).  
> * **HTTP/API contract considerations:** Expose Market-owned POST /v1/geocode/search, POST /v1/geocode/reverse, and POST /v1/quote (market\_id, selected\[span\_9\](start\_span)\[span\_9\](end\_span)\_pickup, dropoff, idempotency\_key). Return quote\_id, expires\_at, integer distance\_m/duration\_s, total\_minor, geometry (polyline6/GeoJSON), provider\_version, osm\_data\_version, and traffic\_mode: "none". Return fixed machine-readable error codes with HTTP 400/422/503 on failure.  
> * **Reuse & file touchpoints:** Reuse PR \#18 contract samples and PR \#23 crates/huber-geo without overwriting open PRs. Future edits post-AUTH-01 merge: crates/int01/ (route/quote handlers), src/services/booking.ts (replace unused GeoPorts sketch), existing request UI component (search box \+ pin drag \+ OSM attribution), docs/architecture/decisions/ADR-005-geospatial-stack.md, fixtures/lancaster-service-area.geojson, and infra/geo/ Docker Compose.  
> * **Privacy & security invariants:** Zero coords/addresses/salts in public DHT, logs, or Git. Do not log Debug\[span\_21\](start\_span)\[span\_21\](end\_span) output of points/routes. Enforce ServiceArea on both requested and snapped endpoints. Never fall back to straight-line distance labelled as road ETA. Keep v2 verifier passing alongside any future v3 agreement.  
> * **Minimum passing & fault-injection tests:** PR \#18 positive/negative samples decode/reject; recorded Lancaster 5,200 m / 840 s yields 1295 minor units in Rust and TypeScript; all 17 failure codes \+ unreadable JSON \+ 5200.0 float string \+ drift \> 1% \+ 1 m \+ snapped point outside area yield **no quote**; stopped container / timeout / HTTP 500 returns explicit error; ≥100 directed Lancaster journeys emit p50/p95 report.  
> * **Benchmark commands (outline):**  
>   osmium extract \-p fixtures/lancaster-service-area.geojson \\  
>     england-latest.osm.pbf \-o data/lancaster.osm.pbf  
>   sha256sum data/lancaster.osm.pbf \> data/lancaster.osm.pbf.sha256  
>   docker compose \-f infra/geo/docker-compose.yml up \-d  
>   cargo run \--release \-p huber-geo-bench \-- \--area lancaster \--corpus fixtures/lancaster-112.jsonl

> * **Independent vs. gated work packages:** *Independent now:* WP2 benchmark harness & Lancaster corpus (once polygon approved), PR \#18/\#23 review, ADR-005 PR draft. *Must wait:* crates/int01 Market wiring (wait for AUTH-01 PRs \#14/\#16), WP4 UI live hookup (wait for WP3 sign-off), WP5 v3 signed route bytes (wait for WP4 \+ maintainer approval).  
> * **Stop/Go conditions:** **STOP** if provider failure ever yields a synthetic/straight-line quote, if coordinates appear in logs/DHT, or if snapped endpoints outside ServiceArea are priced. **GO** for WP4 once WP3 records measured Lancaster p50/p95 tables meeting maintainer-approved limits.

## **Final decision framework**

| Dimension | Option A — Minimal Experimental Stack | Option B — Local Marketplace Technical Beta | Option C — Future Multi-Market Architecture |
| :---- | :---- | :---- | :---- |
| **Scope** | Local Docker Valhalla 3.8.3 \+ Photon 1.3.0 \+ synthetic GEO-01 drivers (Lancaster only). | Single-city self-hosted stack on EU VPS (e.g., Hetzner CX33) supporting real-device GPS, road ETAs, Auth, and SQLCipher vaults. | Multiple independent city cooperatives, federated DNA cloning, HA Valkey 9.2 \+ 3-node openraft witness, CDN tiles, optional live-traffic overlays. |
| **Engineering Complexity** | **Low** — builds directly on PR \#18/\#23 and local Compose. | **Moderate** — adds TLS proxy, zero-log config, backups, real-GPS checks, monitoring. | **High** — distributed consensus, federation (TOMP-API 2.0), BFT/threshold ops. |
| **Data Privacy** | Highest (local loopback only, synthetic riders/drivers). | High (self-hosted EU/UK VPS, RAM-only presence, zero third-party search leakage). | Strongest institutional isolation across independent operators. |
| **Monthly Infra Cost** | €0 (developer laptop / CI). | **\~€8.99–€16.49/mo** excl. VAT (Hetzner CX33–CX43, incl. IPv4). | Hundreds of €/mo+ across HA clusters, EdgeNodes, KYC & 24/7 safety desk. |
| **Maintenance & Risk** | Minimal; derived OSM rebuilds manual. | Manageable for 1 operator; risk of single-node downtime and uncalibrated peak-hour ETA bias. | High operational burden; premature before single-city PMF. |
| **Scalability** | Developer/benchmark only (no public load). | Dozens to low hundreds of concurrent drivers (ESTIMATE, load-test required). | Thousands of drivers across independent metros. |

**Recommended choice for Huber's next milestone:** Execute **Option A immediately** to complete GEO-02 WP2–WP4 deterministically on Lancaster with zero cloud spend, while keeping all interfaces ready for **Option B** as the subsequent single-city real-device beta milestone. Defer **Option C** until more than one independent city operator or \>300 simultaneous drivers justify the operational overhead.

#### **Works cited**

1\. Releases · valhalla/valhalla \- GitHub, https\://github.com/valhalla/valhalla/releases 2\. Valhalla \- Open Source Routing Engine for OpenStreetMap \- GitHub, https\://github.com/valhalla/valhalla 3\. Photon \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Photon 4\. photon/CHANGELOG.md at master \- komoot \- GitHub, https\://github.com/komoot/photon/blob/master/CHANGELOG.md 5\. valhalla/CHANGELOG.md at master \- GitHub, https\://github.com/valhalla/valhalla/blob/master/CHANGELOG.md 6\. Releases · Project-OSRM/osrm-backend \- GitHub, https\://github.com/Project-OSRM/osrm-backend/releases 7\. GraphHopper \- Wikipedia, https\://en.wikipedia.org/wiki/GraphHopper 8\. GitHub \- graphhopper/graphhopper: Open source routing engine for, https\://github.com/graphhopper/graphhopper 9\. Pricing Plans for Maps, Geocoding, & Routing APIs \- Stadia Maps, https\://stadiamaps.com/pricing/ 10\. komoot/photon: an open source geocoder for openstreetmap data, https\://github.com/komoot/photon 11\. Releases · osm-search/Nominatim \- GitHub, https\://github.com/osm-search/Nominatim/releases 12\. Compare geocoding APIs: Google, Mapbox, Geoapify \| geolith, https\://geolith.app/compare 13\. Store geocoding results permanently \| geolith, https\://geolith.app/features/permanent-storage 14\. Cloud-hosting provider for developers & teams, https\://www\.hetzner.com/cloud/ 15\. secure vps hosting made in germany \- Hetzner, https\://www\.hetzner.com/cloud-made-in-germany/ 16\. Hetzner Cloud Pricing 2026 \| CX22, CX23 & IPv4 Costs \- VPSDEX, https\://vpsdex.com/en/activity/hetzner-cloud-pricing-2026/ 17\. Overview \- Valhalla Docs, https\://valhalla.github.io/valhalla/api/route/overview/ 18\. Releases · komoot/photon \- GitHub, https\://github.com/komoot/photon/releases 19\. Nominatim usage policy \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Nominatim\_usage\_policy 20\. Pelias is a modular open-source geocoder using Elasticsearch., https\://github.com/pelias/pelias 21\. Pelias \- OpenStreetMap Wiki, https\://wiki.openstreetmap.org/wiki/Pelias 22\. Cheap cloud-hosting – low vps prices for developers \- Hetzner, https\://www\.hetzner.com/cloud/cost-optimized/ 23\. How Uber uses AI to serve you better \- Louis-François Bouchard, https\://www\.louisbouchard.ai/uber-deepeta/

---

## Source 7 of 7 — Huber Technical Architecture Review

**Purpose:** Wider Holochain, authority and mobile architecture context  
**Original repository path:** `docs/research/reports/Huber Technical Architecture Review.md`  
**Pinned source commit:** `8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e`  
**Original file blob SHA:** `4c7e8594e1905bc3e55662b9c257e694ab332188`  
**Original URL:** https://github.com/ConorTttttt/Huber/blob/8b74ad7ea0c6b80fe46f5b97f316adc6b387bd8e/docs/research/reports/Huber%20Technical%20Architecture%20Review.md

# **Huber Independent Technical Architecture Review and Research Advancement**

This independent technical architecture review audits the preliminary *Huber Technical Reference Report* against primary Holochain 0.7.2 documentation, source repositories, and issue trackers, exhaustive distributed-protocol model checking, mobile operating system constraints, and 2025–2026 statutory and judicial rulings as of December 17, 2026\. The preliminary report rightly rejects naive public-DHT GPS tracking and correctly concludes that a hybrid, cooperatively operated deployment is the only legally viable path. However, it is **not implementation-ready** \[Verified\]: independent verification and state-space model checking expose four critical architectural flaws that would cause silent double-booking, rapid DHT gossip stalls, GDPR compliance failures, and open-source licensing conflicts if implemented as specified.  
Four decisive corrections govern Huber's path toward implementation. First, exhaustive finite-state verification demonstrates that the report's two-phase bilateral DriverLock protocol permits **zero-warrant double-booking** under ordinary honest mobile clock skew (±5 s) and trivial Byzantine timestamp manipulation, while its candidate Rust validation zome fails to compile against Holochain 0.7 types and contains an exploitable .take(20) scan-horizon bypass \[Experimentally Demonstrated\]. Second, the report overlooks open Holochain Issue \#6062 (an unbatched SQLite query that crashes gossip above 10,922 offered op IDs) and underestimates its own Hybrid DHT storage footprint by **13.5x to 34x** by forgetting that private entries written on huber\_city\_dna still publish two public DHT operations per action \[Verified\] / \[Experimentally Demonstrated\]. Third, the report misidentifies Holochain's core license as Apache-2.0 rather than **CAL-1.0** (which carries strict network-copyleft User Data obligations), misses the landmark July 2025 UK Supreme Court judgment in *D.E.L.T.A. Merseyside v Uber Britannia* \[2025\] UKSC 31 permitting non-principal agency booking outside London, and overlooks the September 2025 CJEU *EDPS v SRB* ruling alongside mobility re-identification bounds showing that unblinded public CompletedTripProof graphs constitute re-identifiable personal data \[Verified\]. Fourth, the recommended Phase 1–5 Tauri 2 mobile stack faces unquantified iOS Jetsam memory-pressure risks (WKWebView \+ wasmi \+ MapLibre), while Holochain sharding has slipped to 0.9.x behind an 0.8.x roadmap estimated at \~71 weeks remaining \[Verified\].  
All findings throughout this review are explicitly classified into five epistemic categories: \[Verified\] (confirmed directly from primary documentation, source repositories, official filings, court rulings, or peer-reviewed papers), \[Experimentally Demonstrated\] (proven via executable numerical audits or exhaustive state-space model checking performed for this review), \[Inferred\] (logically derived from verified technical or economic constraints), \[Proposed\] (revised architecture, formal specification, or experimental design advancing Huber), and \[Unresolved\] (material empirical, upstream, or legal uncertainty requiring physical testing or jurisdictional counsel). Because the source PDF text extraction omits explicit page numbers, all original-report references cite exact section and subsection numbers.

## **1\. Executive Assessment of the Original Report**

The preliminary *Huber Technical Reference Report* succeeds as a wide-ranging industry landscape survey and strategic scoping paper \[Verified\]. Its strongest enduring contributions are establishing that public DHTs cannot absorb high-frequency GPS streams, tracing why commercial incumbents abandoned eventual consistency for strongly consistent trip fulfillment (exemplified by Uber's Ringpop/Cassandra-to-Spanner rewrite), recognizing that iOS background process suspension requires external APNs wake-ups, and grounding marketplace viability in empirical shutdowns and enforcement actions such as Teleport (January 2025\) and Empower (September 2025\) \[Verified\].  
As an authoritative engineering specification, however, the original report fails six critical technical gates \[Verified\]. First, its distributed booking protocol relies on informal reasoning rather than formal state-space analysis, asserting "0.00% duplicate bookings among honest nodes" without modeling mobile clock skew, Holochain's self-reported action timestamps, or the Two-Generals partial-commit boundary. Second, its Holochain 0.7 feasibility assessment remains surface-level: the candidate integrity zome will not compile on 0.7's Option\<ActionHash\> prev\_action type, assumes remote DHT validators can inspect private entry contents, misattributes conductor-level revoke\_zome\_call\_capability as a zome call, misses open gossip-crash Issue \#6062 (despite citing its GitHub URL in Works Cited \#129\!) and clone-upgrade Issue \#5973, and recommends reusing outdated holochain-open-dev modules.  
Third, its data architecture leaks sensitive operational metadata and incurs severe op amplification because placing private operational entries (RideAgreement, TripEvent, PaymentReceipt, capability grants) on huber\_city\_dna still emits 46 public DHT operations per completed ride and exposes driver shift patterns and bipartite rider-driver social graphs to every peer on the city network \[Experimentally Demonstrated\] / \[Inferred\]. Fourth, the report converges on Architecture D after comparing only four stylized topologies (A–D), bypassing serious evaluation of non-custodial zero-arc proxying (h2hc-linker), ephemeral geo-pubsub networks (iroh-gossip and Nostr ephemeral relays), and an explicit split between a regional linearizable lease witness and an agent-owned contract ledger \[Inferred\]. Fifth, citation and open-source license hygiene breaks down at key points — miswiring Gabow & Tarjan (1989) as Bertsekas's auction paper, citing Kleppmann's Convergence overview as Hellerstein & Alvaro's CALM paper, mislabeling Holochain's CAL-1.0 core license as Apache-2.0, and recommending Redis (now RSALv2/SSPLv1/AGPLv3) and Volla Messages (Volla License 1.0) without license review \[Verified\]. Finally, its 34-week roadmap assumes Holochain 0.8+ sharding and smooth migrations will materialize by Month 9, contradicting Holochain's November 30, 2026 roadmap showing 0.8.x at 20% (\~71 weeks remaining) and sharding deferred to 0.9.x \[Verified\].

## **2\. Verified Findings and Corrections**

Every major technical, mathematical, regulatory, and software-version claim in the preliminary report was audited independently against primary repositories, official documentation, court rulings, SEC filings, and executable verification scripts. Exact section references replace page numbers because page markers are absent from the source PDF extraction.

| \# | Original Claim & Section Ref | Supporting Evidence | Contradictory Evidence | Verification Status | Corrected Interpretation | Implications for Huber | Further Experiment Required? |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **1** | Holochain 0.7.2 tagged Dec 3, 2026 (Dev Pulse 158 Dec 14\) fixes \#5977 iOS Lair socket path, \#6060 startup lag, unconditional Iroh/QUIC, 1 MB Direct Signals, public-only restore\_from\_dht (Exec Summary, §9.1). | Dev Pulses 156–158 and GitHub releases verify 0.7.2 (2026-12-03), \#5977, \#6060, \#5726, \#5962, 1 MiB SendDirectSignal, public-only restore\_from\_dht, and Iroh-only transport. | Official 0.7 compatibility table still lists 0.7.1 as recommended; Dev Pulse 158 explicitly notes Tauri iOS tooling still needs work and mobile background signal processing remains unsolved; runtime-tauri has 1 star and holochain-conductor-runtime has 52 crates.io downloads. | **Verified (with maturity caveat)** \[Verified\] | Core 0.7.2 APIs exist as claimed, but mobile packaging and background signal execution remain early alpha/beta, not production-hardened. | Isolate Holochain behind a clean Rust runtime trait; do not assume turnkey iOS stability before physical device benchmarking. | **Yes** (EXP-01, EXP-02: physical iOS/Android boot, Jetsam, NAT tests). |
| **2** | Candidate validate\_create\_driver\_lock enforces driver exclusivity via must\_get\_agent\_activity(..., ChainFilter::new(action.header.prev\_action.clone()).take(20)) and 20 s lock\_expiry\_ts (§11.4). | Holochain 0.7 uses Action { header, data } with ActionHeader { author, timestamp, action\_seq, prev\_action }. | (1) prev\_action is Option\<ActionHash\>, so passing it directly to ChainFilter::new fails compilation. (2) .take(20) is trivially bypassed by writing 20 dummy actions. (3) Official docs warn action timestamps are untrusted self-reports; BFS model checking proves honest ±5 s clock skew and Byzantine clock jumps produce **zero-warrant double-booking**. (4) must\_get\_agent\_activity breaks on iOS wasmi (wasmer\#6397). | **Refuted / Incorrect** \[Verified\] / \[Experimentally Demonstrated\] | The proposed 2-phase protocol and Rust validation zome are neither compilable nor safe against honest clock skew, chain-horizon padding, or Byzantine timestamps. | Replace with Witness/Relay Epoch-Fenced leases plus O(1) inductive prev\_terminal\_action pointers via must\_get\_action. | **Yes** (EXP-01 for wasmer\#6397; EXP-03 for chaos clock-skew Sweettest). |
| **3** | Scenario C (Huber Hybrid) generates 54.4 KB/driver/day (\~3.4 KB/ride), yielding 1.632 GB/30 d at 1,000 drivers and stabilizing at 82 MB/peer under R=50 sharding (§18.1). | Decimal arithmetic 3.4 KB × 16 × 30 × 1,000 \= 1.632 GB is internally consistent *if* only 4 public entries exist. | In Holochain, **every private entry** on huber\_city\_dna still publishes 2 public DHT ops (CreateRecord action header \+ AgentActivity), and every public entry or link publishes 3 ops. Huber's own lifecycle emits \~46 DHT ops/ride \= modeled **22.1–55.2 GB/30 d at 1,000 drivers** (at 1.0–2.5 KB/op SQLite overhead, 13.5x–34x higher). Open Issue \#6062 (filed on 0.7.1, unmentioned in 0.7.2 fixes) crashes gossip above 10,922 op IDs — reached in **3.56 h at 100 drivers**. Sharding is deferred to 0.9.x. | **Incorrect / Severely Understated** \[Verified\] / \[Experimentally Demonstrated\] | Placing private operational entries on huber\_city\_dna causes severe op amplification and rapidly triggers Holochain Issue \#6062's SQLite bind limit. | Evict ALL private trip entries and grants from huber\_city\_dna to huber\_private\_vault\_dna; verify/patch \#6062; adopt zero-arc mobile peers. | **Yes** (EXP-04: Wind Tunnel op-count & SQLite disk telemetry; \#6062 check on 0.7.2). |
| **4** | Active tracking uses \~1.01 MB/shift (\<5 KB/min NFR-3) and idle presence uses 0.15 MB/4 h (§8.4, §17.3, §18.1). | Raw payload 4,800 × 220 B \= 1.007 MiB (4.30 KiB/min) matches arithmetic. | Ignores IP/UDP/QUIC/Iroh/Holochain headers and ACKs (modeled \+180 B/msg → **1.83 MiB / 7.81 KiB/min**, breaching \<5 KB/min NFR-3). 0.15 MB / 960 beacons \= 156 B/beacon, smaller than a signed Ed25519 \+ VC hash \+ H3 \+ TLS WS frame (modeled \~350 B → **0.34 MB**; HTTPS POST \~1.2 KB → **1.15 MB**). | **Partially Incorrect (Payload-Only)** \[Experimentally Demonstrated\] / \[Inferred\] | Payload-only arithmetic omitted cryptographic framing and transport headers. | Revise NFR-3 to \<10 KiB/min active wire budget; require persistent binary WebSocket/QUIC streams (never per-beacon HTTPS POST) for idle presence. | **Yes** (EXP-02: physical cellular packet capture). |
| **5** | Holochain core license is Apache-2.0 ("matching Holochain and Flowsta", §20.3 ADR-003). | Flowsta DNAs (flowsta-identity-dna, flowsta-private-dna), hdk, and kitsune2 are Apache-2.0. | holochain/holochain (the conductor core embedded by holochain-conductor-runtime) is licensed under **CAL-1.0** (Cryptographic Autonomy License 1.0), a network-copyleft license carrying mandatory User Data autonomy obligations. hc\_uniffi is **MPL-2.0**. | **Incorrect** \[Verified\] | Embedding the Holochain conductor in-process triggers CAL-1.0 obligations on modified conductor/combined works and User Data portability. | Obtain formal OSS IP counsel opinion on CAL-1.0 mobile App Store linking before commercial launch; maintain clean runtime/IPC boundaries. | **No** (Requires OSS legal counsel). |
| **6** | UK PHV law mandates triple licensing and deems booking contracts made with the Operator as principal, citing *UTAG v TfL* (2022) and *DELTA v Uber* (Jul 2024\) (§15.4). | Triple licensing lock (Driver, Vehicle, Operator) and London's 1998 Act principal rule (Uber London v TfL \[2021\] EWHC 3290\) are verified. | Misses the July 29, 2025 UK Supreme Court judgment in ***D.E.L.T.A. Merseyside Ltd v Uber Britannia Ltd*** **\[2025\] UKSC 31** unanimously dismissing Uber's appeal and holding that outside London and Plymouth (1976 Act), licensed PHV operators **may lawfully use agency/intermediary models** without contracting as principal. | **Outdated / Materially Incomplete** \[Verified\] | Non-London UK cooperatives (e.g., Cambridge) are not forced into principal contracting, avoiding automatic principal VAT/liability structures when properly organized. | Enables Stripe Connect Direct Charges (driver as Merchant of Record) for non-London UK pilots; keep Separate Charges for London (1998 Act). | **No** (Requires UK PHV/tax counsel). |
| **7** | Public DHT CompletedTripProof { blinded\_id, passenger, driver, completed\_ts } and Rating are "Zero-PII" and GDPR-compliant under EDPB 02/2025 v2.0 (Jul 7, 2026\) (§12.1, §12.2, §15.4). | EDPB Guidelines 02/2025 v2.0 adoption on July 7, 2026 and its recommendation to keep personal data off-chain are verified. | Misses CJEU ***EDPS v SRB*** **(C-413/23 P, Sept 4, 2025\)** ruling that (a) personal opinions/feedback constitute personal data and (b) identifiability is assessed from the controller's and recipients' reasonably likely means. Because counterparties know each other's real identity and 4 coarse spatiotemporal points identify 95% of individuals, public (passenger\_pubkey, driver\_pubkey, exact\_ts) graphs remain re-identifiable personal data. | **Overstated / Legally Fragile** \[Verified\] / \[Inferred\] | Unblinded public ride pairs and exact timestamps are **pseudonymous personal data**, not zero-PII anonymous records. | Blind passenger keys per trip (\`Blake2b256(pk |  |
| salt)), use per-trip ephemeral rating keys, bucket public timestamps to UTC week, and remove private headers from huber\_city\_dna\`. | **Yes** (EXP-06: graph-linkage & metadata privacy audit). |  |  |  |  |  |  |
| **8** | Section 7.3 Worked Example: Greedy FIFO \= 22.00 min, Kuhn-Munkres \= 20.50 min (mean 4.125 min incl. 1.5 s avg batch wait; 6.8% reduction), Bertsekas \= 20.50 min in 13 bid messages (§7.3). | Exact solver execution confirms Greedy \= 22.00 min (mean 4.40, max 6.00), KM \= 20.50 min (unique optimum, max 5.00, 6.82% excl. batch wait), and Bertsekas (eps=0.05) hits 20.50 min. | (1) Actual batch waits for \[0.0, 0.8, 1.5, 2.1, 2.9\] resolved at t=3.0 s average **1.54 s (0.0257 min)**, not 1.50 s — true net wait reduction is **6.23%**. (2) Bertsekas bid count spans 7–13 (median 9.5, Gauss-Seidel 12\) across 120 orderings. (3) Bib \#20 misattributes **Gabow & Tarjan (1989)** (10.1137/0218069) to Bertsekas and Kleppmann's Convergence overview to Hellerstein & Alvaro's CALM paper. | **Mostly Verified (Minor Math Error \+ Broken Citations)** \[Experimentally Demonstrated\] / \[Verified\] | Core batching benefit holds, but batch-wait accounting was approximated and foundational citations were miswired. | Correct citations; simulate Bertsekas under realistic 150–400 ms cellular jitter before comparing against regional IKM. | **Yes** (EXP-07: RideAustin trace replay \+ cellular jitter). |
| **9** | vc\_format: "vc+sd-jwt" with W3C VCDM v2.0 (May 15, 2025\) and Bitstring Status List v1.0 (§12.2, §15.1). | W3C VCDM v2.0 and Bitstring Status List v1.0 ratified May 15, 2025; SD-JWT base spec is IETF RFC 9901 (Nov 2025). | Current IETF draft-ietf-oauth-sd-jwt-vc (Nov 2026, IESG evaluation) mandates media type **application/dc+sd-jwt** (typ: "dc+sd-jwt"), replacing vc+sd-jwt, and remains an Internet-Draft. Cross-language benchmarks confirm JSON-LD VCDM canonicalization costs 31–49x more with SSRF/DoS exposure. | **Partially Outdated** \[Verified\] | Choosing SD-JWT VC over JSON-LD VCs is strongly validated on performance and security, but wire typ is dc+sd-jwt and requires draft pinning. | Pin exact draft-ietf-oauth-sd-jwt-vc version (dc+sd-jwt) paired with Bitstring Status List v1.0; avoid JSON-LD RDFC-1.0 on mobile. | **No** (Benchmark Rust verifier in EXP-06). |
| **10** | Coordinator zomes upgrade cleanly without DNA forks; Holochain 0.8+ delivers sharding and migration in Phase 9 / Months 9+ (§9.3, §19). | Coordinator upgrades via UpdateCoordinators work on non-cloned cells (proven by Flowsta v1.4). | Holochain Issue **\#5973** flags that coordinator\_upgrades.md **does not define what an app update does to cloned cells**. Official roadmap (Nov 30, 2026\) places 0.8.x at 20% (\~71 weeks remaining, Coordinator Updates at 9%) and defers sharding to **0.9.x (0%)**. | **Refuted / Overstated** \[Verified\] | City-DNA cloning \+ hot upgrades \+ Month-9 sharding directly conflicts with Holochain's verified 0.8/0.9 delivery schedule. | Build explicit epoch-based export/import migration from Phase 2; rely on **zero-arc mobile peers \+ full-arc EdgeNodes** instead of waiting for sharding. | **Yes** (EXP-04: test UpdateCoordinators on cloned city cells \+ zero-arc target\_arc\_factor: 0). |
| **11** | Directly reuse holochain-open-dev (profiles, file-storage, notifications), volla-messages, and Redis/DashMap (§13.1, §13.4, §16). | h3o (BSD-3-Clause), Valhalla (MIT), Ferrostar (BSD-3-Clause), MapLibre (ISC/BSD), and Protomaps (BSD-3/CC0) are active and permissive. | holochain-open-dev/peer-status & profiles manifests target Holochain 0.2.3/0.2.6 and profiles stores profiles publicly inside the host DNA; volla-messages uses non-standard **Volla License 1.0** with a broken 0.6.1 Android service build; Redis 7.4+/8 uses **RSALv2/SSPLv1/AGPLv3** (forked to BSD-3-Clause **Valkey 9.2**). | **Partially Incorrect / Unsafe Reuse** \[Verified\] | Unchecked reuse introduces version incompatibility, public-DHT PII leakage, and copyleft/proprietary license friction. | Replace Redis with **Valkey 9.2 (BSD-3-Clause)**; reference runtime-tauri instead of volla-messages; author clean 0.7.2 zomes rather than importing legacy holochain-open-dev crates. | **No** (Dependency & license governance). |
| **12** | Commercial & regulatory benchmarks: Uber Q2 2026 (3.9B trips, $58.0BGB,25.4%Mobilityratio),NammaYatriFY26(₹37.5Crrev,₹43.8Crloss),Teleport(1,321rides),EmpowerDCruling,EUPWD(Dec2,2026),CASB371($60k/\$300k UM/UIM), Stripe Visa 4d 18h, DRIFE (276/1,050 rides) (§4.1, §14.2, §15.4, §16). | SEC Q2 2026 filing confirms 3,867M trips, \$58,022M GB, Mobility rev/GB \$7,363M / \$28,988M \= 25.40%; press filings corroborate Namma Yatri FY26 (₹37.5 Cr / ₹43.8 Cr) and Teleport (1,321 rides); *Yazam v. DFHV*, EU PWD (Slovakia/Italy/Estonia in force), CA PUC §5433 SB 371, SEPA VoP Oct 9, 2025, RideAustin 40–126 empty miles, and Bundeskartellamt Apr 2025 EEA Google Maps commitments are verified. | (1) Original Bib \#12 cited Uber's **Q1** press release for Q2 figures; Q2 Mobility ratio reflects GAAP business-model changes (Q2 2025 was 30.7%), not a uniform fee. (2) Stripe Visa **online CIT** holds last **7 days**, online **MIT** lasts **4d 18h**, in-person holds last **2 days**, and v1 idempotency keys expire in **24 h**. (3) **DRIFE's 276/1,050 TOKEN2049 rides** and Namma Yatri's exact Aug 2026 149.8M count lack primary verification here (Business Standard verified 100M in Jun 2025). | **Mostly Verified (Specific Precision Errors & Unverified Figures)** \[Verified\] / \[Unresolved\] | Core market and statutory context is solid, with targeted corrections required on Stripe hold/idempotency rules, Uber GAAP accounting nuance, and unverified DRIFE stats. | Persist payment idempotency durably in bridge DB (\>24 h); read capture\_before dynamically from Stripe charges; drop unverified DRIFE claims. | **No**. |

This amplification gap arises directly from Holochain's action-to-DHT-operation translation rules, which the preliminary report omitted \[Verified\]. Even when RideAgreement, TripEvent, PaymentReceipt, and capability grants use EntryVisibility::Private, every action written inside huber\_city\_dna still broadcasts its signed ActionHeader to two public DHT basis addresses: CreateRecord (at the ActionHash) and AgentActivity (at the author's AgentPubKey). Counting 14 private lifecycle actions (×2 ops), 4 public entries (×3 ops), and 2 public links (×3 ops) produces 46 DHT operations per completed ride before accounting for declines, retries, or cancellations. Using a conservative analytical estimate of 1.0–2.5 KB per SQLite op row (including B-tree indexes, validation receipts, and SQLCipher page overhead — to be measured empirically in EXP-04) \[Inferred\], a 1,000-driver metro accumulates 22.1–55.2 GB per 30 days on every full-arc peer. More urgently, open Holochain Issue \#6062 (introduced in 0.7 PR \#5792, reported on 0.7.1, and absent from 0.7.2's Dev Pulse 158 fix list) crashes gossip whenever a peer offers more than 10,922 op IDs in a single exchange (32,766 SQLite bind variables ÷ 3 IN (...) clauses), dropping ops and leaving peers stuck with null storage arcs. At 46 ops/ride and 16 rides/driver/day, even a modest 100-driver pilot crosses 10,922 ops in 3.56 hours.

## **3\. Unsupported Assumptions**

Auditing the preliminary specification exposes ten consequential assumptions treated as settled engineering premises without adequate verification \[Verified\] / \[Inferred\]:

> 1. **Private entries inside a shared city DNA leave no public DHT trace** *(Refuted \[Verified\])*: Private entries omit CreateEntry payloads, yet still publish signed action headers to CreateRecord and AgentActivity on the shared DHT. Storing TripEvent or PaymentReceipt inside huber\_city\_dna exposes every driver's exact working schedule and trip cadence to every city peer.  
> 2. **Remote DHT validators can enforce invariants over private DriverLock or RideAgreement fields** *(Refuted \[Verified\])*: Remote validators running validate(op) on private entries receive only the public Action header and cannot inspect private entry fields such as lock\_expiry\_ts or terminal closure references. Exclusivity checks must validate strictly public (zero-PII) state transitions or delegate serialization to an external witness.  
> 3. **Self-reported Holochain timestamps safely bound booking lock expiry** *(Refuted \[Experimentally Demonstrated\])*: Holochain's AgentActivity system validation checks timestamp monotonicity (ts\_n \>= ts\_{n-1}), not wall-clock truth; official documentation explicitly warns that compromised conductors can self-report arbitrary future timestamps. Model checking confirms that honest ±5 s clock skew or a Byzantine clock jump enables double-booking with zero DHT warrant.  
> 4. **Holochain 0.7.2 \+ Tauri 2 offers a low-risk Phase 1–5 mobile PoC** *(Unsupported \[Unresolved\])*: As of December 2026, holochain/runtime-tauri has 1 GitHub star and holochain-conductor-runtime has 52 crates.io downloads, Dev Pulse 158 confirms the Tauri runtime still needs iOS work, and combining WKWebView (whose JS VM Gigacage reserves \~1 GB virtual address space) with wasmi and MapLibre risks severe iOS Jetsam or virtual-memory crashes on 4–6 GB iPhones.  
> 5. **Android Foreground Services guarantee uninterrupted background offer delivery** *(Refuted \[Verified\])*: Beyond stock Android 14–16 restrictions, aggressive OEM task killers (Samsung One UI Deep Sleeping Apps, Xiaomi MIUI/HyperOS, OnePlus OxygenOS, Huawei EMUI) routinely kill foreground services and silently revert battery whitelists unless drivers complete brand-specific setup steps. Additionally, Google Play's April 2026 policy update (effective August 26, 2026\) removed geofencing as an approved Foreground Service use case.  
> 6. **Multi-device key management can be deferred to Phase 9** *(Unsafe \[Verified\])*: Drivers regularly swap between dashboard handsets and personal phones. Loading the same Lair seed onto two devices without a **Chain Head Coordinator (holochain\_chc)** guarantees accidental concurrent source-chain forks, triggering permanent Holochain Immune System warrants and network-wide peer blocking.  
> 7. **Cloned city DNAs support hot coordinator upgrades via UpdateCoordinators** *(Unverified / Undefined \[Verified\])*: Holochain Issue \#5973 explicitly documents that docs/design/coordinator\_upgrades.md does not specify what an application update does to a role's cloned cells.  
> 8. **Direct SEPA Instant P2P bank transfers protect driver privacy** *(Refuted \[Verified\])*: Mandatory Eurozone Verification of Payee (VoP), enforced since October 9, 2025, checks the payee's registered **legal name against their IBAN** prior to transfer. Direct rider-to-driver SEPA transfers therefore disclose drivers' legal names and personal IBANs to every passenger unless buffered through a cooperative account.  
> 9. **Pilot drivers average 16 completed rides per day** *(Optimistic \[Verified\])*: Peer-reviewed empirical analysis of the RideAustin non-profit TNC dataset (Tengilimoglu & Wadud, 2022\) measured a mean of **10 trips per working day** (range 5–20) alongside 40–126 empty miles per 100 paid miles. Financial and liquidity modeling must stress-test 8–10 trips/day as well as 16\.  
> 10. **Holochain 0.8+ sharding will arrive in time for Phase 9 scaling** *(Refuted \[Verified\])*: Holochain's November 30, 2026 roadmap places 0.8.x at 20% (\~71 weeks remaining, pushing 0.8 into mid-2028) and defers unstable-sharding to unstarted 0.9.x planning.

## **4\. Missing Research Areas**

Six critical engineering and operational domains were either omitted or treated cursorily in the preliminary report \[Verified\] / \[Inferred\].

### **4.1 Real-World Mobile Constraints and On-Device vs. Hosted Comparison**

The original report concentrated narrowly on iOS background suspension and Android's foregroundServiceType="location" declaration. Production ride-hailing apps must operate reliably across eleven adverse mobile conditions where on-device Holochain conductors and hosted/proxied agents diverge sharply \[Verified\] / \[Inferred\]:

| Real-World Condition | On-Device Holochain Conductor (0.7.2 \+ Lair) | Hosted Agent / Non-Custodial Linker (h2hc-linker) | Required Architectural Mitigation for Huber |
| :---- | :---- | :---- | :---- |
| **Locked phones** | Android Doze throttles CPU/network absent active FGS \+ wake-lock; iOS suspends the in-process wasmi conductor shortly after screen lock. | Always-on server holds network state and wakes locked phones via high-priority visible APNs/FCM push. | iOS active shifts require dashboard keep-awake (isIdleTimerDisabled) plus visible APNs alerts; Android uses location FGS \+ OEM setup check. |
| **Backgrounded applications** | Stock Android FGS persists, but Samsung/Xiaomi/OnePlus task killers silently terminate backgrounded services; iOS halts conductor unless active allowsBackgroundLocationUpdates retains brief throttled CPU slices. | Server maintains live offer queues and wakes backgrounded apps on demand via APNs/FCM. | Never depend on in-process SendDirectSignal or call\_remote to deliver an initial RideOffer to a backgrounded peer; route initial offers through the Push Bridge. |
| **Suspended & terminated processes (Jetsam / LMK)** | iOS Jetsam terminates high-footprint background apps (WKWebView Gigacage \+ wasmi \+ MapLibre); Android LMK kills backgrounded apps when opening Camera. Debug iOS A14 cold boot takes \~34.0 s\! | Thin mobile UI reconnects to edge WebSocket in \<1 s with zero WASM/conductor cold boot. | **Critical finding**: A 34 s iOS cold boot exceeds a 15 s offer countdown\! Benchmark release Swift UniFFI vs. Tauri 2 in EXP-01; retain h2hc-linker fallback if cold boot exceeds 5–10 s. |
| **Notification delivery delays** | APNs background pushes (content-available: 1\) require apns-priority: 5 (priority 10 is rejected) and are deferred up to 24 h or dropped if force-quit; normal FCM batches in Doze. | Subject to identical OS push ceilings when backgrounded, but foregrounded WebSockets bypass push latency. | Send high-priority visible alert notifications (apns-priority: 10, FCM high priority) carrying Witness offer\_expiry\_ts so stale late alerts are immediately discarded. |
| **Weak cellular connectivity** | Iroh QUIC retries over UDP and falls back to TCP 443 Iroh relay; call\_remote uses a 60 s default timeout; Kitsune2 unreachable-peer cooldowns (Issues \#4999/\#4978, discussed up to 20 min) risk blackholing transiently offline counterparties\! | Single client-to-edge TLS/QUIC socket recovers cleanly without peer-to-peer cooldown blackholing. | Tune Kitsune2 unreachable cooldowns (EXP-02), wrap call\_remote in idempotent retries, and poll the Witness for durable CommitCertificate recovery. |
| **Network switching (Wi-Fi ↔ 4G/5G, CGNAT)** | RFC 9000 QUIC Connection Migration retains Connection ID across IP changes via PATH\_CHALLENGE/PATH\_RESPONSE, and Iroh hole-punching succeeds \~90–95% of the time (per Iroh docs/community reporting, with relay fallback). Symmetric CGNAT rebindings still incur brief path-probing stalls. | Reconnecting against a static edge IP avoids dual-NAT hole-punching renegotiation. | Test physical Wi-Fi-to-5G handoffs mid-booking (EXP-02); ensure the Witness holds durable commit state across IP transitions. |
| **GPS inaccuracies & urban canyons** | Multipath drift (up to 53 m), cold-start fixes, and building-entrance mismatches affect client GPS identically. | Same handset sensors, though regional hubs can serve fleet-wide historical entrance snapping (Bolt ES/ML pattern). | Filter fixes \>40 m accuracy, enforce explicit draggable pickup pins with entrance notes, and run Valhalla Meili HMM map matching. |
| **Low battery & Low Power Mode** | iOS Low Power Mode halts Background App Refresh, throttles CPU, and cuts GPS polling rate; continuous full-arc DHT gossip rapidly drains battery. | Negligible background CPU/network overhead (no local gossip or WASM validation). | Operate smartphones strictly as **zero-arc** (target\_arc\_factor: 0, gated by EXP-04) and warn drivers when battery drops below 15% or Low Power Mode activates. |
| **Device restarts** | Android 15+ restricts launching certain FGS types from BOOT\_COMPLETED; local SQLCipher WAL recovery must avoid duplicating in-flight actions. | Immediate stateless reconnect and active-trip resync from regional edge. | Persist an idempotent local write-ahead trip log; on boot, query the Witness for any active CommitCertificate before accepting new offers. |
| **Application updates** | Bundling a new .happ does not upgrade installed cells; 0.6 \-\> 0.7 broke DB/wire compatibility with zero migration path; Issue \#5973 leaves clone coordinator upgrades undefined. | Rolling server updates with versioned backward-compatible APIs. | Decouple UI updates from DNA epochs; build explicit dual-conductor export/import migration tooling (modeled on Flowsta's flowsta-hc-lines). |
| **Lost or stolen devices** | Permanently destroys private source chain and Lair keys (restore\_from\_dht recovers public records only); unlocked handset permits driver impersonation. | Cooperative revokes session tokens instantaneously; trip history survives server-side. | Seal Lair passphrase behind biometric Secure Enclave / StrongBox; auto-sync encrypted hc\_seed\_bundl\[span\_108\](start\_span)\[span\_108\](end\_span)e \+ private receipts to personal cloud; revoke compromised VCs via Bitstring Status List. |

### **4.2 Kitsune2 Reachability Cooldowns, Cross-DNA Non-Atomicity, and Multi-Device Forking**

Three low-level Holochain operational hazards received no analysis in the preliminary report \[Verified\] / \[Inferred\]. First, GitHub Issues \#4999 and \#4978 document Kitsune2 placing unreachable peers on a cooldown timer (discussed at up to 20 minutes) so conductors stop querying offline agents. In urban ride-hailing, a passenger briefly losing 4G inside a lift or car park risks triggering a multi-minute cooldown that silently blocks DriverArrived or SendDirectSignal telemetry after connectivity returns. Second, bridging between huber\_city\_dna and huber\_private\_vault\_dna via CallTargetCell::OtherRole is **non-atomic**: a crash or Jetsam kill between committing a private TripCompletion and publishing a public CompletedTripProof leaves the two local SQLCipher databases inconsistent unless mediated by a local transactional outbox. Third, without deploying a **Chain Head Coordinator (holochain\_chc)**, any user importing their seed onto a second handset risks concurrent source-chain forks and permanent network banishment.

### **4.3 Subtle Metadata Privacy Leaks, Cooperative Cost Floors, and CAL-1.0 Legal Mechanics**

Three further research gaps directly constrain deployment \[Verified\] / \[Inferred\]. On privacy, public bipartite ride graphs (passenger, driver, timestamp), private action headers on huber\_city\_dna, mandatory Eurozone SEPA VoP legal-name/IBAN checks, and Iroh relay traffic metadata (where relay servers observe which EndpointId contacts which EndpointId whenever hole-punching falls back to relay) were unaddressed. On economics, the preliminary report documented Namma Yatri's FY26 deficit without modeling the break-even fleet threshold required to sustain 24/7 human safety desks and engineering without venture subsidies (addressed via sensitivity modeling in Section 5.3). Finally, embedding CAL-1.0 (holochain), MPL-2.0 (hc\_uniffi), and ODbL (OpenStreetMap) inside App Store and Google Play binaries requires formal OSS compliance review alongside Google Play's August 2026 foreground-service geofencing ban.

## **5\. Alternative Architecture Comparisons**

Rather than assuming either pure peer-to-peer decentralization or the original report's Architecture D is optimal, this review evaluates all nine candidate system topologies and separates **technical centralisation** (single logical serialization points or OS push hubs dictated by distributed-systems and mobile physics) from **organisational centralisation** (single corporate gatekeepers owning user identity, data, and pricing rents) \[Inferred\].

### **5.1 Nine-Topology Comparative Evaluation**

| Architecture Topology | Holochain Placement & Networking | Discovery & Matching Mechanism | Exclusivity & Consistency Mechanism | Technical vs. Organisational Centralisation | Replaceability & Independent Operation | Mobile Feasibility (iOS \+ Android) | Privacy & Regulatory Fit | Overall Verdict for Huber |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **1\. Fully On-Device Holochain Agents** *(Original Arch A)* | Full-arc conductor on every phone; Iroh QUIC \+ DHT gossip. | H3 Res-7 DHT links (create\_link / delete\_link). | Uncoordinated local chain locks (unsafe under clock skew & races). | Low technical; low organisational. | High (no servers beyond bootstrap/relay). | **Fails**: iOS suspends bg; 34 s debug cold boot; \#6062 & storage bloat. | **Fails**: Permanent DHT movement trail breaches GDPR; unlicensed P2P fails UK/US laws. | **Reject** for production; unsuitable beyond tiny lab tests \[Verified\]. |
| **2\. Remotely Hosted Holochain Agents** *(Cloud / Co-op Conductors)* | Conductors \+ Lair keys hosted on co-op/cloud VPS; thin HTTPS/WS mobile app. | Server-side H3 index \+ batched IKM matching. | Strongly consistent server lock \+ linear cloud source chain. | High technical; moderate organisational (per co-op). | Moderate (user exports keys/chain under CAL-1.0). | **Excellent**: \<1 s boot, minimal battery, reliable APNs/FCM wake-up. | **Weak key sovereignty** (custodial risk); clean regulatory & GDPR erasure control. | **Fallback ONLY** if EXP-01 proves iOS wasmi cold boot/Jetsam is unviable \[Proposed\]. |
| **3\. Mixed On-Device & Hosted (Zero-Arc \+ EdgeNodes / h2hc-linker)** | On-device Lair keys & signing; zero-arc (target\_arc\_factor: 0\) mobile conductor or h2hc-linker proxy \+ always-on Co-op Holo EdgeNodes \+ optional CHC. | Off-DHT RAM index on EdgeNode/Linker or Co-op Hub. | Requires Witness/CHC lease fence; EdgeNodes guarantee DHT persistence. | Moderate technical (Linker/CHC); low organisational (non-custodial). | **High**: Linkers and EdgeNodes hold zero private keys and are swappable. | **Very Good**: Eliminates mobile DHT gossip/storage drain; still uses APNs wake-up. | **Excellent**: Keys & private vault stay on phone; zero custodial risk; GDPR-clean. | **Strongest Holochain Runtime Pattern** to embed inside Revised Arch D+ \[Proposed\]. |
| **4\. Temporary Discovery Relays** *(Original Arch D)* | Full-arc on-device conductor \+ stateless Rust Geo-Relay (H3 \+ APNs/FCM). | Stateless RAM-only Geo-Relay (30 s TTL) \+ sequential Valhalla ETA. | Unfenced 2-phase DriverLock on phone (**unsafe under clock skew**). | Low-moderate technical; low organisational. | **High**: Stateless relay trivially replicated or swapped. | **Good** on Android; **fragile** on iOS due to wasmi cold boot & Jetsam. | **Flawed as originally specified** (46 ops/ride on city DHT leaks shift metadata). | **Insufficient as written**; must upgrade to epoch-fenced witness \+ vault-isolated records \[Verified\]. |
| **5\. Independent Regional Discovery Agents** *(Original Arch B)* | Mobile conductors \+ elected/staked EdgeNodes partitioned by H3 Res-5/6 zones. | Drivers emit Direct Signals to regional volunteer EdgeNodes; local matching. | Leader election / M-of-N witness per zone (complex Byzantine handoffs). | Distributed technical; community organisational. | Moderate (complex zone handoffs & leader churn). | **Poor on iOS**: Apple binds APNs signing certificates strictly to the app bundle publisher. | Moderate (RAM-only presence, but volunteer nodes lack statutory KYC/safety standing). | **Reject for MVP/Mid-Term**: High complexity without solving iOS APNs or PHV law \[Verified\]. |
| **6\. Federated Marketplaces** *(Original Arch C / Beckn / CoopCycle)* | Per-co-op Holochain city DNA \+ shared Roaming/Reputation DNA \+ federated Beckn v2 / TOMP-API gateways. | Each licensed co-op runs regional discovery/IKM; cross-co-op search via federated gateway. | Authoritative per-co-op lease witness; bilateral contracts portable across co-ops. | **Localized technical**; **federated organisational pluralism**. | **Very High**: Users switch co-ops while keeping portable VCs & reputation. | **Excellent** (each co-op/federation operates compliant push & safety stack). | **Strongest long-term legal fit** (UK PHV, US TNC, EU PWD, GDPR controllers). | **Target Ecosystem Architecture (Phase 8+)**; excessive complexity for Day-1 pilot \[Proposed\]. |
| **7\. Distributed Geographical Pub-Sub Networks** *(iroh-gossip HyParView/Plumtree or Nostr Ephemeral Relays)* | Holochain for durable proofs \+ iroh-gossip (H3 Res-6 topics) or Nostr ephemeral relays (kinds 20000–29999) for discovery. | Drivers publish signed ephemeral beacons to H3 pub-sub topics; riders subscribe locally. | **No native exclusivity**: Broadcasts trigger Gojek-2015 race storms absent witness/auction lock. | Low-moderate technical; low organisational (pluggable relays). | **High**: Relays/topics are commoditized and permissionless. | **Mixed**: iroh-gossip handles mobile churn when awake, but iOS still suspends it; Nostr lacks native APNs. | **Risky**: Open geo-pubsub exposes driver presence to passive scrapers unless gated/encrypted. | **Viable R\&D option** for open-bidding discovery relays, NOT a substitute for lease fencing \[Inferred\]. |
| **8\. Conventional Dispatch Infra \+ Agent-Owned Agreements** *(Revised Arch D+ / "Thin-Dispatch, Sovereign-Ledger")* | Conventional HA regional dispatch/matching/lease-witness (Rust \+ Valkey/Raft) \+ **Zero-Arc On-Device Holochain (or Local Signed Vault \+ EdgeNodes)** for sovereign contracts, VCs, and portable reputation. | High-QPS regional H3/Valkey index \+ Valhalla/OSRM \+ IKM batching \+ APNs/FCM wake-up. | **Model-checked strong safety**: Witness atomic CAS (FREE \-\> LEASED \-\> COMMITTED) issues durable signed CommitCertificate. | **Localized technical** (per city co-op); **federated/replaceable organisational** (open-source stack; agents own data & keys). | **Very High**: Dispatch holds zero long-term trip history or identity custody; any co-op can swap dispatch operators cleanly. | **Best-in-Class**: Instant wake-up, \<1 s offer claim, survives iOS suspension/Jetsam, full offline in-trip execution. | **Strongest**: Zero PII on DHT; private vault local-only; full GDPR/PHV/TNC/EU PWD alignment. | **RECOMMENDED ARCHITECTURE (Revised Arch D+)** — unites provable safety, mobile UX, and agent sovereignty \[Proposed\]. |
| **9\. Alternative P2P Networking Alongside Holochain** *(Direct iroh 1.2 \+ Loro/Automerge CRDTs)* | Direct iroh 1.2 (iroh-ffi Swift/Kotlin) for live GPS/chat \+ Loro/Automerge CRDTs for shared state, confining Holochain to governance & reputation. | External Geo-Relay or iroh-gossip. | CRDTs are **monotonic** (CALM) and **cannot enforce exclusive booking**; still requires lease witness\! | Low-moderate technical; modular stack. | High (Apache-2.0/MIT crates). | **Very Good**: iroh-ffi v1.2.0 ships native Swift XCFrameworks & Kotlin bindings without wasmi. | Strong TLS 1.3 E2E encryption; removes wasmi cold-boot latency from real-time telemetry. | **Recommended Hybrid Fallback**: Use direct iroh-ffi for live GPS/chat if EXP-01/EXP-02 fails; reject CRDTs for booking locks \[Proposed\]. |

### **5.2 Minimum Necessary Centralised Infrastructure and Replaceability Audit**

Distributed-systems bounds (CALM theorem, Two-Generals impossibility), mobile OS boundaries, and transport statutes establish exactly **five irreducible centralised dependencies** \[Verified\] / \[Inferred\]. Crucially, technical centralisation inside a regional cooperative hub does not require global corporate monopoly:

| Dependency | Why Technically Necessary? | Technical vs. Organisational Centralisation | Replaceable / Replicable / Independently Operable? |
| :---- | :---- | :---- | :---- |
| **1\. OS Push Gateways (APNs / FCM)** | iOS forcibly suspends backgrounded apps; APNs binds push signing strictly to the App Store publisher's Team ID. | **Irreducibly centralised** at Apple/Google OS boundary; trigger service is locally operated. | Push *transport* cannot be replaced on App Store iOS; the *triggering relay* is trivially replaceable per co-op (or via federation push broker). |
| **2\. Regional Lease Witness & Ephemeral Geo-Index** | Prevents clock-skew double-booking and Two-Generals split commits (MODEL CHECK C); eliminates DHT presence bloat and Gojek race storms. | **Technically centralised per city shard** (linearizable Raft/Valkey); **organisationally federated** per local cooperative. | **100% replaceable and replicable**: Open-source Rust binary (huber-witness-relay), RAM-only presence, zero persistent PII custody; deployed as HA multi-node cluster. |
| **3\. Regulated Identity, Insurance & Safety Anchor** | Cryptography cannot perform DBS criminal checks, underwrite \$1M commercial TNC liability, hold UK PHV operator permits, or dispatch 24/7 emergency human response. | **Organisationally accountable** legal entity (driver cooperative, union, or municipal operator). | **Independently operable per metro**: Any licensed cooperative acts as its own W3C VC Issuer and GDPR Controller. |
| **4\. Fiat Card Acquiring (Commercial Launch)** | Cash and instant bank transfers require zero server, but commercial US/UK/EU riders expect cards/Apple Pay with pre-auth holds. | Technically centralised at regulated PSP (Stripe/Adyen/local acquirer). | **Pluggable**: Abstracted behind a payment-rail trait; Cash \+ UPI/Pix/Faster Payments/SEPA run with zero PSP lock-in. |
| **5\. Bootstrap, Iroh Relays & Open Geospatial Servers** | NAT hole-punching fallback (\~5–10% symmetric NATs); OSM vector tiles, Valhalla routing, Photon geocoding. | Stateless/static edge read infrastructure. | **Trivially replicable & multi-homed**: Any co-op runs kitsune2-bootstrap-srv-iroh-relay, Protomaps PMTiles on S3/CDN, and Valhalla on commodity VPS. |

### **5.3 Cooperative Unit Economics Sensitivity Analysis**

No audited P\&L for an independent European or UK ride-hailing cooperative was available in the verified sources; to resolve the original report's open question on closing Namma Yatri's FY26 deficit (₹43.8 Cr loss on ₹37.5 Cr operating revenue, per secondary startup press reporting), an explicit **analytical cost sensitivity model** was constructed across 50 (pilot hours), 300 (full 24/7 metro), and 1,000 active UK/EU drivers \[Inferred\] / \[Experimentally Demonstrated\].  
Two architectural conclusions follow directly from this sensitivity analysis \[Inferred\]. First, cloud and Holochain hosting (EdgeNodes, Valhalla, Protomaps CDN, Iroh relays) accounts for under 3% of cooperative operating cost (£275–£750/month), demonstrating that sacrificing booking safety or iOS reliability to avoid modest regional servers under pure P2P Architecture A is a false economy. Second, even under RideAustin's lower empirical volume of 10 trips per working day (220 trips/mo × £14 \= £3,080 gross monthly driver billings), a 300-driver cooperative breaks even at roughly **2.50%** effective take rate (£17.78/week), while federating SRE maintenance and 24/7 safety-desk shifts across multiple small city cooperatives resolves the sub-100-driver fixed-cost floor.

## **6\. Revised Architectural Recommendations**

Huber should supersede the preliminary report's Architecture D with **Revised Architecture D+ ("Thin-Dispatch, Sovereign-Ledger")** \[Proposed\]. Architecture D+ preserves the pragmatic hybrid boundary of Architecture D while rectifying all four architectural defects uncovered by this audit: (1) introducing a linearizable regional **Epoch-Fenced Witness** to close clock-skew and Two-Generals booking failures; (2) evicting all private operational records from huber\_city\_dna into a strictly local huber\_private\_vault\_dna (or encrypted local SQLCipher) to cut city DHT ops by **80%–93%** and eliminate action-header metadata leakage; (3) migrating mobile conductors to **zero-arc** (target\_arc\_factor: 0\) backed by always-on full-arc Co-op Holo EdgeNodes (with a pre-architected h2hc-linker fallback); and (4) blinding passenger keys and week-bucketing timestamps on public completion proofs.

### **6.1 Alternative Domain and Data Models Assessment**

The preliminary report modeled nearly all durable domain state directly as Holochain source-chain entries. Evaluating nine architectural and distributed-data paradigms establishes where each technique provides genuine guarantees and where it breaks down \[Inferred\] / \[Proposed\]:

| Paradigm / Technique | Appropriate Role in Huber | Where It Fails / Cannot Provide Required Guarantees | Architectural Decision |
| :---- | :---- | :---- | :---- |
| **1\. Event-Driven Architecture (EDA)** | Decoupling trip lifecycle events (OfferDispatched, PickupVerified, TripCompleted) across mobile UI, payment webhooks, and optional MDS municipal reporting. | Asynchronous event streams do not enforce synchronous exclusive booking locks or eliminate stale-read races without a linearizable command gate. | **Adopt** for internal mobile state transitions, payment bridges, and MDS compliance streams. |
| **2\. Domain-Driven Design (DDD)** | Enforcing hard Bounded Contexts: *Discovery/Dispatch* (ephemeral), *Booking/Exclusivity* (strongly consistent), *Fulfillment/Telemetry* (local-first P2P), *Settlement* (ACID PSP), and *Identity/Reputation* (cryptographic). | Pure DDD aggregates do not resolve Byzantine cross-agent trust or network-partition recovery alone. | **Adopt** to govern Rust crate and zome boundaries and block PII crossing contexts. |
| **3\. Local-First Software** | Offline 4-digit Pickup PIN verification, local TripEvent journaling in tunnels/garages, private receipt storage, and idempotent offline-to-online sync. | Optimistic local-first writes cannot enforce mutually exclusive booking locks across partitioned agents (non-monotonic under CALM). | **Adopt** for post-match fulfillment (Stages 12–19) and personal vaults; **prohibit** for pre-match booking allocation. |
| **4\. Signed Bilateral Contracts** | Core legal and cryptographic artifact for RideAgreement, DestinationAmendment, TripCompletion, and PaymentReceipt (Ed25519 co-signed payloads). | Establishes mutual intent and non-repudiation *after* signing, but cannot prevent a malicious driver from signing two conflicting contracts concurrently without a witness. | **Adopt as primary contract record**, gated by a Witness CommitCertificate. |
| **5\. Replicated State Machines (RSM — Raft / Valkey)** | Regional **Epoch-Fenced Witness** enforcing strict linearizable FREE \-\> LEASED \-\> COMMITTED driver allocation on a single monotonic clock. | Centralized per regional cluster (unusable during full regional cluster outage); unsuitable for long-term custody of private user histories. | **Adopt strictly for ephemeral 15 s lease fencing** (huber-witness-relay); store zero persistent trip PII. |
| **6\. Conflict-Free Replicated Data Types (CRDTs — Loro / Automerge)** | Convergent local-first collaborative state such as in-trip chat threads, dispute notes, or personal multi-device saved-places/receipt sync (Loro v1.20 MIT, Automerge MIT). | **Mathematically incapable of enforcing exclusive booking** (under CALM, CRDTs merge concurrently accepted bookings rather than rejecting one). | **Adopt selectively** for private multi-device vault sync and trip chat; **explicitly prohibit** for booking locks. |
| **7\. Cryptographic Commitments** | Blinded CompletedTripProof (\`Blake2b256(passenger\_pubkey |  |  |
| ride\_salt\_32B)), offline 4-digit Pickup PIN hash (SHA256(pin |  |  |  |
| agreement\_id)\`), and route-summary hashes. | Hashing low-entropy PII (phone numbers, emails) onto a DHT remains reversible via dictionary attacks and is classified as personal data under EDPB 02/2025. | **Adopt** solely with high-entropy 256-bit per-ride salts; never commit raw or salted personal identifiers to a DHT. |  |
| **8\. Verifiable Credentials (dc+sd-jwt \+ Bitstring Status List v1.0)** | Binding real-world driver licensing, DBS vetting, vehicle inspections, and commercial insurance to cryptographic AgentPubKeys with near-instant revocation. | Cryptographic verification proves issuer attestation, not live physical driver presence behind the wheel (still requires liveness checks \+ biometrics). | **Adopt** application/dc+sd-jwt (RFC 9901 \+ pinned sd-jwt-vc draft) with Bitstring Status List v1.0; reject JSON-LD RDFC-1.0. |
| **9\. Selective Disclosure (SD-JWT vs. BBS-2023)** | Presenting only {vehicle\_class, license\_valid} to the Geo-Relay while revealing {plate, photo, first\_name} strictly post-match to the matched counterparty. | Reusing one SD-JWT across verifiers permits correlation via the fixed issuer signature; W3C Data Integrity BBS Cryptosuites (bbs-2023) provide unlinkable derived proofs but remain a Candidate Recommendation Draft (Sept 2026\) tied to JSON-LD. | **Adopt SD-JWT** for MVP; track bbs-2023 or batch-issued single-use SD-JWTs for Phase 9 unlinkable cross-co-op reputation. |

### **6.2 Privacy Risk Audit and Improved Data Retention Boundaries**

Evaluating all six metadata surfaces flagged by EDPB Guidelines 02/2025 v2.0 (July 2026), CJEU *EDPS v SRB* (C-413/23 P, September 2025), and de Montjoye et al.'s four-point mobility uniqueness bound reveals why the preliminary report's "Zero-PII DHT" claim breaks down \[Verified\] / \[Inferred\]:

> * **Public Keys (AgentPubKey)**: Publishing persistent passenger AgentPubKeys alongside drivers on CompletedTripProof links every ride a passenger ever takes into one public behavioral graph; knowing just one trip's real identity compromises the entire graph.  
> * **Timestamps**: Exact second-precision completed\_ts entries on public proofs and source-chain action headers allow passive observers to correlate real-world sightings (e.g., airport/hospital drop-offs) directly to pseudonymous keys.  
> * **DHT Links**: Public links (agent \-\> Rating, cell \-\> Driver) persist forever as dead-link tombstones even after delete\_link.  
> * **Completed-Trip Proofs**: Unblinded (passenger, driver, ts) proofs expose driver shift schedules, estimated earnings, and repeat rider-driver pairings.  
> * **Rating Records**: Under CJEU *EDPS v SRB*, evaluative opinions and ratings relate directly to both author and subject and therefore qualify as personal data; publicly linking a driver's rating of a passenger to the passenger's persistent AgentPubKey destroys passenger unlinkability.  
> * **Source-Chain Metadata**: Writing private entries inside huber\_city\_dna publishes every ActionHeader (author, timestamp, action\_seq, entry\_type) publicly via CreateRecord and AgentActivity.

To close all six leakage channels simultaneously, Revised Architecture D+ enforces five strict privacy boundaries \[Proposed\]:

> 1. **Complete Eviction of Private Operational Actions from huber\_city\_dna**: RideAgreement, TripEvent, PaymentReceipt, capability grants for private vault calls, and PII profiles live strictly inside single-agent huber\_private\_vault\_dna (zero external peers) or encrypted local SQLCipher. huber\_city\_dna records **zero private trip action headers**.  
> 2. **Passenger-Blinded Proofs & Asymmetric Public/Private Ratings**: CompletedTripProof on huber\_city\_dna contains \`{ blinded\_trip\_id, driver\_pubkey, passenger\_commitment: Blake2b256(passenger\_pubkey \|

\| ride\_salt\_32B), passenger\_rating\_pubkey (single-use ephemeral), utc\_week\_bucket, driver\_sig, passenger\_ephemeral\_sig }(3 DHT ops). The passenger publishes a public Sybil-gatedRatingof the driver signed bypassenger\_rating\_pubkeyplus adriver\_pubkey \-\> Ratinglink (6 DHT ops), keeping passengers 100% unlinkable across\[span\_76\](start\_span)\[span\_76\](end\_span)\[span\_78\](start\_span)\[span\_78\](end\_span) rides on the public DHT\! Driver-to-passenger ratings are issued as \*\*private signed Rider Attestations\*\* (stored in the passenger's vault and/or aggregated inside the cooperative's GDPR-governed Tier 5 rider-standing score) rather than linking to a passenger's persistent public key on the city DHT. 3\. \*\*Optimistic Fraud-Proof Anchoring & Op Reduction\*\*: NormalDriverLockandCommitCertificaterecords stay off the city DHT; signedDriverLocks are written to huber\_city\_dna\*only\* as \*\*equivocation fraud pro\[span\_53\](start\_span)\[span\_53\](end\_span)ofs\*\* if a Byzantine driver double-signs conflicting epochs. Combined with private-action eviction, normal-case city DHT writes fall from 46 ops/ride to \*\*3–9 ops/ride\*\* (3 ops for an unrated ride, 9 ops for a passenger-rated ride — an \*\*80%–93% reduction\*\*, lowering 1,000-driver EdgeNode growth to a modeled \~4.3–10.8 GB/month while keeping mobile phones zero-arc, though 100 drivers still cross 10,922 ops in \~18.2 hours, confirming Issue\#6062must still be patched\!)\[Experimentally Demonstrated\]/\[Inferred\]. 4\. \*\*Coarse Temporal Bucketing & Randomized Publication Delay\*\*: Public CompletedTripProofandRatingpayloads quantize timestamps to UTC week (or delay publication randomly by 12–48 hours), breaking real-time side-channel timing correlation. 5\. \*\*Tiered Retention, Erasure & SEPA VoP Privacy Buffer\*\*: Tier 4 RAM presence expires in30 s(zero disk logging); active Direct Signal GPS buffers hold at most 10 fixes in RAM; raw private trip GPS traces auto-purge locally after30 daysunless locked by a dispute; optional encrypted on-device audio auto-deletes after24 hours\`; Tier 5 cooperative KYC, safety, and statutory booking logs follow local municipal permit retention under GDPR Art. 6(1)(c) with Art. 17 erasure for non-statutory fields; and Eurozone cooperatives offer an opt-in cooperative IBAN settlement buffer so mandatory SEPA VoP does not force drivers to disclose personal legal names and IBANs to passengers.

## **7\. Technical Dependency Matrix**

### **7.1 Holochain 0.7.2 Implementation Feasibility Audit**

Every Holochain primitive needed by Huber was verified against Holochain 0.7.2 (tagged Dec 3, 2026), hdi 0.8.1, hdk 0.7.1, kitsune2 0.5.4, lair 0.7.1, and runtime-tauri \[Verified\]:

| Holochain Subsystem | Relevant Repos, Crates, Modules & APIs | Verified Status (Dec 2026\) | Technical Caveats, Bugs & Limits | Huber Implementation Guidance |
| :---- | :---- | :---- | :---- | :---- |
| **Source-chain concurrency** | holochain, hdk::chain; SourceChainHeadMoved, relaxed chain ordering. | **Documented & Stable** \[Verified\] | Concurrent zome calls snapshot chain state at invocation; simultaneous writes fail with SourceChainHeadMoved unless retried or using relaxed ordering. | **Disable** relaxed ordering on booking/lock commits; serialize local writes behind a single-flight client mutex. |
| **Private entry validation** | hdi \#\[entry\_type(visibility \= "private")\], OpRecord::CreatePrivateEntry, AgentActivity. | **Documented (Common Trap)** \[Verified\] | Private entries skip CreateEntry, yet still publish Action headers to CreateRecord and AgentActivity. Remote validators CANNOT read private entry payloads. | Never validate private entry contents remotely; isolate all private trip state inside huber\_private\_vault\_dna. |
| **Agent activity queries** | hdi::chain::must\_get\_agent\_activity, hdk::chain::get\_agent\_activity, ChainFilter. | **Stable Desktop/Android; BUGGY on iOS wasmi** \[Verified\] | Known **wasmer\#6397** bug breaks must\_get\_agent\_activity under iOS wasmi; 0.7.2 stopped invalid warrants leaking into local activity responses. | Avoid must\_get\_agent\_activity inside integrity zomes; use O(1) explicit prev\_terminal\_action pointers via must\_get\_action \+ Witness certificates. |
| **Direct signals & remote calls** | holochain\_conductor\_api::AppRequest::SendDirectSignal / GrantDirectSignalCapability; hdk::p2p::call\_remote. | **New in 0.7.0/0.7.1 (Documented)** \[Verified\] | SendDirectSignal caps at 1 MiB, bypasses WASM, is **best-effort**, **silently drops** missing/mismatched grants, and requires lazy init first. call\_remote lacks built-in retry queues and hits Kitsune2 cooldowns (\#4999). | Suitable for 3 s ephemeral GPS streams (with monotonic seq\_num); wrap call\_remote in idempotent app-level retries with Witness polling fallback. |
| **Message acks & retries** | Application-layer over call\_remote / SendDirectSignal; kitsune2 request\_timeout\_s. | **Unavailable Natively** \[Verified\] | Neither SendDirectSignal nor send\_remote\_signal returns delivery acknowledgements or retries dropped packets. | Build explicit seq\_num, idempotency keys, local durable outbox queues, and Witness certificate polling. |
| **Capability grants & revocation** | hdk::capability::{create\_cap\_grant, update\_cap\_grant, delete\_cap\_grant, generate\_cap\_secret}; runtime-tauri revoke\_zome\_call\_capability. | **Documented & Hardened in 0.7.2** \[Verified\] | 0.7.2 fixed grant revocation/update matching by tag name and restricted reads to the private DB. Grants are strictly cell-scoped. | Issue per-trip GrantConstraint::Assigned { secret, assignees: \[counterparty\] }; revoke immediately via delete\_c\[span\_47\](start\_span)\[span\_47\](end\_span)ap\_grant / conductor handle upon TripCompletion. |
| **Cryptographic signing & verification** | hdk::ed25519::{sign, sign\_raw, sign\_ephemeral\_raw, verify\_signature, verify\_signature\_raw}; hdk::x\_salsa20\_poly1305::\*; lair\_keystore\_api. | **Documented & Stable** \[Verified\] | Ed25519/X25519/XSalsa20-Poly1305 via Lair (libsodium). Not post-quantum (Iroh/Lair both Ed25519). | Use verify\_signature\_raw in integrity zomes to validate Witness CommitCertificate, equivocation fraud proofs, and ephemeral rating keys. |
| **DNA cloning** | AppWebsocket::createCloneCell, hdk::clone::create\_clone\_cell, delete\_clone\_cell, init\_properties. | **Documented (init\_properties fixed in 0.7.2)** \[Verified\] | 0.7.2 fixed failed clone creation corrupting startup and added init\_properties; **Issue \#5973 leaves coordinator updates on cloned cells undefined**. | Use cloning for per-city isolation, but plan epoch-based clone rotation instead of relying on hot coordinator upgrades until \#5973 closes. |
| **Cross-DNA communication** | hdk::p2p::call(CallTargetCell::OtherRole / OtherCell). | **Documented & Stable (Non-Atomic)** \[Verified\] | Author grant permits seamless local bridging, but Holochain provides **zero cross-cell transaction atomicity**. | Write private vault records \+ local outbox first; asynchronously reconcile public CompletedTripProof to huber\_city\_dna. |
| **Data migration & upgrades** | OpenChainData / CloseChainData; UpdateCoordinators; Flowsta flowsta-hc-lines. | **Experimental / Breaking Across Minors** \[Verified\] | 0.6 \-\> 0.7 had **no migration path** (fresh storage required); DNA Migration is 27% on 0.8 roadmap; bundling a new .happ does not upgrade existing installs. | Build explicit export/import migration tooling from Phase 2; decouple UI shell updates from Holochain minor upgrades. |
| **Source-chain recovery** | AdminRequest::\[span\_225\](start\_span)\[span\_225\](end\_span)InstallAp\[span\_31\](start\_span)\[span\_31\](end\_span)p { restore\_from\_dht: true } (AppStatus::AwaitingRestore); holochain\_chc; hc\_seed\_bundle. | **New in 0.7.1 (Public-Only; Bugs Open)** \[Verified\] | Restores **public entries only** (requires surviving Lair private key); open Issue \#5960 silently inherits wrong bootstrap URL on shared DNA. Multi-device requires holochain\_chc. | Mandatory client-side encrypted backup of hc\_seed\_bun\[span\_109\](start\_span)\[span\_109\](end\_span)dle \+ private vault receipts; block dual-device same-key usage absent CHC. |
| **Mobile storage & Issue \#6062** | SQLCipher 3.46.1 (holochain\_data), holochain/holochain\#6062. | **CRITICAL OPEN BUG (\#6062)** \[Verified\] | Gossip crashes above 10,922 offered op IDs (too many SQL variables), causing dropped ops and null arcs. Full-arc storage unsustainable on mobile. | Verify \#6062 on 0.7.2 and apply/track @solarpunked's 10,000-ID chunking patch before any \>10-driver pilot (EXP-04). |
| **DHT storage arcs & sharding** | kitsune2 (0.5.4 latest) target\_arc\_factor (0 \= zero-arc, 1 \= full-arc), unstable-sharding. | **Full-Arc Stable; Zero-Arc Active Beta; Sharding Deferred (0.9.x)** \[Verified\] | unstable-sharding disabled since 0.4 and deferred to 0.9.x (0%). Zero-arc (target\_arc\_factor: 0\) is actively tested in Wind Tunnel (unyt\_swap) and h2hc-linker, with open issues (\#6012, kitsune2\#192). | Design around **zero-arc mobile peers \+ 3–5 full-arc Co-op Holo EdgeNodes** (EXP-04); never block on 0.9.x sharding. |
| **Long-running mobile conductors** | holochain/runtime-tauri (tauri-plugin-holochain), holochain/android-service-runtime, hc\_uniffi 0.29.2. | **Early Beta / Unhardened on iOS** \[Verified\] | iOS wasmi lacks zome metering, debug cold boot \~34.0 s (A14), debug staticlib \~1.5 GB; background signal handling unresolved on both OSes; runtime-tauri has 1 star. | Benchmark release ARM64 stripped IPA/APK size, cold boot, and Jetsam headroom in EXP-01 before locking UI framework. |

### **7.2 Reference Implementation and Open-Source Dependency Matrix**

All candidate open-source repositories across the ten requested software domains were audited for maintenance health, architecture, programming languages, license compatibility, reusable components, and integration risks as of December 2026 \[Verified\]:

| Category | Repository / Project | Maintenance Status (Dec 2026\) | Architecture & Languages | Verified License | Reusable Components for Huber | Integration Risks & Compatibility Verdict |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **1\. Ride-Hailing Applications** | nammayatri/nammayatri, location-tracking-service, notification-service; ro31337/libretaxi; coopcycle/coopcycle-web | Namma Yatri: **Very Active** (commits within 16 h, 2.6k stars). CoopCycle: Active (601 stars). LibreTaxi: **Dormant** (4–6 yrs stale). | Namma Yatri: Haskell BAP/BPP \+ Rust LTS & gRPC Redis Streams. CoopCycle: PHP/JS. LibreTaxi: Go \+ Postgres \+ single RabbitMQ queue. | Namma Yatri core: **AGPL-3.0** (euler-hs/airborne Apache-2.0, ci MIT). CoopCycle web: **Coopyleft** (non-OSI; Art. 3 requires worker-employee co-ops). LibreTaxi: AGPL-3.0. | Architectural blueprints from Namma Yatri's Rust LTS, gRPC notifications, and Beckn allocator; CoopCycle federation charter concepts. | **High license friction**: AGPL-3.0 requires publishing network-service modifications; **reject Coopyleft** (excludes independent-contractor taxi co-ops); **reject LibreTaxi**. Study Namma Yatri patterns without direct AGPL import unless Huber adopts AGPL-3.0. |
| **2\. Driver & Passenger Interfaces** | coopcycle/coopcycle-app; stadiamaps/ferrostar UI layers; nammayatri RN frontend (ny-react-native, react-native-app-monitor) | ferrostar: **Very Active** (FOSS4G Sept 2026). nammayatri RN: Active. coopcycle-app: Active. | ferrostar: SwiftUI (iOS) \+ Jetpack Compose (Android) \+ Web over Rust core. coopcycle-ap\[span\_352\](start\_span)\[span\_352\](end\_span)p & nammayatri: React Native / TypeScript / Kotlin / Swift. | ferrostar: **BSD-3-Clause**; coopcycle-app & react-native-app-monitor: **MIT**; nammayatri core UI: AGPL-3.0. | ferrostar composable native driver turn-by-turn UI (SwiftUI/Compose); coopcycle-app MIT mobile courier UX patterns; react-native\[span\_33\](start\_span)\[span\_33\](end\_span)-app-monitor MIT diagnostics. | **Low risk** for ferrostar (BSD-3) and MIT components. Pair ferrostar directly with Native Swift/Kotlin Driver App; avoid mixing AGPL frontend code into permissive repositories. |
| **3\. Geospatial Discovery** | HydroniumLabs/h3o; valkey-io/valkey (v9.2) | **Very Active**: h3o (553 stars, pure Rust); Valkey 9.2 shipped Nov 19, 2026\. | Pure Rust (h3o, zero C deps, WASM-safe); C in-memory RESP store (valkey). | **BSD-3-Clause** (both h3o and Valkey). | Drop-in H3 Res-7/8 spatial indexing inside huber-witness-relay & zomes; BSD-licensed ephemeral presence & lease-fence KV store. | **Low risk — Strongly Recommended**. Strictly prefer Valkey 9.2 over Redis 7.4+/8 (tri-licensed RSALv2/SSPLv1/AGPLv3). |
| **4\. Dispatch Algorithms** | evenfurther/pathfinding (v4.17.0); VROOM-Project/vroom | **Very Active**: pathfinding updated Dec 2026 (MSRV Rust 1.88); vroom active (1.9k stars). | Rust (pathfinding::kuhn\_munkres, graph algorithms); C++ (vroom VRP/PDPTW over Valhalla/OSRM). | pathfinding: **Dual Apache-2.0 / MIT**; vroom: **BSD-2-Clause**. | Ready-made Rust kuhn\_munkres solver for regional co-op batch matching (Phase 9); vroom for future paratransit/pre-scheduled routing. | **Low risk — Recommended**. pathfinding requires integer or ordered-float edge weights. |
| **5\. Holochain Application Patterns** | WeAreFlowsta/flowsta-identity-dna, flowsta-agent-linking, flowsta-hc-lines, ValiChord/ValiChord; holochain-open-dev/\* | Flowsta & ValiChord: **Very Active** (Dec 2026; ValiChord on 0.7.1, Flowsta on 0.6.1). holochain-open-dev: Mixed (peer-status 0.2.3, profiles 0.2.6 lockfile despite Oct repo updates; @holochain-open-dev/utils 0.700.0 active). | Rust zomes \+ TypeScript UI utilities (@holochain-open-dev/utils), Tauri v2 (ProofPoll), dual-conductor migration (flowsta-hc-lines). | Flowsta DNAs & ValiChord: **Apache-2.0**; flowsta-agent-linking & flowsta-hc-lines: **MIT**; holochain-open-dev/profiles, file-storage, peer-status: **MIT**. | flowsta-hc-lines dual-line migration pattern; flowsta-agent-linking pairwise IsSam\[span\_124\](start\_span)\[span\_124\](end\_span)ePerson pattern; ValiChord 0.7.1 peer validation; @holochain-open-dev/utils (HoloHashMap). | **Medium risk**: Flowsta DNAs require 0.6 \-\> 0.7 Action rewrite; do NOT copy flowsta-private-dna's public-DHT encrypted blobs under EDPB 02/2025; do NOT import holochain-open-dev/profiles (writes profiles to host DHT). |
| **6\. Mobile Holochain Integration** | holochain/runtime-tauri (tauri-plugin-holochain), holochain/android-service-runtime, hc\_uniffi 0.29.2, Holo-Host/h2hc-linker | **Active but Early**: runtime-tauri updated Dec 2026 (1 star); android-service-runtime v0.3.0 (0.7). | Rust (holochain-conductor-runtime), Kotlin Foreground Service, Mozilla UniFFI bindings, zero-arc Linker. | Core holochain: **CAL-1.0**; hc\_uniffi: **MPL-2.0**; runtime-tauri & h2hc-linker repo licenses require direct check (\[Unresolved\]). | Two-phase Lair+conductor boot, Kotlin HolochainService FGS, hc\_uniffi Swift/Kotlin FFI, h2hc-linker non-custodial fallback. | **High maturity & license risk**: Early API churn (tauri-plugin-hc renamed), CAL-1.0 obligations, iOS wasmi limits; avoid HelloVolla/volla-messages (**Volla License 1.0**, broken 0.6.1 service). |
| **7\. Open-Source Navigation & Maps** | valhalla/valhalla, Project-OSRM/osrm-backend, stadiamaps/ferrostar, maplibre/maplibre-native, protomaps/PMTiles, komoot/photon (1.3.0) | **Very Active** (2026 releases across all six repos). | C++ (Valhalla, OSRM, MapLibre Native), Rust \+ Swift/Kotlin (Ferrostar), Java 21 \+ OpenSearch 3.x (Photon). | Valhalla: **MIT**; OSRM: **BSD-2**; Ferrostar & PMTiles: **BSD-3** (spec CC0); MapLibre Native: **ISC/BSD**; Photon: **Apache-2.0**; OSM Data: **ODbL**. | Complete zero-lock-in mapping, routing, Meili HMM map matching, turn-by-turn navigation, and autocomplete geocoding stack. | **Low-Medium risk**: Planet Photon needs \~64 GB RAM (use GraphHopper country extracts); OSM lacks live traffic (EXP-08); maintain ODbL attribution. |
| **8\. Offline-First Communication** | n0-computer/iroh (1.2), iroh-ffi (v1.2.0), iroh-gossip; loro-dev/loro (v1.20); libp2p/rust-libp2p | **Very Active**: iroh (13.4k stars, iroh-ffi v1.2.0 Oct 2026); loro (6.4k stars). | Pure Rust with native Swift XCFrameworks & Kotlin UniFFI (iroh-ffi, loro-swift). | iroh & iroh-ffi: **Apache-2.0 / MIT**; loro & rust-libp2p: **MIT**. | Direct iroh-ffi fallback for real-time GPS/chat if Holochain wasmi stalls; loro for private multi-device vault/chat sync. | **Low risk**: iroh is already Holochain 0.7's transport; do not run dual QUIC endpoints on mobile unless EXP-01/EXP-02 forces decoupling live tracking from Holochain. |
| **9\. Transportation Protocols** | openmobilityfoundation/mobility-data-specification (MDS 2.0); TOMP-WG/TOMP-API (2.0); MobilityData/gbfs; beckn/protocol-specifications-v2 | **Active**: MDS 2.0 (1,200+ cities, Passenger Services mode); TOMP 2.0; Beckn v2.0.0 LTS. | OpenAPI 3.x REST/JSON specifications. | MDS & TOMP-API: **Apache-2.0**; GBFS schemas: **Apache-2.0 / CC-BY-4.0**; **Beckn v1 & v2 specs: CC-BY-NC-SA 4.0**. | MDS 2.0 Passenger Services municipal reporting; TOMP-API 2.0 EU MaaS integration. | **CRITICAL LICENSE TRAP on Beckn**: Both Beckn v1 and v2 specifications carry a **NonCommercial (CC-BY-NC-SA 4.0)** license. Commercial Huber deployments must NOT copy Beckn schemas without legal waiver or clean-room design. |
| **10\. Identity & Credential Management** | spruceid/ssi (v0.16.0), spruceid/sprucekit-mobile, openid4vp, oid4vci-rs; openwallet-foundation-labs/sd-jwt-rust; iotaledger/sd-jwt-payload (v0.5.1) | **Very Active** (Dec 2026 commits); note spruceid/didkit is **archived**. | Pure Rust \+ Swift (sprucekit-mobile); RFC 9901 SD-JWT, dc+sd-jwt, OID4VCI/VP 1.0. | spruceid/\* & sd-jwt-payload: **Apache-2.0**; sd-jwt-rust deps: MIT/Apache-2.0. (Reject bh-sd-jwt — AGPL-3.0\!) | Rust RFC 9901 SD-JWT (dc+sd-j\[span\_466\](start\_span)\[span\_466\](end\_span)wt) issuance/verification, JWK/DID key binding, OID4VCI/VP flows. | **Medium risk**: sd-jwt-vc remains an Internet-Draft (pin exact draft); sd-jwt-rust marks its 0.0.x API experimental; audit WASM size before zome inclusion (EXP-06). |

## **8\. Distributed Protocol Correctness Assessment**

Evaluating Huber's booking protocol requires cleanly separating four security guarantees \[Inferred\]: **Prevention** (an invariant holds across every reachable execution before harm occurs), **Detection** (a violation is cryptographically observable post-hoc), **Recovery** (stuck or partitioned peers safely restore progress within bounded time), and **Accountability** (violators face irrefutable attribution and automated/cooperative sanctions).

### **8.1 Exhaustive Model Checking of Three Booking Protocols**

Breadth-first state-space exploration over discrete time, honest clock skew (±5 s), arbitrary Byzantine driver timestamps, and asynchronous message delay/loss formally evaluated three candidate booking protocols \[Experimentally Demonstrated\].  
Why does the original two-phase protocol break so rapidly? Because Passenger P1 commits RideAgreement(R1) unilaterally upon receiving Driver D's DriverLock, while D retains the unilateral right to commit LockExpired(R1) using its own local device clock. Under ordinary honest clock skew (+5 s) plus a 12-second cellular delay on Confirm(R1), D's local clock reads 17 s \> 15 s at real\_t \= 12 s, permitting D to append a completely valid, non-forked LockExpired(R1) and subsequently book Passenger P2 with zero Holochain Immune System warrant. Worse, a Byzantine driver requires no network delay at all: because Holochain allows arbitrary monotonically increasing self-reported action timestamps, D simply writes timestamp \= 16 s at real\_t \= 1 s and immediately double-books P2 on a 100% linear chain.  
Adding a third pure peer-to-peer message (Protocol B1: D-Lock \-\> P-TentativeAccept \-\> D-Commit \-\> P-Commit, checked across 46 reachable states) closes clock-skew double-booking on linear driver chains because P1 never confirms before verifying D's irreversible AgreementConfirmed signature. However, Protocol B1 inevitably hits the **Two-Generals impossibility bound**: if D's final DCOMMIT1 message drops in transit and P1 times out and aborts, D remains irreversibly committed to R1 while P1 books another driver.  
Introducing a replicated regional **Witness/Relay Epoch Fence (Protocol C, Revised Architecture D+)** resolves both failures across all 80 exhaustively explored states. Witness W tracks W\_lease\[D\] ∈ {FREE(e), LEASED(R, e, exp), COMMITTED(R, e)} on W's single Raft-replicated monotonic clock. D locks R only with a W-signed LeaseGrant(D, R, e, exp). Neither P nor D treats the booking as confirmed until W executes an atomic Compare-And-Swap (LEASED(R, e) \-\> COMMITTED(R, e) strictly before exp) and persists a signed CommitCertificate(D, R, e) that both parties can fetch idempotently even after packet loss or app restart. Symmetrically, D can unlock early *only* upon verifying a W-signed LeaseExpiredProof(D, R, e), which W issues strictly if the lease was never committed — making COMMIT\_CERT(e) and LEASE\_EXPIRED(e) mutually exclusive regardless of mobile clock skew.

### **8.2 Fourteen-Dimension Distributed Systems Audit**

| Correctness Dimension | Original 2-Phase Protocol (§11.4) | Hardened Witness-Fenced Protocol (Arch D+) | Guarantee Category (Prevention / Detection / Recovery / Accountability) |
| :---- | :---- | :---- | :---- |
| **1\. Atomicity** | **Fails**: Asymmetric commits occur under lost confirmations or skew. | **Achieved** via atomic CAS (LEASED \-\> COMMITTED) at regional Witness W. | **Prevention** via W CAS; **Recovery** via durable CommitCertificate polling. |
| **2\. Safety & liveness** | Violates safety under clock skew/Byzantine clocks; 15 s liveness holds. | Preserves safety across all 80 checked states; 15 s liveness via W-signed LeaseExpiredProof. | **Prevention** of double-booking; bounded 15 s **Recovery** while W reachable (10 min dispute fallback if W catastrophically dead). |
| **3\. Driver & passenger exclusivity** | Broken by clock skew, .take(20) overflow, and private-entry validation gap. | Enforced jointly by W's monotonic epoch fence \+ inductive O(1) prev\_terminal\_action chain pointer. | **Prevention** intra-hub; **Detection & Accountability** (equivocation fraud proof \+ VC revocation) against Byzantine forkers. |
| **4\. Concurrent acceptance** | SourceChainHeadMoved blocks accidental local races, but broadcast offers race on P. | W grants exclusive LeaseGrant per sequential offer (or arbitrates first valid DriverLock atomically in bidding mode). | **Prevention** at Witness CAS; losing bidders unlock immediately via signed LeaseRejected. |
| **5\. Partial agreement commits** | P commits RideAgreement before D receives confirmation (unbounded split state). | Neither party commits booking locally until verifying W's CommitCertificate(D, R, e). | **Prevention** of split-brain commitment; **Recovery** via idempotent certificate poll. |
| **6\. Network partitions** | Partition mid-handshake causes asymmetric commit (P confirms, D expires). | Partition before W CAS → safe expiry (LeaseExpiredProof); partition *after* W CAS → both fetch identical CommitCertificate upon reconnect; active trips execute 100% offline. | **Prevention** during booking; local-first **Recovery** during fulfillment. |
| **7\. Clock disagreement** | Fatal flaw: trusts self-reported mobile action.header.timestamp. | Eliminated: solely W's Raft-synchronized monotonic clock governs exp and LeaseExpiredProof. | **Prevention** — mobile device clocks are untrusted for safety. |
| **8\. Expired locks** | Driver self-asserts expiry locally; races against late passenger commits. | W atomically transitions LEASED \-\> FREE(e+1) at t \>= exp and signs LeaseExpiredProof, permanently fencing out late epoch-e commits. | **Prevention** via mutual exclusion between COMMITTED(e) and LeaseExpiredProof(e). |
| **9\. Agent restarts** | Unspecified; restarting mid-handshake loses transient offer/confirm state. | On restart, driver/passenger cells query W for current (epoch, state) and reconcile local private vault against any persisted CommitCertificate. | **Recovery** (idempotent crash-recovery convergence). |
| **10\. Lost acknowledgements** | Dropped Confirm(R1) leaves P1 confirmed while D expires and books P2. | W caches CommitCertificate durably (24 h TTL); both parties pull or receive push-retried certificate idempotently. | **Recovery** (at-least-once idempotent certificate delivery). |
| **11\. Multi-device identities** | Unaddressed: dual-device same AgentPubKey forks chain → permanent DHT warrant. | **Policy**: Single active device per AgentPubKey in MVP (device-session lock on W); Phase 9 multi-device requires holochain\_chc or distinct device keys linked via Flowsta-style IsSamePerson. | **Prevention** of accidental self-warranting forks. |
| **12\. Cross-DNA bookings** | Unaddressed: non-atomic bridge between huber\_city\_dna and huber\_private\_vault\_dna. | Write private RideAgreement \+ local outbox first; retry public CompletedTripProof publication asynchronously via durable outbox worker. | **Recovery** (eventual cross-DNA consistency via transactional outbox). |
| **13\. Durable recovery** | restore\_from\_dht loses all private receipts and trip agreements. | Automatic client-side encrypted backup of hc\_seed\_bundle \+ private vault snapshots; W retains active-trip CommitCertificate for 24 h. | **Recovery** of cryptographic keys, public reputation, and private receipts. |
| **14\. Conflicting signed agreements** | Gossip catches forks only after 0.5–5 s; non-forked clock-skew double-bookings evade detection entirely. | W blocks conflicting locks intra-hub. If a Byzantine driver double-signs conflicting locks across federated hubs, submitting both signed DriverLock payloads to huber\_city\_dna triggers an **Equivocation Fraud Proof**, Immune System warrant, and Bitstring VC revocation. | **Prevention** intra-hub; **Detection \+ Accountability** cross-hub. |

## **9\. Proposed Formal Specifications**

### **9.1 Role of TLA+, PlusCal, and Alloy**

Two complementary formal methods should validate Huber's protocol and data integrity before production zome implementation \[Verified\] / \[Proposed\]. **TLA+ (checked exhaustively via TLC and symbolically via Apalache)** is uniquely suited to verifying concurrent booking transitions, message loss/reordering, crash restarts, untrusted mobile clocks, and temporal liveness (WF\_v fairness guaranteeing locks resolve). Pure TLA+ is preferred over PlusCal here because modeling arbitrary asynchronous message interleavings and adversarial clock jumps is cleaner without PlusCal's sequential program-counter constraints. **Alloy Analyzer** complements TLA+ by checking relational and structural data-integrity invariants across bounded object graphs — specifically verifying Dual-DNA privacy isolation, passenger unlinkability on CompletedTripProof, and Sybil-resistant 1-rating-per-trip enforcement.

### **9.2 Candidate TLA+ Specification (HuberFencedBooking.tla)**

The executable-ready TLA+ specification below models Huber's hardened Witness/Relay Epoch-Fenced Bilateral Protocol across drivers D, passengers P, a regional monotonic witness W, unreliable channels, and arbitrary adversarial driver clocks \[Proposed\]:  
\------------------------ MODULE HuberFencedBooking \------------------------  
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS  
    Drivers,          \\\* e.g., {"d1\[span\_221\](start\_span)\[span\_221\](end\_span)"}  
    Passengers,       \\\* e.g., {"p1", "p2"}  
    MaxEpoch,         \\\* e.g., 3  
    MaxTime,          \\\* e.g., 5  
    LeaseTTL          \\\* e.g., 2

VARIABLES  
    wClock,           \\\* Monotonic clock at Regional Witness W  
    wState,           \\\* wState\[d\] \\in \[status: {"FREE","LEASED","COMMITTED"},  
                      \\\*                rider: Passengers \\cup {"NONE"},  
                      \\\*                epoch: 0..MaxEpoch, exp: 0..MaxTime\]  
    dState,           \\\* dState\[d\] \\in \[status: {"UNLOCKED","LOCKED","CONFIRMED"},  
                      \\\*                rider: Passengers \\cup {"NONE"}, epoch: 0..MaxEpoch\]  
    pState,           \\\* pState\[p\] \\in \[status: {"OPEN","CONFIRMED","COMPLETED","ABORTED"},  
                      \\\*                driver: Drivers \\cup {"NONE"}, epoch: 0..MaxEpoch\]  
    certs,            \\\* Unforgeable signed artifacts (in-flight \+ durable W store)  
    dByzClock         \\\* Arbitrary adversarial local clock per driver (untrusted\!)

vars \== \<\<wClock, wState, dState, pState, certs, dByzClock\>\>

TypeOK \==  
    /\\ wClock \\in 0..MaxTime  
    /\\ \\A d \\in Drivers :  
         /\\ wState\[d\].status \\in {"FREE", "LEASED", "COMMITTED"}  
         /\\ wState\[d\].epoch \\in 0..MaxEpoch  
         /\\ dState\[d\].status \\in {"UNLOCKED", "LOCKED", "CONFIRMED"}  
         /\\ dByzClock\[d\] \\in 0..100  
    /\\ \\A p \\in Passengers :  
         pState\[p\].status \\in {"OPEN", "CONFIRMED", "COMPLETED", "ABORTED"}

Init \==  
    /\\ wClock \= 0  
    /\\ wState \= \[d \\in Drivers \|-\> \[status \|-\> "FREE", rider \|-\> "NONE", epoch \|-\> 0, exp \|-\> 0\]\]  
    /\\ dState \= \[d \\in Drivers \|-\> \[status \|-\> "UNLOCKED", rider \|-\> "NONE", epoch \|-\> 0\]\]  
    /\\ pState \= \[p \\in Passengers \|-\> \[status \|-\> "OPEN", driver \|-\> "NONE", epoch \|-\> 0\]\]  
    /\\ certs  \= {}  
    /\\ dByzClock \= \[d \\in Drivers \|-\> 0\]

\\\* Witness clock ticks monotonically; Byzantine driver clock can jump arbitrarily  
Tick \==  
    /\\ wClock \< MaxTime  
    /\\ wClock' \= wClock \+ 1  
    /\\ \\E adv \\in \[Drivers \-\> 0..100\] : dByzClock' \= adv  
    /\\ UNCHANGED \<\<wState, dState, pState, certs\>\>

\\\* Step 1: Witness grants exclusive epoch-fenced lease for (d, p)  
WitnessGrantLease(d, p) \==  
    /\\ wState\[d\].status \= "FREE"  
    /\\ wState\[d\].epoch \< MaxEpoch  
    /\\ pState\[p\].status \= "OPEN"  
    /\\ wClock \+ LeaseTTL \<= MaxTime  
    /\\ LET newEp \== wState\[d\].epoch \+ 1  
           expT  \== wClock \+ LeaseTTL  
       IN /\\ wState' \= \[wState EXCEPT \!\[d\] \=  
                \[status \|-\> "LEASED", rider \|-\> p, epoch \|-\> newEp, exp \|-\> expT\]\]  
          /\\ certs' \= certs \\cup {\[kind \|-\> "LEASE\_GRANT", d \|-\> d, p \|-\> p, ep \|-\> newEp, exp \|-\> expT\]}  
    /\\ UNCHANGED \<\<wClock, dState, pState, dByzClock\>\>

\\\* Step 2: Driver commits signed DriverLock referencing valid LeaseGrant  
DriverCommitLock(d, p, ep) \==  
    /\\ dState\[d\].status \= "UNLOCKED"  
    /\\ \\E c \\in certs : c.kind \= "LEASE\_GRANT" /\\ c.d \= d /\\ c.p \= p /\\ c.ep \= ep  
    /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "LOCKED", rider \|-\> p, epoch \|-\> ep\]\]  
    /\\ certs'  \= certs \\cup {\[kind \|-\> "DRIVER\_LOCK", d \|-\> d, p \|-\> p, ep \|-\> ep\]}  
    /\\ UNCHANGED \<\<wClock, wState, pState, dByzClock\>\>

\\\* Step 3: Witness atomic CAS: LEASED \-\> COMMITTED strictly before lease expiry  
WitnessCommitCAS(d, p, ep) \==  
    /\\ wState\[d\].status \= "LEASED"  
    /\\ wState\[d\].rider \= p  
    /\\ wState\[d\].epoch \= ep  
    /\\ wClock \< wState\[d\].exp  
    /\\ \[kind \|-\> "DRIVER\_LOCK", d \|-\> d, p \|-\> p, ep \|-\> ep\] \\in certs  
    /\\ wState' \= \[wState EXCEPT \!\[d\].status \= "COMMITTED"\]  
    /\\ certs'  \= certs \\cup {\[kind \|-\> "COMMIT\_CERT", d \|-\> d, p \|-\> p, ep \|-\> ep\]}  
    /\\ UNCHANGED \<\<wClock, dState, pState, dByzClock\>\>

\\\* Step 4a: Witness expires uncommitted lease at wClock \>= exp \-\> issues LeaseExpiredProof  
WitnessExpireLease(d) \==  
    /\\ wState\[d\].status \= "LEASED"  
    /\\ wClock \>= wState\[d\].exp  
    /\\ LET r  \== wState\[d\].rider  
           ep \== wState\[d\].epoch  
       IN /\\ wState' \= \[wState EXCEPT \!\[d\].status \= "FREE", \!\[d\].rider \= "NONE"\]  
          /\\ certs'  \= certs \\cup {\[kind \|-\> "LEASE\_EXPIRED", d \|-\> d, p \|-\> r, ep \|-\> ep\]}  
    /\\ UNCHANGED \<\<wClock, dState, pState, dByzClock\>\>

\\\* Step 4b: Driver unlocks ONLY upon verifying Witness-signed LeaseExpiredProof (ignores dByzClock\!)  
DriverUnlockExpired(d) \==  
    /\\ dState\[d\].status \= "LOCKED"  
    /\\ \[kind \|-\> "LEASE\_EXPIRED", d \|-\> d, p \|-\> dState\[d\].rider, ep \|-\> dState\[d\].epoch\] \\in certs  
    /\\ dState' \= \[dState EXCEPT \!\[d\] \= \[status \|-\> "UNLOCKED", rider \|-\> "NONE", epoch \|-\> @.epoch\]\]  
    /\\ UNCHANGED \<\<wClock, wState, pState, certs, dByzClock\>\>

\\\* Step 5: Both Passenger and Driver confirm idempotently upon verifying COMMIT\_CERT  
PassengerConfirm(p, d, ep) \==  
    /\\ pState\[p\].status \= "OPEN"  
    /\\ \[kind \|-\> "COMMIT\_CERT", d \|-\> d, p \|-\> p, ep \|-\> ep\] \\in certs  
    /\\ pState' \= \[pState EXCEPT \!\[p\] \= \[status \|-\> "CONFIRMED", driver \|-\> d, epoch \|-\> ep\]\]  
    /\\ UNCHANGED \<\<wClock, wState, dState, certs, dByzClock\>\>

DriverConfirm(d, p, ep) \==  
    /\\ dState\[d\].status \= "LOCKED"  
    /\\ dState\[d\].rider \= p /\\ dState\[d\].epoch \= ep  
    /\\ \[kind \|-\> "COMMIT\_CERT", d \|-\> d, p \|-\> p, ep \|-\> ep\] \\in certs  
    /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "CONFIRMED"\]  
    /\\ UNCHANGED \<\<wClock, wState, pState, certs, dByzClock\>\>

\\\* Step 6: Confirmed trip completes and releases driver cleanly on Witness & both chains  
CompleteTrip(d) \==  
    /\\ wState\[d\].status \= "COMMITTED"  
    /\\ dState\[d\].status \= "CONFIRMED"  
    /\\ LET r \== wState\[d\].rider  
       IN /\\ pState\[r\].status \= "CONFIRMED"  
          /\\ pState\[r\].driver \= d  
          /\\ wState' \= \[wState EXCEPT \!\[d\].status \= "FREE", \!\[d\].rider \= "NONE"\]  
          /\\ dState' \= \[dState EXCEPT \!\[d\].status \= "UNLOCKED", \!\[d\].rider \= "NONE"\]  
          /\\ pState' \= \[pState EXCEPT \!\[r\].status \= "COMPLETED"\]  
    /\\ UNCHANGED \<\<wClock, certs, dByzClock\>\>

Next \==  
    \\/ Tick  
    \\/ \\E d \\in Drivers, p \\in Passengers : WitnessGrantLease(d, p)  
    \\/ \\E d \\in Drivers, p \\in Passengers, ep \\in 1..MaxEpoch :  
         \\/ DriverCommitLock(d, p, ep)  
         \\/ WitnessCommitCAS(d, p, ep)  
         \\/ PassengerConfirm(p, d, ep)  
         \\/ DriverConfirm(d, p, ep)  
    \\/ \\E d \\in Drivers :  
         \\/ WitnessExpireLease(d)  
         \\/ DriverUnlockExpired(d)  
         \\/ CompleteTrip(d)

\\\* \======================== TESTABLE SAFETY INVARIANTS \========================

\\\* INV-1: No two distinct passengers simultaneously hold an active CONFIRMED ride with the same driver  
DriverExclusivity \==  
    \\A p1, p2 \\in Passengers :  
        (p1 /= p2 /\\ pState\[p1\].status \= "CONFIRMED" /\\ pState\[p2\].status \= "CONFIRMED")  
        \=\> (pState\[p1\].driver /= pState\[p2\].driver)

\\\* INV-2: Mutual exclusion between COMMIT\_CERT and LEASE\_EXPIRED for the same (d, ep)  
LeaseFenceMutualExclusion \==  
    \\A d \\in Drivers, p \\in Passengers, ep \\in 1..MaxEpoch :  
        \~(\[kind \|-\> "COMMIT\_CERT", d \|-\> d, p \|-\> p, ep \|-\> ep\] \\in certs  
          /\\ \[kind \|-\> "LEASE\_EXPIRED", d \|-\> d, p \|-\> p, ep \|-\> ep\] \\in certs)

\\\* INV-3: No split commit — if passenger p holds active CONFIRMED on d, Witness & Driver agree on (p, ep)  
NoSplitCommit \==  
    \\A p \\in Passengers, d \\in Drivers :  
        (pState\[p\].status \= "CONFIRMED" /\\ pState\[p\].driver \= d)  
        \=\> (wState\[d\].status \= "COMMITTED" /\\ wState\[d\].rider \= p  
            /\\ wState\[d\].epoch \= pState\[p\].epoch  
            /\\ (dState\[d\].status \\in {"LOCKED", "CONFIRMED"} \=\> dState\[d\].rider \= p))

\\\* \======================== TESTABLE LIVENESS PROPERTY \========================

Fairness \==  
    /\\ WF\_vars(Tick)  
    /\\ \\A d \\in Drivers : WF\_vars(WitnessExpireLease(d)) /\\ WF\_vars(DriverUnlockExpired(d))  
    /\\ \\A d \\in Drivers, p \\in Passengers, ep \\in 1..MaxEpoch :  
         WF\_vars(DriverConfirm(d, p, ep)) /\\ WF\_vars(PassengerConfirm(p, d, ep))

Spec \== Init /\\ \[\]\[Next\]\_vars /\\ Fairness

\\\* LIVE-1: Every locked driver eventually confirms or unlocks (zero deadlock)  
EventualLockResolution \==  
    \\A d \\in Drivers : (dState\[d\].status \= "LOCKED") \~\> (dState\[d\].status \\in {"CONFIRMED", "UNLOCKED"})  
\===========================================================================

### **9.3 Candidate Alloy Structural Privacy and Rating Model**

Aligned strictly with Section 6.2's blinded passenger design (where public city DHT ratings cover passenger-to-driver feedback via single-use ephemeral keys while driver-to-passenger feedback remains private/Tier 5 to preserve cross-trip passenger unlinkability), this Alloy model validates structural privacy and anti-Sybil invariants \[Proposed\]:  
sig AgentKey {}  
sig EphemeralRatingKey {}  
sig BlindedCommitment {}

sig CompletedTripProof {  
  driver: one AgentKey,  
  passengerCommit: one BlindedCommitment,  
  passengerRatingKey: one EphemeralRatingKey,  
  driverSigned: one Int,  
  passengerSigned: one Int  
}

sig DriverRating {  
  proof: one CompletedTripProof,  
  authorEphemeral: one EphemeralRatingKey,  
  stars: one Int  
}

fact ValidProofs {  
  all p: CompletedTripProof \| p.driverSigned \= 1 and p.passengerSigned \= 1  
  // Distinct completed trips never reuse a passenger's ephemeral rating key  
  all disj p1, p2: CompletedTripProof \| p1.passengerRatingKey \!= p2.passengerRatingKey  
}

fact ValidDriverRatings {  
  all r: DriverRating {  
    r.stars \>= 1 and r.stars \<= 5  
    r.authorEphemeral \= r.proof.passengerRatingKey  
  }  
}

// Sybil / Duplicate Rating Resistance: At most one public rating per completed trip  
fact UniqueRatingPerTrip {  
  all disj r1, r2: DriverRating \| r1.proof \!= r2.proof  
}

assert NoPublicPassengerKeyOnDHT {  
  all p: CompletedTripProof \| no k: AgentKey \| k in p.passengerCommit  
}  
check NoPublicPassengerKeyOnDHT for 6

## **10\. Prioritised Experimental Research Programme**

### **10.1 Executed Verification vs. Proposed Physical Experiments**

Two analytical and formal verification studies have **already been executed** for this review (\[Experimentally Demonstrated\]): **In-Silico Verification E0-A** recomputed Section 7.3's Greedy FIFO, Kuhn-Munkres, and all 120 Bertsekas auction orderings alongside Section 18.1's 46-op/ride DHT storage amplification, Issue \#6062 crash horizon, and QUIC/TLS wire bandwidth; and **In-Silico Verification E0-B** ran exhaustive breadth-first model checking across Huber's Original 2-Phase protocol (12/16 states), Pure P2P 3-Phase commit (46 states), and Hardened Witness-Fenced commit (80 states), plus cooperative break-even sensitivity modeling across 50–1,000 drivers.  
All eight physical, network, and simulation experiments below (EXP-01 through EXP-08) are **proposed tests not yet executed** (\[Proposed\]), prioritized strictly by maximum technical risk retired per engineering week.

### **10.2 Prioritised Experimental Matrix (EXP-01 through EXP-08)**

| ID & Priority | Research Question & Hypothesis | Required Software & Hardware | Implementation Requirements & Methodology | Test Cases & Metrics | Acceptance Criteria | Failure Criteria | Architecture Decisions Informed |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **EXP-01** *(P0 — Weeks 1–2)* **iOS wasmi Cold Boot, Jetsam & wasmer\#6397** | **RQ**: Can a stripped release holochain 0.7.2 conductor boot fast enough on iOS without Jetsam OOM or wasmer\#6397 crashes? **H**: Stripped ARM64 release boots \<8 s (down from 34 s debug), stays \<350 MB footprint, and O(1) must\_get\_action bypasses wasmer\#6397. | Physical iPhone 12/13 (4 GB RAM, iOS 18/26) & iPhone 15/16 (6–8 GB); macOS Xcode runner; holochain 0.7.2, runtime-tauri, native Swift \+ hc\_uniffi harness. | **Impl**: Build two release ARM64 IPAs (Tauri 2 WKWebView \+ MapLibre vs. Native Swift \+ hc\_uniffi \+ MapLibre Native) with a 2-entry zome testing must\_get\_agent\_activity vs. must\_get\_action. **Method**: Profile 10 boots \+ background memory pressure via Xcode Instruments and os\_proc\_available\_memory(). | **TC1**: 10 cold boots. **TC2**: Background → open Camera \+ Apple Maps → resume. **TC3**: Run must\_get\_agent\_activity vs. must\_get\_action. **Metrics**: Cold boot p95 (s), stripped IPA (MB), peak phys\_footprint (MB), Jetsam survival (%). | Cold boot \<5 s p95; IPA \<80 MB; \>=90% survival after Camera switch; must\_get\_action 100% deterministic. | Cold boot \>10 s OR Jetsam kills \>30% on 4 GB iPhone OR wasmi panics. | **ADR-001** (On-device vs. h2hc-linker fallback); **ADR-011** (Tauri 2 vs. Native Swift/Kotlin). |
| **EXP-02** *(P0 — Weeks 2–3)* **Iroh QUIC Cellular NAT, Handoff & Cooldown Bench** | **RQ**: How reliably do 0.7.2 SendDirectSignal and call\_remote survive carrier CGNAT, Wi-Fi↔5G switches, and 30–90 s tunnel blackouts without Kitsune2 \#4999 cooldown stalls? **H**: Direct Signals achieve \>98% delivery \<600 ms p95 and reconnect \<5 s post-tunnel. | 2 Android 14–16 handsets \+ 2 iPhones across 2 cellular carriers (CGNAT); self-hosted kitsune2-bootstrap-srv-iroh-relay on EU VPS; tcpdump/Wireshark. | **Impl**: Minimal 0.7.2 telemetry harness emitting 220 B signed SendDirectSignal every 3 s \+ call\_remote probes. **Method**: Stream 1,000 frames across cellular, 20 Wi-Fi↔5G handoffs, and 20 Faraday-pouch blackouts (30 s & 90 s), capturing wire bytes. | **TC1**: 1 h cellular stream. **TC2**: 20 Wi-Fi↔5G switches. **TC3**: 10 × 30 s & 10 × 90 s blackouts. **Metrics**: Delivery %, RTT p50/p95/p99, wire KiB/min, reconnect recovery time (s), direct vs. relay ratio (%). | Delivery \>=98% online; RTT p95 \<600 ms; wire rate \<10 KiB/min; post-blackout recovery \<5 s (no 20-min cooldown stall). | Recovery stalls \>15 s due to Kitsune2 cooldown OR relay drop rate \>5% OR direct hole-punch \<70%. | **ADR-003** (Network topology); **ADR-010** (Direct Signals vs. direct iroh-ffi / WS fallback). |
| **EXP-03** *(P0 — Weeks 3–4)* **TLC Formal Check \+ Sweettest Chaos Booking Suite** | **RQ**: Does the Witness-Fenced Rust zome satisfy HuberFencedBooking.tla under 1,000 concurrent races, ±30 s clock skew, and Byzantine fork attempts? **H**: Zero double-bookings occur, and equivocating drivers trigger valid DHT warrants. | TLA+ Toolbox / TLC CLI; Alloy Analyzer; Rust holochain 0.7.2 Sweettest \+ chaos-clock-skew; Rust \+ Valkey 9.2 huber-witness-relay. | **Impl**: Run TLC on HuberFencedBooking.tla (2 drivers, 4 riders, MaxEpoch=4, MaxTime=6) and Alloy on NoPublicPassengerKeyOnDHT; build Witness CAS \+ agreements zome. **Method**: Inject ±30 s clock skew, dropped confirm packets, mid-handshake restarts, and hacked dual-signing drivers across 1,000 trials. | **TC1**: Exhaustive TLC \+ Alloy checks. **TC2**: 1,000 concurrent claims. **TC3**: Dropped Confirm Witness-poll recovery. **TC4**: Byzantine dual-lock fraud proof. **Metrics**: Safety violations, recovery p95 (ms), warrant issuance (%). | 0 TLC/Alloy counterexamples; 0.00% double-bookings across 1,000 trials; 100% recovery \<2 s; 100% fraud-proof warrant detection. | Any single double-booking, deadlocked lock (\>20 s while Witness up), or missed equivocation proof. | **ADR-007** (Ride agreement protocol); **ADR-008** (Exclusive booking guarantees). |
| **EXP-04** *(P1 — Weeks 4–5)* **Issue \#6062 Stress Test, Zero-Arc Mobile & Clone Upgrade Probe** | **RQ**: Does \#6062 still crash 0.7.2 at 10,922 ops, can zero-arc (target\_arc\_factor: 0\) clients reliably query 3–5 full-arc EdgeNodes, and how does UpdateCoordinators affect cloned cells (\#5973)? **H**: Unpatched 0.7.2 hits \#6062; chunking patch fixes it; zero-arc keeps mobile DB \<50 MB. | 3–5 Docker Holo EdgeNodes \+ 20–50 Wind Tunnel conductors on cloud VPS/Nomad; unpatched vs. chunk-patched 0.7.2 binary. | **Impl**: Wind Tunnel scenario injecting 15,000 DHT ops comparing unpatched vs. patched \#6062, zero-arc clients (target\_arc\_factor: 0\) executing get\_links \+ CompletedTripProof publish, and UpdateCoordinators on a cloned city cell. **Method**: Collect SQLite disk size, gossip errors, and convergence lag via InfluxDB. | **TC1**: Fresh peer sync against 15,000 ops (unpatched vs. patched). **TC2**: Zero-arc get\_links & publish (probing \#6012). **TC3**: UpdateCoordinators on cloned cell (\#5973). **Metrics**: Gossip convergence (s), SQLite DB bytes/op & total MB, error counts. | Zero \#6062 errors with patch; zero-arc read/write \>=99.5% success \<2 s; mobile SQLite \<50 MB; measured exact bytes/op; clear clone-upgrade result. | Zero-arc fails get\_links (\#6012) OR unpatched \#6062 stalls without clean patch path. | **ADR-001** (Runtime placement); **ADR-004** (Cloning); **ADR-009** (Storage); **ADR-014** (Upgrades). |
| **EXP-05** *(P1 — Weeks 5–6)* **Physical Android OEM Background & iOS APNs Wake-Up Endurance** | **RQ**: Do real drivers on aggressive OEM Android phones and locked iPhones reliably wake for 15 s offers across an 8-hour shift? **H**: Visible apns-priority: 10 / FCM high-priority alerts wake phones \<3 s, while un-whitelisted Samsung/Xiaomi phones kill Android FGS within 1 h. | Physical Pixel (Android 15/16), Samsung Galaxy (One UI), Xiaomi (HyperOS), and iPhone (iOS 18/26); APNs & FCM certs; Battery Historian & Xcode Energy Organizer. | **Impl**: Minimal location FGS app (Android) \+ Swift CoreLocation app (iOS) wired to huber-witness-relay push bridge. **Method**: Run 8-hour screen-off and mixed-app shift simulations dispatching 15 s offers every 15 min \+ 15 s H3 GPS heartbeats, before and after OEM whitelist onboarding. | **TC1**: 32 locked-screen offer wake-ups/device. **TC2**: 8 h battery drain. **TC3**: Low Power Mode behavior. **Metrics**: Wake-up \<3 s (%), battery drain (%/hr), unexpected OS kills. | \>=98% visible push wake-up \<3 s on iOS & whitelisted Android; idle screen-off drain \<8%/hr (\<12%/hr active); 0 silent kills post-onboarding. | Push wake-up \<90% OR Samsung/Xiaomi kills FGS despite whitelisting OR active drain \>18%/hr. | **ADR-005** (Driver presence); **ADR-011** (Mobile framework & OEM onboarding UX). |
| **EXP-06** *(P2 — Weeks 6–7)* **Blinded Proof Privacy Audit & dc+sd-jwt Mobile Verification** | **RQ**: Does passenger key blinding \+ week-bucketing defeat graph re-identification, and does dc+sd-jwt \+ Bitstring Status List verify \<20 ms on mobile? **H**: dc+sd-jwt verifies \<10 ms and blinded DHT shows 0% passenger cross-trip linkage. | Rust sd-jwt-payload / spruceid/ssi compiled to ARM64 & WASM; 10,000-trip synthetic urban graph generator. | **Impl**: Build prototype dc+sd-jwt issuer/verifier \+ Bitstring Status List check; run graph-linkage & temporal-correlation attack script against blinded vs. unblinded CompletedTripProof logs. **Method**: Benchmark ARM64 native vs. WASM verify time and binary size. | **TC1**: Cross-trip passenger linkage rate (%). **TC2**: VC verify latency (ms) & revocation propagation (s). **TC3**: WASM bytecode delta (KB). **Metrics**: Linkage %, latency (ms), revocation delay (s), WASM KB. | 0% cross-trip passenger linkage on public DHT; VC verify \<20 ms; revocation \<30 s; WASM bloat \<500 KB. | WASM bloat \>2 MB OR verification \>100 ms (shift VC check to native host/relay). | **ADR-002** (Identity architecture); **ADR-013** (Data privacy). |
| **EXP-07** *(P2 — Weeks 7–8)* **RideAustin Trace Dispatch Simulation (Sequential vs. IKM vs. Bertsekas)** | **RQ**: At 50, 300, and 1,000 drivers under realistic 10–16 trips/day and 150–400 ms cellular jitter, when does batch IKM beat sequential road-ETA, and does P2P Bertsekas converge \<4 s? **H**: Sequential suffices \<300 drivers; IKM saves 6–12% wait at \>=300; Bertsekas stalls under 400 ms jitter \+ 5% loss. | Public 1.5M-trip RideAustin dataset; self-hosted Valhalla Austin extract; Rust pathfinding::kuhn\_munkres \+ discrete-event simulator. | **Impl**: Discrete-event replay harness driving Valhalla 1-to-K matrices \+ Rust solvers. **Method**: Replay 7 peak days across Sequential ETA, 3 s IKM, P2P Bertsekas (150/400 ms RTT \+ 5% packet loss), and 60 s human bidding. | **TC1**: 50 / 300 / 1,000 driver fleets. **TC2**: Peak surge hour. **Metrics**: Mean/p95 pickup ETA, deadhead ratio, match rate %, Bertsekas convergence (s), driver-earnings Gini index. | Sequential ETA hits \<6.0 min mean pickup at 100 drivers; IKM beats Sequential \>=5% at 1,000 drivers with \<500 ms solve time. | Valhalla matrix p95 \>500 ms (triggers OSRM MLD upgrade); Bertsekas \>4 s convergence (confirms Co-op IKM over P2P auction). | **ADR-006** (Ride matching); **ADR-012** (Valhalla vs. OSRM routing). |
| **EXP-08** *(P3 — Weeks 8–9)* **Valhalla Meili Odometer & Urban Canyon Drive Test** | **RQ**: Do OSM \+ Valhalla \+ Ferrostar \+ Meili HMM match physical odometers within ±3% without commercial live traffic? **H**: Meili distance matches within ±3%, while peak-hour OSM ETAs underestimate by 15–25% without speed profiles. | 2 test vehicles in target pilot metro; self-hosted Valhalla \+ OSM extract \+ regional Photon \+ Ferrostar demo app; dash odometer. | **Impl**: Instrument Ferrostar mobile test app logging raw GPS, Meili-snapped polyline, Valhalla ETA (with/without OpenStreetMapSpeeds), and Photon address hits. **Method**: Drive 20 real urban/suburban trips (tunnels, roundabouts, one-way grids, peak vs. off-peak). | **TC1**: Distance error vs. odometer (%). **TC2**: Off-route reroute latency (ms). **TC3**: Peak/off-peak ETA error vs. observed drive time (%). **TC4**: Local POI lookup recall (%). **Metrics**: Distance %, reroute ms, ETA %, POI recall %. | Distance error \<= ±3%; reroute \<1 s; off-peak ETA \<= ±15%; POI recall \>=85%. | Peak ETA error \>30% (add HERE commercial traffic or fleet speed-tile pipeline) OR Photon misses \>15% of pilot POIs. | **ADR-012** (Mapping, routing & geocoding stack). |

## **11\. Preliminary Architecture Decision Records**

Each ADR incorporates verified December 2026 evidence and ties reconsideration triggers directly to the experimental programme (EXP-01–EXP-08) \[Proposed\].

### **ADR-001: Holochain Runtime Placement**

> * **Decision**: Run **Zero-Arc On-Device Conductors (target\_arc\_factor: 0\)** on smartphones for non-custodial key ownership and local signing, anchored by **3–5 Always-On Full-Arc Co-op Holo EdgeNodes** per city DNA. Maintain a pre-designed fallback to **non-custodial h2hc-linker** proxying (on-device signing \+ hosted network proxy) if EXP-01 fails on iOS.  
> * **Alternatives**: (A) Full-arc on-device peers; (B) Custodial cloud-hosted conductors; (C) h2hc-linker from Day 1\.  
> * **Advantages**: Preserves non-custodial key sovereignty and offline fulfillment while eliminating mobile DHT storage bloat and background gossip drain.  
> * **Disadvantages**: Relies on beta Kitsune2 zero-arc stability (\#6012, kitsune2\#192), and on-device wasmi retains iOS cold-boot/Jetsam risk.  
> * **Evidence**: Full-arc growth reaches 22–55 GB/30 d at 1,000 drivers under naive schemas; Holo EdgeNodes shipped Q3 2025; h2hc-linker demonstrates non-custodial zero-arc proxying.  
> * **Unresolved Questions**: Stripped release iOS cold boot and Jetsam survival (EXP-01); zero-arc get\_links reliability under 0.7.2 (EXP-04).  
> * **Reconsider If**: EXP-01 measures iOS cold boot \>10 s or Jetsam kills \>30%, or EXP-04 exposes blocking zero-arc query bugs (switch mobile network path to h2hc-linker).

### **ADR-002: Agent Identity Architecture**

> * **Decision**: Pair device-local **Lair Keystore** Ed25519 keys (biometrically sealed in Secure Enclave / StrongBox \+ encrypted hc\_seed\_bundle cloud backup) with **IETF SD-JWT VC (application/dc+sd-jwt, RFC 9901\)** issued by licensed local cooperatives and revoked via **W3C Bitstring Status List v1.0**. Restrict MVP to one active handset per AgentPubKey; add Flowsta-style IsSamePerson key linking or holochain\_chc in Phase 9\.  
> * **Alternatives**: (A) Unverified bare AgentPubKeys; (B) W3C VCDM \+ JSON-LD Data Integrity (bbs-2023); (C) Centralized OAuth/JWT accounts.  
> * **Advantages**: Connects cryptographic provenance to statutory DBS/PHV/insurance checks; dc+sd-jwt avoids JSON-LD canonicalization's 31–49x CPU penalty and SSRF surface; instant bit-flip revocation without DHT PII.  
> * **Disadvantages**: sd-jwt-vc remains an Internet-Draft requiring draft-version pinning; reused SD-JWTs remain linkable across colluding verifiers.  
> * **Evidence**: W3C VCDM 2.0 & Bitstring Status List ratified May 15, 2025; RFC 9901 Nov 2025; Fujie et al. (Nov 2026\) benchmarks.  
> * **Unresolved Questions**: Final sd-jwt-vc RFC wire deltas; Rust verifier WASM binary size (EXP-06).  
> * **Reconsider If**: Target jurisdictions mandate ISO 18013-5 mdoc (EUDI Wallet) or W3C bbs-2023 reaches full Recommendation with audited Rust libraries.

### **ADR-003: Network Topology**

> * **Decision**: Deploy **Revised Architecture D+ ("Thin-Dispatch, Sovereign-Ledger")** for single-city pilots, engineered with clean OpenAPI/federation interfaces to expand directly into **Architecture C (Federated Licensed Cooperative Hubs)**.  
> * **Alternatives**: (A) Pure P2P (Arch A); (B) Volunteer EdgeNode Mesh (Arch B); (C) Multi-co-op Federation on Day 1; (D) Permissionless iroh-gossip / Nostr geo-pubsub discovery.  
> * **Advantages**: Delivers sub-2-second matching, model-checked booking safety (MODEL CHECK C), reliable iOS APNs wake-ups, and statutory UK/US/EU accountability while keeping dispatch hubs open-source, stateless, and replaceable.  
> * **Disadvantages**: Retains a technically centralised regional Witness/Geo-Relay per cooperative; requires cooperative hosting ops.  
> * **Evidence**: Teleport & Empower failures; Gojek broadcast race failure; MODEL CHECK A/B1/C; cooperative cost sensitivity (£77/mo at 300 drivers).  
> * **Unresolved Questions**: Cross-cooperative roaming settlement and shared 24/7 safety-desk SLA governance.  
> * **Reconsider If**: Two or more independent cooperatives deploy Huber concurrently (pull forward federation gateway) or Apple permits persistent background P2P daemons on iOS.

### **ADR-004: Geographic Partitioning**

> * **Decision**: Partition Holochain DHTs by **metropolitan cooperative region** using **DNA Cloning (network\_seed \+ governance init\_properties)**, paired with planned annual epoch-based DNA rotation to cap EdgeNode disk growth. Partition real-time supply spatially inside huber-witness-relay using **Uber H3 Resolution 7 (privacy display) and Resolution 8 (dispatch)** via pure-Rust h3o.  
> * **Alternatives**: (A) Single global DNA awaiting unstable-sharding; (B) Per-district micro-DNAs; (C) Google S2 cells.  
> * **Advantages**: Isolates metro gossip and distinct regulatory frameworks (e.g., London 1998 Act vs. Cambridge 1976 Act); h3o offers symmetric 6-neighbor disks and zero C dependencies.  
> * **Disadvantages**: Roaming passengers must join destination city clones; Holochain \#5973 leaves clone coordinator updates undefined.  
> * **Evidence**: Holochain 0.7.2 create\_clone\_cell supports init\_properties; unstable-sharding deferred to 0.9.x.  
> * **Unresolved Questions**: Clone coordinator upgrade semantics (EXP-04); seamless cross-border suburban trip UX.  
> * **Reconsider If**: Holochain 0.9+ delivers production-proven sharding, or a city requires strict polygonal containment favoring Google S2.

### **ADR-005: Driver Presence**

> * **Decision**: Keep 100% of idle driver presence **off the DHT** in RAM-only **Valkey 9.2 / DashMap** inside huber\[span\_96\](start\_span)\[span\_96\](end\_span)\[span\_101\](start\_span)\[span\_101\](end\_span)-witness-relay (30 s hard TTL, 15 s signed binary WebSocket/QUIC heartbeats with H3 Res-7/8 \+ VC ref, zero disk logs). Run Android presence in a foregroundServiceType="location" service with mandatory OEM whitelist guidance (dontkillmyapp); run iOS presence foreground-anchored \+ visible APNs wake-up.  
> * **Alternatives**: (A) Public DHT H3 links; (B) iro\[span\_97\](start\_span)\[span\_97\](end\_span)\[span\_102\](start\_span)\[span\_102\](end\_span)h-gossip H3 topic broadcasts; (C) Per-beacon HTTPS POST.  
> * **Advantages**: Zero permanent DHT movement trail; prevents write storms; persistent binary WS cuts idle bandwidth \~3.4x vs. HTTPS POST (0.34 MB vs 1.15 MB per 4 h).  
> * **Disadvantages**: Cooperative relay observes transient coarse H3 driver positions in volatile RAM.  
> * **Evidence**: Google Play April 2026 policy allows ride/navigation FGS while banning geofencing FGS; OEM task killers terminate unguided Android FGS.  
> * **Unresolved Questions**: Real-world battery drain and kill rates across Samsung/Xiaomi/iOS (EXP-05).  
> * **Reconsider If**: Open-bidding markets require permissionless discovery relays (evaluate encrypted iroh-gossip / Nostr ephemeral relays alongside APNs).

### **ADR-006: Ride Matching**

> * **Decision**: Launch pilots with **Weighted Sequential Road-ETA Dispatch** (Valhalla 1-to-K matrix, K \<= 12, openly published MarketplacePolicy weights, 15 s exclusive offer TTL) plus an optional cooperative toggle for **inDrive-style Peer Fare Bidding** (arbitrated by Witness). Upgrade metros above \~300 active drivers to **Regional Batched Incremental Kuhn-Munkres (IKM)** (2–3 s batch window via Rust pathfinding::kuhn\_munkres).  
> * **Alternatives**: (A) Unthrottled global broadcast (Gojek 2015 failure); (B) Pure P2P Bertsekas distributed auction; (C) Deep RL (DiDi CVNet).  
> * **Advantages**: Avoids concurrency race storms on Day 1; meets EU Platform Work Directive 2024/2831 algorithmic transparency rules; clean \~6–12% wait-time upgrade via IKM at density.  
> * **Disadvantages**: Sequential dispatch adds 15 s latency per decline; IKM needs regional batch visibility.  
> * **Evidence**: Gojek 2015 failure; Section 7.3 verification (6.23% net wait drop, 16.67% max wait drop).  
> * **Unresolved Questions**: Exact fleet-density crossover and Bertsekas degradation under cellular jitter (EXP-07).  
> * **Reconsider If**: EXP-07 shows Bertsekas converges \<2 s on lossy 4G/5G, or pilot decline rates exceed 40% (favoring capped 3-driver Trip-Radar offers fenced by Witness CAS).

### **ADR-007: Ride Agreement Protocol**

> * **Decision**: Implement the **Witness/Relay Epoch-Fenced Bilateral Agreement Protocol** (formalized in Section 9.2): Witness W signs LeaseGrant(D, R, e, exp) → Driver commits signed DriverLock (with O(1) prev\_terminal\_action pointer) → Witness runs atomic CAS (LEASED \-\> COMMITTED) issuing durable signed CommitCertificate(D, R, e) → Both parties verify CommitCertificate and write full PII RideAgreement strictly to huber\_private\_vault\_dna.  
> * **Alternatives**: (A) Original unfenced 2-phase protocol (§11.4); (B) Pure P2P 3-phase bilateral commit; (C) Holochain unstable-countersigning \+ M-of-N witness enzymes.  
> * **Advantages**: Exhaustively model-checked across 80 states with **0 safety violations** under arbitrary driver clock lies and dropped packets; eliminates Two-Generals partial commits; avoids unstable countersigning.  
> * **Disadvantages**: Adds one regional Witness RTT (\~20–80 ms) to booking confirmation; requires HA Witness replication (Raft/Valkey Sentinel).  
> * **Evidence**: MODEL CHECK A (broken in 12 states), MODEL CHECK B1 (Two-Generals gap in 46 states), MODEL CHECK C (all invariants verified in 80 states).  
> * **Unresolved Questions**: Chaos recovery latency during Witness leader failover (EXP-03).  
> * **Reconsider If**: Holochain stabilizes countersigning \+ M-of-N witness enzymes in 1.0+ and eliminates mobile cold-boot barriers.

### **ADR-008: Exclusive Booking Guarantees**

> * **Decision**: Combine **preventive linearizable locking** at regional Witness W (monotonic epoch fencing) with **optimistic cryptographic fraud-proof accountability** on huber\_city\_dna (if a Byzantine driver double-signs conflicting epoch locks across federated hubs, anyone anchors both signed DriverLocks on huber\_city\_dna to trigger an Immune System warrant and Bitstring VC revocation).  
> * **Alternatives**: (A) Driver-chain-only serialization with .take(20) scan; (B) Global blockchain/Spanner lock across all cities.  
> * **Advantages**: Guarantees 0.00% double-booking intra-city without global consensus while keeping normal-case locks off the city DHT.  
> * **Disadvantages**: Cross-federation double-booking (driver running two separate city apps simultaneously) relies on post-hoc detection/revocation unless federated hubs share a lightweight busy-lock hook.  
> * **Evidence**: Untrusted self-reported timestamps; CALM theorem; Issue \#6062 op-rate ceiling.  
> * **Unresolved Questions**: Privacy-preserving cross-co-op driver-busy locking.  
> * **Reconsider If**: Multi-co-op roaming exceeds 10% of rides in overlapping metros (add federated lease-check webhook).

### **ADR-009: Trip Event Storage**

> * **Decision**: Confine ALL operational trip records (RideAgreement, TripEvent, FinalFareProposal, PaymentReceipt) to each user's local **huber\_private\_vault\_dna** (or encrypted SQLCipher) with opt-in client-side encrypted personal cloud backup. Publish ONLY **passenger-blinded, week-bucketed CompletedTripProof** and **ephemerally signed passenger-to-driver Rating** entries to huber\_city\_dna (3–9 public DHT ops/ride total).  
> * **Alternatives**: (A) Private entries on huber\_city\_dna (original report); (B) Encrypted blobs on a shared DHT (Flowsta v1.11 pattern); (C) Centralized SQL trip archive.  
> * **Advantages**: Slashes city DHT ops from 46/ride to 3–9/ride (80%–93% reduction); eliminates public action-header leakage of driver work schedules; satisfies EDPB 02/2025 v2.0.  
> * **Disadvantages**: Cross-DNA bridge requires a durable local outbox; lost phones require encrypted personal backup (restore\_from\_dht skips private vaults).  
> * **Evidence**: Holochain DHT Operations docs confirming private entries emit CreateRecord \+ AgentActivity; EDPB 02/2025 v2.0.  
> * **Unresolved Questions**: Consumer-friendly encrypted cloud backup UX (iCloud/Google Drive/WebDAV) and tax export formats.  
> * **Reconsider If**: Local PHV operator license conditions legally require the Operator to archive real-time booking origin/destination logs (mitigate by archiving statutory Tier 5 logs under GDPR Art. 6(1)(c) strictly where required by municipal permit).

### **ADR-010: Live Location Communication**

> * **Decision**: Use capability-scoped **Holochain 0.7.1+ AppRequest::SendDirectSignal** (3 s cadence, monotonic seq\_num, GrantConstraint::Assigned revoked via delete\_cap\_grant upon TripCompletion) over Iroh QUIC as primary active en-route/in-trip transport, retaining a drop-in fallback to **direct iroh-ffi (v1.2.0) QUIC datagrams** or **E2E-encrypted WebSocket relay** through huber-witness-relay if EXP-02 detects Kitsune2 cooldown stalls.  
> * **Alternatives**: (A) Public DHT updates; (B) Pure centralized RAMEN push server; (C) WebRTC data channels.  
> * **Advantages**: Zero DHT writes; WASM-bypassing low latency up to 1 MiB; native TLS 1.3 encryption and QUIC connection migration.  
> * **Disadvantages**: Best-effort silent drop if grant missing or lazy init unrun; realistic wire rate \~7.8 KiB/min; exposed to Kitsune2 cooldown \#4999.  
> * **Evidence**: AppRequest::SendDirectSignal API docs; Iroh FAQ (\~90–95% direct hole-punching).  
> * **Unresolved Questions**: Empirical carrier CGNAT RTT, wire bytes, and post-tunnel reconnect delay (EXP-02).  
> * **Reconsider If**: EXP-02 records reconnect stalls \>15 s or delivery \<98% (move live GPS stream to E2E-encrypted direct iroh-ffi or ephemeral relay tunnel).

### **ADR-011: Mobile Frontend Framework**

> * **Decision**: Gate final UI framework lock on **EXP-01**. Default to **Native Kotlin (android-service-runtime \+ Jetpack Compose) and Native Swift (SwiftUI \+ hc\_uniffi)** over a shared Rust core (huber-core \+ Ferrostar) for the production **Driver App**; permit **Tauri 2 (tauri-plugin-holochain)** or **React Native (ubrn)** for the Phase 1–5 **Passenger App** ONLY if EXP-01 confirms iOS release cold boot \<5 s and Jetsam survival \>=90%.  
> * **Alternatives**: (A) Tauri 2 for both apps through Pilot (original report); (B) React Native \+ custom ubrn TurboModule; (C) Flutter \+ flutter\_rust\_bridge.  
> * **Advantages**: Native Kotlin/Swift eliminates WKWebView's \~1 GB JS Gigacage virtual-memory footprint, pairs natively with Ferrosta\[span\_237\](start\_span)\[span\_237\](end\_span)r's SwiftUI/Jetpack Compose UI, and yields direct Android FGS and iOS CoreLocation control.  
> * **Disadvantages**: Dual native UI codebases increase frontend engineering cost versus a single Tauri 2 webview.  
> * **Evidence**: runtime-tauri early status (1 star, iOS tooling incomplete); Ferrostar native UI architecture; iOS/iPadOS 26.4+ virtual address-space crashes.  
> * **Unresolved Questions**: Exact Tauri 2 vs. Native Swift cold-boot and Jetsam gap on 4 GB iPhones (EXP-01).  
> * **Reconsider If**: EXP-01 proves stripped Tauri 2 release builds boot \<3 s with zero Jetsam kills and smooth 60 fps MapLibre rendering.

### **ADR-012: Mapping Infrastructure**

> * **Decision**: Standardize on a permissively licensed, zero-lock-in geospatial stack: **OpenStreetMap (ODbL)** \+ **MapLibre Native (ISC/BSD)** \+ **Protomaps PMTiles (BSD-3/CC0 on S3/CDN)** \+ **Self-Hosted Valhalla (MIT, with Meili HMM)** \+ **Ferrostar (BSD-3)** \+ **Self-Hosted Regional Photon (Apache-2.0)**. Pair with **OSRM MLD (BSD-2)** for high-QPS dispatch matrices at scale and seed Valhalla with historical speed profiles (OpenStreetMapSpeeds).  
> * **Alternatives**: (A) Mapbox SDK \+ Nav; (B) Google Maps Platform (EEA relief Apr 2025, restricted outside EEA); (C) Managed Stadia Maps; (D) HERE commercial traffic/geocoding.  
> * **Advantages**: Eliminates per-trip/per-MAU commercial fees; developer benchmarks show Protomaps cuts global basemap storage to \~$5/month(~$0.01/GB EU/NA traffic); supports offline city tiles.  
> * **Disadvantages**: OSM lacks live traffic; regional Photon needs dedicated SSD/RAM (\~8–16 GB country extract vs. 64 GB planet); requires automated OSM extract rebuilds.  
> * **Evidence**: Bundeskartellamt April 2025 EEA decision; Protomaps benchmark; Valhalla/OSRM/Ferrostar/Photon primary repositories.  
> * **Unresolved Questions**: Peak-hour ETA error without live traffic and local Photon POI recall (EXP-08).  
> * **Reconsider If**: EXP-08 measures peak ETA error \>30% (add HERE traffic overlay or fleet speed-tile feedback) or Photon recall \<85% (evaluate Stadia Maps/HERE geocoding).

### **ADR-013: Data Privacy**

> * **Decision**: Enforce **Six-Tier Privacy-by-Architecture**: (1) zero PII, zero personal-identifier hashes, and zero unblinded passenger keys on huber\_cit\[span\_435\](start\_span)\[span\_435\](end\_span)y\_dna; (2) all private trip records isolated in single-agent huber\_private\_vault\_dna; (3) passenger-blinded commitments, per-ride ephemeral rating keys, and UTC-week timestamps on CompletedTripProof; (4) RAM-only 30 s presence; (5) cooperative-escrowed Tier 5 KYC/safety vault with GDPR Controller accountability and pre-pilot DPIA; (6) opt-in Eurozone cooperative IBAN buffer for SEPA VoP privacy.  
> * **Alternatives**: (A) Public AgentPubKey pairs \+ exact timestamps on CompletedTripProof (original report); (B) Encrypted PII blobs on shared DHT (Flowsta v1.11 pattern); (C) Pure unescrowed anonymity.  
> * **Advantages**: Harmonizes EDPB Guidelines 02/2025 v2.0, CJEU *EDPS v SRB* C-413/23 P, de Montjoye mobility privacy bounds, and ORide accountable safety.  
> * **Disadvantages**: Ephemeral rating keys add validation complexity; drivers remain pseudonymous (not unlinkable) across trips to accumulate public star ratings.  
> * **Evidence**: EDPB 02/2025 v2.0; CJEU C-413/23 P; de Montjoye et al. (2013); SEPA VoP rules.  
> * **Unresolved Questions**: Pre-pilot DPIA review by local privacy counsel; whether driver rating cadence warrants noise bucketing under EU PWD worker-privacy clauses.  
> * **Reconsider If**: Regulators require public driver-to-passenger ratings without ephemeral blinding, or W3C bbs-2023 matures for unlinkable driver reputation proofs.

### **ADR-014: Application Upgrades**

> * **Decision**: Treat Holochain minor releases (0.7 \-\> 0.8 \-\> 0.9) as **explicit epoch migrations**, never assuming in-place DB compatibility. Ship a **versioned export/import migration crate** (modeled on Flowsta's flowsta-hc-lines) in Phase 2, keep domain logic behind Rust traits decoupled from hdk/hdi, and pin exact crate versions (holochain \= "=0.7.2", hdi \= "=0.8.1", hdk \= "=0.7.1"). Do not depend on UpdateCoordinators for cloned city cells until Issue \#5973 resolves.  
> * **Alternatives**: (A) Rely on hot coordinator upgrades across clones; (B) Require clean wipes on minor upgrades.  
> * **Advantages**: Eliminates user data loss across beta breaking releases (0.6 \-\> 0.7 offered zero migration path) and doubles as annual DHT storage-epoch pruning.  
> * **Disadvantages**: Adds upfront engineering effort for dual-conductor migration and verification UX.  
> * **Evidence**: 0.6 \-\> 0.7 Upgrade Guide; operating-a-happ docs; Issue \#5973; flowsta-hc-lines.  
> * **Unresolved Questions**: Holochain 0.8 exact breaking surface and DNA migration API finalization (27% on roadmap).  
> * **Reconsider If**: Holochain 0.8/1.0 delivers stable in-place migrations and defines clone coordinator upgrades (\#5973 closed).

### **ADR-015: Software Licensing**

> * **Decision**: License Huber's original **zomes, Rust core, and mobile UI** under **Apache-2.0** (aligned with Flowsta DNAs, hdk, kitsune2, iroh, spruceid/ssi, MDS, and TOMP-API), optionally licensing **huber-witness-relay** under **AGPL-3.0** if founding cooperatives want network-copyleft protection against proprietary dispatch enclosure (matching Namma Yatri). **Explicitly reject Coopyleft** (Article 3 restricts commercial use to worker-employee co-ops, excluding independent-contractor taxi fleets), enforce **cargo-deny CI bans** on RSALv2, SSPLv1, CC-BY-NC-SA (Beckn specs), and Volla License 1.0, and obtain a **formal OSS legal opinion on CAL-1.0** at the embedded holochain conductor boundary.  
> * **Alternatives**: (A) Uniform Apache-2.0 across all repos; (B) Uniform AGPL-3.0; (C) CAL-1.0 across Huber; (D) Coopyleft.  
> * **Advantages**: Prevents accidental license contamination; Apache-2.0 grants clear patent rights for municipal/insurer adoption; optional AGPL-3.0 on the relay curbs extractive forks without breaking OSI open-source freedoms.  
> * **Disadvantages**: Linking CAL-1.0 holochain in-process imposes User Data autonomy and public-performance obligations requiring explicit App Store compliance review.  
> * **Evidence**: holochain crate is CAL-1.0; Coopyleft Art. 3 employee restriction; Beckn CC-BY-NC-SA; Valkey BSD-3 vs. Redis tri-license.  
> * **Unresolved Questions**: Formal IP counsel verdict on CAL-1.0 combined-work scope inside Apple App Store / Google Play binaries.  
> * **Reconsider If**: IP counsel advises that in-process CAL-1.0 linking creates unacceptable App Store or municipal procurement friction (accelerating process-isolated conductor or h2hc-linker separation).

## **12\. Research Gaps Classified by Severity**

| Severity | Gap ID & Title | Description of Unresolved Gap | Blocking Gate |
| :---- | :---- | :---- | :---- |
| **CRITICAL** | **GAP-C1: Holochain Issue \#60\[span\_361\](start\_span)\[span\_361\](end\_span)62 Production Fix** | Open SQLite 10,922-op variable limit stalls DHT gossip within hours at \>=100 drivers (3.56 h under original 46-op schema; 18.2 h even under reduced 9-op schema). Upstream patch not yet merged. | Blocks **Tier 2 Closed Pilot** (EXP-04\[span\_453\](start\_span)\[span\_453\](end\_span)). |
| **CRITICAL** | **GAP-C2: iOS wasmi Release Cold Boot & Jetsam Survival** | Unverified whether stripped ARM64 0.7.2 release IPA cuts 34 s debug cold boot to \<5 s and survives iOS 18/26 Jetsam alongside WKWebView \+ MapLibre. | Blocks **Mobile Stack Lock & Tier 1 PoC** (EXP-01). |
| **CRITICAL** | **GAP-C3: CAL-1.0 In-Process Mobile Linking Legal Opinion** | Embedding CAL-1.0 holochain inside mobile apps triggers User Data & combined-work obligations not yet cleared against Apple App Store terms or municipal procurement. | Blocks **Commercial Distribution** (OSS IP Counsel). |
| **CRITICAL** | **GAP-C4: Zero-Arc Mobile Stability (target\_arc\_factor: 0\)** | Open bugs (hol\[span\_494\](start\_span)\[span\_494\](end\_span)\[span\_496\](start\_span)\[span\_496\](end\_span)ochain\#6012, kitsune2\#192) affect zero-arc queries/publishing under Iroh, yet full-arc mobile storage is unviable without 0.9.x sharding. | Blocks **Tier 2 Closed Pilot** (EXP-04). |
| **HIGH** | **GAP-H1: Kitsune2 Unreachable-Peer Cooldown & CGNAT Reconnect** | Potential multi-minute cooldowns (\#4999/\#4978) after tunnel blackouts could silently drop Direct Signals/RPCs between matched counterparties. | Blocks **Tier 1 PoC Sign-off** (EXP-02). |
| **HIGH** | **GAP-H2: Cloned Cell Coordinator Upgrades (\#5973)** | Undefined conductor behavior when upgrading coordinator zomes on cloned city DNAs. | Blocks **Production Operations** (EXP-04). |
| **HIGH** | **GAP-H3: Android OEM Foreground-Service Survival** | Unmeasured delivery & kill rates on Samsung One UI / Xiaomi HyperOS / OnePlus under Google Play's August 2026 FGS policy. | Blocks **Tier 2 Closed Pilot** (EXP-05). |
| **HIGH** | **GAP-H4: Local PHV/TNC Tax, VAT & Insurance Structuring** | Applying *D.E.L.T.A. v Uber* \[2025\] UKSC 31 agency contracting (outside London) vs. London 1998 Act principal rules, plus underwriting Period 1–3 insurance on signed trip timestamps. | Blocks **Tier 2/3 Launch** (Jurisdictional Counsel). |
| **MEDIUM** | **GAP-M1: OSM Peak-Hour ETA Drift & Photon Local POI Recall** | Quantifying peak-hour ETA accuracy without live traffic and local address/entrance coverage in the pilot city (EXP-08). | Blocks **Tier 3 Commercial Launch**. |
| **MEDIUM** | **GAP-M2: sd-jwt-vc Final RFC & WASM Verifier Size** | Tracking draft-ietf-oauth-sd-jwt-vc (dc+sd-jwt) through IESG finalization and measuring Rust verifier WASM footprint (EXP-06). | Blocks **Phase 7 Credential Hardening**. |
| **MEDIUM** | **GAP-M3: Cross-Cooperative Roaming & Federated Witness Protocol** | Designing privacy-preserving cross-hub driver-busy locks and shared 24/7 safety-desk cost splitting across \>=2 cooperatives. | Blocks **Phase 9 Federation**. |
| **LOW** | **GAP-L1: Unlinkable Driver Reputation via bbs-2023** | Waiting for W3C Data Integrity BBS Cryptosuites (vc-di-bbs, Candidate Recommendation Draft Sept 2026\) to mature for unlinkable cross-city driver reputation. | Post-MVP R\&D. |

## **13\. Implementation Readiness Assessment**

Overall Verdict: **NOT READY FOR PILOT OR COMMERCIAL ENGINEERING — READY ONLY FOR GATE-0 TECHNICAL VALIDATION** \[Verified\]. Huber's open-source geospatial stack, Witness-Fenced booking protocol design, and cooperative financial/legal strategy are sufficiently mature to build today. Conversely, the **Holochain mobile runtime and city-DHT scaling plane (0.7.2 iOS wasmi, zero-arc stability, Issue \#6062, Kitsune2 cooldowns, and CAL-1.0 mobile linking)** harbor critical unresolved blockers that must be empirically retired before committing engineering teams to full application development.  
This readiness split highlights the project's single greatest strategic safeguard \[Inferred\]: because every Pilot-Ready and Spec-Verified component (geospatial stack, huber-witness-relay, fiat rails, and dc+sd-jwt credentials) is cleanly decoupled from Holochain's mobile runtime behind explicit Rust traits, Huber can pivot seamlessly to h2hc-linker or direct iroh-ffi \+ signed local vaults without discarding core product code if EXP-01 or EXP-04 uncovers unfixable Holochain 0.7.2 mobile constraints.

## **14\. Recommended Next Development Steps**

Do not execute the preliminary report's Phase 1–9 roadmap verbatim; it delays critical architectural risks (native mobile migration, sharding fallbacks, and licensing clearance) while building domain zomes atop an unverified protocol and an unpatched Holochain gossip bug. Execute the revised four-stage **Gate-Driven Engineering Sequence** below \[Proposed\].

### **Stage 0: Critical-Path De-Risking Sprint (Weeks 1–4 — Hard Go/No-Go Gate)**

Before writing full UI or marketplace features, run four compact validation sprints in parallel with two targeted legal reviews:

> 1. Execute **EXP-01** on physical 4 GB iPhones comparing stripped ARM64 release IPAs for Tauri 2 (runtime-tauri) vs. Native Swift (hc\_uniffi) to settle cold-boot time, Jetsam survival, and wasmer\#6397 (ADR-001, ADR-011).  
> 2. Execute **EXP-02** on physical dual-carrier Android and iOS handsets to measure 0.7.2 SendDirectSignal cellular RTT, wire bytes, Wi-Fi↔5G handoffs, and Kitsune2 \#4999 cooldown recovery (ADR-010).  
> 3. Execute **EXP-03** running TLC on HuberFencedBooking.tla, Alloy on NoPublicPassengerKeyOnDHT, and a 1,000-race Sweettest chaos suite against a minimal Rust \+ Valkey 9.2 huber-witness-relay (ADR-007, ADR-008).  
> 4. Execute **EXP-04\[span\_113\](start\_span)\[span\_113\](end\_span)** verifying whether Holochain Issue \#6062 reproduces on 0.7.2 (testing @solarpunked's 10,000-ID chunking patch), validating target\_arc\_factor: 0 zero-arc mobile reads/writes against 3 Holo EdgeNodes, and documenting UpdateCoordinators behavior on cloned cells (\#5973).  
> 5. Commission two parallel legal briefs: an **OSS IP Counsel opinion** on CAL-1.0 in-process mobile linking (ADR-015) and a **Jurisdictional Transport/GDPR opinion** on target-city PHV/TNC agency vs. principal structure (applying \[2025\] UKSC 31 if piloting in the UK outside London) plus pre-pilot DPIA scoping.

### **Stage 1: Sovereign Ledger & Hardened Witness Backbone (Weeks 5–10)**

Lock ADR-001 through ADR-015 strictly on Stage 0 evidence, activating the h2hc-linker or direct iroh-ffi fallback immediately if EXP-01 or EXP-02 misses acceptance thresholds. Implement the refactored Dual-DNA Rust workspace (huber\_city\_dna holding strictly zero-PII governance, VC attestations, blinded CompletedTripProof, ephemerally signed DriverRating, and equivocation fraud proofs; huber\_private\_vault\_dna holding all private trip contracts, events, and receipts) paired with a flowsta-hc-lines-style export/import migration crate and cargo-deny CI license enforcement blocking RSALv2, SSPLv1, CC-BY-NC-SA, and Volla License 1.0. Stand up huber-witness-relay (Rust axum \+ h3o \+ Valkey 9.2 Raft/Sentinel \+ Valhalla city extract \+ APNs/FCM visible wake-up bridge) and complete **EXP-05** (8-hour OEM Android/iOS endurance) and **EXP-06** (dc+sd-jwt \+ blinded-proof privacy audit).

### **Stage 2: End-to-End Field Prototype & Urban Validation (Weeks 11–18)**

Integrate MapLibre Native, Protomaps PMTiles, Ferrostar turn-by-turn navigation, and regional Photon geocoding, executing **EXP-07** (RideAustin matching simulation) and **EXP-08** (20-trip physical odometer and urban-canyon drive test). Complete offline 4-digit Pickup PIN verification, local RideCheck anomaly detection, optional 24 h encrypted on-device audio, Share-My-Ride web viewing, and Cash \+ Instant Bank QR (with opt-in Eurozone cooperative IBAN privacy buffer) settlement. Concurrently execute a signed pilot partnership with an existing **licensed local taxi cooperative or municipal PHV operator** supplying 20–50 pre-licensed, commercially insured drivers and pilot-hours human support.

### **Stage 3: Controlled Licensed Pilot to Commercial Metro & Federation (Weeks 19–34+)**

Run an invite-only 500+ trip Closed Pilot measuring match rate (\>92% during pilot hours), post-accept confirmation (\<2.0 s p95), zero unresolved double-bookings, active battery drain (\<12%/hr), and verified driver shift economics. Before public commercial launch, add Stripe Connect (Direct Charges under UK 1976 Act agency regimes; Separate Charges under London 1998 Act principal regimes), durable bridge-DB idempotency storage extending beyond Stripe v1's 24-hour window, Play Integrity / App Attest anti-spoofing, and a 24/7 federated cooperative human safety desk.

## **15\. Annotated Bibliography**

All entries below were verified directly from primary repositories, official documentation, court judgments, SEC filings, and peer-reviewed publications as of December 17, 2026\.

### **Holochain Core, Networking, Mobile Runtimes & Open Issues**

> 1. **Holochain Blog — Dev Pulse 158: Holochain 0.7.2 Brings iOS Fixes** (Dec 14, 2026), https\://blog.holochain.org/dev-pulse-158-holochain-0-7-2-brings-ios-fixes/. Primary release note verifying 0.7.2 fixes (\#5977 iOS Lair long-path, \#6060 startup slowdown, \#5726 gossip indexes, \#5962, create\_clone\_cell init\_properties, tag-matched cap-grant revocation) and explicitly confirming unresolved mobile background signal handling and remaining Tauri iOS work.  
> 2. **Holochain Blog — Dev Pulse 157 (Nov 5, 2026\) & Dev Pulse 156 (Aug 28, 2026\)**, https\://blog.holochain.org/dev-pulse-157-holochain-0-7-1-brings-chain-restore-direct-signal-security/ & https\://blog.holochain.org/dev-pulse-156-holochain-0-7-0-faster-simpler-apple-scented/. Primary sources documenting capability-gated 1 MiB SendDirectSignal, public-only restore\_from\_dht, wasmi App Store compliance, removal of tx5/WebRTC for Iroh/QUIC, and rewritten Action structs.  
> 3. **Holochain Blog — Dev Pulse 153: Holochain 0.6 Released with Immune System** (Dec 3, 2025), https\://blog.holochain.org/dev-pulse-153-holochain-0-6-released-with-immune-system/. Primary source detailing transport-level peer blocking, warrant retrieval via get\_agent\_activity, and the post-join membrane proof validation timing gap.  
> 4. **Holochain Developer Portal — Upgrade 0.6 → 0.7, DHT Operations, Must-Get Host Functions, Capabilities, Cloning, Source Chain & Countersigning**, https\://developer.holochain.org/resources/upgrade/upgrade-holochain-0.7/, .../build/dht-operations/, .../build/must-get-host-functions/, .../build/capabilities/, .../build/cloning/, .../concepts/3\_source\_chain/, .../concepts/10\_countersigning/. Primary technical docs proving ActionHeader::prev\_action is Option\<ActionHash\>, private entries publish CreateRecord \+ AgentActivity ops, timestamps are untrusted self-reports, must\_get\_valid\_record validates only CreateRecord, and countersigning is unstable and does not prevent double-spends.  
> 5. **Holochain Rustdocs — holochain\_conductor\_api::AppRequest, hdk::capability, holochain\_chc & hc\_uniffi**, https\://docs.rs/holochain\_conductor\_api/latest/holochain\_conductor\_api/enum.AppRequest.html, https\://docs.rs/hdk/latest/hdk/capability/fn.create\_cap\_grant.html, https\://docs.rs/holochain\_chc, https\://docs.rs/hc\_uniffi. Primary API specs verifying SendDirectSignal silent-drop/best-effort/lazy-init rules, delete\_cap\_grant, Chain Head Coordinator (CHC) semantics, and hc\_uniffi MPL-2.0 licensing.  
> 6. **Holochain GitHub Issue Trackers — \#6062 (SQLite 10,922 Op Limit), \#5973 (Clone Coordinator Upgrades), \#5960 (Restore Bootstrap Bug), \#4999/\#4978 (Unreachable Cooldown), \#6012 / kitsune2\#192 (Zero-Arc)**, https\://github.com/holochain/holochain/issues/6062, .../5973, .../5960, .../4999, .../6012. Primary bug records documenting critical production blockers omitted from the original report.  
> 7. **Holochain Official Roadmap (Nov 30, 2026), Holo Product Roadmap & Holo Web Conductor**, https\://www\.holochain.org/roadmap/, https\://holo.host/product/roadmap/, https\://github.com/Holo-Host/holo-web-conductor/blob/main/HOLOCHAIN\_FOR\_THE\_WEB.md. Verifies 0.8.x at 20% (\~71 weeks remaining), unstable-sharding deferred to 0.9.x, Q3 2025 Holo EdgeNode shipping status, and h2hc-linker non-custodial zero-arc architecture.  
> 8. **Holochain Mobile Runtimes, Licenses & Ecosystem Repositories (holochain/runtime-tauri, holochain/android-service-runtime, crates.io/crates/holochain, holochain/kitsune2, WeAreFlowsta/\*, ValiChord, holochain-open-dev/\*, HelloVolla/volla-messages)**. Verifies holochain CAL-1.0 core license, kitsune2 0.5.4, wasmer\#6397, runtime-tauri maturity, Flowsta flowsta-hc-lines/flowsta-agent-linking, legacy 0.2.x holochain-open-dev zome manifests, and Volla License 1.0.

### **Distributed Systems, Formal Methods & P2P Networking**

> 1. **Gabow, H. N. & Tarjan, R. E. (1989)** — *"Faster Scaling Algorithms for Network Problems,"* *SIAM Journal on Computing* 18(5):1013–1036, https\://doi.org/10.1137/0218069. Primary journal record proving the original report misattributed this DOI to D. P. Bertsekas's auction paper.  
> 2. **IETF RFC 9000 (QUIC, May 2021\) & Iroh Documentation / Repositories (n0-computer/iroh, iroh-ffi v1.2.0, iroh-gossip)**, https\://datatracker.ietf.org/doc/html/rfc9000, https\://docs.iroh.computer/about/faq, https\://github.com/n0-computer/iroh, https\://swiftpackageindex.com/n0-computer/iroh-ffi. Primary specs verifying QUIC connection migration, Iroh TLS 1.3 relay metadata visibility, \~90–95% hole-punching, Apache-2.0/MIT licensing, native Swift/Kotlin iroh-ffi bindings, and HyParView/Plumtree iroh-gossip.  
> 3. **Loro CRDT (loro-dev/loro v1.20) & Rust pathfinding (v4.17.0)**, https\://github.com/loro-dev/loro, https\://crates.io/crates/pathfinding. Active Rust repositories for MIT local-first CRDT sync and Apache-2.0/MIT kuhn\_munkres bipartite matching.  
> 4. **TLA+, PlusCal & Alloy Verification Methodology Literature**, https\://learntla.com/core/tla.html, https\://jack-vanlightly.com/blog/2023/10/10/a-primer-on-formal-verification-and-tla, https\://wal.sh/research/tla-plus-system-design/. Foundations informing Section 9's TLA+ and Alloy verification strategy.

### **Privacy, Identity Standards & Legal/Regulatory Rulings (2025–2026)**

> 1. **UK Supreme Court — *D.E.L.T.A. Merseyside Ltd and another v Uber Britannia Ltd* \[2025\] UKSC 31** (July 29, 2025), https\://supremecourt.uk/cases/uksc-2024-0119. Landmark ruling missed by the original report, unanimously holding that outside London and Plymouth (1976 Act), licensed UK PHV operators may lawfully use agency/intermediary models rather than contracting as principal.  
> 2. **Court of Justice of the European Union — *EDPS v Single Resolution Board (SRB)*, Case C-413/23 P** (Sept 4, 2025), https\://curia.europa.eu/jcms/upload/docs/application/pdf/2025-09/cp250107en.pdf. Primary EU judgment clarifying contextual pseudonymisation assessment, personal opinions as personal data, and point-of-collection transparency duties.  
> 3. **EDPB Guidelines 02/2025 on Processing of Personal Data Through Blockchain Technologies (Version 2.0)** (July 7, 2026), https\://www\.edpb.europa.eu/system/files/2026-07/edpb\_guidelines\_202502\_blockchain\_v2\_en.pdf. Official EU guidance establishing off-chain storage recommendations, controller accountability, and Article 17 erasure obligations.  
> 4. **de Montjoye, Y.-A., Hidalgo, C. A., Verleysen, M., & Blondel, V. D. (2013)** — *"Unique in the Crowd: The privacy bounds of human mobility,"* *Scientific Reports* 3:1376, https\://pubmed.ncbi.nlm.nih.gov/23524645/. Peer-reviewed study demonstrating that four coarse spatiotemporal points uniquely identify 95% of individuals.  
> 5. **Pham, A., Dacosta, I., Endignoux, G., Troncoso-Pastoriza, J. R., Huguenin, K., & Hubaux, J.-P. (2017)** — *"ORide: A Privacy-Preserving yet Accountable Ride-Hailing Service,"* *26th USENIX Security Symposium*. Peer-reviewed security foundation for accountable privacy and proximity PIN verification.  
> 6. **W3C Verifiable Credentials v2.0 & Bitstring Status List v1.0 (Recommendations May 15, 2025), Data Integrity BBS Cryptosuites v1.0 (CR Draft 2026), IETF RFC 9901 (SD-JWT, Nov 2025\) & draft-ietf-oauth-sd-jwt-vc (Nov 2026\)**, https\://datatracker.ietf.org/doc/rfc9901/, https\://datatracker.ietf.org/doc/draft-ietf-oauth-sd-jwt-vc/, https\://www\.w3.org/standards/history/vc-di-bbs/. Primary specifications verifying application/dc+sd-jwt, Bitstring revocation, and BBS+ draft status.  
> 7. **Fujie, N. et al. (Nov 2026\)** — *"An Empirical Evaluation of Signing and Verification Performance of Verifiable Credential Formats"* (arXiv:2611.03493v2) & *"A Security Analysis of Verifiable Credential Verification Pipelines"* (arXiv:2611.04461). Empirical benchmarks quantifying JSON-LD/RDFC-1.0's 31–49x performance penalty and SSRF/DoS attack surface versus SD-JWT VC and ISO mdoc.  
> 8. **US Regulatory Case Law & EU Transposition — *Yazam, Inc. d/b/a Empower v. D.C. DFHV*** (24-AA-0582, Sept 25, 2025), **California PUC § 5433 (SB 371, eff. Jan 1, 2026\)**, **EU Platform Work Directive (2024/2831) Transposition Tracker (Dec 16, 2026\)**, & **Bundeskartellamt Google Maps Decision (B7-25-22, Apr 9, 2025\)**. Primary legal records verifying unlicensed-operator cease-and-desist enforcement, California $60k/$300k Period 3 UM/UIM reform, EU PWD national laws in force, and EEA-only Google Maps interoperability commitments.

### **Mobility Economics, Mobile OS Constraints, Geospatial & Payments**

> 1. **Uber Technologies Q2 2026 SEC Earnings Release (Form 8-K, Aug 5, 2026\)**, https\://www\.sec.gov/Archives/edgar/data/1543151/000154315126000027/uberq226earningspressrelea.htm. Primary filing verifying Q2 2026 trips (3,867M), Gross Bookings ($58,022M),MobilityGB($28,988M), Mobility Revenue (\$7,363M \= 25.40%), and GAAP business-model impacts.  
> 2. **Tengilimoglu, O. & Wadud, Z. (2022)** — *"Evaluating the mileage and time efficiency of ridesourcing services: Austin, Texas case,"* *Transportation Letters* 14(5):478–491, https\://doi.org/10.1080/19427867.2021.1892936. Peer-reviewed RideAustin analysis verifying 40–126 empty miles per 100 paid miles and a mean of 10 trips per working day.  
> 3. **Android Foreground Service & Google Play April/August 2026 Policy Docs, Apple CoreLocation / os\_proc\_available\_memory / Jetsam Docs, & dontkillmyapp.com**. Primary mobile OS docs confirming geofencing FGS removal, aggressive Android OEM task killing, and iOS Jetsam / virtual-address-space exhaustion limits.  
> 4. **Open-Source Mobility, Geospatial & Infrastructure Repositories (nammayatri/\*, coopcycle/\*, valkey, h3o, valhalla, osrm-backend, ferrostar, maplibre-native, PMTiles, photon, spruceid/ssi, openmobilityfoundation/MDS, TOMP-API, beckn/protocol-specifications-v2)**. Primary codebases and license texts grounding Section 7.2's reference implementation matrix.  
> 5. **Stripe Authorization Hold Documentation & EU SEPA Instant Payments Regulation / Verification of Payee (Oct 9, 2025\)**, https\://docs.stripe.com/payments/place-a-hold-on-a-payment-method, https\://paymentexpert.com/2026/07/17/sepa-instant-payments-guide-eu-rules/. Verifies Visa CIT (7 d) vs. MIT (4 d 18 h) vs. in-person (2 d) hold windows, Stripe v1 24-hour idempotency key retention, and mandatory Eurozone VoP legal-name/IBAN disclosure.

#### **Works cited**

1\. Dev Pulse 158: Holochain 0.7.2 Brings iOS Fixes, https\://blog.holochain.org/dev-pulse-158-holochain-0-7-2-brings-ios-fixes/ 2\. D.E.L.T.A. Merseyside Limited and another (Respondents) v Uber, https\://supremecourt.uk/cases/press-summary/uksc-2024-0119 3\. 62023CJ0413 \- EN \- EUR-Lex \- European Union, https\://eur-lex.europa.eu/legal-content/EN/TXT/?uri=celex:62023CJ0413 4\. holochain \- crates.io: Rust Package Registry, https\://crates.io/crates/holochain/reverse\_dependencies?page=1 5\. Holochain Upgrade 0.6 → 0.7, https\://developer.holochain.org/resources/upgrade/upgrade-holochain-0.7/ 6\. DHT operations \- Holochain Developer Portal, https\://developer.holochain.org/build/dht-operations/ 7\. EDPS v SRB (Concept of personal data) \- curia \- European Union, https\://curia.europa.eu/jcms/upload/docs/application/pdf/2025-09/cp250107en.pdf 8\. Unique in the Crowd: The privacy bounds of human mobility \- PubMed, https\://pubmed.ncbi.nlm.nih.gov/23524645/ 9\. iPadOS 26.4+ significantly reduced per-app memory limit from 6GB, https\://developer.apple.com/forums/thread/826325 10\. Solana ridesharing app Teleport shuts down, cites lack of market, https\://cointelegraph.com/news/solana-ridesharing-app-teleport-shuts-down 11\. Yazam, Inc. d/b/a Empower v. D.C. Department of For-Hire Vehicles, https\://law.justia.com/cases/district-of-columbia/court-of-appeals/2025/24-aa-0582.html 12\. Coordinator updates: applying an app update to clone cells · Issue, https\://github.com/holochain/holochain/issues/5973 13\. GitHub \- holochain-open-dev/profiles: Profile management zome for, https\://github.com/holochain-open-dev/profiles 14\. holo-web-conductor/HOLOCHAIN\_FOR\_THE\_WEB.md at main, https\://github.com/Holo-Host/holo-web-conductor/blob/main/HOLOCHAIN\_FOR\_THE\_WEB.md 15\. Iroh 1.0: Dial Keys, Not IPs — P2P Hits Stable \| byteiota, https\://byteiota.com/iroh-1-0-peer-to-peer-networking/ 16\. andotherstuff/otherstuff-relay: Redis/OpenSearch relay designed for, https\://github.com/andotherstuff/otherstuff-relay 17\. Faster Scaling Algorithms for Network Problems, https\://epubs.siam.org/doi/10.1137/0218069 18\. Valkey vs Redis in 2026: License, Features and Pricing Compared, https\://encore.dev/articles/valkey-vs-redis 19\. HelloVolla/volla-messages \- GitHub, https\://github.com/HelloVolla/volla-messages 20\. Working With Data \- Holochain Developer Portal, https\://developer.holochain.org/build/working-with-data/ 21\. Don't kill my app\!, https\://dontkillmyapp.com/ 22\. Oneplus \| Don't kill my app\!, https\://dontkillmyapp.com/oneplus 23\. Prevent OS from Terminating App in Background (Android & iOS), https\://www\.osborntech.com/help/prevent-app-killed-in-background.html 24\. Samsung \| Don't kill my app\!, https\://dontkillmyapp.com/samsung 25\. holochain/runtime-tauri: crates, and supporting tools for ... \- GitHub, https\://github.com/holochain/runtime-tauri 26\. Understanding foreground service and full-screen intent requirements, https\://support.google.com/googleplay/android-developer/answer/16965181?hl=en-NG 27\. Google Play's April 2026 Permission Changes \- AppCompliance, https\://appcompliance.io/blog/google-play-april-2026-permission-changes/ 28\. holochain\_chc \- Rust \- Docs.rs, https\://docs.rs/holochain\_chc 29\. SEPA instant payments: a guide to the EU rules \| 2025-2027, https\://paymentexpert.com/2026/07/17/sepa-instant-payments-guide-eu-rules/ 30\. Verification of payee (VOP) for SEPA Payments \- IBAN.com, https\://www\.iban.com/verification-of-payee 31\. Evaluating the mileage and time efficiency of ridesourcing services, https\://eprints.whiterose.ac.uk/id/eprint/171684/14/19427867.2021.pdf 32\. Peer selection should filter out unreachable peers \#4999 \- GitHub, https\://github.com/holochain/holochain/issues/4999 33\. Improve handling of unreachable peers · Issue \#4978 \- GitHub, https\://github.com/holochain/holochain/issues/4978 34\. Calling Zome Functions \- Holochain Developer Portal, https\://developer.holochain.org/build/calling-zome-functions/ 35\. FAQ \- iroh docs, https\://docs.iroh.computer/about/faq 36\. hc\_uniffi\_bindgen \- Rust \- Docs.rs, https\://docs.rs/hc\_uniffi\_bindgen 37\. Namma Yatri Raises Rs 27.25 Crore in Pre-Series A Round, https\://www\.startupresearcher.com/news/namma-yatri-raises-rs-27-25-crore-in-pre-series-a-round 38\. Namma Yatri raises \$2.95M led by Dell family foundation \- Dealroom, https\://dealroom.co/news/176344-namma-yatri-raises-2-95m-led-by-dell-family-foundation/ 39\. Guidelines 02/2025 on processing of personal data through, https\://www\.edpb.europa.eu/system/files/2026-07/edpb\_guidelines\_202502\_blockchain\_v2\_en.pdf 40\. A Cross-Language Benchmark of SD-JWT VC, W3C VCDM, and mdoc, https\://arxiv.org/abs/2611.03493 41\. A Security Analysis of Verifiable Credential Verification Pipelines, https\://arxiv.org/html/2611.04461 42\. Understanding TLA+, PlusCal, TLC, and the World of Formal Methods, https\://gist.github.com/MangaD/a47bce58580fd2d153dcd94839441060 43\. A primer on formal verification and TLA+ \- Jack Vanlightly, https\://jack-vanlightly.com/blog/2023/10/10/a-primer-on-formal-verification-and-tla 44\. Learning from PlusCal \- Learn TLA+, https\://learntla.com/core/tla.html 45\. My experience with using TLA+ in distributed systems class, https\://news.ycombinator.com/item?id=10220264 46\. formal-methods: Verify concurrent and distributed systems with TLA+, https\://skills.rest/skill/formal-methods 47\. Timeout on gossip tasks on android · Issue \#192 · holochain/kitsune2, https\://github.com/holochain/kitsune2/issues/192 48\. \`get\_links\` with \`GetStrategy::Network\` fails with an iroh connect, https\://github.com/holochain/holochain/issues/6012 49\. runtime-tauri/docs/ios-test-build-plan.md at main \- holochain \- GitHub, https\://github.com/holochain/runtime-tauri/blob/main/docs/ios-test-build-plan.md 50\. Product Roadmap \- Holo Hosting, https\://holo.host/product/roadmap/ 51\. Agentic Standards — the scene, mapped \- The AIOS, https\://www\.the-aios.com/standards 52\. RFC 9901 \- Selective Disclosure for JSON Web Tokens, https\://datatracker.ietf.org/doc/rfc9901/ 53\. draft-ietf-oauth-sd-jwt-vc-28 \- SD-JWT-based Verifiable Digital, https\://datatracker.ietf.org/doc/draft-ietf-oauth-sd-jwt-vc/ 54\. Flowsta \- GitHub, https\://github.com/weareflowsta 55\. SD-JWT VC or ISO mdoc: Which Do You Build First?, https\://caixamagica.pt/insights/sd-jwt-vc-vs-iso-mdoc-credential-format/ 56\. HydroniumLabs/h3o: Rust implementation of the H3 ... \- GitHub, https\://github.com/HydroniumLabs/h3o 57\. Keep Background Services Alive on Android (by Brand), https\://help.biolovision.net/Keep\_Background\_Services\_Alive\_on\_Android\_(by\_Brand) 58\. allowsBackgroundLocationUpdat, https\://developer.apple.com/documentation/corelocation/cllocationmanager/allowsbackgroundlocationupdates 59\. What Is Decentralized Identity? DID Explained \| CyberDefenders, https\://cyberdefenders.org/cybersecurity-glossary/decentralized-identity/ 60\. Transposing the Platform Work Directive: Comparative Assessment, https\://ecipe.org/publications/transposing-platform-work-directive/ 61\. pathfinding \- crates.io: Rust Package Registry, https\://crates.io/crates/pathfinding 62\. Countersigning: Reaching Agreement Between Peers, https\://developer.holochain.org/concepts/10\_countersigning/ 63\. GitHub \- WeAreFlowsta/flowsta-private-dna, https\://github.com/WeAreFlowsta/flowsta-private-dna 64\. Connection Migration – quic-go docs, https\://quic-go.net/docs/quic/connection-migration/ 65\. Dev Pulse 157: Holochain 0.7.1 Brings Chain Restore, Direct Signal, https\://blog.holochain.org/dev-pulse-157-holochain-0-7-1-brings-chain-restore-direct-signal-security/ 66\. Mapbox Alternatives: 5 Options Compared \| Stadia Maps, https\://stadiamaps.com/switch-to-stadia/from-mapbox/ 67\. Valhalla Docs, https\://valhalla.github.io/valhalla/ 68\. PMTiles/LICENSE at main \- protomaps \- GitHub, https\://github.com/protomaps/PMTiles/blob/main/LICENSE 69\. maplibre-native/LICENSES.core.md at main \- GitHub, https\://github.com/maplibre/maplibre-native/blob/main/LICENSES.core.md 70\. komoot/photon: an open source geocoder for openstreetmap data, https\://github.com/komoot/photon 71\. osrm-backend/LICENSE.TXT at master \- GitHub, https\://github.com/Project-OSRM/osrm-backend/blob/master/LICENSE.TXT 72\. Google Maps Alternatives: 5 Options Compared \| Stadia Maps, https\://stadiamaps.com/switch-to-stadia/from-google/ 73\. What Is a Navigation SDK? \- Stadia Maps, https\://stadiamaps.com/learn/what-is-a-navigation-sdk/ 74\. B7-25/22-GMP \- Bundeskartellamt, https\://www\.bundeskartellamt.de/SharedDocs/Entscheidung/EN/Entscheidungen/Missbrauchsaufsicht/2025/B7-25-22\_GMP.pdf?\_\_blob=publicationFile\&v=4 75\. GitHub \- stadiamaps/ferrostar: A FOSS navigation SDK built from the, https\://github.com/stadiamaps/ferrostar 76\. Protomaps: the world map in a single file for about 5 dollars a month, https\://antoniocortes.com/en/protomaps-self-hosted-maps/ 77\. ORide: A Privacy-Preserving yet Accountable Ride-Hailing Service, https\://www\.usenix.org/conference/usenixsecurity17/technical-sessions/presentation/pham 78\. kitsune2\_core \- crates.io: Rust Package Registry, https\://crates.io/crates/kitsune2\_core/0.5.0-dev.6 79\. WeAreFlowsta/flowsta-identity-dna \- GitHub, https\://github.com/WeAreFlowsta/flowsta-identity-dna 80\. GitHub \- n0-computer/iroh: IP addresses break, dial keys instead. A, https\://github.com/n0-computer/iroh 81\. Data Standardisation for Shared Mobility, a Study. \- Interreg NWE, https\://vb.nweurope.eu/media/20741/data-standardisation-for-shared-mobility-a-study.pdf 82\. FAQ \- Open Mobility Foundation, https\://www\.openmobilityfoundation.org/faq/ 83\. SpruceID \- GitHub, https\://github.com/spruceid 84\. Beckn Protocol Version 2.0 Specification \- GitHub, https\://github.com/beckn/protocol-specifications-v2 85\. Valkey vs Redis (2026): Licensing, Speed, Modules \| Redisson, https\://redisson.pro/blog/valkey-vs-redis-comparision.html 86\. GitHub rust-2026-template — my Rust starter in 2026, https\://dev.to/d-oit/github-rust-2026-template-my-rust-starter-in-2026-20b5 87\. Cryptographic Autonomy License \- Open Source Initiative, https\://opensource.org/license/CAL-1.0 88\. Links — Boris Mann's Homepage, https\://bmannconsulting.com/links/ 89\. Valkey vs Redis: Licence, Versions and Compatibility \- OSSeva, https\://www\.osseva.io/blog/valkey-vs-redis 90\. Stripe AI Phone Payments: Idempotency, Webhooks \- Evalgent, https\://www\.evalgent.com/blog/stripe-ai-phone-payments 91\. Dev Pulse 156: Holochain 0.7.0, Faster, Simpler, Apple-scented, https\://blog.holochain.org/dev-pulse-156-holochain-0-7-0-faster-simpler-apple-scented/ 92\. The Source Chain: A Personal Data Journal, https\://developer.holochain.org/concepts/3\_source\_chain/ 93\. hc\_uniffi \- Rust \- Docs.rs, https\://docs.rs/hc\_uniffi 94\. create\_cap\_grant in hdk::capability \- Rust \- Docs.rs, https\://docs.rs/hdk/latest/hdk/capability/fn.create\_cap\_grant.html 95\. \[BUG\] \`check\_p2p\_overrides\_conflicting\` doesn't account for, https\://github.com/holochain/holochain/issues/5960 96\. holochain/kitsune2: p2p / dht communication framework \- GitHub, https\://github.com/holochain/kitsune2 97\. GitHub \- holochain/android-service-runtime: Android app for, https\://github.com/holochain/android-service-runtime 98\. GitHub \- ValiChord/ValiChord: Distributed integrity infrastructure for, https\://github.com/ValiChord/ValiChord 99\. RFC 9000 \- QUIC: A UDP-Based Multiplexed and Secure Transport, https\://datatracker.ietf.org/doc/html/rfc9000 100\. IrohLib \- Swift Package Index, https\://swiftpackageindex.com/n0-computer/iroh-ffi 101\. GitHub \- loro-dev/loro: Make your JSON data collaborative and, https\://github.com/loro-dev/loro 102\. TLA+ for System Design: A CTO/L7 Engineer's Guide \- wal.sh, https\://wal.sh/research/tla-plus-system-design/ 103\. EDPB Adopts Final Guidelines on Blockchain and Personal Data, https\://www\.twobirds.com/en/insights/2026/netherlands/edpb-adopts-final-guidelines-on-blockchain-and-personal-data-a-practical-guide-for-organisations 104\. Data Integrity BBS Cryptosuites v1.0 publication history \- W3C, https\://www\.w3.org/standards/history/vc-di-bbs/ 105\. EU Platform Work Directive: transposition tracker \- Teamed.Global, https\://www\.teamed.global/eu-platform-work/transposition-tracker 106\. California Public Utilities Code § 5433 (2025) \- Justia Law, https\://law.justia.com/codes/california/code-puc/division-2/chapter-8/article-7/section-5433/ 107\. Foreground service types \| Background work \- Android Developers, https\://developer.android.com/develop/background-work/services/fgs/service-types 108\. os\_proc\_available\_memory \| Apple Developer Documentation, https\://developer.apple.com/documentation/os/os\_proc\_available\_memory 109\. TOMP-API-7-TECH.yaml \- GitHub, https\://github.com/TOMP-WG/TOMP-API/blob/master/TOMP-API-7-TECH.yaml 110\. nammayatri repositories \- GitHub, https\://github.com/orgs/nammayatri/repositories 111\. The Coopyleft license, https\://www\.coopyleft.org/en/license 112\. GitHub \- openmobilityfoundation/mobility-data-specification: A data, https\://github.com/openmobilityfoundation/mobility-data-specification 113\. Place a hold on a payment method \- Stripe Documentation, https\://docs.stripe.com/payments/place-a-hold-on-a-payment-method?locale=en-GB 114\. Paper Review: Unique in the crowd \| by Lydia F de la Torre \- Medium, https\://medium.com/golden-data/paper-unique-in-the-crowd-cfc3be048a7b 115\. Uber Announces Results for Second Quarter 2026 \- SEC.gov, https\://www\.sec.gov/Archives/edgar/data/1543151/000154315126000027/uberq226earningspressrelea.htm
