# GEO-02 routing and geocoding contracts

The Market owns Rust ports for **Router::route(from, to)** and **Geocoder::search(text, area)** / **Geocoder::reverse(point)**. Keep the ports independent of transport. The OpenAPI 3.1 documents describe an optional authenticated internal Huber facade. Deployment topology and the credential binding are provisional. The Market selects the active adapter explicitly and computes the authoritative quote. The browser can display Market-supplied geometry, duration, attribution and quotes.

## Use the contracts

- [Route response schema](route-response.schema.json) defines success and failure using JSON Schema Draft 2020-12. The [routing](routing.openapi.yaml) and [geocoding](geocoding.openapi.yaml) proposals reuse shared definitions by relative reference. Keep all three files together when validating or distributing them.
- [Positive](fixtures/positive.json) and [negative](fixtures/negative.json) fixtures use synthetic points, generated shapes and placeholder map metadata. The 5,200 m and 840 s success cases match the metered input in [Lancaster’s shared fare fixture](../../fixtures/lancaster.json). They are sample contract data and do not establish a road measurement.
- The Python [reference checks](validate_contract.py) and [tests](test_contract.py) validate shapes, bounds, conversion and the transport documents. They are deterministic and use local schema resources. A schema consumer must assert the custom formats and enforce the documented semantic checks. Generic validators may treat formats as annotations.

Run from the repository root with Python 3.11 or later and the pinned validation tools in an isolated environment:

```sh
python -m venv /tmp/huber-geo02-validation
/tmp/huber-geo02-validation/bin/python -m pip install -r contracts/geo-02/requirements-validation.txt
/tmp/huber-geo02-validation/bin/python -B -m unittest discover -s contracts/geo-02 -v
/tmp/huber-geo02-validation/bin/openapi-spec-validator contracts/geo-02/routing.openapi.yaml contracts/geo-02/geocoding.openapi.yaml
```

The tests validate declared request and response bodies, cross-file reference resolution and the 401/403 policy and envelopes. Live authentication, router integration and provider behaviour require a runtime implementation.

## Identity, metrics and geometry

**Marketplace identity.** On this proposed JSON boundary, encode the existing Rust `MarketplaceId = u64` as its canonical decimal string in the range 0 through 18446744073709551615. Reject leading zeros, signs, whitespace, non-decimal digits and overflow. Market code converts to and from `u64` losslessly. If a browser needs arithmetic, parse the string with `BigInt`. Converting through JavaScript `Number` can corrupt IDs beyond the safe integer range. For example, Lancaster’s `sheet.market: 1` is `"1"` on this boundary. Existing booking messages retain their representations. Market configuration or an authenticated context selects the market in-process. A facade must verify the supplied ID against that context before calling either port.

**Metrics.** Interpret provider quantities in metres or seconds, converting units before rounding. Reject non-finite, negative or out-of-range values. A successful route requires positive road distance and duration. A snap distance can be zero. Apply ceiling to positive fractions and use the checked result within `0..=4294967295`. Do not clamp or wrap. The fixture checks use exact decimal input so a value just above the upper bound cannot round down during parsing. Compare the normalised snap distance to the Market’s configured maximum for each endpoint, allowing equality. The Market maps road metres and duration to `MeteredService.metres` and `travel_seconds`. Billable waiting remains separate. Keep the selected `PriceSheet` and its version with the quote. `PriceSheet::quote()` retains half-up monetary rounding and its own overflow checks. The provider metadata identifies the route inputs used for this quote. Re-running a provider also requires the matching provider configuration, graph build and data.

**Geometry.** Points use named `lat` and `lon` in finite WGS84 degrees. The existing TypeScript candidate `lng` maps to `lon` at this boundary. Identical endpoints include equal points, the same point at either spelling of the antimeridian and equal latitudes at the same pole. Shapes use exactly one of these formats:

- `geojson` carries a two-dimensional GeoJSON `LineString`. Positions are `[longitude, latitude]`. Both ordinates are range-checked and extra dimensions are rejected.
- `polyline6` carries a string of canonical signed, delta-encoded latitude and longitude pairs at precision 6. Require 2–10,000 points, at most 120,000 ASCII characters, at most six groups per delta and in-range cumulative coordinates. Reject non-minimal encodings, truncated or unpaired components and out-of-range values. Only pass through encoded geometry from an upstream mode with independently known precision 6. Where a provider supplies precision 5, a future adapter may decode it using that provider protocol and emit a correctly typed GeoJSON LineString. Encoded bytes carry no precision label, so byte validation on its own cannot distinguish polyline5 from polyline6.

Both shapes are ordered from origin to destination and have 2–10,000 points. The first and last positions must agree with the corresponding snapped point to within half a microdegree on each axis. This detects inconsistent endpoints, axis swaps and common precision mislabelling even when the decoded coordinates independently fall within range. The tests exercise both upstream precision handling and the endpoint agreement check.

## Failures and privacy

The route response is either complete or an error envelope with exactly one enumerated code. The facade can localise that code through fixed client text. Return no distance, duration, ETA or fare on failure. A timeout, outage or malformed provider response fails closed. Haversine distance remains useful for GEO-01 discovery and comparison baselines. Never substitute it for road distance.

