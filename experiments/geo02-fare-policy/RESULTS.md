# Results

2027-01-01. [Method and data](README.md) · [All tables](results/tables.md) · [Definitions](ALGORITHMS.md)

**Cheapest within 15% (D) holds up.** It lowers the average Valencia fare by 4.3%, from 16.05 to 15.37, and never costs more than the fastest route offered. Two things matter more than the choice between similar rules: **which routes Huber asks for, and refusing a quote when a request fails.** Drivers earn less under every rule that lowers fares.

| Label | Meaning |
|---|---|
| **Measured** | Real Valhalla answers on a real map. Times are estimates without traffic, not arrival times |
| **Simulated** | Invented changes to measured routes |
| **Assumed** | Invented economics |

All prices use the synthetic sheet, which was written for the Lancaster demo.

## Valencia, 272 trips (measured)

Two requests per trip: two alternatives, and `shortest`. Compared with A, the fastest route offered.

| Policy | Mean fare | Change | Cheaper | Dearer | Most dearer | Mean / worst extra time | Worst detour | Route differs from A / D |
|---|---|---|---|---|---|---|---|---|
| A. Fastest | 16.05 | | | | | | | 0 / 130 |
| B. Shortest | 15.23 | −0.82 | 56.6% | 17.6% | 1.56 | 79 / 630 s | 78% | 203 / 95 |
| C. Shortest within 15% | 15.37 | −0.68 | 47.8% | 6.2% | 0.29 | 23 / 140 s | 15% | 149 / 20 |
| **D. Cheapest within 15%** | **15.37** | **−0.69** | **47.8%** | **0** | **0** | **20 / 140 s** | **15%** | **130 / 0** |
| E. Cheapest within 10% | 15.51 | −0.55 | 37.1% | 0 | 0 | 11 / 92 s | 9.7% | 101 / 36 |
| F. Weighted, no limit | 15.17 | −0.88 | 53.3% | 0 | 0 | 38 / 413 s | 51% | 145 / 38 |
| G. Pareto knee | 15.23 | −0.82 | 56.6% | 0.4% | 0.05 | 34 / 285 s | 49% | 156 / 41 |
| H. C, capped | 15.37 | −0.69 | 47.8% | 0 | 0 | 23 / 140 s | 15% | 149 / 20 |
| D+. D, if it saves 0.15 a minute | 15.37 | −0.69 | 45.6% | 0 | 0 | 19 / 140 s | 15% | 124 / 8 |

- **No policy chose a route with more metres than A's.** D drives 6.8% fewer metres and takes 3.5% more estimated time overall.
- **The saving is uneven.** Under D the median trip saves nothing, p95 is 3.82 and the largest saving is 9.66. Trips over 12 km save 7.7%, and trips under 3 km save 0.3%.
- **When D changes the route,** the passenger saves a median of 0.79 and travels 42 s longer on average. 16 of these 130 trips save under 0.10. The worst value is 0.07 for 79 s.
- **The fastest route can be poor value.** From Paterna to the ferry port it saves 11 s, drives 7 km further and costs 9.66 more.
- **Missing or invalid routes: none.** All 2,391 passed the checks. 7 trips had only one distinct route, and 28 of 1,031 routes repeated another's metres and seconds.

## The 15% limit (measured)

| Limit raised | Trips that change | Further saving | Further time | Saving per further minute |
|---|---|---|---|---|
| 0 to 5% | 63 | 1.59 | 18 s | 5.35 |
| 5 to 10% | 44 | 1.11 | 41 s | 1.61 |
| **10 to 15%** | **36** | **1.06** | **70 s** | **0.91** |
| 15 to 20% | 16 | 0.89 | 111 s | 0.48 |
| 20 to 30% | 19 | 1.40 | 140 s | 0.60 |

The step to 15% still saves 0.91 a minute, about 55 an hour. That is good value for most people. Beyond 15% the value drops by about half. **There is no sharp point that proves 15% right.** 10% is a defensible, more cautious choice.

Ten of D's choices lie between 13% and 15%. If a small time change pushed one over, its fare would rise by 0.67 on average and 2.69 at most.

## Which routes are requested matters most

