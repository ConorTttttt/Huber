# GEO-02 WP4b package A: experiment results

2026-12-31. Balanced routes, kerbside points, landmark names and travel-time matrices, on real Valencia map data. **The fare policy is still open.** No application code changed.

**Result.** The balanced rule works with two Valhalla requests per quote and stays under 200 ms here. It lowers the total fare by 4.2% against the fastest route. A cap at the fastest route's fare matters on 17 of 272 trips and changes the total by 0.04%.

[Run](https://github.com/ConorTttttt/Huber/actions/runs/53021817203) at commit `6b355f4`, Valhalla 3.9.3, 4-CPU GitHub runner · [Summary](evidence/geo02-package-a-2026-12-31/summary.json) · [All 272 trips](evidence/geo02-package-a-2026-12-31/trips.csv)

## Balanced routes

Rule: of the routes offered, take the shortest whose estimated time is within 15% of the fastest. 272 trips between 17 draft kerbside points, three times each. Repeats gave the same answers.

| Requests for each quote | Shorter route than the fastest | Finds the best route known | p95, one client |
|---|---|---|---|
| Valhalla's first choice only | 0 | 68 | 23 ms |
| Valhalla with 2 alternatives | 70 | 97 | 29 ms |
| First choice, and the `shortest` option | 108 | 231 | 46 ms |
| **2 alternatives, and the `shortest` option** | **149** | **248** | **53 ms** |
| All seven tested | 168 | 272 | 173 ms |

"Best route known" means the shortest acceptable route that any of the seven requests found, within 0.5%. A better one may exist.

- **Recommended request:** two alternatives plus `shortest`. With four clients p95 was **131 ms**, one request after the other.
- **Rules:** no route from any request broke a checked road rule. No chosen route used more than 100 m of private or service road in the middle of a trip.
- **Valhalla's first choice is often not its fastest.** Asking for more routes finds quicker ones too.

### Fares, with and without the cap

Synthetic price sheet, 272 trips, recommended request.

| Charge | Total | Average | Trips dearer than the fastest route |
|---|---|---|---|
| Valhalla's first choice | 4,549.98 | 16.73 | |
| Fastest route offered | 4,366.94 | 16.05 | |
| **Balanced, no cap** | **4,181.73** | **15.37** | **17, by at most 0.29** |
| **Balanced, capped at the fastest route's fare** | **4,180.20** | **15.37** | **0** |
| Cheapest route within 15% | 4,180.08 | 15.37 | 0 |

130 trips became cheaper, by up to 9.66. Drivers receive correspondingly less for them.

**A third choice.** Picking the *cheapest* route within 15%, not the shortest, never costs more than the fastest. It needs no cap, and the price always matches the route shown. With a cap, a few passengers would be charged for a route other than the one shown.

## Kerbside points

[17 draft points for 15 landmarks](../../fixtures/geo-02/valencia/pickup-points.json). All are within 27 m of a road Valhalla can use, so every trip between them passes the 50 m limit. With landmark centres, 110 of 240 did.

**These are map checks only.** Nobody has checked that stopping is legal, safe or possible.

- **The old town is restricted.** The city describes a residents-only area with camera control in [Ciutat Vella](https://www.valencia.es/es/-/zona-bajas-emisiones_apr-ciutat-vella) (page dated December 2023). The cathedral and Serranos points are in or near it. I found no rule there for taxis or hired cars. The routers do not know about it, so **"no rule broken" does not cover it**.
- **Airport and port:** the points come from a bus stop and a ferry terminal. No taxi rank was found near them in the map.

## Landmark names

49 names in English, Spanish and Valencian, searched on the real Photon index.

| | Photon alone finds the right place first |
|---|---|
| English | 13 of 16 |
| Spanish | 17 of 17 |
| Valencian | 16 of 16 |

- **Missed:** "City of Arts and Sciences", "Mestalla Stadium" and "Polytechnic University of Valencia".
- **With the name list checked first,** all 49 are found. That is by design, not evidence of quality.
- **Partly typed names:** Photon finds 32 of 49 from the first 60% of the letters.
- **Streets are not hijacked:** the list answered none of the existing street, address or no-match searches.

A local speaker should review the names.

## Travel-time matrix

170 rankings for each fleet size, with random synthetic drivers on real streets.

| Drivers | Matrix p50 / p95 | Straight line picks a slower driver | Best driver is among the nearest 5 | Time lost, worst case |
|---|---|---|---|---|
| 5 | 33 / 43 ms | 28 of 170 | | 284 s |
| 10 | 63 / 83 ms | 46 of 170 | 170 of 170 | 271 s |
| 25 | 136 / 199 ms | 52 of 170 | 169 of 170 | 535 s |
| 50 | 333 / 507 ms | 59 of 170 | 167 of 170 | 324 s |

- **Recommendation for MATCH-01:** take the nearest 10 by straight line, then rank those with one matrix request. With 25 and 50 drivers, the best driver was in that group in 339 of 340 rankings.
- **Agreement:** 340 pairs matched separate route requests within 1 second at p95. One pair differed by more than 30 seconds.
- **Not every driver can be reached.** One random driver had no route to any pickup. That must count as unavailable, never as zero.

Times are Valhalla's estimates without traffic. They show how rankings differ, not which driver would really arrive first.

## What this does not show

- That any distance or arrival time is right on the road. Both are still unmeasured.
- Results for all addresses. These are 17 chosen points.
- Behaviour under load beyond four clients.

No trip position was found in Valhalla's log.

## Run it again

`.github/workflows/geo-experiments.yml` has the exact commands. It runs when the experiment tools or the points change. For names, start Photon and run `python3 tools/geo-benchmark/landmark-names.py`.
