# Generated tables

Written by `analyse.py`. Do not edit. [RESULTS.md](../RESULTS.md) explains them.

## Evidence used

| Item | Count |
|---|---|
| Candidate routes in the file, all seven requests | 2391 |
| Routes dropped by a check | 0 |
| Directed trips | 272 |
| Unordered pairs of points | 136 |
| Points | 17 |
| Routes from the studied request (2 alternatives + shortest) | 1031 |
| of which repeat another route's metres and seconds | 28 |
| Trips with 1 different route | 7 |
| Trips with 2 different routes | 16 |
| Trips with 3 different routes | 32 |
| Trips with 4 different routes | 217 |
| Trips with 1 route on the time and distance frontier | 69 |
| Trips with 2 routes on the time and distance frontier | 153 |
| Trips with 3 routes on the time and distance frontier | 46 |
| Trips with 4 routes on the time and distance frontier | 4 |
| Fastest average speed of any route, km/h | 81 |

## Valencia: fares against the fastest route offered

272 trips.

|  | Policy | Mean fare | Mean change | Median change | Cheaper | Dearer | Largest increase | Route differs from A | Route differs from D |
|---|---|---|---|---|---|---|---|---|---|
| A | Fastest | 16.05 | 0.00 | 0.00 | 0.0% | 0.0% | 0.00 | 0 | 130 |
| B | Shortest, no time limit | 15.23 | -0.82 | -0.07 | 56.6% | 17.6% | 1.56 | 203 | 95 |
| C | Shortest within 15% | 15.37 | -0.68 | 0.00 | 47.8% | 6.2% | 0.29 | 149 | 20 |
| D | Cheapest within 15% | 15.37 | -0.69 | 0.00 | 47.8% | 0.0% | 0.00 | 130 | 0 |
| E | Cheapest within 10% | 15.51 | -0.55 | 0.00 | 37.1% | 0.0% | 0.00 | 101 | 36 |
| F | Fare plus 0.15 a minute, no time limit | 15.17 | -0.88 | -0.06 | 53.3% | 0.0% | 0.00 | 145 | 38 |
| G | Pareto frontier, knee point | 15.23 | -0.82 | -0.07 | 56.6% | 0.4% | 0.05 | 156 | 41 |
| H | C, charged at most the fastest route's fare | 15.37 | -0.69 | 0.00 | 47.8% | 0.0% | 0.00 | 149 | 20 |
| D+ | Cheapest within 15%, if it saves 0.15 a minute | 15.37 | -0.69 | 0.00 | 45.6% | 0.0% | 0.00 | 124 | 8 |

## Valencia: distance, time and tails

|  | Mean m | Most m added | Mean s added | p95 s | Most s | p95 detour in time | Worst detour | Trips over 15% | p95 saving | Largest saving |
|---|---|---|---|---|---|---|---|---|---|---|
| A | 0 | 0 | 0 | 0 | 0 | 0.0% | 0.0% | 0 | 0.00 | 0.00 |
| B | -812 | 0 | 79 | 328 | 630 | 46.7% | 78.1% | 80 | 4.67 | 9.66 |
| C | -556 | 0 | 23 | 93 | 140 | 13.0% | 15.0% | 0 | 3.82 | 9.66 |
| D | -553 | 0 | 20 | 93 | 140 | 12.5% | 15.0% | 0 | 3.82 | 9.66 |
| E | -426 | 0 | 11 | 55 | 92 | 7.8% | 9.7% | 0 | 3.72 | 9.66 |
| F | -744 | 0 | 38 | 190 | 413 | 24.8% | 50.8% | 31 | 4.59 | 9.66 |
| G | -690 | 0 | 34 | 157 | 285 | 20.9% | 48.5% | 30 | 4.24 | 9.66 |
| H | -556 | 0 | 23 | 93 | 140 | 13.0% | 15.0% | 0 | 3.82 | 9.66 |
| D+ | -548 | 0 | 19 | 89 | 140 | 12.1% | 15.0% | 0 | 3.82 | 9.66 |

## Valencia: only the trips whose route changes

|  | Trips | Mean saving | Median saving | Mean s added | Median saving per extra minute | Saving under 0.10 | Saving under 0.15 a minute |
|---|---|---|---|---|---|---|---|
| B | 203 | 1.10 | 0.57 | 106 | 0.49 | 68 | 61 |
| C | 149 | 1.24 | 0.67 | 42 | 0.97 | 35 | 25 |
| D | 130 | 1.44 | 0.79 | 42 | 1.43 | 16 | 6 |
| E | 101 | 1.47 | 0.81 | 29 | 1.92 | 14 | 3 |
| F | 145 | 1.65 | 0.86 | 72 | 1.20 | 11 | 0 |
| G | 156 | 1.43 | 0.80 | 60 | 1.01 | 21 | 11 |

