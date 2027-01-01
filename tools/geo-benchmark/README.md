# GEO-02 routing benchmark

Python 3.10 or newer, standard library only. Run from the repository root. Default ports match [the experimental stack](../../infra/geo-experimental/README.md), whose `measure.py` runs all of this for each provider. Use synthetic fixtures and local providers with the same Lancaster-region extract. The [fixture coverage and provenance report](../../fixtures/geo-02/README.md) describes which cases can run and which require more evidence.

## Run

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tools/geo-benchmark -v
python3 tools/geo-benchmark/benchmark-routing.py \
  --suite faults --concurrency 4 --runs 2 \
  --json /tmp/geo02-faults.json --csv /tmp/geo02-faults.csv
```

The direct fault suite starts an ephemeral loopback HTTP server and an allocated but non-listening port. The slow response completes inside its test deadline. The timeout case uses the same delay with a shorter deadline. These tests exercise the benchmark transport, OSRM-shaped response validation and grading. The 14 adapter-through-upstream fixtures specify future tests against an actual Huber adapter. To execute them, wire an isolated mock upstream through that adapter, prove the intended fault reached the adapter and grade its HTTP status, error envelope and absence of a quote. The supplied suite reports these as `UNEXECUTED`.

For live runs, build all provider graphs from the same PBF, record build options and point each invocation at its provider. Fill in the example values from the running deployment and store output outside Git.

```sh
python3 tools/geo-benchmark/benchmark-routing.py \
  --provider osrm --endpoint http://127.0.0.1:15000 \
  --engine-version "$ENGINE_VERSION" --dataset-version "$DATASET_VERSION" \
  --profile-evidence "$PASSENGER_CAR_BUILD_MANIFEST_ID" \
  --pbf "$LANCASTER_PBF" --warmup 1 --runs 3 --concurrency 4 \
  --timeout 5 --max-snap-m 250 \
  --json /tmp/geo02-osrm.json --csv /tmp/geo02-osrm.csv
