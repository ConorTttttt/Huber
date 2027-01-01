# GEO-02 WP4b: integration plan

2026-12-31. **Plan only. No application code has changed.** [Order, store formats and points found in the code](NEXT_PACKAGES.md) were added on 2027-01-01. It turns the [accepted ADR-005 decisions](../architecture/decisions/ADR-005-geospatial-stack.md) into work, for synthetic demonstrations in Valencia. First checked against `main` at `8b74ad7`. **Corrected on 2026-12-31 for the [separate witness](AUTH01_WITNESS.md)**, which is now on `main`.

**Goal.** A passenger picks two points, gets a fixed price from a real road route, and books only that price. Any failure shows an error and no price.

## How it fits together

```mermaid
flowchart LR
  B[Browser] --> S[Participant service]
  S -->|points, search text| Q[Quote service, new]
  Q --> V[Valhalla] & P[Photon]
  Q -->|finished quote, private channel| W[Witness: checks the price]
  S -->|signed Request: two place tokens, quote digest| M[Market relay]
  M -->|same bytes| W
```

This is the signed form (INT-02 and SEC-01). The local unsigned Market has no relay or signature, and its one process takes the witness's place.

| Rule | Reason |
|---|---|
| The quote service runs apart from booking | `int01` handles one request at a time. A provider call there would block every booking |
| **The witness accepts a price only from its own stored copy of a quote.** The quote service delivers it on a private, authenticated channel. The browser, participant and Market relay cannot supply or change one | A valid signature proves who asked, not that the price is right |
| Delivery happens before the booking. The witness makes no network call while it decides | It decides under one write lock, so a slow provider would block every ride |
| The witness checks passenger, tokens, digest, expiry by its own clock, and single use, in the transaction that reserves the driver | Checked anywhere else, a quote could be used twice or after it expired |
| The quote service runs beside the witness. Points and search text do not pass through the Market relay | The relay is not trusted with ride commands, so it must not supply prices or learn exact places |
| Provider adapters return routes and labels only. They never build or submit a booking command | A provider answer must not be able to move a ride |
| Each quote issues two random place tokens. The existing `route` field carries them | They identify the quote and hide the places. A 32-character lowercase hex token fits the signed `huber.command` on `main`, so **no signed format changes** |
| `quote_digest` stays the digest of the fare | Agreement v2 already signs it |
| Tokens and digest must match one unexpired, unused quote made for this passenger | Two journeys can have the same fare, so the digest alone does not identify a quote |

## Work packages

| Package | Contents | Owner | Needs |
|---|---|---|---|
| **A. Experiments** | Balanced routes, kerbside pins, landmark names, matrix | GEO-02 benchmark | **Done**, see [results](GEO02_PACKAGE_A_RESULTS.md) |
| **B. Rules** | Several candidate routes, selection, pickup points and names in `huber-geo`, with recorded data. Contract update | GEO-02 contract and adapter | #38, and the final fare rule |
| **C. Quote service** | `/v1/geo/*`, quote store, limits, health. Clears the 14 pending fault cases | GEO-02 adapter | B, and the open decisions below |
| **D. Booking** | The witness's quote store and check, replacing today's one fixed fare. City stored with the database. **A new store format**, so fresh state again | AUTH-01 | C |
| **E. Request screen** (WP4c) | Search, pin, confirmation, price, labels | Web demo | C and D |

Build C and D first for the local unsigned Market, then for the signed modes. The local mode is the smaller change and can be removed without touching any agreement.

## 1. Balanced routes

