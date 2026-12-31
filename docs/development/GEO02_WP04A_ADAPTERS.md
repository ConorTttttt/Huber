# GEO-02 WP4a — Valhalla and Photon adapters

2026-12-31. **Experimental. Nothing in the application uses this crate.** [ADR-005](../architecture/decisions/ADR-005-geospatial-stack.md) covers the choice: on 2026-12-31 the maintainer selected Valhalla and Photon for **experimental development and synthetic demonstrations only**. It is not approval for real journeys.

`crates/huber-geo-providers` puts Valhalla 3.9.3 behind `Router` and Photon 1.3.0 behind `Geocoder`, the traits in `crates/huber-geo`. Bookings, fares, Holochain and the web app are unchanged.

## What it does

| Topic | Behaviour |
|---|---|
| Valhalla | `POST /route` with two stops, `auto` costing, kilometres, `polyline6`, no turn instructions |
| Photon | `GET /api` with the text, search box, a limit of 10 and a language. `GET /reverse` with the point and a limit of 1 |
| Address | An IP address and port. `Origin::loopback`, or `Origin::private_network` as a deliberate choice. No host names, so nothing to resolve |
| Transport | Plain HTTP, a new connection per call, no redirects, no proxy even if the environment sets one, no retry |
| Limits | One deadline from connect to last byte (30 s at most), 512 KiB body, 16 KiB headers, a cap on calls at once and per second. Extra calls are refused, not queued. Health checks have their own fixed allowance, one at a time and five per second |
| Version | `connect` and `check` ask `/status` and refuse a version other than the configured one |
| Failure | A fixed `ErrorCode`. No second provider and no straight-line distance |

**Route checks.** One leg, status 0, kilometres. Distance and time are rounded up from the exact decimal text. The distance must be within 5% plus 25 m of the length of the drawn line, and the average speed at most 71 m/s, which catches wrong units. Snaps are measured from the requested point to the ends of the line, because Valhalla only repeats the request in `trip.locations`. `huber-geo` then applies the service area and snap limit.

**Address checks.** A GeoJSON collection of points with valid coordinates. Labels include the town, lose control and text-direction characters, and a place with no name or address is left out. `huber-geo` then rejects anything outside the search box.

One addition to `huber-geo`: `Area::south_west()` and `north_east()`, because a geocoder must send the box upstream.

## Provider answers and Huber codes

| Provider | Huber code |
|---|---|
| Deadline passed | `Timeout` |
| Refused or dropped connection, any 5xx | `ProviderUnavailable` |
| 401, 403, 429 | `ProviderAuthenticationFailed`, `ProviderAuthorisationFailed`, `ProviderRateLimited` |
| Valhalla 400 with error 170, 171 or 442 | `NoRoute` |
| Any other status, redirect, oversized or unreadable body, failed check | `MalformedResponse` |
| Adapter's own limit reached | `RateLimited` |

## Tests

```sh
cd crates/huber-geo-providers
cargo fmt --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked
```

18 tests use a local mock server and run in CI. **Mock answers are invented. They show how the adapter reacts, not that any road or address is right.**

- All 14 pending `upstream-*` cases in `fixtures/geo-02/fault-cases.jsonl` give their expected code and HTTP status number. Each also goes through `quote_route`, which gives no quote on failure. They stay marked pending, because they also describe an HTTP envelope that only WP4b can return.
- Also covered: refusal, restart, a body sent one byte at a time, truncated and oversized bodies, redirects, empty route, wrong or reversed line, excessive snap, wrong units, zero, negative and out-of-range values, limits, untrusted addresses and wrong versions.

## Real providers

Run on 2026-12-31 through the adapters and `huber-geo`'s rules, with `examples/smoke.rs`. The area is `valencia-city-and-airport`, now approved for experiments. **The approved snap limit is 50 m.** The 250 m row only lets more answers be compared.

