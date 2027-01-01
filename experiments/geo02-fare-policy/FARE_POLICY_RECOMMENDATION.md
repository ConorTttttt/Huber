# Fare policy recommendation

2027-01-01. **For the maintainer to decide. Nothing here is approved or implemented.** Evidence: [RESULTS.md](RESULTS.md). Definitions: [ALGORITHMS.md](ALGORITHMS.md).

## Recommendation

**Adopt "cheapest route within 15% of the fastest", with four conditions.** It replaces the provisional rule in ADR-005, the *shortest* route within 15%.

1. The route shown, accepted and charged is the same route.
2. If any route request fails, there is no quote.
3. Ties never depend on the provider's order.
4. A route with an impossible speed is refused.

| Option | For | Against | View |
|---|---|---|---|
| **D. Cheapest within 15%** | Saves 4.3% on average, never dearer than the fastest route offered, limited detour | Drivers get 4.2% less than under A | **Recommended** |
| E. Cheapest within 10% | Worst detour 9.7%. Drivers lose less | Gives up a fifth of the saving | Good cautious alternative |
| D+. D, if it saves 0.15 a minute | Removes six detours that save almost nothing | Needs a value for passengers' time. The average fare does not change | Later, if passengers complain |
| A. Fastest | Simple, best for driver pay | Can charge 9.66 more to save 11 seconds | Reject |
| C. Shortest within 15% | ADR-005's provisional rule | Dearer than the fastest on 17 trips, and worse if time costs more | Reject |
| H. C with a fare cap | Never dearer | Saves no more than D, and 17 trips pay a price that is not their route's | Reject |
| B, F, G | Lowest fares | Detours of 49% to 78% | Reject |

**What would change this view:** timed drives that show the estimates rank routes wrongly, a price sheet agreed with drivers, or a real second map with larger fare jumps than the simulation.

## Exact contract for WP4b

Policy name `cheapest-within-15`, version 1. `contract.py` is an executable model, and `vectors.json` has cases to reuse.

**Requests**

1. Check both points and the area first, as today.
2. Send Valhalla two requests: `alternates: 2`, and `costing_options.auto.shortest: true`. Both go to **one running instance with one map build**, under one deadline for the whole quote.
3. Any error, timeout or malformed route gives that error and **no quote**. Do not use the other answer alone, another provider, an older quote or a straight line. A retry repeats both requests, within the same deadline.

**Choice**

4. Run every check in [ALGORITHMS.md](ALGORITHMS.md#checks-before-any-policy). Drop routes that fail only the snap or area rule. If none is left, return the first such error, in request and route order.
5. Remove exact repeats.
6. `fastest` is the least seconds. Keep routes where `seconds × 100 ≤ fastest × 115`, in unsigned 64-bit integers.
7. Price each with `PriceSheet::quote`. Any fare error gives no quote.
8. Take the least `(total, seconds, metres, line)`.

**Quote**

9. Line, metres, seconds and fare all come from that one route.
10. Keep with the quote: policy name and version, price sheet ID and version, provider and version, map SHA-256, graph build name, chosen metres and seconds, and fastest metres and seconds.
11. Those facts are private. Keep them in the quote service and the witness. Put none in the DHT, link tags, logs or metrics, and never the line.
12. Show the total, the route, the estimated minutes and "estimate, excludes live traffic". When the route is not the fastest, also show how many minutes longer it is.

**After acceptance**

13. The fare does not change for traffic, GPS, another road or a new map. A new destination needs a new quote.
14. A new map or policy version applies to new quotes only.

**Ownership.** Selection belongs in `huber-geo` in Rust, over `huber-core`'s fare. TypeScript shows the result and never recalculates it. Booking still accepts only the witness's stored quote.

### Invariants to test

| Invariant | Test |
|---|---|
| Charged fare ≤ fare of the fastest route offered | Random routes and sheets |
| `seconds × 100 ≤ fastest × 115` for the chosen route | Same, and at exactly 15% |
| Charged fare = `PriceSheet::quote` of the route shown | Every quote |
| Same set in any order, with or without repeats, gives the same result | All orders |
| Any failed request gives no quote | Every error code on each request |
| Values near 2³² do not overflow | Shared cases |
| An accepted fare never changes | Change the provider's answer after acceptance |

## Decisions for the maintainer

| # | Decision | Recommendation |
|---|---|---|
| 1 | Fare rule | D |
| 2 | Time limit | 15%. 10% if short trips matter more than savings |
| 3 | Extra limit in minutes for long trips | Also cap the extra time at 5 minutes. It changes nothing here, where the longest is 140 s. It starts to matter on trips over 33 minutes |
| 4 | No quote if either request fails | Yes. The price would otherwise depend on server load |
| 5 | Highest believable average speed | 37 m/s (133 km/h) for Valencia. The fastest recorded route averages 25 m/s |
| 6 | Third request, `use_distance` 0.75 | Measure it on Valencia with four clients first. Adopt it if p95 stays under 200 ms |
| 7 | Lower driver pay than under A | Accept for synthetic demonstrations. Agree a price sheet with drivers before real use |
| 8 | Private record of chosen and fastest metres and seconds | Keep as long as the ride's two points |

Decisions 1 to 5 are needed before WP4b's route rules are finished. 6 to 8 can follow.

If decision 3 is approved, step 6 also requires `seconds ≤ fastest + 300`, and the policy needs a name that says so. The fastest route always passes, so no invariant changes.

**Still not decided here:** quote lifetime, point retention, tolls and supplements, and any real tariff. No route in this evidence used a toll road. The fare has no toll line, so add one before quoting a toll route.
