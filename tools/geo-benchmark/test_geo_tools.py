"""Tests for the road extract, route audit, comparison, geocoding and contract export tools."""
import copy
import hashlib
import importlib.util
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
import zlib
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


(roads, auditor, compare, geocoding, export, road_cases, cartociudad, choice, kerb, names, gate) = map(load, (
    "osm_roads", "audit-routes", "compare-runs", "benchmark-geocoding", "export-contract",
    "road-cases", "cartociudad-ledger", "route-choice", "kerb-points", "landmark-names", "legality-gate"))
bench = export.bench

# A fictional grid far from any real road. A left turn at node 2 is banned, 6 to 5 is one way.
NODES = {1: (10, 10), 2: (10.004, 10), 3: (10.008, 10), 5: (10.004, 10.004), 6: (10.008, 10.004),
         8: (10.004, 9.996)}
WAYS = {10: ([1, 2], {}), 11: ([2, 3], {}), 12: ([2, 5], {}), 13: ([3, 6], {}),
        14: ([6, 5], {"oneway": "yes"}), 15: ([8, 2], {"highway": "footway"})}


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    return bytes([*out, n])


def field(number, value):
    if isinstance(value, int):
        return varint(number << 3) + varint(value)
    return varint(number << 3 | 2) + varint(len(value)) + value


def zigzag(n):
    return n * 2 if n >= 0 else -n * 2 - 1


def deltas(values):
    return b"".join(varint(zigzag(b - a)) for a, b in zip([0, *values], values))


def write_pbf(path):
    strings = [""]

    def index(text):
        if text not in strings:
            strings.append(text)
        return strings.index(text)

    def tagged(identifier, tags):
        return (field(1, identifier) + field(2, b"".join(varint(index(k)) for k in tags)) +
                field(3, b"".join(varint(index(v)) for v in tags.values())))

    dense = field(1, deltas(list(NODES)))
    for number, axis in ((8, 1), (9, 0)):
        dense += field(number, deltas([round(p[axis] * 1e7) for p in NODES.values()]))
    ways = b"".join(field(3, tagged(w, {"highway": "residential", **tags}) + field(8, deltas(nodes)))
                    for w, (nodes, tags) in WAYS.items())

    def restriction(identifier, kind, extra):
        return field(4, tagged(identifier, {"type": "restriction", "restriction": kind, **extra}) +
                     field(8, b"".join(varint(index(r)) for r in ("from", "via", "to"))) +
                     field(9, deltas([10, 2, 12])) + field(10, bytes([1, 0, 1])))

    relations = (restriction(20, "no_left_turn", {}) +
                 restriction(21, "no_left_turn", {"except": "bus;motorcar"}))
    groups = [field(2, dense), ways, relations]
    table = b"".join(field(1, s.encode()) for s in strings)
    data = zlib.compress(field(1, table) + b"".join(field(2, g) for g in groups))
    blob = field(3, data)
    header = field(1, b"OSMData") + field(3, len(blob))
    path.write_bytes(struct.pack(">I", len(header)) + header + blob)


def line(*nodes):
    return [list(NODES[n]) for n in nodes]


class RoadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as directory:
            pbf = Path(directory, "grid.osm.pbf")
            write_pbf(pbf)
            cls.data = json.loads(json.dumps(roads.extract(pbf)))
            cls.clipped = roads.extract(pbf, (10.0, 9.9, 10.001, 10.1))
        cls.network = auditor.Network(cls.data)

    def kinds(self, *nodes):
        result = auditor.audit(self.network, line(*nodes))
        return [v["kind"] for v in result["violations"]], result["matched_share"]

    def test_extract_reads_ways_nodes_and_applicable_restrictions(self):
        self.assertEqual({int(k): v["nodes"] for k, v in self.data["ways"].items()},
                         {k: v[0] for k, v in WAYS.items()})
        for n, position in NODES.items():
            for got, want in zip(self.data["nodes"][str(n)], position):
                self.assertAlmostEqual(got, want, places=7)
        self.assertEqual(self.data["restrictions"], [
            {"id": 20, "kind": "no_left_turn", "via": 2, "from": [10], "to": [12]}])
        self.assertEqual(list(self.clipped["ways"]), ["10"])

    def test_legal_route_is_clean_and_fully_matched(self):
        self.assertEqual(self.kinds(1, 2, 3, 6, 5), ([], 1.0))

    def test_each_violation_is_found(self):
        self.assertEqual(self.kinds(1, 2, 5), (["forbidden_turn"], 1.0))
        self.assertEqual(self.kinds(2, 5, 6), (["against_oneway"], 1.0))
        self.assertEqual(self.kinds(8, 2, 3), (["closed_to_cars"], 1.0))

    def test_partial_ends_and_unknown_geometry(self):
        start, end = [10.002, 10], [10.008, 10.002]
        result = auditor.audit(self.network, [start, *line(2, 3), end])
        self.assertEqual((result["violations"], result["matched_share"]), ([], 1.0))
        result = auditor.audit(self.network, [[10.006, 10.004], *line(6)])
        self.assertEqual([v["kind"] for v in result["violations"]], ["against_oneway"])
        for ends, kinds in (([[10.007, 10.004], [10.005, 10.004]], []),
                            ([[10.005, 10.004], [10.007, 10.004]], ["against_oneway"])):
            result = auditor.audit(self.network, ends)
            self.assertEqual(([v["kind"] for v in result["violations"]], result["matched_share"]),
                             (kinds, 1.0))
        # A shape that follows no road must lower the matched share, never look clean.
        self.assertEqual(self.kinds(1, 6)[1], 0)

    def test_only_restrictions_closures_and_directions(self):
        network = auditor.Network({**self.data, "restrictions": [
            {"id": 30, "kind": "only_straight_on", "via": 2, "from": [10], "to": [11]}]})
        self.assertEqual(len(auditor.audit(network, line(1, 2, 5))["violations"]), 1)
        self.assertEqual(auditor.audit(network, line(1, 2, 3))["violations"], [])
        for tags, closed in (({"highway": "footway"}, True), ({"highway": "service"}, False),
                             ({"highway": "footway", "motor_vehicle": "yes"}, False),
                             ({"highway": "primary", "motor_vehicle": "no"}, True),
                             ({"highway": "primary", "access": "no", "motorcar": "yes"}, False)):
            self.assertEqual(auditor.closed_to_cars(tags), closed, tags)
        for tags, sign in (({"oneway": "-1"}, -1), ({"junction": "roundabout"}, 1),
                           ({"highway": "motorway", "oneway": "no"}, 0), ({}, 0)):
            self.assertEqual(auditor.direction(tags), sign, tags)

    def test_ferries_and_rivers(self):
        def kinds(tags, rivers):
            ways = {**self.data["ways"], "11": {"nodes": [2, 3], "tags": tags}}
            found = auditor.audit(auditor.Network({**self.data, "ways": ways, "rivers": rivers}), line(1, 2, 3))
            return [v["kind"] for v in found["violations"]], found["river_crossings"]
        river, road = [[[10.006, 9.999], [10.006, 10.001]]], {"highway": "residential"}
        self.assertEqual(kinds({"route": "ferry"}, []), (["ferry"], 0))
        self.assertEqual(kinds(road, river), (["river_without_bridge"], 1))
        self.assertEqual(kinds({**road, "bridge": "yes"}, river), ([], 1))
        self.assertEqual(kinds({**road, "tunnel": "no"}, river), (["river_without_bridge"], 1))
        self.assertEqual(kinds(road, [[[10.006, 10.001], [10.006, 10.002]]]), ([], 0))

    def test_an_end_piece_may_skip_vertices_on_a_straight_run(self):
        nodes = {**self.data["nodes"], "50": [10.002, 10], "51": [10.003, 10]}
        ways = {**self.data["ways"], "10": {"nodes": [1, 50, 51, 2], "tags": {"highway": "residential"}}}
        network = auditor.Network({**self.data, "nodes": nodes, "ways": ways})
        self.assertEqual(auditor.audit(network, [[10.001, 10], *line(2, 3)])["matched_share"], 1.0)
        network.nodes[50] = [10.002, 10.001]  # The skipped vertex is now 100 m off the line.
        self.assertLess(auditor.audit(network, [[10.001, 10], *line(2, 3)])["matched_share"], 1.0)

    def test_report_from_another_pbf_is_refused(self):
        with self.assertRaisesRegex(ValueError, "different PBF"):
            auditor.audit_report(self.network, {
                "configuration": {"metadata": {"pbf_sha256": "0" * 64}}, "rows": []})


def report(provider, metres, seconds):
    case = next(c for c in bench.read_fixtures(bench.FIXTURES)
                if c["id"] == "trip-dalton-sq-to-station")
    start, end = case["params"]["from"], case["params"]["to"]
    route = {"metres": metres, "travel_seconds": seconds, "native_metres": float(metres),
             "native_seconds": float(seconds), "snapped_endpoints": [start, end],
             "snap_distances_m": [0.0, 0.0],
             "geometry": {"type": "LineString", "coordinates": [start, end]}}
    metadata = {"pbf_sha256": "ab" * 32, "engine_version": "1.0", "dataset_version": "test-map"}
    row = {"id": case["id"], "phase": "measured", "layer": "routing_engine", "outcome": "PASSED",
           "observed_status": "route", "latency_ms": 5.0, "route": route, "provider": provider,
           "metadata": metadata, "error_scope": None, "error_code": None, "http_status": 200,
           "lookup": None, "observed_provider_metadata": {}}
    return {"configuration": {"provider": provider, "metadata": metadata,
                              "fixture_set_sha256": "cd" * 32},
            "by_execution": {"routing_engine": bench.summarize([row])}, "rows": [row]}