```

| Provider | Loopback default | Passenger-car selector | Response mapping |
| --- | --- | --- | --- |
| OSRM | `127.0.0.1:15000` | `driving`, with a car-profile graph | Route metres and seconds, full GeoJSON and ordered `waypoints[].location` |
| Valhalla | `127.0.0.1:18002` | `auto`, with kilometre units | Trip summary kilometres and seconds, polyline6 leg geometry, routed shape endpoints as snap evidence |
| GraphHopper | `127.0.0.1:18989` | `car`, with an equivalent car profile | Path metres and milliseconds, unencoded GeoJSON and `snapped_waypoints` |
| Huber (future) | `127.0.0.1:4319` | `auto` or `taxi`, checked in the response | [GEO-02 contract](#huber-facade) |

`--profile` can name a locally configured OSRM or GraphHopper passenger-car profile. In OSRM the path selector alone cannot establish the loaded graph profile. Record the image/build version, graph build options, profile source revision, access and turn restrictions, speed and weighting inputs and any custom model in the manifest referenced by `--profile-evidence`. Evaluate compatibility before comparing. Identical profile labels do not guarantee equivalent routing policies.

`--pbf` hashes the file with SHA-256. `--pbf-sha256` records a digest supplied from the graph build manifest. Engine and dataset versions are also operator-supplied for native providers. An OSRM response's optional `data_version` is recorded separately. For Huber the returned software and map dataset versions must match the supplied engine and dataset versions. Verify the loaded dataset against the build manifest before comparing runs.

## Grading

- `PASSED` means the route or lookup met all applicable assertions, or the response was rejected with exactly the expected error namespace, code and specified HTTP status.
- `FAILED` means an attempted case differed from its expectation. This includes HTTP 200 with malformed or incomplete content. The HTTP status and observed result are separate fields.
- `SKIPPED` means a deliberate layer mismatch, such as Huber validation with raw GraphHopper.
- `UNEXECUTED` means a prerequisite is missing, such as the Huber adapter, boundary decision or graph-reference evidence.

Native responses must have positive, finite metrics, a nondegenerate two-dimensional GeoJSON LineString in longitude–latitude order, and two ordered snap positions. Geometry endpoints must be within 2 m of their corresponding snap positions, and both snaps must be within the declared displacement limit of their input positions. The harness uses Haversine distance (mean Earth radius 6,371,008.8 m). The default 250 m is a structural benchmark limit for candidate anchors. Freeze or replace it before a comparison and record the chosen value. Equality passes. For Valhalla, native `trip.locations` can echo the request. The benchmark uses the first and last coordinates of the routed leg's polyline as evidence of routed endpoint positions and records that source. It cannot separately identify Valhalla's chosen correlation edges. Missing snap evidence fails.

Metrics use base units before conversion. Parse fractional JSON tokens as decimals, multiply kilometres by 1,000 or milliseconds by 0.001 as needed, and round upward to whole metres and seconds. Both ceiling values must fit positive unsigned 32-bit fields. Reports include base-unit values as floating-point for analysis and ceiling integers for reproducibility. This is benchmark normalization of published metrics. Providers can quantize their own response before it reaches the harness.

### Huber facade

The Huber side follows the draft contract in `contracts/geo-02`. No Huber adapter exists yet, so these checks have run only against the contract samples and a loopback double.

- **Requests.** `POST /v1/geo/route`, `/v1/geo/search` and `/v1/geo/reverse` carry only contract fields, with points as `{"lat", "lon"}`. `--marketplace-id` sets the decimal string ID and defaults to `"1"`. Routing cases keep `[longitude, latitude]` because native providers share them. The harness converts them for Huber.
- **Success.** HTTP 200 with exactly the contract fields. The marketplace, `software_version`, `map_dataset_version` and `routing_profile` must match the operator's settings. Geometry is `geojson` or canonical `polyline6`, and its ends must agree with the snapped points within half a microdegree. The snap limit applies to both the measured and the reported snap distance. Search results must lie inside the requested area.
- **Failure.** Exactly `{"error":{"code":"..."}}`, with a code the contract allows for that HTTP status and operation. Fixtures that expect any other Huber code are refused at load time.
- **Headers.** Every response needs `Cache-Control: no-store`, and a 401 needs `WWW-Authenticate`.

Three limits apply. The contract has no PBF digest, so `--pbf` and `--pbf-sha256` are operator claims for Huber runs, as they are for native providers. The credential format is undecided, so the harness sends no credentials and an authenticated facade will reject it. Integer metrics need JSON integer tokens, so `5200.0` is rejected although JSON Schema treats it as an integer.

Use repeated runs to verify equality of metrics, geometry, snap evidence and codes for a fixed deployment.

## Other tools

| Tool | Answers | Does not show |
| --- | --- | --- |
| `osm_roads.py PBF --bbox W S E N --out roads.json` | Extracts roads and turn restrictions from the pinned PBF | |
| `audit-routes.py roads.json REPORT...` | Did a route go against a one-way street, onto a way closed to cars or through a banned turn, by ferry, or over a river without a bridge? | Whether OSM itself is right. Both the audit and the engines read it. Via-way and conditional restrictions are not checked |
| `road-cases.py roads.json --bbox W S E N --out DIR` | Builds trips that tempt an engine to break a rule: one-way streets, banned turns, unconnected roads | Cases follow one map, so rebuild them for each |
| `legality-gate.py RESULTS --suite NAME=CASES` | Did one chosen router break an audited rule, and is the proof complete? [Details](#road-rule-gate) | That a route is legal |
| `cartociudad-ledger.py REPORT --out ledger.json` | Builds a distance ledger from Spain's official road network. Sends public pins to `www.cartociudad.es` | True distance. It is a router too, and ignores one-way streets |
| `export-contract.py REPORT` piped to `cargo run -p huber-geo --example check_routes W S E N SNAP` | Do real provider answers pass the Rust port's own checks and produce a quote? | A live adapter |
| `compare-runs.py REPORT... [--ledger FILE]` | Latency, snaps, agreement between engines, and error against a ledger | Accuracy without a ledger. It prints `pending` |
| `benchmark-geocoding.py` | Photon lookup success, distance and latency on [fixed lookups](../../fixtures/geo-02/geocoding-lookups.json) | Kerb-level address accuracy |

A ledger is JSON with a `references` list. Each entry has a fixture `id` and a `distance` in metres, a `duration` in seconds, or both. Every value needs `method`, `date`, `source` and `uncertainty`. Accepted distance methods are `odometer`, `gps_track`, `surveyed_path` and `independent_road_network`. The only accepted duration method is `timed_drive`. An engine's own output is refused.

A fixture can carry a `network_reference`: points on named OSM ways that the route must pass or avoid. It is tied to one PBF digest and does not run against any other map.

## Road-rule gate

`legality-gate.py` decides whether the [real-road workflow](../../.github/workflows/geo-routing.yml) passes. It judges Valhalla only. OSRM and GraphHopper are printed beside it and never change the result.

| Exit | Meaning |
| --- | --- |
| 1 | An audited Valhalla route used a banned turn, went against a one-way street, used a way closed to cars, took a ferry, or crossed a river with no bridge or tunnel |
| 2 | The proof is missing, malformed or incomplete: a file is absent, a case never ran or has no route, repeats differ, a route was not audited or does not follow the map, or the map hash or [case counts](../../infra/geo-experimental/areas.json) differ |
| 0 | Every expected case ran and no audited rule was broken |

The workflow then reverses the same routes and requires exit 1, so a gate that stopped working also fails the run.

**Passing does not make a route legal.** The audit reads the same OpenStreetMap file as the router, so an error in the map is invisible to it. It does not check restrictions through a middle road, timed or conditional rules, private roads, `permit` tags on ordinary streets, vehicle size, or anything that OpenStreetMap lacks.

## Results and reproducibility

- `--suite live` selects routing, application validation and pending upstream fault cases. `--suite faults` selects direct loopback faults. `--suite all` selects both. Exit 1 indicates a failed grade or a repeated Huber result that changed. Exit 2 indicates invalid configuration or zero attempts for a required execution group. Exit 0 means the selected runnable cases passed. Check skipped and unexecuted counts separately before claiming coverage.
- Fixtures are sorted by ID. Entire warmup batches precede measured batches and repeat order is stable in the report. At concurrency greater than one, arrival and completion order depend on scheduling. Warmup rows are retained and failures affect exit status. Only measured rows contribute to statistics.
- JSON contains configuration, canonical selected fixture-set SHA-256, attempt rows, results by execution group and resource observations. CSV contains ordered attempt rows with the same metrics and JSON cells for structured data. Fixed observations serialize deterministically. Latencies and resource observations are measurements and vary between runs.
- Correctness is passed over passed plus failed. Latency uses nearest-rank p50/p95/p99 for graded successful routes, successful lookups and a separate rejection/error series, with sample counts. Elapsed time includes connection, response and validation. Requests use fresh connections. Warmup and concurrent scheduling should match across providers for comparable runs.
- On Linux, the harness reports its process CPU delta and RSS before and after the run. Optional `--provider-pid` captures the same for an accessible local provider process. These snapshots include warmups and other work the process did in the interval. They exclude children and do not measure peak RSS or per-request CPU. Resource evidence is unavailable if the PID cannot be read or the process changes.

## Independent reference and straight-line baseline

1. Before running the comparison, freeze the selected geographic area, PBF, ordered fixture IDs, pinned profiles, vehicle and routing policy, endpoint/snap rules, independent reference and method. Have the maintainer record error and coverage thresholds before opening benchmark results. Keep separate lists for route candidates, geographical assertions and expected rejections.
2. Survey or independently audit each selected trip's legal road path using the same intended pickup and drop-off. Freeze an evidence ledger keyed by directed fixture ID with the exact endpoint references, date, path/road segments, method, uncertainty, reviewer and provenance. Use a surveyed/calibrated distance or independently measured path. Record travel time from controlled drives at a declared regime and multiple repetitions, or derive free-flow time from independently reviewed segment speeds and junction assumptions. Report modeled free-flow and observed travel time separately. Use staff/synthetic trials and retain only reviewed synthetic endpoints and aggregate reference values.
3. Match the policy, route and endpoint treatment to the reference. Audit material path differences separately. A distance disagreement between two legal routes can reflect route choice, while agreeing engines may share map and speed errors. Keep route misses and unavailable references visible against the complete workload.
4. On a common set of matched trips, compute per-trip absolute distance and time errors against the independent measurements. Compare with a straight-line distance between original inputs and straight-line time using a fixed speed sourced independently and fixed before comparison. Publish p50/p95 absolute errors (m and s), denominators and optional signed bias and relative errors. Use the same reference IDs for both methods. Aggregate repeated benchmark responses within each trip before computing cross-trip quantiles. Publish counts for missing, failed, out-of-scope and ambiguous trips. There are no reference measurements or acceptance thresholds in this checkout.

## Endpoint and data safety

Endpoints are loopback by default. The benchmark maps `localhost` directly to IPv4 loopback, rejects DNS names, disables environment proxy use by connecting directly, blocks redirects and rejects known public service domains and public IP addresses. `--allow-private-staging` permits explicit RFC 1918 or IPv6 ULA literals for authorized staging. Verify ownership and use isolated egress rules. DNS resolution, DNS rebinding, redirect following and IP reassignment are SSRF risks. This tool avoids DNS and redirect destinations, but a private IP can still change ownership or forward requests. Never aim a local or private proxy at a public routing service.

Treat custom fixtures and operator metadata as trusted input. Results can contain precise synthetic route geometry, so use only synthetic pins and public landmarks. Keep results, PBF files and deployment manifests containing secrets outside Git. The harness stores no raw provider bodies.

Provider API references: [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/), [Valhalla response serializer](https://github.com/valhalla/valhalla/blob/master/src/tyr/route_serializer_valhalla.cc), [GraphHopper API](https://github.com/graphhopper/graphhopper/blob/master/docs/web/api-doc.md).

## Route choice, kerbside points and names

`route-choice.py` compares ways to ask Valhalla for routes under the balanced rule, prices them, and measures travel-time matrices. `kerb-points.py` proposes pickup points from map tags. `landmark-names.py` compares Photon with the landmark list. [Results and limits](../../docs/development/GEO02_PACKAGE_A_RESULTS.md).