## Valencia: policy D by length of the fastest route

| Length | Trips | Fastest fare | Mean change | Share | Mean s added | Dearer under C |
|---|---|---|---|---|---|---|
| 0 to 3 km | 25 | 6.34 | -0.02 | -0.3% | 4 | 0 |
| 3 to 6 km | 87 | 10.17 | -0.20 | -1.9% | 10 | 8 |
| 6 to 12 km | 98 | 16.95 | -0.42 | -2.5% | 19 | 9 |
| over 12 km | 62 | 26.82 | -2.06 | -7.7% | 42 | 0 |

## Valencia: the time limit

| Limit | D: mean change | D: trips cheaper | D: mean s added | D: most s added | C: trips dearer | C: largest increase |
|---|---|---|---|---|---|---|
| 0% | 0.00 | 0 | 0 | 0 | 0 | 0.00 |
| 5% | -0.37 | 63 | 4 | 49 | 4 | 0.04 |
| 8% | -0.52 | 92 | 9 | 75 | 9 | 0.14 |
| 10% | -0.55 | 101 | 11 | 92 | 11 | 0.14 |
| 12% | -0.61 | 114 | 14 | 137 | 15 | 0.20 |
| 15% | -0.69 | 130 | 20 | 140 | 17 | 0.29 |
| 18% | -0.74 | 141 | 26 | 161 | 20 | 0.29 |
| 20% | -0.74 | 143 | 27 | 161 | 22 | 0.29 |
| 25% | -0.80 | 149 | 32 | 262 | 28 | 0.31 |
| 30% | -0.84 | 151 | 36 | 262 | 32 | 0.52 |
| 50% | -0.89 | 154 | 44 | 376 | 42 | 1.22 |
| none | -0.89 | 154 | 46 | 413 | 48 | 1.56 |

## Valencia: what each step of the limit buys under D

| Limit raised from | Trips that change | Mean further saving | Mean further seconds | Saving per further minute |
|---|---|---|---|---|
| 0% to 5% | 63 | 1.59 | 18 | 5.35 |
| 5% to 10% | 44 | 1.11 | 41 | 1.61 |
| 10% to 15% | 36 | 1.06 | 70 | 0.91 |
| 15% to 20% | 16 | 0.89 | 111 | 0.48 |
| 20% to 30% | 19 | 1.40 | 140 | 0.60 |
| 30% to none | 12 | 1.27 | 226 | 0.34 |

## Valencia: trips where a small time change flips the limit

| Chosen by D between 13% and 15% | Mean fare jump if lost | Largest |
|---|---|---|
| 10 | 0.67 | 2.69 |

## Valencia: policy D depends on which routes are requested

Routes count as different when metres or seconds differ. Cheaper than all seven happens when more requests find a faster route, which tightens the time limit.

| Request | Provider calls | Mean different routes | Trips with one route | Mean fastest fare | Mean D fare | Mean minutes | Dearer than all seven | By at most | Cheaper than all seven |
|---|---|---|---|---|---|---|---|---|---|
| First choice only | 1 | 1.00 | 272 | 16.73 | 16.73 | 9.91 | 200 | 11.73 | 0 |
| 2 alternatives | 1 | 2.79 | 16 | 16.31 | 15.89 | 9.91 | 172 | 4.66 | 0 |
| First choice + shortest | 2 | 1.92 | 21 | 16.11 | 15.52 | 9.99 | 58 | 11.31 | 4 |
| 2 alternatives + shortest | 2 | 3.69 | 7 | 16.05 | 15.37 | 10.01 | 39 | 4.66 | 2 |
| 2 alternatives + half distance | 2 | 2.94 | 15 | 16.20 | 15.80 | 9.88 | 158 | 4.66 | 0 |
| 2 alternatives + shortest + half distance | 3 | 3.83 | 7 | 16.05 | 15.35 | 9.99 | 30 | 4.66 | 1 |
| Shortest + 0.75 distance | 2 | 1.86 | 39 | 15.42 | 15.24 | 9.99 | 12 | 0.87 | 6 |
| 2 alternatives + shortest + 0.75 distance | 3 | 4.03 | 7 | 15.91 | 15.28 | 9.96 | 7 | 0.25 | 0 |
| All seven | 7 | 4.44 | 7 | 15.90 | 15.28 | 9.95 | 0 | 0.00 | 0 |