class CompareTests(unittest.TestCase):
    cases = bench.read_fixtures(bench.FIXTURES)

    def ledger(self, **entry):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "ledger.json")
            path.write_text(json.dumps({"references": [{"id": "trip-dalton-sq-to-station", **entry}]}))
            return compare.ledger_entries(path)

    def item(self, method, value):
        return {"method": method, "value": value, "date": "2027-01-01", "source": "unit test",
                "uncertainty": "none"}

    def test_accuracy_is_pending_without_measurements(self):
        result = compare.compare([report("osrm", 1000, 100), report("valhalla", 1100, 100)],
                                 {}, self.cases)
        for provider in result["providers"].values():
            for key in ("distance_error_m", "straight_line_error_m", "eta_error_s"):
                self.assertIn("pending", provider[key])
        pair = result["agreement_not_accuracy"]["osrm vs valhalla"]
        self.assertAlmostEqual(pair["distance_difference_percent"]["p50"], 200 * 100 / 2100)

    def test_ledger_errors_beside_straight_line(self):
        ledger = self.ledger(distance=self.item("odometer", 900), duration=self.item("timed_drive", 160))
        mine = compare.compare([report("osrm", 1000, 100)], ledger, self.cases)["providers"]["osrm"]
        self.assertEqual(mine["distance_error_m"]["absolute"]["p50"], 100)
        self.assertEqual(mine["eta_error_s"]["mean_signed"], -60)
        self.assertGreater(mine["straight_line_error_m"]["absolute"]["p50"], 100)

    def test_engine_output_is_not_a_reference(self):
        for field_name, method in (("distance", "valhalla"), ("duration", "routing_engine"),
                                   ("duration", "odometer")):
            with self.subTest(method=method), self.assertRaisesRegex(ValueError, "method"):
                self.ledger(**{field_name: self.item(method, 1)})
        with self.assertRaisesRegex(ValueError, "positive value"):
            self.ledger(distance={**self.item("odometer", 1), "source": " "})

    def test_mismatched_inputs_are_refused(self):
        other = report("valhalla", 1000, 100)
        other["configuration"] = {**other["configuration"], "metadata": {"pbf_sha256": "0" * 64}}
        for reports in ([report("osrm", 1, 1), other], [report("osrm", 1, 1)] * 2):
            with self.assertRaises(ValueError):
                compare.compare(reports, {}, self.cases)


class NetworkReferenceTests(unittest.TestCase):
    coords = [[-2.80, 54.05], [-2.80, 54.06]]
    on_path = {"way": 1, "point": [-2.80, 54.055], "within_m": 10}
    off_path = {"way": 2, "point": [-2.81, 54.055], "within_m": 10}

    def test_required_and_forbidden_ways(self):
        bench.assert_network(self.coords, {"must_pass_any": [self.off_path, self.on_path],
                                           "must_avoid": [self.off_path]})
        for reference, code in (({"must_pass_any": [self.off_path]}, "REQUIRED_WAY_NOT_USED"),
                                ({"must_avoid": [self.on_path]}, "FORBIDDEN_WAY_USED")):
            with self.assertRaises(bench.Rejected) as caught:
                bench.assert_network(self.coords, reference)
            self.assertEqual(caught.exception.code, code)

    def test_reference_is_bound_to_its_pbf(self):
        case = copy.deepcopy(next(c for c in CompareTests.cases if c["id"].startswith("trip-")))
        case["network_reference"] = {"pbf_sha256": "0" * 64, "evidence": "test",
                                     "must_pass_any": [self.on_path]}
        self.assertTrue(bench.valid_reference(case["network_reference"]))
        self.assertFalse(bench.valid_reference({**case["network_reference"], "pbf_sha256": "x"}))
        self.assertFalse(bench.valid_reference({**case["network_reference"], "typo": []}))
        config = {"provider": "osrm", "endpoint": bench.endpoint("http://127.0.0.1:1"),
                  "metadata": {"profile": "driving", "pbf_sha256": "1" * 64},
                  "timeout": 1, "max_snap_m": 250}
        self.assertEqual(bench.run_case(case, "measured", 1, config, None)["outcome"], "UNEXECUTED")


class ExportTests(unittest.TestCase):
    def test_message_has_the_contract_shape_and_rounds_snaps_up(self):
        source = report("osrm", 1000, 100)
        row = source["rows"][0]
        case = next(c for c in CompareTests.cases if c["id"] == row["id"])
        lon, lat = row["route"]["snapped_endpoints"][0]
        row["route"]["snapped_endpoints"][0] = [lon, lat + 0.00001]
        row["route"]["geometry"]["coordinates"][0] = [lon, lat + 0.00001]
        sent = export.message(row, case)["response"]
        self.assertEqual(sent["from_snap"]["snap_distance_metres"], 2)
        metadata = {**row["metadata"], "profile": "auto"}
        self.assertEqual(bench.normalize_route("huber", sent, metadata)["metres"], 1000)


