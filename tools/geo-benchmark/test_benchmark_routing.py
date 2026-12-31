"""Unit and real-loopback integration tests; no external providers needed."""
import csv
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stdout
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).with_name("benchmark-routing.py")
SPEC = importlib.util.spec_from_file_location("benchmark_routing", SCRIPT)
bench = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = bench
SPEC.loader.exec_module(bench)

POINTS = bench.MOCK_POINTS
GEOMETRY = {"type": "LineString", "coordinates": POINTS}
MAP_SHA = "ab" * 32
METADATA = {"engine_version": "test", "dataset_version": "test-map", "pbf_sha256": MAP_SHA}
CONTRACT = bench.FIXTURES / "contract"
CONTRACT_SOURCE = bench.FIXTURES.parents[1] / "contracts" / "geo-02" / "fixtures"
GOOD = json.loads((CONTRACT / "positive.json").read_text())
BAD = json.loads((CONTRACT / "negative.json").read_text())
# Deployment metadata matching the provider block in the contract samples.
SAMPLE_METADATA = {
    "engine_version": GOOD["route_geojson"]["provider"]["software_version"],
    "dataset_version": GOOD["route_geojson"]["provider"]["map_dataset_version"],
    "pbf_sha256": MAP_SHA, "marketplace_id": "1",
}
PROVIDER_OPTIONS = [
    "--engine-version", "test", "--dataset-version", "test-map",
    "--pbf-sha256", MAP_SHA, "--profile-evidence", "test graph manifest",
]


def huber_route(metres, seconds):
    snaps = [{"point": {"lat": lat, "lon": lon}, "snap_distance_metres": 0} for lon, lat in POINTS]
    return {
        "marketplace_id": "1", "road_distance_metres": metres,
        "estimated_duration_seconds": seconds, "from_snap": snaps[0], "to_snap": snaps[1],
        "geometry": {"format": "geojson", "value": GEOMETRY}, "routing_profile": "auto",
        "provider": {"id": "recorded", "software_version": METADATA["engine_version"],
                     "map_dataset_version": METADATA["dataset_version"], "map_attribution": "Test"},
    }