D promises to cost no more than the fastest route *offered*. Here it is judged against the fastest route that **any** of seven requests found (measured).

| Requests | Calls | Valencia: fare / dearer / over 15% slower | Utrecht: fare / dearer / over 15% slower |
|---|---|---|---|
| First choice only | 1 | 16.73 / 105 / 16 | 16.35 / 120 / 12 |
| 2 alternatives | 1 | 15.89 / 72 / 4 | 15.01 / 73 / 6 |
| **2 alternatives + `shortest`** (planned) | **2** | **15.37 / 17, by up to 1.08 / 3** | **14.31 / 21, by up to 1.79 / 5** |
| Same + `use_distance` 0.75 | 3 | 15.28 / 3, by up to 0.25 / 0 | 14.23 / 3, by up to 1.79 / 2 |
| All seven | 7 | 15.28 / 0 / 0 | 14.23 / 0 / 0 |

- **A third call is worth testing.** In Valencia it matches all seven within 0.01. I found it by searching the Valencia data, then checked it on Utrecht, where it also held.
- **`shortest` + 0.75 without alternatives looks cheaper but is worse.** It misses the fastest route more often, so the 15% limit loosens without anyone noticing.
- **If `shortest` fails and Huber uses what is left,** 149 of 272 trips get a higher fare, by up to 4.48. The price would depend on server load.
- **Another router gives another price.** On 240 older trips, the first routes of Valhalla and OSRM differ in fare by 3.9% at the median and 30% at p95.

## Second map (measured)

300 random Utrecht trips, 281 with both ends within 50 m of a road. D saves 0.83 of 15.15 (5.5%), 47.0% of trips are cheaper and none dearer. C is dearer on 9 trips. The worst detour is 14.9% for D, 53% for F, 75% for G and 288% for B. The ranking of the rules is the same as in Valencia.

## Passengers and drivers

**Fixed fares.** Both A and D are equally predictable once accepted. Before that, D's price follows a route the passenger may not expect, so the screen should show the route and the extra minutes.

**Driver pay per trip** (distances and times measured, economics assumed):

| | A | D | Change |
|---|---|---|---|
| Driver share | 15.74 | 15.07 | −0.67 (−4.2%) |
| Kilometres / minutes | 8.16 / 9.67 | 7.60 / 10.01 | −0.55 / +0.33 |
| After running costs of 0.15 / 0.30 / 0.45 per km | | | −0.59 / −0.51 / −0.42 |
| Per hour with a passenger, after 0.30/km | 82.45 | 76.66 | −7.0% |
| Same, with 10 idle minutes per trip | 40.54 | 38.34 | −5.4% |

Hourly figures are high because the sheet is synthetic. Only the differences are useful. The driver loses on average at every running cost tested.

| Who pays for the change (assumed, average per trip) | Driver | Passenger | Cooperative |
|---|---|---|---|
| Today's sheet | 15.07 | 15.37 | 0.30 |
| Saving split with the driver, paid by the cooperative | 15.40 | 15.37 | −0.04 |
| Driver paid as on the fastest route, paid by the cooperative | 15.74 | 15.37 | −0.37 |
| 20% commission inside the same price | 12.29 | 15.37 | 3.07 |

**The 2% fee cannot fund even half of what drivers lose.** Commission matters far more to a driver than the choice between A and D.

**Slow trips** (assumed slowdowns, policy D):

| Actual time | Fixed fare | If metered | Left unpaid by the fixed fare |
|---|---|---|---|
| 1.25 × estimate | 15.37 | 15.93 | 0.56 |
| 1.5 × | 15.37 | 16.49 | 1.12 |
| 2 × | 15.37 | 17.61 | 2.24 |

A fixed fare moves delay risk to the driver but removes any gain from driving slowly or far. A meter does the opposite: each extra kilometre earns the driver 1.35. With a fixed fare, a driver may take a faster, longer road at their own cost.

**Price sheets.** C's fault grows when time costs more: at 0.85/km and 0.70/min it is dearer on 72 trips, by up to 1.09. D stays at zero on all seven sheets tested.

## Fairness