| HTTP status | Error codes |
| --- | --- |
| 400 | `invalid_request`, `invalid_coordinates` |
| 401 | `authentication_failed` for missing or invalid facade credentials |
| 403 | `authorisation_failed` for a caller without access to this market |
| 413 / 415 | `payload_too_large` / `unsupported_media_type` |
| 422 | `outside_service_area`, plus `identical_endpoints`, `excessive_snap_distance` and `no_route` for routing |
| 429 | `rate_limited` for a caller limit at the facade |
| 502 | `malformed_response`, `provider_authentication_failed`, `provider_authorisation_failed` |
| 503 | `provider_unavailable`, `provider_rate_limited` |
| 504 | `timeout` |

Search returns a bounded list and reverse returns a single labelled point or null. An empty search or unmatched reverse is a successful lookup. Out-of-service-area inputs fail explicitly. The proposed search area is an inclusive non-wrapping WGS84 bounding box contained within the configured market service area. Return search matches within the requested area and reverse matches within the service area.

The proposed endpoints require authenticated POST, `application/json`, a 4 KiB decoded request-body limit and `Cache-Control: no-store` on every response. Enforce the byte cap before parsing and apply the input limits in the schemas. Keep precise coordinates and address text out of URLs, logs, telemetry and public DHT data. Any upstream GET is part of the private provider protocol and needs redaction at intermediary boundaries as well. Error codes are fixed. Provider IDs are registered adapter identifiers and attribution comes from trusted provider configuration. Never forward hostnames, stack traces, raw queries or coordinates in errors.

AUTH-01 addresses retained booking authority and explicitly excludes client login. The existing demo bearer session and SEC-01 participant mechanism do not establish an approved GEO-02 credential format. Until the HTTP boundary is decided, the OpenAPI `x-authentication` annotation expresses a required security invariant and an unresolved binding. It is a specification extension with no automatic enforcement. A future implementation must enforce marketplace scope, supply the applicable HTTP challenge when returning 401, and verify that gateway and application rejections follow the same cache and body rules.

## Traceability

| Contract field or boundary | GEO-02 requirement | Existing Rust / TypeScript interface | Future architectural decision |
| --- | --- | --- | --- |
| `marketplace_id` | Design 1 and 4, Market-owned routing and quote | `MarketplaceId = u64`, `PriceSheet.market` in [fare.rs](../../crates/huber-core/src/fare.rs). Numeric `Snapshot.market` and `Command.market` in [booking.ts](../../src/services/booking.ts) | Approve decimal string for the optional facade and the authority that binds market scope |
| `from`, `to`, `geometry` | Design 1 and acceptance cases for one-way streets and river crossings | TypeScript `GeoPorts.route(from, to)` currently sketches `Point[]`. Rust router is a WP1 addition | Decide returned geometry per adapter and how endpoint alignment is enforced |
| `road_distance_metres`, `estimated_duration_seconds` | Design 1, 3 and 4 | `MeteredService.metres`, `travel_seconds` and `PriceSheet::quote()`. Current `GeoPorts.eta(route)` is an unused sketch | Approve positive route-metric policy, then keep the Market as quote authority |
| `from_snap`, `to_snap`, `snap_distance_metres` | Goal, pickup and road route. Acceptance cases for unreachable and identical endpoints | No existing snap fields. GEO-01 `Candidate.metres` is a discovery distance | Select a snap threshold and service-area rules |
| `text`, `area`, `point`, `results`, `result`, `label` | Design 1, labelled points | Proposed Rust `Geocoder` port. TypeScript `GeoPorts` has no address methods | Approve search-area representation, bounds, result ranking and reverse matching policy |
| `provider.id`, `software_version`, `map_dataset_version`, `routing_profile`, `map_attribution` | Design 1, 2 and 6, and the visible attribution acceptance case | Provider provenance is new. The existing `PriceSheet` carries billing rules and version independently | Select provider after ADR-005’s gate, verify dataset identity and attribution terms, confirm `auto` / `taxi` capabilities and record provider configuration |
| `error.code` and transport controls | Design 3, malformed provider input and privacy acceptance cases | Existing `BookingPortV1` outcome errors are booking-specific. GEO-02 defines its own errors | Decide facade placement, credential binding, timeout, limits and observability policy |
| No signed route field in these payloads | Design 5, WP5 and v2 compatibility acceptance | [ADR-008](../../docs/architecture/decisions/ADR-008-private-agreements.md) and [v2 protocol](../../docs/architecture/RIDE_AGREEMENT_PROTOCOL.md) | Define private v3 route commitments and a separate compatibility vector in the later package |

The design references are in [GEO-02.md](../../docs/development/specs/GEO-02.md#design). [GEO-01 discovery](../../docs/architecture/GEOSPATIAL_DISCOVERY.md) remains advisory. [ADR-005](../../docs/architecture/decisions/ADR-005-geospatial-stack.md) leaves provider selection pending R05 or a maintainer decision. The Gemini engineering pack was unavailable to this workstream.

## Handoff to GEO-02 WP1

Implement the two Rust ports and a deterministic recorded adapter in the Market, coordinated with AUTH-01 ownership of `crates/int01` and `huber-core`. Use these fixtures as conformance vectors for strict conversion, geometry validation and failure mapping. Add Rust tests for invalid points, service-area boundaries, identical endpoints, excessive snap, no route, timeout and malformed upstream values. Prove that every failure suppresses the quote and estimate and that the recorded 5,200 m / 840 s route maps to the existing Lancaster quote through `PriceSheet::quote()`. Have any later TypeScript route and ETA consumers read the Market result. HTTP integration requires a separate decision on facade placement and authentication. Keep the v2 verifier and signed terms compatible. Private v3 commitments belong to the later work package.