class GeocodingTests(unittest.TestCase):
    area = {"west": -2.92, "south": 53.98, "east": -2.67, "north": 54.12}

    def feature(self, lon=-2.8, lat=54.05, **properties):
        return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                "properties": {"name": "Castle", **properties}}

    def test_labels_and_malformed_results(self):
        found = geocoding.contract_points({"type": "FeatureCollection", "features": [
            self.feature(housenumber="1", street="High Street", city="Castle", postcode="LA1")]})
        self.assertEqual(found[0][1], "Castle, 1 High Street, LA1")
        for data in ([], {"type": "FeatureCollection"},
                     {"type": "FeatureCollection", "features": [self.feature(lon=200)]},
                     {"type": "FeatureCollection", "features": [{**self.feature(), "properties": {}}]}):
            with self.assertRaises(bench.Rejected):
                geocoding.contract_points(data)

    def test_grading_reasons(self):
        here, far = ([-2.8, 54.05], "Castle"), ([-2.7, 54.05], "Other")
        case = {"near": [-2.8, 54.05], "within_m": 100}
        self.assertEqual(geocoding.check(case, self.area, [here, far]), 0)
        for spec, found, code in (
            (case, [far, here], "CORRECT_RESULT_NOT_FIRST"), (case, [far], "WRONG_PLACE"),
            (case, [], "NOT_FOUND"), ({"max_results": 0}, [here], "RESULT_COUNT"),
            ({"label_contains": "King"}, [here], "WRONG_FIRST_RESULT"),
            (case, [([0.0, 0.0], "x")], "RESULT_OUTSIDE_AREA"),
            ({"point": [-2.8, 54.05], "no_result_within_m": 5}, [here], "UNEXPECTED_RESULT"),
        ):
            with self.subTest(code=code), self.assertRaises(bench.Rejected) as caught:
                geocoding.check(spec, self.area, found)
            self.assertEqual(caught.exception.code, code)

    def test_run_over_loopback_keeps_places_out_of_the_report(self):
        feature = self.feature
        seen = []

        class Photon(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append(parse_qs(urlsplit(self.path).query))
                body = json.dumps({"type": "FeatureCollection", "features": [feature()]}).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_args):
                pass

        lookups = {"search_area": self.area,
                   "search": [{"id": "a", "text": "Castle", "near": [-2.8, 54.05], "within_m": 1}],
                   "reverse": [{"id": "b", "point": [-2.8, 54.05], "within_m": 1}]}
        with (ThreadingHTTPServer(("127.0.0.1", 0), Photon) as server,
              tempfile.TemporaryDirectory() as directory):
            threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05},
                             daemon=True).start()
            path = Path(directory, "lookups.json")
            path.write_text(json.dumps(lookups))
            options = ["--lookups", str(path), "--engine-version", "x", "--dataset-version", "y",
                       "--runs", "2", "--timeout", "2", "--endpoint"]
            with redirect_stdout(io.StringIO()) as output:
                code = geocoding.main([*options, f"http://127.0.0.1:{server.server_port}"])
            server.shutdown()
            with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                geocoding.main([*options, "https://photon.komoot.io"])
        self.assertEqual(code, 0, output.getvalue())
        self.assertEqual(seen[0]["bbox"], ["-2.92,53.98,-2.67,54.12"])
        self.assertNotIn("Castle", output.getvalue())

    def test_candidate_areas_are_experimental_and_count_the_corpus(self):
        data = json.loads((bench.FIXTURES / "candidate-service-areas.json").read_text())
        self.assertEqual(data["status"], "experimental_candidates")
        trips = [c["params"] for c in CompareTests.cases if c["category"] == "valid_road_routing"]
        inside = {c["id"]: sum(all(
            c["bbox"]["west"] <= p[k][0] <= c["bbox"]["east"] and
            c["bbox"]["south"] <= p[k][1] <= c["bbox"]["north"] for k in ("from", "to"))
            for p in trips) for c in data["candidates"]}
        self.assertEqual(inside, {"city": 90, "city-and-bay": 110})

    def test_tracked_lookups_are_well_formed(self):
        lookups = json.loads(geocoding.LOOKUPS.read_text())
        ids = [c["id"] for kind in ("search", "reverse") for c in lookups[kind]]
        self.assertEqual(len(ids), len(set(ids)))
        for case in lookups["search"]:
            self.assertTrue({"near", "label_contains", "max_results"} & set(case), case["id"])
            if "near" in case:
                bench.point(case["near"])
                self.assertIn("source", case)


