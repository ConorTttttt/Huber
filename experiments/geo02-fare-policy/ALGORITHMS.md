# Route-choice algorithms

2027-01-01. Definitions for the [fare policy study](README.md). Code: [`policy.py`](policy.py).

## Inputs

The provider returns a few routes for a trip. Each route *r* has whole metres *m(r)*, whole seconds *t(r)* and a line. **R** is the set left after the [checks](#checks-before-any-policy), with exact repeats removed. *t\** is the smallest *t* in **R**.

**R is not every legal route.** It holds only what the requests returned. "Fastest" always means the fastest route offered.

## Fare

From [`fare.rs`](../../crates/huber-core/src/fare.rs). All values are whole minor units. `half_up(a, b)` is `(a + b/2) / b` with integer division.

```text
subtotal    = base + half_up(metres × 135, 1000) + half_up(seconds × 22, 60) + waiting
driver      = max(subtotal, minimum)
cooperative = half_up(driver × fee_bps, 10000)
total F     = driver + cooperative
```

The synthetic sheet has base 2.60, minimum 4.50 and a 2% fee added on top. Each part rounds separately, so *F* never falls when metres or seconds rise. This is what the proofs need. They hold for any sheet with rates that are not negative.

One minute costs as much as **163 m**. So a shorter route is cheaper only if it saves at least 163 m for each extra minute, before rounding.

## Policies

| | Objective | Constraint | Ties, in order |
|---|---|---|---|
| A. Fastest | least *t* | none | *m*, line |
| B. Shortest | least *m* | none | *t*, line |
| C. Shortest within 15% | least *m* | 100·*t* ≤ 115·*t\** | *t*, line |
| **D. Cheapest within 15%** | least *F* | 100·*t* ≤ 115·*t\** | *t*, *m*, line |
| E. Cheapest within 10% | least *F* | 100·*t* ≤ 110·*t\** | *t*, *m*, line |
| F. Weighted | least 60·*F* + *v*·*t* | none | *t*, *m*, line |
| G. Pareto knee | least normalised extra time plus extra distance, on the frontier | none | *F*, *t*, *m*, line |
| H. Capped | route as C. Charge min(*F* of that route, *F* of A's route) | as C | as C |
| D+. Cheapest, if worth it | least 60·*F* + *v*·*t* | as D | *t*, *m*, line |

- ***v*** is what a passenger's minute is worth, in minor units. Tables use 15 (9.00 an hour), which is an assumption. D+ is a variant added by this study.
- **F can also be done by the provider,** with Valhalla's `use_distance` from 0 to 1. Huber then gets one route and cannot tell how slow it is. [Measured](results/tables.md): at 0.75 it costs 0.57 less than A on average, but 43 trips are dearer.
- **G's frontier** holds the routes that no other route beats on both time and distance. The knee minimises (*t* − *t*min)/(*t*max − *t*min) + (*m* − *m*min)/(*m*max − *m*min), calculated without division.

## What can be proved

| Claim | Why |
|---|---|
| **D, E, D+ and H never charge more than A**, for any sheet | A's route is always allowed, so the least fare is at most A's. For D+, 60·*F*(r) + *v*·*t*(r) ≤ 60·*F*(A) + *v*·*t\** and *t*(r) ≥ *t\**, so *F*(r) ≤ *F*(A). The same holds for F |
| **B and C can charge more than A** | They ignore time, which the fare charges for |
| **Filtering to the Pareto frontier does not change D's price** | A beaten route is no faster and no shorter, so it is no cheaper |
| **D ignores irrelevant routes** | Removing a route that is neither the fastest nor the chosen one changes nothing. G does not have this property |
| **H never beats D's price** | D's fare is the least allowed, and both of H's candidates are allowed |
| **A new, faster route can raise D's fare** | It tightens the limit and can exclude the cheap route. On one recorded trip the fare goes from 18.47 to 19.17 when a route 27 seconds faster than the previous best is added |
| **Every policy here has fare jumps** | It picks from a few separate routes. One second can change the pick |

"Never more than A" compares with the fastest route **offered**. It is not a promise about the fastest route that exists. [RESULTS.md](RESULTS.md#which-routes-are-requested-matters-most) measures the gap.

## Deterministic tie-breaking

Order the allowed routes by **total fare, then seconds, then metres, then line**, and take the first. The line is the bytes of the decoded polyline in one fixed encoding.

- **Total fare, not distance,** comes first. Rounding and the minimum fare make real ties, and the passenger should then get the faster route.
- **Never use the provider's order.** The package A script ends its ties that way, and the order can change with a version or a retry.
- **Compare in 64 bits:** `t × 100 ≤ fastest × 115`. In 32 bits, `fastest × 115` overflows above about 37 million seconds.
- Do not divide or use floating point.

The same checked set, price sheet and rule version then always give the same route and fare. The tests try every order of the routes.

## Checks before any policy

| Check | Result if it fails | Where |
|---|---|---|
| Every request answered | No quote, with that request's error | **New** |
| Metres and seconds are present, whole after rounding up, from 1 to 2³² − 1 | No quote | Exists in the adapter |
| One leg, kilometres, length agrees with the line | No quote | Exists in the adapter |
| Average speed at most 37 m/s (133 km/h) | No quote | **Proposed.** The adapter allows 71 m/s (256 km/h). The fastest recorded route averages 25 m/s |
| Both ends within 50 m, and inside the area | Drop that route. If none is left, no quote | Exists for one route |
| Exact repeats | Keep one | **New** |

A malformed answer refuses the whole quote. Dropping only the bad route would change the price without anyone knowing.

**Road rules cannot be checked at quote time.** Banned turns and closed streets depend on the map build and on the [offline audit](../../tools/geo-benchmark/README.md). A provider error is never replaced by a straight-line distance or another provider.