| Question | Finding |
|---|---|
| Unreasonably slow route? | D is limited to 15%, at most 140 s here. F, G and B have no limit and reach 51%, 49% and 78% |
| Inconsistent fares? | There and back differ by a median of 0.76 and up to 6.13 under D. Under A it is 0.95 and 7.91. One-way streets explain part of it. This was not broken down further |
| Rewards distance? | A does. It charges more than the cheapest route offered on 154 trips, by up to 9.66, and most of that goes to the driver |
| Changes after a map update? | **Simulated only.** With random changes of up to 3% in time, D picks another route on 8.1% of trips and A on 10.4%. The largest fare moves are 3.61 and 9.83. No second Valencia map was available |

## Cost

**Valencia, recorded in package A**, 4-CPU runner:

| Requests | Calls | p50 / p95 / max, one client | p50 / p95 / max, four clients |
|---|---|---|---|
| First choice only | 1 | 15 / 23 / 30 ms | |
| 2 alternatives | 1 | 20 / 29 / 44 ms | |
| 2 alternatives + `shortest` | 2 | 33 / 53 / 65 ms | 82 / 131 / 179 ms |
| All seven | 7 | 116 / 173 / 236 ms | |

Valhalla used at most 465 MiB while serving in the [earlier benchmark](../../docs/development/GEO02_VALENCIA_BENCHMARK.md).

**Utrecht, new**, because processor time and load were missing. Same Valhalla with two workers, on a 4-CPU cloud machine shared with the client. It is a smaller map, so **compare the rows, not the values with Valencia.**

| Requests | Calls | CPU per quote | p95 with 1 / 2 / 4 / 8 clients | Quotes a second, 8 clients |
|---|---|---|---|---|
| One route | 1 | 12.5 ms | 21 / 22 / 30 / 45 ms | 251 |
| 2 alternatives | 1 | 20.4 ms | 40 / 36 / 54 / 65 ms | 182 |
| 2 alternatives + `shortest` | 2 | 31.3 ms | 59 / 53 / 65 / 103 ms | 108 |
| Same + `use_distance` 0.5 | 3 | 39.5 ms | 70 / 67 / 79 / 126 ms | 84 |

CPU is for one client. Peak memory was 130 MiB. The planned request costs 2.5 times one route, and a third call adds about a quarter. The third call here used 0.5, not 0.75. If Valencia scales the same way, three calls with four clients would take about 160 ms at p95. **That is an estimate and close enough to 200 ms to need a measurement.**

Each call is another chance to fail. Earlier tests show that a frozen or stopped Valhalla gives a timeout or a refusal, and no route.

## Calculators

| Check | Result |
|---|---|
| Python against `huber-core` in Rust | No difference: 1,360 choices, 2,000 random fares, 13 shared cases |
| **Demo's TypeScript calculator** against the same formula | **Differs on 1,502 of 2,391 routes, by at most 0.03.** It picks another route for D on 1 of 272 trips |

[`unytPricing.ts`](../../src/services/unytPricing.ts) rounds to 0.01 km and 0.1 min before multiplying, and uses floating point. It serves the simulation only. Nothing was changed. WP4b's test that both languages give the same fare would fail if it used this function.

## Edge cases

All 18 cases in the brief have a test in [`test_policy.py`](test_policy.py), numbered the same way.

- **Timeouts, missing data and snapping** run against a model of the contract. The real adapter's 18 tests also pass here.
- **Banned turns and closed streets** run against the repository's audit tool on a tiny invented map.
- **A falsely fast route** is the most harmful input: it makes every honest route look too slow. That is why a tighter speed check is proposed.

## Limits of this evidence

- **272 trips are 136 pairs of 17 chosen points,** not real demand. Resampling the points puts D's mean change between −1.25 and −0.29. The three repeats of each trip in package A were identical and are not extra evidence.
- **Routes are what Valhalla offered,** not every legal route. Passing the audit means agreeing with OpenStreetMap, not being legal.
- **No distance or time has been checked on the road.** There is no traffic in any time. In real congestion, the fastest route and the 15% limit could both change.
- **Passenger acceptance was not measured.** No passenger or driver was asked.
- **Prices, running costs, idle time and slowdowns are synthetic or assumed.** Nothing here shows that a fare is legal.
- The Rust check is a second implementation by the same author, not an outside review.