class RoadCaseTests(unittest.TestCase):
    def network(self, **changes):
        """The fictional grid at half size, plus a road that joins nothing."""
        nodes = {str(n): [10 + (x - 10) / 2, 10 + (y - 10) / 2] for n, (x, y) in NODES.items()}
        nodes.update({"90": [10.01, 10.01], "91": [10.011, 10.01]})
        ways = {str(w): {"nodes": n, "tags": {"highway": "residential", **t}} for w, (n, t) in WAYS.items()}
        ways["90"] = {"nodes": [90, 91], "tags": {"highway": "residential"}}
        for way, tags in changes.items():
            ways[way.removeprefix("w")]["tags"].update(tags)
        return road_cases.roads.Network({"pbf_sha256": "0" * 64, "nodes": nodes, "ways": ways, "restrictions": [
            {"id": 20, "kind": "no_left_turn", "via": 2, "from": [10], "to": [12]}]})

    def test_each_case_has_an_illegal_shortcut(self):
        network = self.network()
        cases, available, groups = road_cases.build(network, (9, 9, 11, 11), [10.001, 10], 5)
        self.assertEqual(available, {"one_way_street": 1, "banned_turn": 1, "unreachable_point": 1})
        ends = {c["category"]: (c["params"]["from"], c["params"]["to"]) for c in cases}
        shortcuts = {"one_way_street": ("against_oneway", list(ends["one_way_street"])),
                     "banned_turn": ("forbidden_turn", [ends["banned_turn"][0], network.nodes[2],
                                                        ends["banned_turn"][1]])}
        for category, (kind, path) in shortcuts.items():
            found = road_cases.roads.audit(network, path)
            self.assertIn(kind, [v["kind"] for v in found["violations"]], category)
        self.assertEqual([len(g) for g in groups], [5, 1])

    def test_private_and_impossible_turns_are_left_out(self):
        for change in ({"w12": {"access": "private"}}, {"w12": {"oneway": "-1"}},
                       {"w10": {"oneway": "-1"}}):
            available = road_cases.build(self.network(**change), (9, 9, 11, 11), [10.001, 10], 5)[1]
            self.assertEqual(available["banned_turn"], 0, change)