class SafetyTests(unittest.TestCase):
    def test_loopback_and_private_allowlist(self):
        self.assertEqual(bench.endpoint("http://localhost:3000/base").address, "127.0.0.1")
        self.assertEqual(bench.endpoint("https://[::1]").port, 443)
        self.assertEqual(bench.endpoint("http://10.1.2.3", True).address, "10.1.2.3")
        self.assertEqual(bench.endpoint("http://[fc00::1]", True).address, "fc00::1")
        with patch.object(bench.socket, "getaddrinfo", side_effect=AssertionError("DNS forbidden")):
            for url in ("http://10.1.2.3", "http://private.example.test", "http://2130706433"):
                with self.subTest(url=url), self.assertRaises(ValueError):
                    bench.endpoint(url)

    def test_unsafe_urls_are_blocked_even_with_private_opt_in(self):
        for url in (
            "https://router.project-osrm.org.", "https://valhalla1.openstreetmap.de",
            "https://graphhopper.com/api/1", "http://8.8.8.8", "http://169.254.169.254",
            "http://[fe80::1%25eth0]", "http://[::ffff:127.0.0.1]", "http://0.0.0.0",
            "ftp://127.0.0.1", "http://hello@127.0.0.1", "http://127.0.0.1:0",
            "http://127.0.0.1:99999", "http://127.0.0.1?x=y", "http://127.0.0.1/#",
            "http://127.0.0.1/../v1", "http://127.0.0.1/%2F", "http://127.0.0.1\\x",
            "http://127.0.0.1\r\n",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                bench.endpoint(url, True)


class ParsingTests(unittest.TestCase):
    def test_polyline(self):
        example = "_p~iF~ps|U_ulLnnqC_mqNvxq" + chr(96) + "@"
        self.assertEqual(bench.decode_polyline(example, 5)["coordinates"],
                         [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]])
        self.assertEqual(bench.decode_polyline(example, 6)["coordinates"][0], [-12.02, 3.85])
        for malformed in ("", "?", "~", "\n", "~~~~~~~~???"):
            with self.subTest(value=malformed), self.assertRaises(ValueError):
                bench.decode_polyline(malformed, 5)

    def test_geojson_is_two_dimensional_valid_and_nondegenerate(self):
        self.assertEqual(bench.line_string(GEOMETRY), GEOMETRY)
        for bad in (
            {"type": "MultiLineString", "coordinates": [POINTS]}, None,
            {"type": "LineString", "coordinates": [POINTS[0]] * 2},
            {"type": "LineString", "coordinates": [[-2.8, 54, 3], POINTS[1]]},
            {"type": "LineString", "coordinates": [[-2.8, True], POINTS[1]]},
            {"type": "LineString", "coordinates": [[-2.8, 91], POINTS[1]]},
        ):
            with self.subTest(value=bad), self.assertRaises(ValueError):
                bench.line_string(bad)

    def test_metric_bounds_and_exact_rounding(self):
        self.assertEqual(bench.metric(Decimal("1.002"), 1000), (1002.0, 1002))
        self.assertEqual(bench.metric(Decimal("1.00000000000000000000000000001"))[1], 2)
        self.assertEqual(bench.metric(1, Decimal("0.001")), (0.001, 1))
        self.assertEqual(bench.metric(bench.U32_MAX, integer=True)[1], bench.U32_MAX)
        for value in (True, "50", 0, -1, float("nan"), float("inf"), 10**400, 2**32):
            with self.subTest(value=value), self.assertRaises(ValueError):
                bench.metric(value)
        with self.assertRaises(ValueError):
            bench.metric(1.0, integer=True)

    def test_error_grading_checks_namespace_code_and_http_status(self):
        expected = {"status": "rejected", "errors": [
            {"scope": "huber", "code": "INVALID_COORDINATES", "http_status": 400}
        ]}
        self.assertEqual(bench.grade(expected, "rejected", "huber", "INVALID_COORDINATES", 400),
                         "PASSED")
        for scope, code, status in (
            ("transport", "INVALID_COORDINATES", 400),
            ("huber", "INVALID_QUERY", 400),
            ("huber", "INVALID_COORDINATES", 500),
        ):
            self.assertEqual(bench.grade(expected, "rejected", scope, code, status), "FAILED")
        self.assertEqual(bench.grade(expected, "route"), "FAILED")

    def test_provider_native_rejections_and_huber_error_envelope(self):
        for provider, payload, scope, code in (
            ("osrm", {"code": "NoRoute"}, "provider", "NoRoute"),
            ("valhalla", {"error_code": 442}, "provider", "442"),
            ("graphhopper", {"hints": [{"details":
              "com.graphhopper.util.exceptions.ConnectionNotFoundException"}]},
             "provider", "ConnectionNotFoundException"),
            ("huber", {"error": {"code": "invalid_request"}}, "huber", "invalid_request"),
        ):
            with self.subTest(provider=provider), self.assertRaises(bench.Rejected) as caught:
                bench.response_data(provider, 400, json.dumps(payload))
            self.assertEqual((caught.exception.scope, caught.exception.code), (scope, code))
        for status, payload in (
            (200, {"error": {"code": "invalid_request"}}),
            (400, {"error": {"code": ""}}),
            (400, {"error": {"code": "invalid_request"}, "quote": {}}),
            (400, {"ok": False, "error": {"code": "invalid_request"}}),
            (503, {"error": {"code": "timeout"}}),
            (500, {"error": {"code": "provider_unavailable"}}),
        ):
            with self.subTest(payload=payload), self.assertRaises(bench.Rejected) as caught:
                bench.response_data("huber", status, json.dumps(payload))
            self.assertEqual(caught.exception.code, "INVALID_HUBER_ENVELOPE")

    def test_strict_json_rejects_duplicates_and_non_finite_constants(self):
        for body in (b'{"code":"NoRoute","code":"Ok"}', b'{"x":NaN}', b'{"x":Infinity}'):
            with self.subTest(body=body), self.assertRaises(bench.Rejected) as caught:
                bench.response_data("osrm", 200, body)
            self.assertEqual(caught.exception.code, "MALFORMED_JSON")

    def test_passenger_car_profile_request_mapping(self):
        params = dict(zip(("from", "to"), POINTS))
        requests = {p: bench.route_request(p, bench.profile_name(p, None), params)
                    for p in bench.PROFILES}
        self.assertIn("/route/v1/driving/-2.7988,54.0472;", requests["osrm"][1])
        self.assertEqual(requests["valhalla"][2]["costing"], "auto")
        self.assertEqual(requests["valhalla"][2]["locations"][0], {
            "lon": POINTS[0][0], "lat": POINTS[0][1], "type": "break"
        })
        self.assertEqual(requests["graphhopper"][2]["profile"], "car")
        self.assertEqual(requests["graphhopper"][2]["points"], POINTS)
        self.assertIs(requests["graphhopper"][2]["points_encoded"], False)
        self.assertEqual(requests["huber"][:2], ("POST", "/v1/geo/route"))
        self.assertNotIn("profile", requests["huber"][2])
        self.assertEqual(bench.profile_name("huber", None), "auto")
        self.assertEqual(bench.profile_name("huber", "taxi"), "taxi")
        with self.assertRaises(ValueError):
            bench.profile_name("huber", "car")
        self.assertEqual(bench.profile_name("graphhopper", "local_car"), "local_car")
        with self.assertRaises(ValueError):
            bench.profile_name("valhalla", "bicycle")
        with self.assertRaises(ValueError):
            bench.profile_name("osrm", "../../wrong")

    def test_success_response_mappings(self):
        osrm = bench.response_data("osrm", *bench.mock_response("slow-response"))
        gh = {"paths": [{"distance": Decimal("720.25"), "time": 42750, "points": GEOMETRY,
                         "snapped_waypoints": GEOMETRY}]}
        example = "_p~iF~ps|U_ulLnnqC_mqNvxq" + chr(96) + "@"
        valhalla = {"trip": {"status": 0, "units": "kilometers",
                             "summary": {"length": Decimal("0.72025"), "time": Decimal("42.75")},
                             "legs": [{"shape": example}],
                             "locations": [{"lat": 0, "lon": 0}, {"lat": 1, "lon": 1}]}}
        huber = huber_route(721, 43)
        for provider, payload in (("osrm", osrm), ("valhalla", valhalla),
                                  ("graphhopper", gh), ("huber", huber)):
            with self.subTest(provider=provider):
                result = bench.normalize_route(provider, payload, METADATA)
                self.assertEqual((result["metres"], result["travel_seconds"]), (721, 43))
                coords = result["geometry"]["coordinates"]
                self.assertEqual(result["snapped_endpoints"], [coords[0], coords[-1]])
        self.assertEqual(bench.normalize_route("graphhopper", gh, METADATA)["native_seconds"], 42.75)
        with self.assertRaises(bench.Rejected) as caught:
            bench.normalize_route("huber", huber, {**METADATA, "dataset_version": "different"})
        self.assertEqual(caught.exception.code, "MISSING_OR_MISMATCHED_METADATA")
        with self.assertRaises(bench.Rejected):
            bench.normalize_route("huber", {**huber, "road_distance_metres": Decimal("721.0")}, METADATA)

    def test_snap_boundary_order_and_missing_evidence(self):
        osrm = bench.response_data("osrm", *bench.mock_response("slow-response"))
        result = bench.normalize_route("osrm", osrm, {})
        params = {"from": [-2.7990, 54.0472], "to": POINTS[1]}
        offset = bench.haversine_m(params["from"], POINTS[0])
        bench.assert_route(result, params, {}, offset)
        with self.assertRaises(bench.Rejected) as caught:
            bench.assert_route(result, params, {}, offset - 0.001)
        self.assertEqual(caught.exception.code, "SNAP_DISTANCE_EXCEEDED")
        with self.assertRaises(bench.Rejected) as caught:
            bench.assert_route(result, {"from": POINTS[1], "to": POINTS[0]}, {}, 1e6)
        self.assertEqual(caught.exception.code, "SNAP_ENDPOINT_ORDER")
        with self.assertRaises(bench.Rejected) as caught:
            bench.assert_route({**result, "geometry": {
                "type": "LineString", "coordinates": POINTS[::-1]
            }}, {"from": POINTS[0], "to": POINTS[1]}, {}, 250)
        self.assertEqual(caught.exception.code, "GEOMETRY_ENDPOINT_ORDER")
        with self.assertRaises(bench.Rejected) as caught:
            bench.normalize_route("osrm", {**osrm, "waypoints": []}, {})
        self.assertEqual(caught.exception.code, "MISSING_SNAPPED_WAYPOINTS")


