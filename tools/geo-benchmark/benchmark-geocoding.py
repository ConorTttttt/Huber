#!/usr/bin/env python3
"""Measure a local Photon geocoder against fixed lookups. Standard library only.

Results are checked as Huber contract labelled points. Reports hold no returned address or
position, only the pass or fail reason, the distance and the latency.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

from harness import bench

LOOKUPS = bench.FIXTURES / "geocoding-lookups.json"
LIMIT = 5


def label(properties):
    """One line from Photon's address parts, without repeats."""
    street = " ".join(filter(None, (properties.get("housenumber"), properties.get("street"))))
    parts = [properties.get("name"), street, properties.get("district"),
             properties.get("city"), properties.get("postcode")]
    return ", ".join(dict.fromkeys(p for p in parts if p))


def contract_points(data):
    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        raise bench.Rejected("response_validation", "INCORRECT_RESPONSE_TYPE")
    try:
        found = []
        for feature in data["features"]:
            text = label(feature["properties"])
            if feature["geometry"]["type"] != "Point" or not text or len(text) > 512:
                raise ValueError("unusable feature")
            found.append((bench.point(feature["geometry"]["coordinates"]), text))
        return found
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise bench.Rejected("response_validation", "INVALID_LOOKUP_RESULT") from error


def check(case, area, found):
    """Return the first result's distance, or raise with the reason the case failed."""
    if any(not (area["west"] <= lon <= area["east"] and area["south"] <= lat <= area["north"])
           for (lon, lat), _ in found):
        raise bench.Rejected("assertion", "RESULT_OUTSIDE_AREA")
    origin = case.get("near") or case.get("point")
    distance = bench.haversine_m(origin, found[0][0]) if origin and found else None
    if "no_result_within_m" in case:
        if distance is not None and distance <= case["no_result_within_m"]:
            raise bench.Rejected("assertion", "UNEXPECTED_RESULT")
        return distance
    if not case.get("min_results", 0) <= len(found) <= case.get("max_results", LIMIT):
        raise bench.Rejected("assertion", "RESULT_COUNT")
    if case.get("max_results") == 0:
        return None
    if not found:
        raise bench.Rejected("assertion", "NOT_FOUND")
    names = case.get("label_any", [case.get("label_contains", "")])
    if not any(name.lower() in found[0][1].lower() for name in names):
        raise bench.Rejected("assertion", "WRONG_FIRST_RESULT")
    if "within_m" in case and distance > case["within_m"]:
        nearest = min(bench.haversine_m(origin, p) for p, _ in found)
        raise bench.Rejected("assertion", "CORRECT_RESULT_NOT_FIRST"
                             if nearest <= case["within_m"] else "WRONG_PLACE")
    return distance


def lookup(kind, case, area, endpoint, timeout):
    if kind == "search":
        box = ",".join(str(area[k]) for k in ("west", "south", "east", "north"))
        path = "/api?" + urlencode({"q": case["text"], "bbox": box, "limit": LIMIT, "lang": "en"})
    else:
        lon, lat = case["point"]
        path = "/reverse?" + urlencode({"lon": lon, "lat": lat, "limit": 1, "lang": "en"})
    row = {"id": case["id"], "kind": kind, "outcome": "FAILED", "reason": None, "distance_m": None}
    start = time.perf_counter_ns()
    try:
        status, raw = bench.request(endpoint, "GET", path, None, timeout, {})
        if status != 200:
            raise bench.Rejected("transport", f"HTTP_{status}")
        try:
            data = bench.strict_json(raw)
        except (ValueError, RecursionError) as error:
            raise bench.Rejected("response_validation", "MALFORMED_JSON") from error
        row["distance_m"] = check(case, area, contract_points(data))
        row["outcome"] = "PASSED"
    except bench.Rejected as error:
        row["reason"] = error.code
    row["latency_ms"] = (time.perf_counter_ns() - start) / 1e6
    return row


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", default="http://127.0.0.1:12322")
    parser.add_argument("--lookups", type=Path, default=LOOKUPS)
    parser.add_argument("--engine-version", required=True)
    parser.add_argument("--dataset-version", required=True)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--warmup", type=int, default=1)
    parser.add_argument("--timeout", type=float, default=5)
    parser.add_argument("--json", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.runs < 1 or args.warmup < 0 or not 0 < args.timeout <= 60:
            raise ValueError("require at least one run and a timeout up to 60 s")
        endpoint = bench.endpoint(args.endpoint)
        cases = json.loads(args.lookups.read_text(encoding="utf-8"))
        work = [(kind, case) for kind in ("search", "reverse") for case in cases[kind]]
        rows = []
        for iteration in range(-args.warmup, args.runs):
            batch = [lookup(kind, case, cases["search_area"], endpoint, args.timeout)
                     for kind, case in work]
            if iteration >= 0:
                rows.extend(batch)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"geocoding: {error}\n")
    first = rows[:len(work)]
    report = {
        "schema_version": 1, "provider": "photon", "engine_version": args.engine_version,
        "dataset_version": args.dataset_version, "runs": args.runs, "warmup": args.warmup,
        "cases": len(work), "passed": sum(r["outcome"] == "PASSED" for r in first),
        "stable": all(
            [(r["outcome"], r["reason"], r["distance_m"]) for r in rows[i::len(work)]].count(
                (r0["outcome"], r0["reason"], r0["distance_m"])) == args.runs
            for i, r0 in enumerate(first)),
        "latency_ms": {kind: bench.percentiles(r["latency_ms"] for r in rows if r["kind"] == kind)
                       for kind in ("search", "reverse")},
        "rows": first,
    }
    text = bench.json_text(report)
    args.json.write_text(text, encoding="utf-8") if args.json else sys.stdout.write(text)
    return 0 if report["passed"] == len(work) else 1


if __name__ == "__main__":
    sys.exit(main())
