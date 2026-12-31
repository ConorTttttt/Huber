#!/usr/bin/env python3
"""Compare routing benchmark reports, and score them against an independent ledger if one exists.

Agreement between engines is not accuracy: they share OSM data. Distance and ETA error are
reported only against ledger measurements, and stay "pending" without them.
"""
from __future__ import annotations

import argparse
import itertools
import json
import sys
from pathlib import Path

from harness import bench

# What a reference may be. A routing engine's own output is never a reference.
DISTANCE_METHODS = ("odometer", "gps_track", "surveyed_path", "independent_road_network")
DURATION_METHODS = ("timed_drive",)


def routes(report):
    """One passing measured route per case. Benchmark repeats do not add evidence."""
    found = {}
    for row in report["rows"]:
        if row["phase"] == "measured" and row["outcome"] == "PASSED" and row["route"] and \
                row["layer"] == "routing_engine":
            found.setdefault(row["id"], row["route"])
    return found


def ledger_entries(path):
    """Each entry: id, and distance and/or duration with method, date, source and uncertainty."""
    ledger = bench.strict_json(path.read_text(encoding="utf-8"))
    entries = {}
    for entry in ledger["references"]:
        if entry["id"] in entries:
            raise ValueError("duplicate ledger entry")
        for field, methods in (("distance", DISTANCE_METHODS), ("duration", DURATION_METHODS)):
            if field in entry:
                item = entry[field]
                if item["method"] not in methods:
                    raise ValueError(f"{field} method must be one of {', '.join(methods)}")
                if not bench.numeric(item["value"]) or item["value"] <= 0 or not all(
                    isinstance(item.get(k), str) and item[k].strip()
                    for k in ("date", "source", "uncertainty")
                ):
                    raise ValueError(f"{field} needs a positive value, date, source and uncertainty")
        entries[entry["id"]] = entry
    return entries


def spread(values):
    values = list(values)
    return {**bench.percentiles(values), "max": max(values, default=None)}


def errors(pairs):
    """Absolute and relative error with signed bias. Pairs are (predicted, measured)."""
    pairs = list(pairs)
    return {
        "absolute": bench.percentiles(abs(p - m) for p, m in pairs),
        "percent": bench.percentiles(100 * abs(p - m) / m for p, m in pairs),
        "mean_signed": sum(p - m for p, m in pairs) / len(pairs),
    } if pairs else "pending: no independent measurements"


def compare(reports, ledger, cases):
    found = {r["configuration"]["provider"]: routes(r) for r in reports}
    if len(found) != len(reports):
        raise ValueError("give one report per provider")
    if len({r["configuration"]["metadata"]["pbf_sha256"] for r in reports}) != 1:
        raise ValueError("reports use different PBF files")
    if len({r["configuration"]["fixture_set_sha256"] for r in reports}) != 1:
        raise ValueError("reports use different fixtures")
    straight = {c["id"]: bench.haversine_m(*(bench.fixture_point(c["params"][k])
                                             for k in ("from", "to")))
                for c in cases if any(c["id"] in f for f in found.values())}
    result = {"providers": {}, "agreement_not_accuracy": {}}
    for report in reports:
        name = report["configuration"]["provider"]
        mine = found[name]
        summary = report["by_execution"]["routing_engine"]
        measured = [(i, ledger[i]) for i in sorted(set(mine) & set(ledger))]
        distance = [(i, float(e["distance"]["value"])) for i, e in measured if "distance" in e]
        result["providers"][name] = {
            "engine_version": report["configuration"]["metadata"]["engine_version"],
            "counts": summary["counts"], "correctness_rate": summary["correctness_rate"],
            "latency_ms": summary["successful_route_latency_ms"],
            "snap_distance_m": summary["snap_distance_m"],
            "road_to_straight_line_ratio": spread(
                r["native_metres"] / straight[i] for i, r in mine.items()),
            "distance_error_m": errors((mine[i]["native_metres"], m) for i, m in distance),
            "straight_line_error_m": errors((straight[i], m) for i, m in distance),
            "eta_error_s": errors((mine[i]["native_seconds"], float(e["duration"]["value"]))
                                  for i, e in measured if "duration" in e),
        }
    for a, b in itertools.combinations(sorted(found), 2):
        both = sorted(set(found[a]) & set(found[b]))
        result["agreement_not_accuracy"][f"{a} vs {b}"] = {
            "routes": len(both), **{
                name: spread(200 * abs(found[a][i][key] - found[b][i][key]) /
                             (found[a][i][key] + found[b][i][key]) for i in both)
                for name, key in (("distance_difference_percent", "native_metres"),
                                  ("duration_difference_percent", "native_seconds"))}}
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--ledger", type=Path, help="independent measurements, kept outside Git")
    parser.add_argument("--fixtures", type=Path, default=bench.FIXTURES)
    args = parser.parse_args(argv)
    try:
        result = compare([json.loads(p.read_text(encoding="utf-8")) for p in args.reports],
                         ledger_entries(args.ledger) if args.ledger else {},
                         bench.read_fixtures(args.fixtures))
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"compare: {error}\n")
    sys.stdout.write(bench.json_text(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
