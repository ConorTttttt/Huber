#!/usr/bin/env python3
"""Turn measured provider routes into Huber contract messages, one JSON object per line.

Pipe the output into `cargo run -p huber-geo --example check_routes` to test real provider
answers against the Rust port's own rules. This is a conformance check, not a live adapter.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

from harness import bench


def named(position):
    return {"lat": position[1], "lon": position[0]}


def message(row, case):
    route = row["route"]
    ends = [bench.fixture_point(case["params"][key]) for key in ("from", "to")]
    snaps = [{"point": named(snap), "snap_distance_metres": math.ceil(bench.haversine_m(end, snap))}
             for end, snap in zip(ends, route["snapped_endpoints"])]
    return {
        "id": row["id"], "from": named(ends[0]), "to": named(ends[1]),
        "response": {
            "marketplace_id": bench.HUBER_MARKETPLACE,
            "road_distance_metres": route["metres"],
            "estimated_duration_seconds": route["travel_seconds"],
            "from_snap": snaps[0], "to_snap": snaps[1],
            "geometry": {"format": "geojson", "value": route["geometry"]},
            "provider": {
                "id": row["provider"], "software_version": row["metadata"]["engine_version"],
                "map_dataset_version": row["metadata"]["dataset_version"],
                "map_attribution": "© OpenStreetMap contributors",
            },
            "routing_profile": "auto",
        },
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("--fixtures", type=Path, default=bench.FIXTURES)
    args = parser.parse_args(argv)
    try:
        cases = {c["id"]: c for c in bench.read_fixtures(args.fixtures)}
        seen = set()
        for row in json.loads(args.report.read_text(encoding="utf-8"))["rows"]:
            if row["phase"] == "measured" and row["route"] and row["id"] not in seen:
                seen.add(row["id"])
                print(json.dumps(message(row, cases[row["id"]])))
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"export: {error}\n")
    return 0 if seen else 2


if __name__ == "__main__":
    sys.exit(main())
