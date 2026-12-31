#!/usr/bin/env python3
"""Print every candidate route Valhalla offers for each pickup-point pair, for comparing fare rules offline.

One line per route: trip, request, position, metres, seconds, has_toll, dropped, cut_through_m.
Uses the same checks as route-choice.py. Prints point names, never coordinates.
"""
import importlib.util
import json
import sys
from pathlib import Path

from harness import bench

SPEC = importlib.util.spec_from_file_location("route_choice", Path(__file__).with_name("route-choice.py"))
rc = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rc)


def main(network, points, endpoint="http://127.0.0.1:18002"):
    network = rc.roads.Network(json.loads(Path(network).read_text(encoding="utf-8")))
    points = json.loads(Path(points).read_text(encoding="utf-8"))
    engine = rc.Valhalla(endpoint, 10)
    for a in points:
        for b in points:
            if a == b:
                continue
            for name, extra in rc.REQUESTS.items():
                body = bench.route_request("valhalla", "auto", {"from": points[a], "to": points[b]})[2]
                try:
                    data, _ = engine.post("/route", {**body, "directions_type": "none", **extra})
                except (ValueError, bench.Rejected):
                    print("CAND", f"{a}>{b}", name, "failed")
                    continue
                for i, answer in enumerate([data, *data.get("alternates", [])]):
                    r = bench.normalize_route("valhalla", answer, {})
                    line = r["geometry"]["coordinates"]
                    checked = rc.roads.audit(network, line)
                    snap = max(bench.haversine_m(p, e) for p, e in zip((points[a], points[b]), r["snapped_endpoints"]))
                    dropped = bool(checked["violations"]) or checked["matched_share"] < 0.95 or snap > 50
                    print("CAND", f"{a}>{b}", name, i, r["metres"], r["travel_seconds"],
                          int(bool(answer["trip"]["summary"].get("has_toll"))), int(dropped),
                          rc.cut_through(network, line))


if __name__ == "__main__":
    main(*sys.argv[1:])