## Valencia: if the `shortest` request fails and only the alternatives are used

| Trips with another fare | Dearer | Mean change | Largest |
|---|---|---|---|
| 149 | 149 | 0.53 | 4.48 |

## Valencia: policy D judged against the fastest route any request found

272 trips. Faster routes than these may exist.

| Request | Provider calls | Mean D fare | Mean change | Trips where the fastest known is offered | Over 15% slower | Worst | Dearer | Largest increase |
|---|---|---|---|---|---|---|---|---|
| First choice only | 1 | 16.73 | 0.82 | 165 | 16 | 35.0% | 105 | 11.42 |
| 2 alternatives | 1 | 15.89 | -0.01 | 200 | 4 | 21.8% | 72 | 4.42 |
| First choice + shortest | 2 | 15.52 | -0.38 | 200 | 7 | 23.2% | 24 | 6.65 |
| 2 alternatives + shortest | 2 | 15.37 | -0.54 | 231 | 3 | 18.0% | 17 | 1.08 |
| 2 alternatives + half distance | 2 | 15.80 | -0.11 | 212 | 3 | 21.8% | 61 | 2.95 |
| 2 alternatives + shortest + half distance | 3 | 15.35 | -0.56 | 242 | 2 | 16.3% | 12 | 1.08 |
| Shortest + 0.75 distance | 2 | 15.24 | -0.66 | 198 | 6 | 26.4% | 5 | 0.25 |
| 2 alternatives + shortest + 0.75 distance | 3 | 15.28 | -0.62 | 268 | 0 | 15.0% | 3 | 0.25 |
| All seven | 7 | 15.28 | -0.62 | 272 | 0 | 15.0% | 0 | 0.00 |

## Valencia: taking one weighted route straight from Valhalla

`distance_N` is Valhalla's `use_distance` option at N/100. One call, no choice by Huber. A is the fastest of the studied request.

| Request | Mean change against A | Cheaper | Dearer | Largest increase | Worst detour | Trips over 15% |
|---|---|---|---|---|---|---|
| default | 0.67 | 6 | 83 | 11.73 | 35.0% | 13 |
| distance_25 | 0.43 | 11 | 75 | 11.73 | 35.0% | 9 |
| distance_50 | 0.15 | 34 | 68 | 5.15 | 19.5% | 5 |
| distance_75 | -0.57 | 92 | 43 | 2.09 | 25.0% | 4 |
| distance_100 | -0.80 | 152 | 53 | 1.03 | 66.7% | 82 |
| shortest | -0.82 | 154 | 48 | 1.56 | 78.1% | 80 |

## Valencia: there and back

The fare from X to Y against Y to X. One-way streets make real differences, so zero is not the target.

|  | Pairs | Median gap | p95 | Largest |
|---|---|---|---|---|
| A | 136 | 0.95 | 3.17 | 7.91 |
| C | 136 | 0.78 | 3.35 | 6.13 |
| D | 136 | 0.76 | 3.35 | 6.13 |
| E | 136 | 0.90 | 3.56 | 6.13 |
| F | 136 | 0.70 | 2.72 | 4.78 |
| G | 136 | 0.78 | 3.17 | 6.13 |

## Valencia: what A charges over the cheapest route offered

| Trips | Mean | p95 | Largest |
|---|---|---|---|
| 154 | 0.89 | 4.67 | 9.66 |

## Valencia: how far the mean change could move with other points

Resamples the 17 points, not the 272 trips, because trips that share a point are related.

|  | Mean change | 95% interval | Leaving out one point |
|---|---|---|---|
| C | -0.68 | -1.24 to -0.28 | -0.75 to -0.56 |
| D | -0.69 | -1.25 to -0.29 | -0.75 to -0.57 |
| E | -0.55 | -0.98 to -0.22 | -0.61 to -0.44 |
| F | -0.88 | -1.57 to -0.35 | -0.97 to -0.73 |
| G | -0.82 | -1.42 to -0.34 | -0.90 to -0.68 |

## SIMULATION: random changes to every route's time

20 draws for each trip. Distance changes by up to a fifth as much. The noise is invented.

