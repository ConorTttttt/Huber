#!/usr/bin/env python3
"""Build a distance ledger from CartoCiudad, Spain's official address and road network service.

The network is the national geographic institute's, not OpenStreetMap, so its distances do not
share the map errors of the benchmarked engines. It is still a router, and its documentation
says it ignores traffic direction. Read a difference as a prompt to look, not as proof of error.

Sends each public benchmark pin, moved to the road the engine chose, to www.cartociudad.es.
Never run it on real journeys. Use compare-runs.py --ledger with the output.
"""
from __future__ import annotations

import argparse
import datetime
import json
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlencode

from harness import bench

ROUTE = "https://www.cartociudad.es/services/api/route"
SOURCE = "CartoCiudad route service, CC BY 4.0 scne.es"


def decode(line):
    """Positions from a Google encoded polyline with five decimals."""
    found, values, shift, value = [], [0, 0], 0, 0
    axis = 0
    for char in line:
        code = ord(char) - 63
        value |= (code & 31) << shift
        shift += 5
        if code < 32:
            values[axis] += ~(value >> 1) if value & 1 else value >> 1
            if axis:
                found.append([values[1] / 1e5, values[0] / 1e5])
            axis, shift, value = 1 - axis, 0, 0
    return found


def reference(answer, ends, limit):
    """The reference distance, or the reason it cannot be compared."""
    if str(answer.get("found")).lower() != "true":
        return None, "no route"
    line = decode(answer["geom"])
    gaps = [bench.haversine_m(a, b) for a, b in zip(ends, (line[0], line[-1]))]
    if max(gaps) > limit:
        return None, "starts or ends too far from the engine's road"
    metres = float(answer["distance"])
    if not metres > 0:
        return None, "no distance"
    return (metres, max(gaps)), None


def fetch(ends):
    query = urlencode({"orig": f"{ends[0][1]},{ends[0][0]}", "dest": f"{ends[1][1]},{ends[1][0]}",
                       "locale": "es", "vehicle": "CAR"}, safe=",")
    request = urllib.request.Request(f"{ROUTE}?{query}", headers={"User-Agent": "geo-benchmark"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read(1 << 22))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, help="JSON from benchmark-routing.py")
    parser.add_argument("--max-gap-m", type=float, default=50)
    parser.add_argument("--pause", type=float, default=0.5, help="seconds between requests")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    entries, left_out, failures, seen = [], {}, 0, set()
    for row in json.loads(args.report.read_text(encoding="utf-8"))["rows"]:
        if row["phase"] != "measured" or row["outcome"] != "PASSED" or not row["route"] or row["id"] in seen:
            continue
        seen.add(row["id"])
        ends = row["route"]["snapped_endpoints"]
        try:
            found, reason = reference(fetch(ends), ends, args.max_gap_m)
            failures = 0
        except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
            found, reason = None, f"request failed: {type(error).__name__}"
            failures += 1
        if found:
            entries.append({"id": row["id"], "distance": {
                "value": found[0], "method": "independent_road_network", "date": today, "source": SOURCE,
                "uncertainty": f"ignores one-way streets, ends within {found[1]:.0f} m"}})
        else:
            left_out[reason] = left_out.get(reason, 0) + 1
        if failures == 5:
            break
        time.sleep(args.pause)
    args.out.write_text(json.dumps({"references": entries}, indent=1), encoding="utf-8")
    print(json.dumps({"asked": len(seen), "usable": len(entries), "left_out": left_out}))
    return 0 if entries else 1


if __name__ == "__main__":
    sys.exit(main())
