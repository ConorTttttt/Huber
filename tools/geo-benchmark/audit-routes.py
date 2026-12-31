#!/usr/bin/env python3
"""Check benchmark route geometry against raw OSM road tags. Standard library only.

Counts travel against a one-way street, on ways closed to cars, through forbidden turns, by
ferry, and over a river without a bridge or tunnel.
OSM is also the engines' input, so a clean audit shows the graph was built and used
correctly. It says nothing about whether OSM, the distance or the duration is right.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

NOT_FOR_CARS = {"footway", "path", "steps", "cycleway", "pedestrian", "bridleway", "corridor",
                "construction", "proposed", "platform", "elevator"}
ALLOWS = {"yes", "designated", "permissive", "destination", "private", "customers", "delivery"}
MATCH_M = 0.6   # Engines store coordinates to about a microdegree.
SEGMENT_M = 3.0


def metres(a, b):
    """Local planar distance, accurate for the short spans compared here."""
    k = 111_195
    return math.hypot((a[0] - b[0]) * k * math.cos(math.radians((a[1] + b[1]) / 2)),
                      (a[1] - b[1]) * k)


def segment_metres(p, a, b):
    k = math.cos(math.radians(p[1]))
    ax, ay, bx, by = (a[0] - p[0]) * k, a[1] - p[1], (b[0] - p[0]) * k, b[1] - p[1]
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    t = 0 if length == 0 else max(0, min(1, -(ax * dx + ay * dy) / length))
    return math.hypot(ax + t * dx, ay + t * dy) * 111_195


def direction(tags):
    """1 for forward only, -1 for backward only, 0 for both."""
    oneway = tags.get("oneway")
    if oneway == "-1":
        return -1
    if oneway in ("yes", "true", "1"):
        return 1
    if oneway in ("no", "false", "0"):
        return 0
    return int(tags.get("junction") in ("roundabout", "circular") or
               tags.get("highway") in ("motorway", "motorway_link"))


def closed_to_cars(tags):
    for key in ("motorcar", "motor_vehicle", "vehicle", "access"):
        if key in tags:
            if tags[key] == "no":
                return True
            if tags[key] in ALLOWS and key in ("motorcar", "motor_vehicle"):
                return False
    return tags.get("highway") in NOT_FOR_CARS


def cross(a, b, c, d):
    """Whether segment ab properly crosses segment cd."""
    def side(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0


def cells_between(a, b, size=0.002):
    xs, ys = (sorted((int(a[k] // size), int(b[k] // size))) for k in (0, 1))
    return [(x, y) for x in range(xs[0], xs[1] + 1) for y in range(ys[0], ys[1] + 1)]


class Network:
    def __init__(self, data):
        self.sha256 = data["pbf_sha256"]
        self.nodes = {int(k): v for k, v in data["nodes"].items()}
        self.ways = {int(k): v for k, v in data["ways"].items()}
        self.cells = defaultdict(list)
        for n, p in self.nodes.items():
            self.cells[self.cell(p)].append(n)
        self.on = defaultdict(list)       # node -> [(way, index)]
        for w, way in self.ways.items():
            for i, n in enumerate(way["nodes"]):
                self.on[n].append((w, i))
        self.restrictions = defaultdict(list)
        for r in data["restrictions"]:
            self.restrictions[r["via"]].append(r)
        self.water = defaultdict(set)     # cell -> river segments
        for line in data.get("rivers", ()):
            for a, b in zip(line, line[1:]):
                for cell in cells_between(a, b):
                    self.water[cell].add((*a, *b))

    def crosses_river(self, a, b):
        return any(cross(a, b, s[:2], s[2:]) for cell in cells_between(a, b)
                   for s in self.water.get(cell, ()))

    @staticmethod
    def cell(p):
        return round(p[0] * 1e5), round(p[1] * 1e5)

    def nodes_at(self, p):
        x, y = self.cell(p)
        return {n for i in (-1, 0, 1) for j in (-1, 0, 1) for n in self.cells.get((x + i, y + j), ())
                if metres(p, self.nodes[n]) <= MATCH_M}

    def steps(self, a, b):
        """Ways joining two vertices as {(way, sign, first node, last node)}, nearest indexes first."""
        found = []
        ends = self.nodes_at(b)
        for n in self.nodes_at(a):
            for w, i in self.on[n]:
                nodes = self.ways[w]["nodes"]
                for m in ends:
                    for w2, j in self.on[m]:
                        if w2 == w and i != j:
                            span = nodes[min(i, j):max(i, j) + 1]
                            # An engine can drop vertices, but only from a nearly straight run.
                            if all(segment_metres(self.nodes[x], a, b) <= SEGMENT_M for x in span):
                                found.append((abs(i - j), w, 1 if j > i else -1, n, m))
        best = min((f[0] for f in found), default=None)
        return [f[1:] for f in found if f[0] == best]

    def partial(self, p, vertex, leaving):
        """The first or last piece of a route, where p lies inside a segment."""
        found = set()
        for n in self.nodes_at(vertex):
            for w, i in self.on[n]:
                nodes = self.ways[w]["nodes"]
                for towards in (1, -1):
                    # Walk outwards while the skipped nodes stay on the straight line to p.
                    j = i + towards
                    while 0 <= j < len(nodes):
                        here = self.nodes[nodes[j]]
                        if segment_metres(p, self.nodes[nodes[j - towards]], here) <= SEGMENT_M:
                            found.add((w, towards if leaving else -towards, n, n))
                            break
                        if segment_metres(here, self.nodes[n], p) > SEGMENT_M:
                            break
                        j += towards
        return sorted(found)

    def within_one_segment(self, a, b):
        """A route so short that it never reaches a node."""
        found = []
        for w, way in self.ways.items():
            positions = [self.nodes[n] for n in way["nodes"]]
            for i, (p, q) in enumerate(zip(positions, positions[1:])):
                if segment_metres(a, p, q) <= SEGMENT_M and segment_metres(b, p, q) <= SEGMENT_M:
                    forward = metres(p, a) <= metres(p, b)
                    found.append((w, 1 if forward else -1, *way["nodes"][i:i + 2]))
        return found


def forbidden(network, before, after):
    """Turn restrictions broken between two matched steps that share a node."""
    way_in, _, _, node = before
    way_out, _, start, _ = after
    if node != start:
        return []
    broken = []
    for r in network.restrictions.get(node, ()):
        if way_in not in r["from"]:
            continue
        if r["kind"].startswith("no_") and way_out in r["to"] and (
                way_in != way_out or before[1] != after[1]):
            broken.append(r)
        elif r["kind"].startswith("only_") and way_out not in r["to"] and way_out != way_in:
            broken.append(r)
    return broken


def audit(network, coordinates):
    """Return matched share and violations. An ambiguous step counts only if every reading fails."""
    last = len(coordinates) - 2
    matched, total = 0.0, 0.0
    violations, previous, crossings = [], None, 0
    for index, (a, b) in enumerate(zip(coordinates, coordinates[1:])):
        length = metres(a, b)
        total += length
        options = network.steps(a, b)
        if not options and last == 0:
            options = network.within_one_segment(a, b)
        elif not options and index == 0:
            options = network.partial(a, b, leaving=False)
        elif not options and index == last:
            options = network.partial(b, a, leaving=True)
        if not options:
            previous = None
            continue
        matched += length
        tags = [(o, network.ways[o[0]]["tags"]) for o in options]
        if all(direction(t) not in (0, o[1]) for o, t in tags):
            violations.append({"kind": "against_oneway", "way": options[0][0], "metres": length})
        if all(closed_to_cars(t) for _, t in tags):
            violations.append({"kind": "closed_to_cars", "way": options[0][0], "metres": length})
        if all(t.get("route") == "ferry" for _, t in tags):
            violations.append({"kind": "ferry", "way": options[0][0], "metres": length})
        if network.crosses_river(a, b):
            crossings += 1
            if not any(t.get(k, "no") != "no" for _, t in tags for k in ("bridge", "tunnel")):
                violations.append({"kind": "river_without_bridge", "way": options[0][0], "metres": length})
        if previous:
            turns = [forbidden(network, p, o) for p in previous for o in options if p[3] == o[2]]
            if turns and all(turns):
                violations.append({"kind": "forbidden_turn", "restriction": turns[0][0]["id"],
                                   "rule": turns[0][0]["kind"], "metres": 0})
        previous = options
    grouped = {}
    for v in violations:
        same = grouped.setdefault((v["kind"], v.get("way", v.get("restriction"))), {**v, "metres": 0})
        same["metres"] = round(same["metres"] + v["metres"], 1)
        if "way" in v:
            same["tags"] = network.ways[v["way"]]["tags"]
    return {"matched_share": matched / total if total else 0.0, "river_crossings": crossings,
            "violations": list(grouped.values())}


def audit_report(network, report):
    """Audit one measured route for each case."""
    if report["configuration"]["metadata"].get("pbf_sha256") != network.sha256:
        raise ValueError("the report and the road network come from different PBF files")
    rows, seen = [], set()
    for row in report["rows"]:
        if row["phase"] != "measured" or not row["route"] or row["id"] in seen:
            continue
        seen.add(row["id"])
        rows.append({"id": row["id"],
                     **audit(network, row["route"]["geometry"]["coordinates"])})
    kinds = Counter(k for r in rows for k in {v["kind"] for v in r["violations"]})
    return {
        "provider": report["configuration"]["provider"], "pbf_sha256": network.sha256,
        "routes": len(rows), "routes_with": dict(sorted(kinds.items())),
        "routes_crossing_a_river": sum(r["river_crossings"] > 0 for r in rows),
        "lowest_matched_share": min((r["matched_share"] for r in rows), default=None),
        "routes_matched_under_95_percent": sum(r["matched_share"] < 0.95 for r in rows),
        "rows": rows,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", type=Path, help="output of osm_roads.py")
    parser.add_argument("reports", type=Path, nargs="+", help="JSON from benchmark-routing.py")
    args = parser.parse_args(argv)
    try:
        network = Network(json.loads(args.network.read_text(encoding="utf-8")))
        results = [audit_report(network, json.loads(p.read_text(encoding="utf-8")))
                   for p in args.reports]
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"audit: {error}\n")
    json.dump(results, sys.stdout, indent=2)
    print()
    return 0 if all(r["routes"] for r in results) else 2


if __name__ == "__main__":
    sys.exit(main())