class LedgerTests(unittest.TestCase):
    ENDS = [[-120.2, 38.5], [-126.453, 43.252]]
    ANSWER = {"found": "true", "distance": "1234.5", "geom": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"}

    def test_reference_needs_matching_ends(self):
        self.assertEqual(cartociudad.decode(self.ANSWER["geom"]), [self.ENDS[0], [-120.95, 40.7], self.ENDS[1]])
        self.assertEqual(cartociudad.reference(self.ANSWER, self.ENDS, 50)[0], (1234.5, 0.0))
        self.assertIsNone(cartociudad.reference(self.ANSWER, self.ENDS[::-1], 50)[0])
        self.assertIsNone(cartociudad.reference({"found": "false"}, self.ENDS, 50)[0])

    def test_ledger_is_accepted_by_the_comparison(self):
        row = report("valhalla", 1000, 100)
        original, cartociudad.fetch = cartociudad.fetch, lambda ends: {**self.ANSWER, "geom": self.encoded}
        self.addCleanup(setattr, cartociudad, "fetch", original)
        self.encoded = self.ANSWER["geom"]
        row["rows"][0]["route"]["snapped_endpoints"] = self.ENDS
        with tempfile.TemporaryDirectory() as directory, redirect_stdout(io.StringIO()):
            source, ledger = Path(directory, "r.json"), Path(directory, "l.json")
            source.write_text(json.dumps(row))
            self.assertEqual(cartociudad.main([str(source), "--pause", "0", "--out", str(ledger)]), 0)
            entries = compare.ledger_entries(ledger)
        self.assertEqual([e["distance"]["value"] for e in entries.values()], [1234.5])


class ValenciaTests(unittest.TestCase):
    AREAS = json.loads((HERE.parents[1] / "infra/geo-experimental/areas.json").read_text(encoding="utf-8"))

    def test_corpus_is_separate_and_inside_the_index(self):
        area = self.AREAS["valencia"]
        west, south, east, north = area["bounds"]
        directory = HERE.parents[1] / area["fixtures"]
        cases = bench.read_fixtures(directory)
        trips = [c for c in cases if c["category"] == "valid_road_routing"]
        self.assertEqual(len(trips), 240)
        for case in trips:
            for lon, lat in case["params"].values():
                self.assertTrue(west <= lon <= east and south <= lat <= north, case["id"])
        self.assertFalse({c["id"] for c in cases} & {c["id"] for c in bench.read_fixtures(bench.FIXTURES)})
        lookups = json.loads((directory / "geocoding-lookups.json").read_text(encoding="utf-8"))
        self.assertEqual(list(lookups["search_area"].values()), area["bounds"])

    def test_every_area_is_pinned(self):
        for name, area in self.AREAS.items():
            for source in (area["map"], area["photon"]):
                self.assertRegex(source["sha256"], "^[0-9a-f]{64}$", name)
                self.assertTrue(source["url"].startswith("https://"), name)


class RouteChoice(unittest.TestCase):
    def test_takes_the_shortest_route_within_the_time_limit(self):
        def route(metres, seconds):
            return {"metres": metres, "seconds": seconds}
        fastest, balanced, slow = route(3165, 291), route(3109, 323), route(2000, 335)
        self.assertEqual(choice.choose([fastest, balanced, slow]), balanced)
        self.assertEqual(choice.choose([slow, balanced]), slow)  # The limit follows the fastest offered.
        self.assertEqual(choice.choose([route(1000, 100), route(900, 115)])["seconds"], 115)  # Inclusive.
        self.assertEqual(choice.choose([route(1000, 100), route(900, 116)])["seconds"], 100)
        self.assertEqual(choice.choose([route(900, 110), route(900, 100)])["seconds"], 100)

    def test_fare_matches_the_shared_fixture_and_can_rise(self):
        shared = json.loads((HERE.parents[1] / "fixtures" / "lancaster.json").read_text())
        sheet = shared["sheet"]
        self.assertEqual(choice.fare(sheet, 5200, 840), shared["fare"]["total"])
        self.assertEqual((choice.fare(sheet, 3165, 291), choice.fare(sheet, 3109, 323)), (810, 814))

    def test_cut_through_ignores_the_ends_of_a_trip(self):
        def way(nodes, **tags):
            return {"nodes": nodes, "tags": tags}
        private, street = {"highway": "service", "access": "private"}, {"highway": "residential"}
        network = choice.roads.Network({
            "pbf_sha256": "x", "restrictions": [], "nodes": {str(i): [i / 1000, 0] for i in range(1, 7)},
            "ways": {"1": way([1, 2], **private), "2": way([2, 3], **street), "3": way([3, 4], **private),
                     "4": way([4, 5], **street), "5": way([5, 6], **private)}})
        self.assertAlmostEqual(choice.cut_through(network, [[i / 1000, 0] for i in range(1, 7)]), 111, delta=1)
        self.assertEqual(choice.cut_through(network, [[i / 1000, 0] for i in range(1, 4)]), 0)


class KerbPoints(unittest.TestCase):
    def test_proposes_only_streets_open_to_cars(self):
        nodes = {"1": [0, 0], "2": [0.001, 0], "3": [0, 0.0002], "4": [0.001, 0.0002],
                 "5": [0, 0.001], "6": [0.001, 0.001]}
        named = {"highway": "residential", "name": "Open"}
        ways = {"1": {"nodes": [1, 2], "tags": {"highway": "residential", "name": "Shut", "motor_vehicle": "permit"}},
                "2": {"nodes": [3, 4], "tags": {"highway": "pedestrian", "name": "Square"}},
                "3": {"nodes": [5, 6], "tags": named}}
        found = kerb.propose({"nodes": nodes, "ways": ways}, {"here": [0.0005, 0]}, [])["here"]
        self.assertEqual([(f["way"], f["point"]) for f in found], [(3, [0.0005, 0.001])])


class LandmarkNames(unittest.TestCase):
    LIST = [{"id": "arts", "names": {"en": ["City of Arts and Sciences"], "ca": ["Ciutat de les Arts"]}},
            {"id": "port", "names": {"es": ["Puerto de Valencia"], "ca": ["Port de València"]}}]

    def test_ignores_accents_and_case_but_not_other_places(self):
        self.assertEqual(names.find(self.LIST, "port de valencia"), ["port"])
        self.assertEqual(names.find(self.LIST, "CITY OF ARTS"), ["arts"])
        for other in ("port", "Port Street", "Calle Mayor", ""):
            self.assertEqual(names.find(self.LIST, other), [])


class LogCheckTests(unittest.TestCase):
    """measure.py's search for trip positions in an engine's log."""

    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "measure", HERE.parents[1] / "infra" / "geo-experimental" / "measure.py")
        self.measure = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.measure)

    def found(self, log):
        self.measure.run = lambda *_: SimpleNamespace(stdout=log, stderr="")
        with redirect_stderr(io.StringIO()) as shown:
            found = self.measure.coordinates_in_logs("container")
        self.assertNotRegex(shown.getvalue(), "[1-9]")
        return found

    def test_times_are_not_positions(self):
        # Benchmark pins are at latitudes 39.5 and 39.47.
        for log in ("2026/12/31 23:20:39.512345 [ANALYTICS] POST /route", "took 39.5 s",
                    "INFO [2027-01-01 00:31:39,478] PrepareContractionHierarchies: t(total):  39.51,  t(period):  39.47"):
            with self.subTest(log):
                self.assertFalse(self.found(log))

    def test_every_pin_is_found(self):
        pins = json.loads((self.measure.FIXTURES / "pins.json").read_text())
        for name, (lon, lat) in pins.items():
            for log in (f'23:20:01.000001 {{"lat":{lat},"lon":{lon}}}', f"GET /route/v1/driving/{lon},{lat};0,0",
                        f"GET /route?point={lat}%2C{lon}", f"23:20:39.512,{lat},{lon}", f"23:20:39,{lat},{lon}"):
                with self.subTest(name, log=log):
                    self.assertTrue(self.found(log))

    def test_a_finding_fails_the_run(self):
        self.measure.run = lambda *_: SimpleNamespace(stdout=json.dumps({"services": {"photon": {
            "volumes": [{"target": "/jars", "source": "/state/jars"}]}}}), stderr="")
        for leaked in (False, True):
            self.measure.measure = lambda *_, leaked=leaked: {"coordinates_in_logs": leaked}
            with self.subTest(leaked), tempfile.TemporaryDirectory() as out, \
                    patch.object(sys, "argv", ["measure.py", "valhalla", "--out", out]), \
                    redirect_stdout(io.StringIO()):
                self.assertEqual(self.measure.main(), int(leaked))