class ContractTests(unittest.TestCase):
    """The harness agrees with the contract samples, parsed as they would arrive over HTTP."""

    def read(self, payload, operation="route", metadata=None):
        metadata = {**SAMPLE_METADATA, **(metadata or {})}
        data = bench.response_data("huber", 200, json.dumps(payload), operation)
        if operation == "route":
            return bench.normalize_route("huber", data, metadata)
        return bench.normalize_lookup(operation, data, metadata)

    def assert_rejected(self, code, payload, **kwargs):
        with self.assertRaises(bench.Rejected) as caught:
            self.read(payload, **kwargs)
        self.assertEqual((caught.exception.scope, caught.exception.code),
                         ("response_validation", code))

    @unittest.skipUnless(CONTRACT_SOURCE.is_dir(), "contracts/geo-02 is not in this checkout")
    def test_sample_copies_match_the_contract(self):
        for name in ("positive.json", "negative.json"):
            self.assertEqual((CONTRACT / name).read_bytes(), (CONTRACT_SOURCE / name).read_bytes())

    def test_requests_match_valid_samples(self):
        for operation in bench.HUBER_REQUEST:
            sample = GOOD[operation + "_request"]
            params = {k: v for k, v in sample.items() if k != "marketplace_id"}
            variants = [params]
            if operation == "route":
                variants.append({k: [p["lon"], p["lat"]] for k, p in params.items()})
            for variant in variants:
                with self.subTest(operation=operation, params=variant):
                    self.assertEqual(
                        bench.route_request("huber", "auto", {
                            **variant, "operation": operation, "fault": "never sent"}),
                        ("POST", "/v1/geo/" + operation, sample))

    def test_valid_success_samples_are_accepted(self):
        params = GOOD["route_request"]
        shapes = []
        for name, profile in (("route_geojson", "auto"), ("route_polyline6", "taxi")):
            with self.subTest(name=name):
                route = self.read(GOOD[name], metadata={"profile": profile})
                self.assertEqual((route["metres"], route["travel_seconds"]), (5200, 840))
                self.assertEqual(route["reported_snap_distances_m"], [0, 3])
                bench.assert_route(route, params, {}, 3)
                with self.assertRaises(bench.Rejected) as caught:
                    bench.assert_route(route, params, {}, 2)
                self.assertEqual(caught.exception.code, "SNAP_DISTANCE_EXCEEDED")
                shapes.append(route["geometry"])
        self.assertEqual(*shapes)
        upper = {**GOOD["route_geojson"], "road_distance_metres": bench.U32_MAX}
        self.assertEqual(self.read(upper)["metres"], bench.U32_MAX)
        found = self.read(GOOD["search_result"], "search")
        self.assertEqual(found["results"][0]["point"], [-2.810456, 54.010123])
        bench.assert_lookup(found, GOOD["search_request"], {"min_results": 1})
        self.assertEqual(self.read(GOOD["reverse_result"], "reverse"), {"results": []})

    def test_error_table_and_envelopes_match_samples(self):
        self.assertEqual(
            {str(status): list(codes) for status, codes in bench.HUBER_ERRORS.items()},
            {status: [e["error"]["code"] for e in envelopes]
             for status, envelopes in GOOD["failures"].items()})
        for status, envelopes in GOOD["failures"].items():
            for envelope in envelopes:
                code = envelope["error"]["code"]
                for operation in bench.HUBER_REQUEST:
                    allowed = (status != "422" or operation == "route" or
                               code == "outside_service_area")
                    with self.subTest(code=code, operation=operation):
                        with self.assertRaises(bench.Rejected) as caught:
                            bench.response_data("huber", int(status), json.dumps(envelope), operation)
                        self.assertEqual(
                            (caught.exception.scope, caught.exception.code),
                            ("huber", code) if allowed else
                            ("response_validation", "INVALID_HUBER_ENVELOPE"))
        for envelope in BAD["error_envelopes"]:
            for status in (200, *bench.HUBER_ERRORS):
                with (self.subTest(envelope=envelope, status=status),
                      self.assertRaises(bench.Rejected) as caught):
                    bench.response_data("huber", status, json.dumps(envelope))
                self.assertEqual(caught.exception.code, "INVALID_HUBER_ENVELOPE")

    def test_invalid_identity_and_metric_samples_are_rejected(self):
        good = GOOD["route_geojson"]
        for value in BAD["marketplace_ids"]:
            with self.subTest(marketplace=value):
                self.assert_rejected("MISSING_OR_MISMATCHED_METADATA", {**good, "marketplace_id": value})
                with self.assertRaises(ValueError):
                    bench.marketplace_id(value)
        for value in ("0", "1", str(2**53 + 1), str(2**64 - 1)):
            self.assertEqual(bench.marketplace_id(value), value)
        for value in BAD["road_metrics"]:
            for field in ("road_distance_metres", "estimated_duration_seconds"):
                with self.subTest(field=field, value=value):
                    self.assert_rejected("INVALID_OR_MISSING_METRICS", {**good, field: value})
        for value in BAD["snap_metrics"]:
            with self.subTest(snap=value):
                self.assert_rejected("INVALID_SNAPPED_WAYPOINTS", {
                    **good, "to_snap": {**good["to_snap"], "snap_distance_metres": value}})
        for value in BAD["provider_numbers"]:
            with self.subTest(provider_number=value), self.assertRaises(ValueError):
                bench.metric(Decimal(value))

    def test_invalid_geometry_samples_are_rejected(self):
        good = GOOD["route_geojson"]
        for geometry in BAD["geometries"]:
            with self.subTest(geometry=geometry):
                self.assert_rejected("INVALID_GEOMETRY", {**good, "geometry": geometry})
        limit = bench.HUBER_MAX_POINTS
        for value in ("??", "~~~~~~????", "?" * (2 * limit + 2), "?" * (12 * limit + 1)):
            with self.subTest(length=len(value)), self.assertRaises(ValueError):
                bench.huber_geometry({"format": "polyline6", "value": value})
        self.assertEqual(
            len(bench.huber_geometry({"format": "polyline6", "value": "?" * (2 * limit)})), limit)
        self.assert_rejected("GEOMETRY_ENDPOINT_MISMATCH", {
            **good, "geometry": {"format": "polyline6", "value": BAD["mislabeled_polyline5"]}})
        swapped = [p[::-1] for p in good["geometry"]["value"]["coordinates"]]
        self.assert_rejected("GEOMETRY_ENDPOINT_MISMATCH", {**good, "geometry": {
            "format": "geojson", "value": {"type": "LineString", "coordinates": swapped}}})

    def test_incomplete_and_mismatched_responses_are_rejected(self):
        for name, operation in (("route_geojson", "route"), ("search_result", "search"),
                                ("reverse_result", "reverse")):
            good = GOOD[name]
            for field in good:
                with self.subTest(operation=operation, missing=field):
                    self.assert_rejected("INVALID_HUBER_ENVELOPE", {
                        k: v for k, v in good.items() if k != field}, operation=operation)
            self.assert_rejected("INVALID_HUBER_ENVELOPE", {**good, "fare": 0}, operation=operation)
            for field in good["provider"]:
                with self.subTest(operation=operation, provider=field):
                    self.assert_rejected("MISSING_OR_MISMATCHED_METADATA", {
                        **good, "provider": {k: v for k, v in good["provider"].items() if k != field}
                    }, operation=operation)
        # The deployment runs "auto", so another valid profile is still a mismatch.
        for profile in ("taxi", "walking"):
            self.assert_rejected("MISSING_OR_MISMATCHED_METADATA",
                                 {**GOOD["route_geojson"], "routing_profile": profile})
        match = GOOD["search_result"]["results"][0]
        for results in ([match] * 21, [{**match, "label": " "}], [{**match, "point": [-2.8, 54]}], None):
            with self.subTest(results=results):
                self.assert_rejected("INVALID_LOOKUP_RESULT",
                                     {**GOOD["search_result"], "results": results}, operation="search")

    def test_lookup_area_and_result_count(self):
        area = GOOD["search_request"]["area"]
        inside, outside = ({"point": p, "label": "x"} for p in ([-2.9, 54.0], [-2.91, 54.0]))
        bench.assert_lookup({"results": [inside]}, {"area": area}, {"max_results": 1})
        for results, limits, code in (
            ([outside], {}, "RESULT_OUTSIDE_AREA"),
            ([inside], {"min_results": 2}, "RESULT_COUNT"),
            ([inside], {"max_results": 0}, "RESULT_COUNT"),
        ):
            with self.subTest(limits=limits), self.assertRaises(bench.Rejected) as caught:
                bench.assert_lookup({"results": results}, {"area": area}, limits)
            self.assertEqual(caught.exception.code, code)

    def test_required_response_headers(self):
        bench.huber_headers(200, {"Cache-Control": "no-store"})
        bench.huber_headers(401, {"Cache-Control": "no-store", "WWW-Authenticate": "Test"})
        for status, headers, code in (
            (200, {}, "MISSING_NO_STORE"), (503, {"Cache-Control": "no-cache"}, "MISSING_NO_STORE"),
            (401, {"Cache-Control": "no-store"}, "MISSING_AUTH_CHALLENGE"),
        ):
            with self.subTest(status=status), self.assertRaises(bench.Rejected) as caught:
                bench.huber_headers(status, headers)
            self.assertEqual(caught.exception.code, code)

    def test_fixture_with_a_code_outside_the_contract_is_refused(self):
        case = next(c for c in bench.read_fixtures(bench.FIXTURES) if c["id"] == "geocode-empty")
        case["expected"]["errors"][0]["code"] = "INVALID_QUERY"
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "subset-cases.jsonl").write_text(json.dumps(case))
            with self.assertRaisesRegex(ValueError, "not in the GEO-02 contract"):
                bench.read_fixtures(Path(directory))

    def test_samples_over_loopback_http(self):
        """A double that serves the samples. It is not a Huber adapter."""
        requests = {}

        class FacadeDouble(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                operation = self.path.removeprefix("/v1/geo/")
                requests[operation] = body
                name = "route_geojson" if operation == "route" else operation + "_result"
                payload = json.dumps(GOOD[name]).encode()
                self.send_response(200)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *_args):
                pass

        base = {"category": "contract", "layer": "application_validation", "assertions": {},
                "description": "x", "coordinate_provenance": "contract sample",
                "metrics_verification": "not_applicable", "empirical_required": False}
        with (ThreadingHTTPServer(("127.0.0.1", 0), FacadeDouble) as server,
              tempfile.TemporaryDirectory() as directory):
            threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05},
                             daemon=True).start()
            cases = [{**base, "id": f"sample-{operation}", "params": {
                **{k: v for k, v in GOOD[operation + "_request"].items() if k != "marketplace_id"},
                "operation": operation,
            }, "expected": {"status": "route" if operation == "route" else "lookup"}}
                for operation in bench.HUBER_REQUEST]
            cases[0]["layer"] = "routing_engine"
            for key in ("from", "to"):  # Routing cases use positions shared with native providers.
                cases[0]["params"][key] = [cases[0]["params"][key][k] for k in ("lon", "lat")]
            Path(directory, "contract-cases.jsonl").write_text("\n".join(map(json.dumps, cases)))
            out, csv_path = (Path(directory, name) for name in ("out.json", "out.csv"))
            try:
                code = bench.main([
                    "--fixtures", directory, "--provider", "huber", "--runs", "2",
                    "--endpoint", f"http://127.0.0.1:{server.server_port}",
                    "--engine-version", "1.0", "--dataset-version", "synthetic-1",
                    "--pbf-sha256", MAP_SHA, "--profile-evidence", "contract sample",
                    "--json", str(out), "--csv", str(csv_path),
                ])
            finally:
                server.shutdown()
            report = json.loads(out.read_text())
            self.assertEqual(len(csv_path.read_text().splitlines()), 7)
        self.assertEqual(code, 0, report["rows"])
        self.assertEqual(report["summary"]["counts"]["PASSED"], 6)
        self.assertEqual(report["summary"]["successful_lookup_latency_ms"]["samples"], 4)
        self.assertEqual(report["summary"]["repeatability"]["stable_cases"], 3)
        self.assertEqual(requests, {op: GOOD[op + "_request"] for op in bench.HUBER_REQUEST})