| Provider and data | Result |
|---|---|
| **Valhalla 3.9.3, Valencia roads.** [GitHub runner](https://github.com/ConorTttttt/Huber/actions/runs/53016099121), #31's stack at `78103db` with its closed-street fix, `valencia-261201` map, 241 trips | Every accepted answer had the same distance, time, line and snaps as #31's separate Python reader. 210 quoted and 31 refused for snap at a 250 m limit. **110 quoted and 131 refused at 50 m.** p95 24 ms |
| Same, stopped and restarted | `ProviderUnavailable`, then the same 210 quotes. No trip coordinate in Valhalla's log |
| **Valhalla 3.9.3, Utrecht roads.** Local, the test map from Valhalla's repository, 300 random trips | 300 of 300 identical with the snap limit out of the way. The line and distance differed by at most 5% of the allowed tolerance |
| **Photon 1.3.0, Valencia addresses.** [Same GitHub run](https://github.com/ConorTttttt/Huber/actions/runs/53016099121), the 20 December 2026 Spain data clipped to Valencia, #31's 22 searches and 4 reverse lookups | All 26 answered in English, Spanish and Valencian. Right place first in 15 of the 16 searches that have a known position. "City of Arts and Sciences" did not return it at all. One reverse lookup had no label. p95 75 to 153 ms. An earlier run on a separate cloud host gave the same answers |
| Same, stopped and restarted | `ProviderUnavailable`, then the same answers. No search text or point in Photon's log |

**The 50 m limit stays**, even though 250 m accepts more trips. Most trip ends are published landmark positions, not places where a car can stop. #31's closed-street fix moves the cathedral pin 112 m and the harbour pin 214 m to a street cars may use. Kerbside test points and designated pickup points are still to be made.

To repeat both runs, start the "GEO-02 adapter smoke test" workflow, or follow its steps on a machine with Docker. It uses the provider stack, trips and lookups of the commit it runs on, with images pinned by digest and data by SHA-256. The workflow works until the publishers delete the dated map and address files. The Valencia map cannot be downloaded from this project's cloud host, so its roads were only run on GitHub.

**Not shown:** that a route is legal, that a distance matches the real road, or that an arrival time is right. Those belong to the benchmark in [#31](https://github.com/ConorTttttt/Huber/pull/31).

## Against the approved decisions

| Decision, 2026-12-31 | State here |
|---|---|
| Valhalla and Photon behind the replaceable traits | Done. The rest of Huber sees only `Router` and `Geocoder` |
| `valencia-city-and-airport`, edges included, chosen and snapped points checked | `huber-geo` does this. The Market must supply the box |
| 50 m snap limit, then a newly chosen point that is checked again | Beyond 50 m gives `ExcessiveSnapDistance` and no quote. The Market must supply the limit. **The error does not carry the nearest road point**, so a screen that suggests one needs a small `huber-geo` addition |
| Shortest suitable route within 15% of the fastest | **Not done.** The adapter asks for one route, Valhalla's own best. Valhalla can return alternatives (`alternates`), seen on the Utrecht map, and #31 has since [measured them](GEO02_PACKAGE_A_RESULTS.md#balanced-routes): two alternatives plus the `shortest` option find the shortest acceptable route known in 248 of 272 trips. The fare rule itself is undecided. Building it is package B |
| p95 below 200 ms | 24 ms, one client, on a GitHub runner. Not a load test |
| Arrival time is an estimate without live traffic | The field is `estimated_duration_seconds`. The label is WP4b and WP4c work |
| Landmark aliases and travel-time matrices | Not in this crate |
| No coordinates or searches in logs | Tested in the adapter and checked in both providers' logs. See below |

## Privacy review

| Question | Finding |
|---|---|
| Does the adapter log? | No. It has no logging and no error text, only codes |
| Do its libraries log? | `ureq` writes Photon's full URL and response bytes at trace level. Trace logging is compiled out through the `log` crate's features. **This applies to every library in a program that includes the adapter.** Removing the setting makes `tests/privacy.rs` fail |
| Can debug printing leak? | The adapters and their response types have no `Debug`. The existing `Point`, `Route`, `SearchResult` and `RoutedQuote` in `huber-geo` **do print coordinates and labels**. WP4b must never format them |
| Do providers log? | Valhalla logs the path of a POST but the whole URL of a GET, so only POST is used. Photon has no POST, so text and points are in its URL. None were found in Photon's log in the run above |
| Who else can see a journey? | Anyone on the path to a private-network provider, because traffic is plain HTTP. Keep both on loopback. Add no HTTP proxy in front of Photon without checking its logs |
| Is anything stored? | No cache, file or metric |
| Third parties? | None. Public addresses are refused |

## Known limits

- **A changed map is not detected.** `/status` gives a build or export time, not the map file. `check` returns it so an operator can compare it with the deployment record. A wrong `map_dataset_version` in configuration would be stamped on quotes.
- **A changed graph build is not detected either.** #31 has to patch Valhalla's build so that cars stay off permit-only streets. The stock build reports the same version, so `check` accepts it. Name the build in `map_dataset_version`.
- **Valhalla never refuses a pin far from a road.** #31 saw a point in the sea routed from 1,090 m away. Only the snap limit in `huber-geo` stops that.
- An unsupported Photon language passes `connect` and then fails every call as `MalformedResponse`.
- **Two points that snap to the same spot** make Valhalla report 0 m. That is refused as `MalformedResponse`, although nothing is broken.
- **Reverse lookup near the edge of the area** can find a place just outside it, which `huber-geo` reports as `MalformedResponse`.
- Only `auto` costing. `taxi` is untested. No map matching.

## WP4b handoff

The [WP4b plan](GEO02_WP04B_PLAN.md) has the design. These are the points it needs from the adapters. No Market work starts from this package.

1. **Keep provider calls away from the Market's command loop.** `crates/int01` handles one request at a time, so a call made there blocks every booking for up to the deadline. Look up first, on another thread or in a separate process, then pass the result in as data.
2. Call only `checked_route`, `quote_route`, `search` and `reverse`. Calling the traits directly skips the area and snap rules.
3. Build `ProviderConfig` from trusted configuration at start. If `connect` fails, address search and quotes are unavailable. The rest of the Market should still run. Run `check` after a provider restart and on a schedule.
4. Give each quote an identity and expiry in the Market, and accept a booking only against that stored quote. In the signed modes the **witness** holds and checks it, and the Market relay never supplies one. The browser never sends a distance or price.
5. Put authentication, a 4 KiB request limit, `no-store` and per-caller limits on `/v1/geo/*`, following [the contract](../../contracts/geo-02/README.md). The limits here protect the provider, not one rider from another. Then clear the 14 pending cases against that endpoint.
6. Map `NoRoute`, `ExcessiveSnapDistance` and `OutsideServiceArea` to "move the pin". Show everything else as temporarily unavailable.
7. Show the town and ask for confirmation of a search result. #31 found a wrong-town result listed first. Show the map attribution.
8. Configure 50 m and the approved box as Market values, not in the adapter. A new pickup point goes through `checked_route` again.
9. Suggested starting limits, not measured under load and not the 200 ms target: 2 s deadline for routes, 1 s for search, 2 calls at once to match Valhalla's two workers.

**Root workspace.** The crate keeps its own `[workspace]` and lock. #27 no longer holds the root files, but joining would compile trace logging out of the witness and Market too, and add an HTTP client to their lock. Decide it together with `huber-presence` and `huber-rt`. To join: add the member line and lock entries, remove the `[workspace]` table and `.github/workflows/geo-adapters.yml`. The trace setting above then applies to every program that includes the adapter.

**Dependencies.** One direct addition, `ureq` 3.6.1 (MIT or Apache-2.0) without TLS, plus the `log` setting.

## Rollback

Revert the pull request. Nothing depends on the crate.
