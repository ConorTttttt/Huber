# Valencia as the primary test location

2026-12-31. **Decided by the maintainer:** new demonstrations and geospatial benchmarks use Valencia, Spain, and its immediate metropolitan area instead of Lancaster.

**This is a technical choice only.** It approves no service area, operation, licence or real journey in Spain. No code default has changed yet.

## What applies to what

| Use Valencia first for | Status today |
|---|---|
| GEO-02 routing and address-search benchmarks | [Measured](GEO02_VALENCIA_BENCHMARK.md). Distance and time accuracy still unknown |
| Synthetic driver discovery and GEO-03 movement tracks | Not started |
| RT-01 synthetic tracking | Not started |
| React and MapLibre demo defaults | Not started. Still Lancaster |
| Later controlled device experiments | Not started. Needs separate approval |

Proposed test areas, not an approved operating area: city centre, City of Arts and Sciences, Valencia Airport at Manises, port and coastal districts, and selected nearby suburban routes.

## Lancaster stays as regression evidence

- **Keep unchanged:** every Lancaster fixture, test, recorded result and vector, and the original R05 and R05B reports. R05B's examples stay in Lancaster.
- **Add, do not replace:** Valencia data goes in new files under `fixtures/geo-02/valencia/` or beside the existing fixture under a new name.
- **Never mix results.** Each result names its city and map checksum. Lancaster's address-search figures say nothing about Valencia.
- `fixtures/lancaster.json` is a fare fixture. Rust and TypeScript both test it, so keep it even after the demo moves.

## Map data

| Item | State |
|---|---|
| Official source | [Geofabrik, Valencia](https://download.geofabrik.de/europe/spain/valencia/) |
| Retrieved | **Yes, on a GitHub runner**, 2026-12-31, by [#31's workflow](https://github.com/ConorTttttt/Huber/actions/runs/53006646111). That run is marked failed because a later install step broke, after the download was verified. Two cloud test hosts still cannot reach Geofabrik |
| File | `https://download.geofabrik.de/europe/spain/valencia/valencia-261201.osm.pbf` |
| Size and date | 141,882,049 bytes, last modified 2026-12-02 01:51:43 GMT |
| MD5, matching Geofabrik's own file | `f238ee16dc7c3d19723b79b55c43fd49` |
| SHA-256 | `ac0959b9ec79fd317e3349edca0687445a90d7bd13fc0e0a6fc52c7c0fc8bc27` |
| Coverage of the candidate boxes | Checked in #31 with 16 landmark pins, see [below](#candidate-boundaries) |
| Licence | Open Database License 1.0, © OpenStreetMap contributors. Attribution must be visible on maps |

The clipping command and hashes are in the [provenance record](../../infra/geo-experimental/provenance.md#valencia-inputs). Always pin a dated file, not `latest`.

## Candidate boundaries

[Two candidate boxes](../../fixtures/geo-02/valencia/candidate-service-areas.json) are ready to test: the city alone, and the city with the airport and inner suburbs. Both were drawn by hand without a map extract. #31 then checked them: all 16 landmark pins fall in the larger box. The smaller one keeps at most 90 of 240 trips, below the 100 that GEO-02 requires.

`huber-geo` supports only a rectangle. **A rectangle does not show that a point can be reached by road.** These boxes include sea, the old river bed, farmland and closed port land. Every pin still has to pass the snap limit and a real route. A polygon would need a Rust change.

**Accepted for experiments and synthetic demonstrations only:** `valencia-city-and-airport` ([ADR-005](../architecture/decisions/ADR-005-geospatial-stack.md)). It is not an operating area, and the application does not use it. Use a terminal pin for the airport, because its published position is in the middle of the airfield, 394 m or more from an open road. Keep the 50 m snap limit until there are kerbside pins.

## Files that will need changes

Each is a separate later change by its owner. None is in the stabilisation pull request.

| Files | Change | Owner |
|---|---|---|
| `fixtures/geo-02/valencia/`, `tools/geo-benchmark/`, `infra/geo-experimental/` | Trips, lookups, clipping box, provenance, measurements | GEO-02 benchmark, #31 |
| `crates/int01/src/authority.rs`, or `city.rs` after #25 | Add a Valencia place list. Then change the default in its own commit | AUTH-01 |
| `src/App.tsx`, `src/services/`, `src/components/ScheduleRideSheet.tsx` | Demo places and map centre | Web demo |
| `int02/participant.mjs`, `int02/sec01/`, `int02/workload/`, `tests/int01.mjs`, `tests/int02.mjs`, `tests/sec01.mjs` | Place identifiers used in signed synthetic rides | AUTH-01 with REL-01. **Last**, because it needs the conductor suites again |
| `contracts/geo-02/`, `crates/huber-geo/tests/` | Add Valencia examples. Keep the `uk-lancaster-v1` ones | GEO-02 contract |
| `ADR-005`, `GEO02_R05_REVIEW.md` | Evidence for Valencia | GEO-02 benchmark, #31 |

Moving the signed modes does not change the protocol or the DNA, because places are values inside the agreement. Old Lancaster agreements must still verify.

## The Paris demo in #25

#25 adds an optional Paris mode and keeps Lancaster as the default, so it does not contradict this decision.

- **Recommendation:** merge it as an opt-in mode, and use its city list to add Valencia next. Then make Valencia the demo default and keep Paris only as a test that a second city works.
- **Required before Valencia becomes the default:** the database does not record its city. A confirmed Lancaster ride opened with `HUBER_CITY=paris` still loads, still shows Lancaster places and accepts progress commands with no warning. Store the city with the database and refuse a mismatch. Until then, use a fresh database for each city.
- Only one change may set the default city. It should be the Valencia one, and nothing else.

## Regulation and privacy: questions, not answers

**No rule below has been checked by a qualified adviser.** Earlier research assumed the United Kingdom. Do not carry these over: private hire operator licensing, DfT and TfL guidance, ICO guidance, UK GDPR, the Data (Use and Access) Act 2025, and Ordnance Survey data.

| Question for a qualified adviser | Starting point, found by search and not yet read |
|---|---|
| Does Huber need its own authorisation, or only its drivers and vehicles? Taxi or VTC (hired vehicle with driver)? | [Decreto-ley 5/2026](https://www.boe.es/buscar/doc.php?id=DOGV-r-2026-90144), which amends Decreto-ley 4/2019 on VTC and Ley 13/2017 on taxis |
| Are new licences available? Press reports say taxi and VTC licences are frozen for two years | [Generalitat notice](https://comunica.gva.es/es/detalle?id=409631798&site=373428693), [press report](https://www.eleconomista.es/transportes-turismo/noticias/13956146/06/26/el-gobierno-valenciano-suspende-nuevas-licencias-de-taxi-y-vtc-por-2-anos-y-eleva-las-multas-a-6000-euros.html) |
| What rules cover booking in advance, urban and intercity trips, pricing, and the airport? | Same laws, municipal and airport rules. Not searched |
| What insurance must cover the vehicle, passengers and platform? | Not searched |
| Are drivers employees, and what does that require for location tracking? | Spain's data protection act, LOPDGDD, article 90. To confirm |
| Is a data protection impact assessment required? | [AEPD list of processing that needs one](https://www.aepd.es/documento/listas-dpia-es-35-4.pdf) |
| Which languages must the service, terms and support use? | Not searched. Spanish and Valencian are both official |

All of this must be answered before any pilot. None of it blocks synthetic work.