class LegalityGateTests(unittest.TestCase):
    """Deliberately broken routes and evidence, through the real audit and the real gate."""
    SHA = "0" * 64
    LEGAL = {"one-way-street-001": line(2, 5), "banned-turn-001": line(1, 2, 3), "unreachable-point-001": None}

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name)
        cases = [road_cases.case(kind, 1, [10.0, 10.0], [10.01, 10.0], "test", "test", **extra) for kind, extra in (
            ("one_way_street", {}), ("banned_turn", {}), ("unreachable_point", {"expected": {
                "status": "rejected", "errors": [{"scope": "provider", "code": "442"}]}}))]
        (self.home / "cases").mkdir()
        self.write("cases/legality-cases.jsonl", "".join(json.dumps(c) + "\n" for c in cases))
        self.areas = {"valencia": {"map": {"sha256": self.SHA}, "audited_cases": {
            "legality": {"one_way_street": 1, "banned_turn": 1, "unreachable_point": 1}}}}
        ways = {str(w): {"nodes": n, "tags": {"highway": "residential", **t}} for w, (n, t) in WAYS.items()}
        ways["16"] = {"nodes": [3, 8], "tags": {"route": "ferry"}}
        self.network = auditor.Network({
            "pbf_sha256": self.SHA, "nodes": {str(n): p for n, p in NODES.items()}, "ways": ways,
            "restrictions": [{"id": 20, "kind": "no_left_turn", "via": 2, "from": [10], "to": [12]}]})

    def write(self, name, content):
        (self.home / name).write_text(content if isinstance(content, str) else json.dumps(content))

    def report(self, provider, routes, runs=2):
        rows = [{"id": name, "phase": "measured", "layer": "routing_engine",
                 "route": coords and {"geometry": {"coordinates": coords}}}
                for _ in range(runs) for name, coords in routes.items()]
        return {"configuration": {"provider": provider, "metadata": {"pbf_sha256": self.SHA}}, "rows": rows}

    def run_gate(self, routes=None, report=None, audits=None, others=(), suites=("legality",)):
        report = report or self.report("valhalla", {**self.LEGAL, **(routes or {})})
        if audits is None:
            audits = [auditor.audit_report(self.network, r) for r in (report, *others)]
        self.write("areas.json", self.areas)
        self.write("valhalla-legality.json", report)
        self.write("audit-legality.json", audits)
        return self.rerun(suites)

    def rerun(self, suites=("legality",)):
        with redirect_stdout(io.StringIO()) as output:
            code = gate.main([str(self.home), "--areas", str(self.home / "areas.json"), "--compare", "graphhopper",
                              *(x for s in suites for x in ("--suite", f"{s}={self.home / 'cases'}"))])
        return code, output.getvalue()

    def test_legal_routes_pass_without_claiming_more(self):
        code, output = self.run_gate()
        self.assertEqual(code, 0, output)
        self.assertIn("not proof", output)

    def test_each_broken_rule_fails(self):
        for kind, path in {"forbidden_turn": line(1, 2, 5), "against_oneway": line(5, 6),
                           "closed_to_cars": line(8, 2), "ferry": line(3, 8)}.items():
            with self.subTest(kind):
                code, output = self.run_gate({"banned-turn-001": path})
                self.assertEqual(code, 1, output)
                self.assertIn(f'"kind": "{kind}"', output)

    def test_another_router_is_listed_and_does_not_decide(self):
        other = self.report("graphhopper", {**self.LEGAL, "banned-turn-001": line(1, 2, 5)})
        code, output = self.run_gate(others=[other])
        self.assertEqual(code, 0, output)
        self.assertIn("graphhopper legality (comparison only): 2 routes audited, routes with a violation "
                      "{'forbidden_turn': 1}", output)
        # Without an audit of the chosen router, a clean comparison proves nothing.
        self.assertEqual(self.run_gate(audits=[auditor.audit_report(self.network, other)])[0], 2)

    def test_incomplete_evidence_never_passes(self):
        good = self.report("valhalla", self.LEGAL)
        audit = auditor.audit_report(self.network, good)
        fewer = {k: v for k, v in self.LEGAL.items() if k != "banned-turn-001"}
        repeat = copy.deepcopy(good)
        repeat["rows"][-2]["route"]["geometry"]["coordinates"] = line(1, 2, 5)
        other_map = copy.deepcopy(good)
        other_map["configuration"]["metadata"]["pbf_sha256"] = "1" * 64
        lost = {**audit, "rows": audit["rows"][1:], "routes": 1}
        no_list = {**audit, "rows": [{k: v for k, v in r.items() if k != "violations"} for r in audit["rows"]]}
        for name, options in {
            "a case never ran": {"report": self.report("valhalla", fewer)},
            "a case has no route": {"routes": {"banned-turn-001": None}},
            "a repeat took an unaudited route": {"report": repeat},
            "the route leaves the map": {"routes": {"banned-turn-001": [[10.1, 10.1], [10.2, 10.2], [10.3, 10.3]]}},
            "the report is for another map": {"report": other_map, "audits": [audit]},
            "the audit is for another map": {"audits": [{**audit, "pbf_sha256": "1" * 64}]},
            "the audit is missing": {"audits": []}, "the audit is repeated": {"audits": [audit, audit]},
            "the audit is not a list": {"audits": {"rows": []}}, "the audit is cut short": {"audits": "[{"},
            "a route was not audited": {"audits": [lost]}, "a row has no result": {"audits": [no_list]},
            "totals hide a violation": {"audits": [{**audit, "routes_with": {"ferry": 1}}]},
            "an expected suite was skipped": {"suites": ("other",)},
        }.items():
            with self.subTest(name):
                code, output = self.run_gate(**options)
                self.assertEqual(code, 2, output)
        for missing in ("audit-legality.json", "valhalla-legality.json", "cases/legality-cases.jsonl", "areas.json"):
            with self.subTest(missing):
                self.assertEqual(self.run_gate()[0], 0)
                (self.home / missing).unlink()
                self.assertEqual(self.rerun()[0], 2)
                self.setUp()

    def test_a_smaller_case_list_fails(self):
        self.areas["valencia"]["audited_cases"]["legality"]["banned_turn"] = 2
        self.assertEqual(self.run_gate()[0], 2)

    def test_tracked_counts_match_the_tracked_cases(self):
        area = json.loads(gate.AREAS.read_text())["valencia"]
        gate.corpus(HERE.parents[1] / area["fixtures"], area["audited_cases"]["serial"])