**Measured on 2026-12-31.** [Results](GEO02_PACKAGE_A_RESULTS.md#balanced-routes) answer the questions below. Use two alternatives plus `shortest`. The fare rule is still open.

**Provisional rule.** Ask for several routes. Drop any that fails a check. Take the lowest estimated time as the fastest. Keep routes with `time × 100 ≤ fastest × 115`. Choose the fewest metres, then the least time, then the provider's order. Price, line and arrival estimate all come from that one route.

| To find out | Why |
|---|---|
| Do Valhalla's own alternatives include the shortest suitable route? | It returns at most two extra routes by default, sometimes none. Its filter allows much slower routes and does not look for the shortest |
| Does a second request with its `shortest` option help? | That option ignores every other cost, so it may use back streets. Audit those routes the same way |
| What counts as suitable? | At least the current road-rule audit, and no cut through private or service roads |
| How often does the fare go **up**? | The price sheet charges 1.35 per km and 0.22 per minute, so an extra minute must save 163 m to pay for itself |
| Is p95 still under 200 ms with every request included? | The approved target was measured on single routes |

**The fare can rise.** The adapter thread tried one trip in Utrecht. The fastest route was 3,165 m in 291 s. The balanced rule picks 3,109 m in 323 s. With the current price sheet that is 8.14 instead of 8.10.

**Pass:** 240 Valencia trips, no road-rule violation in a chosen route, p95 under 200 ms, and a table of changes in distance, time and fare against the fastest route. Then the maintainer finalises the rule.

## 2. Pickup points

**17 draft points exist** in [pickup-points.json](../../fixtures/geo-02/valencia/pickup-points.json). They still need a check on the street, and a rule for the restricted old town.

- **Now:** 110 of 240 Valencia trips pass at 50 m, because most pins are landmark centres.
- **Fixtures:** for each of the 16 landmarks, at least one point on a road open to cars, checked against the map. Include the terminal, port, cathedral, stadium and university. **Map checks cannot prove that stopping is legal or safe.** That needs a local survey.
- **Designated points** are a reviewed list with a name, position and the area they serve. Restricted areas offer only those.
- **Over 50 m:** the passenger moves the pin or picks a designated point, then confirms. The new point is checked and quoted again. Nothing moves by itself.
- **Drop-off:** the same limit applies. I read the decision as covering both ends.
- **Error detail:** the current error carries no position. Offer nearby designated points as a separate lookup, and keep errors free of coordinates.

## 3. Quotes and fares

| Case | Required result |
|---|---|
| Quote expired, unknown, used, or made for someone else | Refused, with nothing reserved |
| Exact retry of a booking | The first outcome, even after the quote expires |
| Quote service or provider down | No new prices. Accepted rides continue |
| Longer road, diversion or GPS drift after acceptance | Same fare |
| New destination after acceptance | Refused in WP4b. The ride must be cancelled where allowed and quoted again. Changing an accepted ride needs its own design |
| Provider or map version changes | Old quotes keep their recorded version. New ones use the new version |

## 4. Names and matrix

**Measured.** See [names](GEO02_PACKAGE_A_RESULTS.md#landmark-names) and [matrix](GEO02_PACKAGE_A_RESULTS.md#travel-time-matrix).

- **Names:** a reviewed list in English, Spanish and Valencian that points to designated pickup points. Check it before Photon. "City of Arts and Sciences" and "Valencia Airport" are the first test cases. Show the town with every result.
- **Matrix:** measure Valhalla's `/sources_to_targets` by POST, with synthetic drivers only. Compare it with separate routes for agreement and speed, and with straight-line ranking for a different first choice. **Results are advisory.** Using them to rank drivers is MATCH-01 and needs GEO-03.

## 5. Privacy

| Place | Finding | Action |
|---|---|---|
| **Map background** | `RideshareMap.tsx` loads its map from CARTO's servers, so a third party can see which area a user views | Self-host tiles before real addresses. Until then, synthetic demonstrations only |
| **Booking store and browser journal** | Both keep the full `Request` command. The local mode keeps it in `localStorage` | Tokens only. Never points or text |
| **Status URL** | The pickup place is part of `/v1/status/…` | Use a token, never a position |
| **Signed history** | It is meant to be kept, so a position in it could not be deleted | Keep positions out. Hold a booked ride's two points in a separate, deletable record |
| **Photon** | It accepts only URLs, so text and points are in the request line | Loopback only, no proxy in front. Repeat the log check |
| **`huber-geo` types** | `Debug` prints positions and labels | Remove it, or hide the values, before package C |
| **Metrics and health** | None yet | Counts, codes and timings only. No tokens or quote numbers as labels |

One test sends marked points and text through every success and failure path, then searches all logs, databases, browser storage and metrics for them.

## 6. Acceptance tests

1. Every failure in the fault list gives its fixed error, no price and no booking.
2. A changed token, digest, fare, passenger or expired quote cannot book. Neither can a validly signed `Request` whose quote the witness never received, or a quote sent through the Market relay.
3. A slow provider does not delay other bookings.
4. The same recorded route gives the same integer fare in Rust and TypeScript.
5. Points on the area's edge pass. A snapped point outside it fails, even when the chosen point is inside.
6. Arrival times say "estimate, excludes live traffic". OpenStreetMap attribution is visible.
7. All existing exclusivity, retry, signature and v2 agreement tests pass unchanged. The v2 vector and DNA source have no diff.
8. The privacy search in section 5 finds nothing.
9. A database opened for another city is refused.

## 7. Dependencies

**Implementation**

| Needed | State | Blocks |
|---|---|---|
| #38, adapters | [Built, not connected](GEO02_WP04A_ADAPTERS.md). One route per request. See its handoff list | B, C |
| Signed commands and witness | [On `main`](AUTH01_WITNESS.md). The witness still compares every fare with one fixed quote | Nothing |
| Private channel from the quote service to the witness | Not designed. The witness takes requests only from its own host process | D in the signed modes |
| City stored with the database, in the local Market's store **and** the witness's | [Known gap](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25) | Valencia as a demo |
| Self-hosted map tiles | Not started | Any real address |

**Verification**

| Missing | Blocks |
|---|---|
| Street survey of the draft kerbside points, and access rules for the old town | Real use |
| Independent distances. First candidate: the Institut Cartogràfic Valencià road catalogue, licence to be checked | Any claim about the 3% and 10% targets |
| Timed drives | Any claim about arrival times |
| Load beyond four clients | Capacity |
| Spanish licensing, insurance and privacy advice | Any real journey |

## 8. Decisions still open

None blocks package A or B.

| Question | Recommendation | Needed before |
|---|---|---|
| May a balanced fare be higher than the fastest route's fare? | No. Choose the cheapest route within 15%, which never costs more. Or keep the shortest and cap its fare | Final fare policy |
| How long is a quote valid? | 120 seconds. The booking step after it keeps its own 90-second limit | C |
| How does the browser prove who is asking? | Local mode: loopback only, synthetic actors. Signed modes: the existing participant session | C |
| How long are a booked ride's two points kept? | Until the ride ends, for synthetic data only. Real use stays open as Q26 | D |

Unused quotes stay in memory only. A restart loses them, and the passenger asks again.

## Out of scope

Agreement v3 and route signing (WP5), real payments, live positions, deployment and driver ranking by travel time.

## Rollback

Keep the recorded places and fixed fare as the default until D passes. Turning route quotes off returns to them. Rides already booked keep their fare.