class RunTests(unittest.TestCase):
    def cli(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), *args], capture_output=True,
                              text=True, timeout=15)

    def test_fixture_counts_and_deterministic_order(self):
        cases = bench.read_fixtures(bench.FIXTURES)
        self.assertEqual([c["id"] for c in cases], sorted({c["id"] for c in cases}))
        trips = [c for c in cases if c["category"] == "valid_road_routing"]
        self.assertEqual(len(trips), 110)
        self.assertEqual(len({json.dumps(c["params"], sort_keys=True) for c in trips}), 110)
        self.assertTrue(all(c["params"]["from"] != c["params"]["to"] for c in trips))
        self.assertTrue(all(c["metrics_verification"] == "unmeasured" for c in trips))
        boundary = json.loads((bench.FIXTURES / "service-area.json").read_text())
        self.assertEqual(boundary["status"], "unresolved")
        self.assertIsNone(boundary["geometry"])

    def test_absent_provider_is_unexecuted_and_exits_nonzero(self):
        result = self.cli("--suite", "live")
        self.assertEqual(result.returncode, 2, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["summary"]["attempted"], 0)
        self.assertGreater(report["summary"]["counts"]["UNEXECUTED"], 0)

    def test_missing_provider_metadata_is_configuration_failure(self):
        for flag, message in (("--engine-version", "engine-version"),
                              ("--dataset-version", "dataset-version"),
                              ("--pbf-sha256", "pbf-sha256"), ("--profile-evidence", "profile-evidence")):
            options = [x for pair in zip(PROVIDER_OPTIONS[::2], PROVIDER_OPTIONS[1::2])
                       if pair[0] != flag for x in pair]
            result = self.cli("--provider", "osrm", *options)
            self.assertEqual(result.returncode, 2)
            self.assertIn(message, result.stderr)
        self.assertEqual(self.cli("--endpoint", "http://127.0.0.1:9999").returncode, 2)
        self.assertEqual(self.cli("--timeout", "1e308").returncode, 2)

    def test_empty_selected_suite_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as directory:
            route = (bench.FIXTURES / "route-cases.jsonl").read_text().splitlines()[0]
            Path(directory, "subset-cases.jsonl").write_text(route)
            result = self.cli("--fixtures", directory, "--suite", "faults")
        self.assertEqual(result.returncode, 2)

    def test_direct_fault_suite_with_warmups_repeats_and_csv(self):
        with tempfile.TemporaryDirectory() as directory:
            out, csv_path = (Path(directory, name) for name in ("out.json", "out.csv"))
            result = self.cli("--suite", "faults", "--runs", "2", "--warmup", "1",
                              "--concurrency", "4", "--json", str(out), "--csv", str(csv_path))
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(out.read_text())
            rows = report["rows"]
            self.assertEqual(report["summary"]["counts"]["PASSED"], 28)
            self.assertEqual(report["summary"]["successful_route_latency_ms"]["samples"], 2)
            self.assertEqual(report["summary"]["rejection_or_error_latency_ms"]["samples"], 26)
            self.assertEqual(report["summary"]["repeatability"]["stable_cases"], 14)
            self.assertEqual(len(rows), 42)
            self.assertEqual([r["id"] for r in rows[:14]], sorted(r["id"] for r in rows[:14]))
            self.assertEqual(rows[0]["phase"], "warmup")
            timeout = next(r for r in rows if r["id"] == "mock-timeout")
            self.assertEqual((timeout["error_scope"], timeout["error_code"]), ("transport", "TIMEOUT"))
            self.assertTrue(all(r["fault_mode"] == "direct_transport" for r in rows))
            csv_rows = list(csv.DictReader(io.StringIO(csv_path.read_text())))
            self.assertEqual([r["id"] for r in csv_rows], [r["id"] for r in rows])
            self.assertEqual(len([r for r in csv_rows if r["metres"] == "721"]), 3)

    def test_failed_expectation_exits_one(self):
        case = next(c for c in bench.read_fixtures(bench.FIXTURES) if c["id"] == "mock-http-503")
        case["expected"]["errors"][0]["code"] = "HTTP_500"
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "subset-cases.jsonl").write_text(json.dumps(case) + "\n")
            result = self.cli("--fixtures", directory, "--suite", "faults")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(json.loads(result.stdout)["rows"][0]["error_code"], "HTTP_503")

    def test_reproducible_output_for_fixed_observations(self):
        rendered = []
        for _ in range(2):
            with (patch.object(bench, "process_snapshot", return_value=None),
                  redirect_stdout(io.StringIO()) as output):
                self.assertEqual(bench.main(["--suite", "live", "--concurrency", "4"]), 2)
            rendered.append(output.getvalue())
        self.assertEqual(*rendered)

    def test_redirect_is_not_followed(self):
        hits = []

        class Redirect(BaseHTTPRequestHandler):
            def do_GET(self):
                hits.append(self.path)
                self.send_response(302)
                self.send_header("Location", "/forbidden")
                self.end_headers()

            def log_message(self, *_args):
                pass

        with ThreadingHTTPServer(("127.0.0.1", 0), Redirect) as server:
            thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05})
            thread.start()
            try:
                with self.assertRaises(bench.Rejected) as caught:
                    bench.request(bench.endpoint(f"http://127.0.0.1:{server.server_port}"),
                                  "GET", "/redirect", None, 1, {})
                self.assertEqual(caught.exception.code, "REDIRECT_BLOCKED")
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(hits, ["/redirect"])

    def test_huber_http_rejection_only_grades_application_case(self):
        class AdapterDouble(BaseHTTPRequestHandler):
            def do_POST(self):
                request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                code = "identical_endpoints" if request["from"] == request["to"] else "no_route"
                payload = json.dumps({"error": {"code": code}}).encode()
                self.send_response(422)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *_args):
                pass

        cases = bench.read_fixtures(bench.FIXTURES)
        case = next(c for c in cases if c["id"] == "identical-dalton")
        upstream = next(c for c in cases if c["id"] == "upstream-timeout")
        with ThreadingHTTPServer(("127.0.0.1", 0), AdapterDouble) as server:
            thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05})
            thread.start()
            try:
                config = {
                    "provider": "huber", "endpoint": bench.endpoint(f"http://127.0.0.1:{server.server_port}"),
                    "metadata": {**METADATA, "profile": "auto"}, "max_snap_m": 250, "timeout": 1,
                }
                self.assertEqual(bench.run_case(case, "measured", 1, config, None)["outcome"], "PASSED")
                self.assertEqual(bench.run_case(upstream, "measured", 1, config, None)["outcome"],
                                 "UNEXECUTED")
                config["provider"] = "osrm"
                self.assertEqual(bench.run_case(case, "measured", 1, config, None)["outcome"], "SKIPPED")
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