| Time change up to | Policy | Another route chosen | Mean fare move | p95 | Largest |
|---|---|---|---|---|---|
| 1% | A | 3.4% | 0.06 | 0.05 | 6.87 |
| 1% | C | 3.5% | 0.03 | 0.05 | 3.50 |
| 1% | D | 2.8% | 0.03 | 0.05 | 3.50 |
| 1% | E | 2.4% | 0.03 | 0.05 | 4.11 |
| 1% | F | 1.9% | 0.02 | 0.04 | 0.71 |
| 1% | G | 3.1% | 0.04 | 0.05 | 6.51 |
| 3% | A | 10.4% | 0.18 | 0.72 | 9.83 |
| 3% | C | 7.8% | 0.09 | 0.18 | 3.61 |
| 3% | D | 8.1% | 0.09 | 0.17 | 3.61 |
| 3% | E | 8.8% | 0.10 | 0.19 | 4.36 |
| 3% | F | 5.4% | 0.05 | 0.14 | 0.80 |
| 3% | G | 8.1% | 0.09 | 0.16 | 6.46 |
| 5% | A | 16.1% | 0.29 | 1.35 | 9.93 |
| 5% | C | 12.4% | 0.15 | 0.55 | 4.27 |
| 5% | D | 12.7% | 0.14 | 0.54 | 4.27 |
| 5% | E | 14.1% | 0.17 | 0.71 | 6.29 |
| 5% | F | 8.6% | 0.08 | 0.23 | 1.05 |
| 5% | G | 11.2% | 0.13 | 0.29 | 6.41 |

## Price sheets: C can cost more, D cannot

Only the first sheet is Huber's, and it is synthetic. The others are invented to test the rules.

| Sheet | Metres worth one minute | Mean fastest fare | C: mean change | C: trips dearer | C: largest increase | D: mean change | D: trips dearer | D: routes changed | C and D differ |
|---|---|---|---|---|---|---|---|---|---|
| Synthetic sheet: 1.35/km, 0.22/min | 163 m | 16.05 | -0.68 | 17 | 0.29 | -0.69 | 0 | 130 | 20 |
| 1.35/km, no time charge | 0 m | 13.89 | -0.77 | 0 | 0.00 | -0.77 | 0 | 146 | 3 |
| 1.35/km, 0.35/min | 259 m | 17.34 | -0.63 | 25 | 0.51 | -0.64 | 0 | 124 | 28 |
| 0.85/km, 0.35/min | 412 m | 12.96 | -0.36 | 37 | 0.55 | -0.38 | 0 | 105 | 47 |
| 0.85/km, 0.70/min | 824 m | 16.63 | -0.21 | 72 | 1.09 | -0.28 | 0 | 77 | 75 |
| 0.40/km, 0.70/min | 1750 m | 12.89 | 0.04 | 103 | 1.30 | -0.09 | 0 | 47 | 108 |
| No distance charge, 0.70/min | none | 9.57 | 0.27 | 149 | 1.66 | 0.00 | 0 | 0 | 149 |

## Weighted objective: how much a passenger's minute is worth

F has no time limit, D+ has 15%. At 0.00 they become "cheapest" without a limit, and D.

| Value of a minute | Same, per hour | Time limit | Trips cheaper | Mean change | Mean s added | Worst detour |
|---|---|---|---|---|---|---|
| 0.00 | 0 | 15% | 130 | -0.69 | 20 | 15.0% |
| 0.00 | 0 | none | 154 | -0.89 | 46 | 64.0% |
| 0.05 | 3 | 15% | 128 | -0.69 | 20 | 15.0% |
| 0.05 | 3 | none | 149 | -0.89 | 45 | 64.0% |
| 0.10 | 6 | 15% | 124 | -0.69 | 19 | 15.0% |
| 0.10 | 6 | none | 146 | -0.89 | 42 | 64.0% |
| 0.15 | 9 | 15% | 124 | -0.69 | 19 | 15.0% |
| 0.15 | 9 | none | 145 | -0.88 | 38 | 50.8% |
| 0.25 | 15 | 15% | 118 | -0.68 | 18 | 15.0% |
| 0.25 | 15 | none | 136 | -0.87 | 35 | 50.8% |
| 0.50 | 30 | 15% | 98 | -0.66 | 14 | 14.9% |
| 0.50 | 30 | none | 108 | -0.80 | 23 | 34.3% |
| 1.00 | 60 | 15% | 74 | -0.59 | 9 | 14.9% |
| 1.00 | 60 | none | 79 | -0.69 | 14 | 34.3% |