class DatasetDownloadTests(unittest.TestCase):
    """setup.sh against stand-ins for curl, gh and docker. Nothing is downloaded."""
    GOOD = b"the pinned map"

    def fetch(self, publisher, retained=None, existing=None, **environment):
        """Exit status, output and installed bytes. None means that a source has nothing."""
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            for name in ("bin", "state/input"):
                (home / name).mkdir(parents=True)
            shutil.copy(HERE.parents[1] / "infra/geo-experimental/setup.sh", home)
            (home / "areas.json").write_text(json.dumps({"valencia": {"map": {
                "url": "https://example.invalid/valencia-261201.osm.pbf",
                "sha256": hashlib.sha256(self.GOOD).hexdigest()}}}))
            if publisher is not None:
                (home / "publisher").write_bytes(publisher)
            if retained is not None:
                with zipfile.ZipFile(home / "retained.zip", "w") as archive:
                    archive.writestr("valencia-261201.osm.pbf", retained)
            target = home / "state/input/valencia.osm.pbf"
            if existing is not None:
                target.write_bytes(existing)
            config = {"services": {"photon": {"volumes": [{"target": "/jars", "source": f"{home}/state/jars"}]}}}
            for name, body in {
                "docker": f"cat <<'J'\n{json.dumps(config)}\nJ",
                "curl": f'while [ "$1" != -o ]; do shift; done; cat "{home}/publisher" > "$2"',
                "gh": f'case "$2" in */zip) cat "{home}/retained.zip" ;; *name=geo02-valencia-map-'
                      f'{hashlib.sha256(self.GOOD).hexdigest()}*) [ ! -f "{home}/retained.zip" ] || echo 7 ;; *) exit 1 ;; esac',
            }.items():
                (home / "bin" / name).write_text(f"#!/bin/sh\n{body}\n")
                (home / "bin" / name).chmod(0o755)
            done = subprocess.run(
                ["bash", str(home / "setup.sh"), "fetch", "map"], capture_output=True, text=True, env={
                    "PATH": f"{home}/bin:{os.environ['PATH']}", "GITHUB_REPOSITORY": "example/example", **environment})
            self.assertEqual([p.name for p in target.parent.iterdir()], [target.name] if target.exists() else [])
            return done.returncode, done.stdout + done.stderr, target.read_bytes() if target.exists() else None

    def test_only_the_pinned_bytes_are_installed(self):
        newer = b"the January map"
        for name, options, source in (
            ("publisher", {"publisher": self.GOOD}, "from its publisher"),
            ("publisher deleted it", {"publisher": None, "retained": self.GOOD}, "retained artifact"),
            ("publisher replaced it", {"publisher": newer, "retained": self.GOOD}, "retained artifact"),
            ("copy only", {"publisher": self.GOOD, "retained": self.GOOD, "GEO_SOURCE": "retained"}, "retained artifact"),
            ("already here", {"publisher": None, "existing": self.GOOD}, "OK"),
        ):
            with self.subTest(name):
                code, output, installed = self.fetch(**options)
                self.assertEqual((code, installed), (0, self.GOOD), output)
                self.assertIn(source, output)

    def test_it_stops_without_the_pinned_bytes(self):
        newer = b"the January map"
        for name, options in (
            ("gone everywhere", {"publisher": None}), ("replaced", {"publisher": newer}),
            ("both wrong", {"publisher": newer, "retained": newer}),
            ("no copy", {"publisher": self.GOOD, "GEO_SOURCE": "retained"}),
        ):
            with self.subTest(name):
                code, output, installed = self.fetch(**options)
                self.assertEqual((code, installed), (3, None), output)
                self.assertIn("another\ndataset", output.lower())
        code, _, installed = self.fetch(publisher=self.GOOD, existing=newer)
        self.assertNotEqual(code, 0)
        self.assertEqual(installed, newer)


if __name__ == "__main__":
    unittest.main()
