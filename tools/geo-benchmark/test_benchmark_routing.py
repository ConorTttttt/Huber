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
PROVIDER_OPTIONS = [
    "--engine-version", "test", "--dataset-version", "test-map",
    "--pbf-sha256", MAP_SHA, "--profile-evidence", "test graph manifest",
]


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
            ("huber", {"ok": False, "error": {"code": "INVALID_QUERY", "message": "Missing query"}},
             "huber", "INVALID_QUERY"),
        ):
            with self.subTest(provider=provider), self.assertRaises(bench.Rejected) as caught:
                bench.response_data(provider, 400, json.dumps(payload))
            self.assertEqual((caught.exception.scope, caught.exception.code), (scope, code))
        for status, payload in (
            (200, {"ok": False, "error": {"code": "INVALID_QUERY", "message": "bad"}}),
            (400, {"ok": False, "error": {"code": "INVALID_QUERY", "message": ""}}),
            (400, {"ok": False, "error": {"code": "INVALID_QUERY", "message": "bad"}, "quote": {}}),
            (400, {"ok": 0, "error": {"code": "INVALID_QUERY", "message": "bad"}}),
            (503, {"error": {"code": "UPSTREAM_UNAVAILABLE", "message": "bad"}}),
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
        self.assertEqual(requests["huber"][2]["profile"], "car")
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
        huber = {**METADATA, "metres": 721, "travel_seconds": 43, "geometry": GEOMETRY,
                 "snapped_endpoints": POINTS}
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
            bench.normalize_route("huber", {**huber, "metres": Decimal("721.0")}, METADATA)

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
                code = "IDENTICAL_ENDPOINTS" if request["from"] == request["to"] else "OTHER"
                payload = json.dumps({"ok": False, "error": {"code": code, "message": "test"}}).encode()
                self.send_response(422)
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
                    "metadata": {**METADATA, "profile": "car"}, "max_snap_m": 250, "timeout": 1,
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