## Driver: pay under the current price sheet

Driving hour means estimated time with the passenger. Running costs and idle time are assumptions.

|  | Driver share | Cooperative | km | Minutes | Per driving hour | Less 0.15/km | Less 0.30/km | Less 0.45/km | Less 0.30/km, 5 idle min a trip | Less 0.30/km, 10 idle min a trip |
|---|---|---|---|---|---|---|---|---|---|---|
| A | 15.74 | 0.32 | 8.16 | 9.67 | 97.63 | 90.04 | 82.45 | 74.87 | 54.36 | 40.54 |
| B | 14.93 | 0.30 | 7.34 | 10.99 | 81.56 | 75.54 | 69.52 | 63.51 | 47.78 | 36.39 |
| C | 15.07 | 0.30 | 7.60 | 10.05 | 89.95 | 83.15 | 76.35 | 69.54 | 50.99 | 38.28 |
| D | 15.07 | 0.30 | 7.60 | 10.01 | 90.34 | 83.50 | 76.66 | 69.82 | 51.12 | 38.34 |
| E | 15.20 | 0.30 | 7.73 | 9.85 | 92.58 | 85.52 | 78.46 | 71.40 | 52.05 | 38.94 |
| F | 14.88 | 0.30 | 7.41 | 10.31 | 86.57 | 80.10 | 73.63 | 67.16 | 49.58 | 37.38 |
| G | 14.94 | 0.30 | 7.47 | 10.25 | 87.45 | 80.89 | 74.34 | 67.78 | 49.96 | 37.62 |

## Driver: change in pay per trip after running costs, against A

|  | 0.00/km | 0.15/km | 0.30/km | 0.45/km | 0.60/km |
|---|---|---|---|---|---|
| C | -0.67 | -0.58 | -0.50 | -0.42 | -0.33 |
| D | -0.67 | -0.59 | -0.51 | -0.42 | -0.34 |
| E | -0.54 | -0.47 | -0.41 | -0.34 | -0.28 |
| F | -0.86 | -0.75 | -0.64 | -0.53 | -0.42 |
| G | -0.80 | -0.70 | -0.60 | -0.49 | -0.39 |

## Driver: other ways to share the same policy D fare

Averages for each trip. None of these is implemented except the first.

