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

**The latency rows cover 210 trips, not 241.** That is 630 timed requests for each router and load: 210 trips, three times each. The harness fails any trip with a pin over 250 m from a road, and leaves its time out. That is the 30 trips to or from the airport's published position, for all three routers. The summary shows them as 90 failures in 723 requests. The sea trip is the other one left out.

**Runs before 2027-01-01 could pass with a broken rule.** They reported broken rules without failing, so this page relied on reading their audit output. The workflow now [fails if Valhalla breaks an audited rule](../../tools/geo-benchmark/README.md#road-rule-gate), or if a trip coordinate is in an engine's log.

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
- WP4a, the [adapters](GEO02_WP04A_ADAPTERS.md), is not connected to the application. WP4b has a [plan](GEO02_WP04B_PLAN.md). WP5 needs separate approval.
