# GEO-02 fixture coverage and provenance

Each line in a `*-cases.jsonl` file is one case with its own ID, directed request parameters, provenance, expected status and scoped error codes where applicable. `assertions` records the check or evidence a case needs. `metrics_verification` describes the current evidence, and `empirical_required` marks cases that need a real run. A `pending` reason makes a case unexecuted. A new fixture with a new assertion needs an implementation of that assertion in the harness before it can serve as evidence.

| Category | Cases | Evidence and limits |
| --- | ---: | --- |
| Valid road-routing candidates | 110 | 11 demo anchors, all ordered pairs with distinct endpoints. 90 pairs exclude Morecambe. 20 exercise the regional Morecambe anchor in one direction or the other. All need routing and area review. |
| One-way streets | 2 | Opposite directions between existing demo anchors. Actual turn/direction rules are unverified. |
| River and bridge crossing | 1 | Station origin. Opposite-bank pickup and legal bridge path are unresolved. |
| Unreachable points | 1 | Candidate for a disconnected road component. Need a reproducible graph and destination. |
| Outside service area | 1 | Destination and boundary are unresolved. Huber layer only. |
| Snap-distance boundary | 3 | Below, exactly at and above the chosen limit. Geographic points and policy are unresolved. Numeric limit behavior is covered in unit tests. |
| Identical endpoints | 1 | Exact repeated demo coordinate, proposed Huber rejection. |
| Invalid coordinates | 9 | Latitude/longitude bounds, booleans, text, null, a missing latitude and an extra field. Out-of-range values expect `invalid_coordinates`. The contract does not say which 400 code covers a wrong type or shape, so those cases also accept `invalid_request`. NaN and Infinity are covered as malformed provider responses. |
| Geocoding edges | 5 | Empty and whitespace searches, invalid reversal, and pending ambiguity and no-match cases. The contract treats both pending cases as successful lookups. |
| Direct mock faults | 14 | Runnable locally. Covers transport and response handling in the benchmark. |
| Real adapter-through-upstream faults | 14 | Pending real Huber adapter and isolated fault routing. |
| **Total** | **161** | **110 distinct directed trip candidates, 23 geographic/application edge cases, 28 fault cases.** |

## Contract samples

[`contract/`](contract/) holds unmodified copies of `positive.json` and `negative.json` from `contracts/geo-02/fixtures` at commit `d3dec879233d7538c8f65cb325fef8023dce84cf`. A test fails if the copies differ from the originals. Update the copies together with the contract.

Huber application cases use the contract's `{"lat", "lon"}` points. Their search area is the synthetic box from the contract sample and is not an approved service area.

## Added on 2026-12-31

| File | Contents | Status |
|---|---|---|
| [`geocoding-lookups.json`](geocoding-lookups.json) | 15 searches and 4 reverse lookups for public landmarks, streets and postcodes, with sources and tolerances fixed before the first run | Used for the Photon measurement |
| [`candidate-service-areas.json`](candidate-service-areas.json) | Two candidate boxes, `city` and `city-and-bay` | Experimental. Neither is approved, and `service-area.json` stays unresolved |

## Valencia

[`valencia/`](valencia/) is a separate corpus for the primary demonstration area. The Lancaster files above stay unchanged as regression cases.

| File | Contents |
|---|---|
| `route-cases.jsonl` | 240 directed trips between 16 pins, and one point in the sea that must be refused |
| `pickup-points.json` | Names for 15 landmarks in three languages, and 17 draft kerbside points. Not checked on the street |
| `geocoding-lookups.json` | 22 searches in English, Spanish and Valencian, and 4 reverse lookups |
| `pins.json` | The pins by name, plus two probes that are not trips |
| `candidate-service-areas.json` | Candidate boxes. The maintainer accepted `valencia-city-and-airport` for experiments only. Neither is an operating area |

Fourteen pins are the positions printed on Wikipedia pages. The seafront pin is synthetic. The airport terminal pin comes from OpenStreetMap and was added after the first run.

## Coordinate provenance

The request coordinates are synthetic demo anchors listed in `LOCATIONS_BY_ALLIANCE['lancaster-coop']` at the reviewed main commit. The Rust authority uses four of the same synthetic locations (Dalton Square, station, university and infirmary). Huber's prototype labels are useful for identifying inputs. Landmark identity, location precision, kerb access, connectivity and geographic claims need independent verification. Direction-specific rows are explicit, with no jitter or invented distance, duration, snap measurement or geometry. Morecambe is included because it is an existing regional demo anchor. It has no established service-area membership. [Web demo anchors](https://github.com/ConorTttttt/Huber/blob/9e2229ed612d5eb4c1c6444a2f49f8215d6e7abe/src/services/mockUnytAdapter.ts#L135-L224) · [Rust authority](https://github.com/ConorTttttt/Huber/blob/9e2229ed612d5eb4c1c6444a2f49f8215d6e7abe/crates/int01/src/authority.rs#L15-L25)

The existing [Lancaster fare fixture](../lancaster.json) holds a PriceSheet, MeteredService and expected FareBreakdown. Its metre and second quantities are inputs to a fare arithmetic test. GEO-01's H3 resolution-8 cell boundaries index ephemeral presence. A service-area boundary is a policy decision, and road reachability depends on the graph, access rules and snapping. Each requires its own evidence. [GEO-01 discovery architecture](../../docs/architecture/GEOSPATIAL_DISCOVERY.md)

## Boundary fixture interface

[`service-area.json`](service-area.json) reserves `lancaster-service-area` in schema version 1. Its `unresolved` state has null geometry and no boundary-inclusion rule. A future resolved fixture uses a GeoJSON Polygon or MultiPolygon in WGS84 longitude–latitude order, with closed rings and a recorded inclusion rule for edges and holes. Record the original source URL, immutable revision, licence and approved marketplace decision together. Validate the polygon and record reviewed points on each side of the boundary before enabling related tests. There is no Lancaster service-area approximation in this fixture set.

## Missing-data register

| Missing input | Impact |
| --- | --- |
| Approved service-area polygon and inclusion policy | Outside-area case stays unexecuted. All 110 candidates require membership review. If only the 90 non-Morecambe candidates qualify, at least 10 additional qualifying trips are needed. |
| Pinned PBF, provider builds, profile manifests and real local endpoints | Zero live-provider trips verified. Demo anchors can yield distant snaps, shared road access or no route. |
| Directed road constraints, bridge approaches and disconnected points from a reviewed graph | One-way, bridge and unreachable behavior is unverified. Add exact references and matching assertions before enabling. |
| Snap policy and sufficiently controlled pickup/access coordinates | Geographic snap boundary coverage is unexecuted. |
| Huber route/geocoding adapter and genuine upstream wiring | Application validation and intermediary failure mapping are unexecuted. The codes and HTTP statuses follow the draft contract. |
| Pinned address index, approved search area and reviewed geocoding behavior | Address ambiguity and no-match expectations remain pending. |
| Independent distance/time ledger and predeclared comparison thresholds | No acceptance, accuracy, or provider-selection claims. See the [reference procedure](../../tools/geo-benchmark/README.md#independent-reference-and-straight-line-baseline). |
| Original Gemini test cases | The original cases were unavailable. This fixture set was constructed from repository evidence and deliberate synthetic cases. R05 arrived later and contains a test plan but no cases. |