| Assumption | Driver | Passenger | Cooperative keeps |
|---|---|---|---|
| Driver gets the full share of the shown route (today's sheet) | 15.07 | 15.37 | 0.30 |
| Driver is paid as if on the fastest route, cooperative funds it | 15.74 | 15.37 | -0.37 |
| Saving split evenly with the driver, cooperative funds it | 15.40 | 15.37 | -0.04 |
| Same passenger price, 10% commission instead of 2% on top | 13.83 | 15.37 | 1.54 |
| Same passenger price, 20% commission instead of 2% on top | 12.29 | 15.37 | 3.07 |
| Same passenger price, 25% commission instead of 2% on top | 11.53 | 15.37 | 3.84 |

## Fixed fare or meter when the trip is slower than estimated, policy D

Less 0.30/km. The slowdowns are assumptions. No drive has been timed.

| Actual time | Fixed fare | Metered fare | Carried by the driver if fixed | Driver per hour, fixed | Driver per hour, metered |
|---|---|---|---|---|---|
| 1.00 times the estimate | 15.37 | 15.37 | 0.00 | 76.66 | 76.66 |
| 1.25 times the estimate | 15.37 | 15.93 | 0.56 | 61.33 | 63.97 |
| 1.50 times the estimate | 15.37 | 16.49 | 1.12 | 51.11 | 55.51 |
| 2.00 times the estimate | 15.37 | 17.61 | 2.24 | 38.33 | 44.93 |

## Valencia: the same trip priced from another router's first route

From the older evidence of 2026-12-31, whose trip ends are landmark centres. A fare depends on the provider.

| Routers | Trips | Median fare gap | p95 | Largest | Mean difference |
|---|---|---|---|---|---|
| valhalla and osrm | 240 | 3.9% | 30.1% | 86.8% | 1.00 |
| valhalla and graphhopper | 240 | 7.6% | 37.1% | 99.4% | 2.10 |
| osrm and graphhopper | 240 | 4.3% | 16.9% | 27.6% | 1.10 |

## Utrecht: policy D judged against the fastest route any request found

281 trips. Faster routes than these may exist.

| Request | Provider calls | Mean D fare | Mean change | Trips where the fastest known is offered | Over 15% slower | Worst | Dearer | Largest increase |
|---|---|---|---|---|---|---|---|---|
| First choice only | 1 | 16.35 | 1.34 | 161 | 12 | 55.2% | 120 | 11.70 |
| 2 alternatives | 1 | 15.01 | -0.00 | 203 | 6 | 25.7% | 73 | 7.46 |
| First choice + shortest | 2 | 14.48 | -0.53 | 191 | 6 | 21.3% | 30 | 5.33 |
| 2 alternatives + shortest | 2 | 14.31 | -0.70 | 228 | 5 | 21.4% | 21 | 1.79 |
| 2 alternatives + half distance | 2 | 14.80 | -0.21 | 241 | 3 | 25.7% | 42 | 6.14 |
| 2 alternatives + shortest + half distance | 3 | 14.29 | -0.73 | 261 | 1 | 15.5% | 7 | 0.23 |
| Shortest + 0.75 distance | 2 | 14.19 | -0.82 | 200 | 10 | 29.9% | 4 | 2.56 |
| 2 alternatives + shortest + 0.75 distance | 3 | 14.23 | -0.78 | 269 | 2 | 21.4% | 3 | 1.79 |
| All seven | 7 | 14.23 | -0.79 | 281 | 0 | 14.9% | 0 | 0.00 |

## Utrecht: fares against the fastest route offered

281 trips.

|  | Policy | Mean fare | Mean change | Median change | Cheaper | Dearer | Largest increase | Route differs from A | Route differs from D |
|---|---|---|---|---|---|---|---|---|---|
| A | Fastest | 15.15 | 0.00 | 0.00 | 0.0% | 0.0% | 0.00 | 0 | 132 |
| B | Shortest, no time limit | 14.10 | -1.05 | -0.19 | 59.1% | 9.6% | 3.13 | 199 | 89 |
| C | Shortest within 15% | 14.31 | -0.83 | 0.00 | 47.0% | 3.2% | 0.12 | 145 | 15 |
| D | Cheapest within 15% | 14.31 | -0.83 | 0.00 | 47.0% | 0.0% | 0.00 | 132 | 0 |
| E | Cheapest within 10% | 14.48 | -0.66 | 0.00 | 38.4% | 0.0% | 0.00 | 108 | 31 |
| F | Fare plus 0.15 a minute, no time limit | 14.05 | -1.09 | -0.13 | 54.1% | 0.0% | 0.00 | 152 | 49 |
| G | Pareto frontier, knee point | 14.13 | -1.02 | -0.16 | 59.8% | 0.0% | 0.00 | 168 | 49 |
| H | C, charged at most the fastest route's fare | 14.31 | -0.83 | 0.00 | 47.0% | 0.0% | 0.00 | 145 | 15 |
| D+ | Cheapest within 15%, if it saves 0.15 a minute | 14.31 | -0.83 | 0.00 | 44.5% | 0.0% | 0.00 | 125 | 9 |

## Utrecht: distance, time and tails

|  | Mean m | Most m added | Mean s added | p95 s | Most s | p95 detour in time | Worst detour | Trips over 15% | p95 saving | Largest saving |
|---|---|---|---|---|---|---|---|---|---|---|
| A | 0 | 0 | 0 | 0 | 0 | 0.0% | 0.0% | 0 | 0.00 | 0.00 |
| B | -944 | 0 | 68 | 268 | 1120 | 39.4% | 287.5% | 74 | 5.33 | 9.45 |
| C | -658 | 0 | 20 | 79 | 136 | 13.2% | 14.9% | 0 | 4.60 | 9.45 |
| D | -656 | 0 | 19 | 79 | 136 | 13.1% | 14.9% | 0 | 4.60 | 9.45 |
| E | -512 | 0 | 11 | 49 | 83 | 8.4% | 9.9% | 0 | 4.12 | 9.45 |
| F | -895 | 0 | 38 | 182 | 349 | 28.2% | 53.4% | 40 | 5.33 | 9.45 |
| G | -844 | 0 | 39 | 193 | 349 | 28.2% | 74.7% | 39 | 4.60 | 9.45 |
| H | -658 | 0 | 20 | 79 | 136 | 13.2% | 14.9% | 0 | 4.60 | 9.45 |
| D+ | -651 | 0 | 17 | 79 | 136 | 12.7% | 14.9% | 0 | 4.60 | 9.45 |
