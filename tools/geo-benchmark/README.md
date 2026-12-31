# GEO-02 routing benchmark

Python 3.10 or newer, standard library only. Run from the repository root. Use synthetic fixtures and local providers with the same Lancaster-region extract. The [fixture coverage and provenance report](../../fixtures/geo-02/README.md) describes which cases can run and which require more evidence.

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
  --provider osrm --endpoint http://127.0.0.1:5000 \
  --engine-version "$ENGINE_VERSION" --dataset-version "$DATASET_VERSION" \
  --profile-evidence "$PASSENGER_CAR_BUILD_MANIFEST_ID" \
  --pbf "$LANCASTER_PBF" --warmup 1 --runs 3 --concurrency 4 \
  --timeout 5 --max-snap-m 250 \
  --json /tmp/geo02-osrm.json --csv /tmp/geo02-osrm.csv
```

| Provider | Loopback default | Passenger-car selector | Response mapping |
| --- | --- | --- | --- |
| OSRM | `127.0.0.1:5000` | `driving`, with a car-profile graph | Route metres and seconds, full GeoJSON and ordered `waypoints[].location` |
| Valhalla | `127.0.0.1:8002` | `auto`, with kilometre units | Trip summary kilometres and seconds, polyline6 leg geometry, routed shape endpoints as snap evidence |
| GraphHopper | `127.0.0.1:8989` | `car`, with an equivalent car profile | Path metres and milliseconds, unencoded GeoJSON and `snapped_waypoints` |
| Huber (future) | `127.0.0.1:4319` | `car` | Versioned test envelope described below |

`--profile` can name a locally configured OSRM or GraphHopper passenger-car profile. In OSRM the path selector alone cannot establish the loaded graph profile. Record the image/build version, graph build options, profile source revision, access and turn restrictions, speed and weighting inputs and any custom model in the manifest referenced by `--profile-evidence`. Evaluate compatibility before comparing. Identical profile labels do not guarantee equivalent routing policies.

`--pbf` hashes the file with SHA-256. `--pbf-sha256` records a digest supplied from the graph build manifest. Engine and dataset versions are also operator-supplied for native providers. An OSRM response's optional `data_version` is recorded separately. For the Huber test envelope the returned engine version, dataset version and PBF digest must match the supplied deployment metadata. Verify the loaded dataset against the build manifest before comparing runs.

## Grading

- `PASSED` means the route met all applicable structural and snap assertions, or the response was rejected with exactly the expected error namespace, code and specified HTTP status.
- `FAILED` means an attempted case differed from its expectation. This includes HTTP 200 with malformed or incomplete content. The HTTP status and observed result are separate fields.
- `SKIPPED` means a deliberate layer mismatch, such as Huber validation with raw GraphHopper.
- `UNEXECUTED` means a prerequisite is missing, such as the Huber adapter, boundary decision or graph-reference evidence.

Native responses must have positive, finite metrics, a nondegenerate two-dimensional GeoJSON LineString in longitude–latitude order, and two ordered snap positions. Geometry endpoints must be within 2 m of their corresponding snap positions, and both snaps must be within the declared displacement limit of their input positions. The harness uses Haversine distance (mean Earth radius 6,371,008.8 m). The default 250 m is a structural benchmark limit for candidate anchors. Freeze or replace it before a comparison and record the chosen value. Equality passes. For Valhalla, native `trip.locations` can echo the request. The benchmark uses the first and last coordinates of the routed leg's polyline as evidence of routed endpoint positions and records that source. It cannot separately identify Valhalla's chosen correlation edges. Missing snap evidence fails.

Metrics use base units before conversion. Parse fractional JSON tokens as decimals, multiply kilometres by 1,000 or milliseconds by 0.001 as needed, and round upward to whole metres and seconds. Both ceiling values must fit positive unsigned 32-bit fields. Reports include base-unit values as floating-point for analysis and ceiling integers for reproducibility. This is benchmark normalization of published metrics. Providers can quantize their own response before it reaches the harness.

The future Huber HTTP shim is a benchmark interface pending the GEO-02 contract. `POST /v1/route` takes `from` and `to` as `[longitude, latitude]` plus `profile`. Validation fixtures also use `POST /v1/geocode/search` and `POST /v1/geocode/reverse`. A successful route must return HTTP 200 and `{"ok":true,"result":{...}}` with `metres`, `travel_seconds`, `geometry`, `snapped_endpoints`, `engine_version`, `dataset_version` and `pbf_sha256`. Integer metrics require JSON integer tokens. A rejection must return the fixture's HTTP 4xx/5xx status and exactly `{"ok":false,"error":{"code":"...","message":"..."}}`, with a nonblank message and no route or quote. Error codes in Huber fixtures are proposed and need reconciliation with the contract session. Use repeated runs to verify equality of metrics, geometry, snap evidence and codes for a fixed deployment.

## Results and reproducibility

- `--suite live` selects routing, application validation and pending upstream fault cases. `--suite faults` selects direct loopback faults. `--suite all` selects both. Exit 1 indicates a failed grade or a repeated Huber result that changed. Exit 2 indicates invalid configuration or zero attempts for a required execution group. Exit 0 means the selected runnable cases passed. Check skipped and unexecuted counts separately before claiming coverage.
- Fixtures are sorted by ID. Entire warmup batches precede measured batches and repeat order is stable in the report. At concurrency greater than one, arrival and completion order depend on scheduling. Warmup rows are retained and failures affect exit status. Only measured rows contribute to statistics.
- JSON contains configuration, canonical selected fixture-set SHA-256, attempt rows, results by execution group and resource observations. CSV contains ordered attempt rows with the same metrics and JSON cells for structured data. Fixed observations serialize deterministically. Latencies and resource observations are measurements and vary between runs.
- Correctness is passed over passed plus failed. Latency uses nearest-rank p50/p95/p99 for graded successful routes and a separate rejection/error series, with sample counts. Elapsed time includes connection, response and validation. Requests use fresh connections. Warmup and concurrent scheduling should match across providers for comparable runs.
- On Linux, the harness reports its process CPU delta and RSS before and after the run. Optional `--provider-pid` captures the same for an accessible local provider process. These snapshots include warmups and other work the process did in the interval. They exclude children and do not measure peak RSS or per-request CPU. Resource evidence is unavailable if the PID cannot be read or the process changes.

## Independent reference and straight-line baseline

1. Before running the comparison, freeze the selected geographic area, PBF, ordered fixture IDs, pinned profiles, vehicle and routing policy, endpoint/snap rules, independent reference and method. Have the maintainer record error and coverage thresholds before opening benchmark results. Keep separate lists for route candidates, geographical assertions and expected rejections.
2. Survey or independently audit each selected trip's legal road path using the same intended pickup and drop-off. Freeze an evidence ledger keyed by directed fixture ID with the exact endpoint references, date, path/road segments, method, uncertainty, reviewer and provenance. Use a surveyed/calibrated distance or independently measured path. Record travel time from controlled drives at a declared regime and multiple repetitions, or derive free-flow time from independently reviewed segment speeds and junction assumptions. Report modeled free-flow and observed travel time separately. Use staff/synthetic trials and retain only reviewed synthetic endpoints and aggregate reference values.
3. Match the policy, route and endpoint treatment to the reference. Audit material path differences separately. A distance disagreement between two legal routes can reflect route choice, while agreeing engines may share map and speed errors. Keep route misses and unavailable references visible against the complete workload.
4. On a common set of matched trips, compute per-trip absolute distance and time errors against the independent measurements. Compare with a straight-line distance between original inputs and straight-line time using a fixed speed sourced independently and fixed before comparison. Publish p50/p95 absolute errors (m and s), denominators and optional signed bias and relative errors. Use the same reference IDs for both methods. Aggregate repeated benchmark responses within each trip before computing cross-trip quantiles. Publish counts for missing, failed, out-of-scope and ambiguous trips. There are no reference measurements or acceptance thresholds in this checkout.

## Endpoint and data safety

Endpoints are loopback by default. The benchmark maps `localhost` directly to IPv4 loopback, rejects DNS names, disables environment proxy use by connecting directly, blocks redirects and rejects known public service domains and public IP addresses. `--allow-private-staging` permits explicit RFC 1918 or IPv6 ULA literals for authorized staging. Verify ownership and use isolated egress rules. DNS resolution, DNS rebinding, redirect following and IP reassignment are SSRF risks. This tool avoids DNS and redirect destinations, but a private IP can still change ownership or forward requests. Never aim a local or private proxy at a public routing service.

Treat custom fixtures and operator metadata as trusted input. Results can contain precise synthetic route geometry, so use only synthetic Lancaster locations. Keep results, PBF files and deployment manifests containing secrets outside Git. The harness stores no raw provider bodies.

Provider API references: [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/), [Valhalla response serializer](https://github.com/valhalla/valhalla/blob/master/src/tyr/route_serializer_valhalla.cc), [GraphHopper API](https://github.com/graphhopper/graphhopper/blob/master/docs/web/api-doc.md).
