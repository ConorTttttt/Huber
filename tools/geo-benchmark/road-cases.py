#!/usr/bin/env python3
"""Build road-legality cases from a real extract, and describe the roads around fixed pins.

Every generated trip has an illegal shortcut: back up a one-way street, through a banned
turn, or onto a road with no connection. audit-routes.py then shows whether an engine took it.
The cases follow one map file, so keep them out of Git and rebuild them for each map.
"""
from __future__ import annotations

import argparse
import importlib
import json
import random
import sys
from collections import Counter
from pathlib import Path

from harness import bench

roads = importlib.import_module("audit-routes")
STREETS = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street"}
MAIN = STREETS | {"trunk", "motorway", "trunk_link", "motorway_link", "primary_link",
                  "secondary_link", "tertiary_link", "service", "road"}


def along(points, target):
    """The position a given distance along a line."""
    for a, b in zip(points, points[1:]):
        span = roads.metres(a, b)
        if span and target <= span:
            t = target / span
            return [round(a[k] + t * (b[k] - a[k]), 7) for k in (0, 1)]
        target -= span
    return [round(x, 7) for x in points[-1]]


def length(points):
    return sum(map(roads.metres, points, points[1:]))


def open_to_cars(way):
    """Streets with no access tag at all, so that private roads cannot blur a result."""
    tags = way["tags"]
    return tags.get("highway") in MAIN and not roads.closed_to_cars(tags) and not (
        {"access", "vehicle", "motor_vehicle", "motorcar"} & set(tags))


def case(kind, number, a, b, description, evidence, **extra):
    return {
        "id": f"{kind.replace('_', '-')}-{number:03}", "description": description, "category": kind,
        "layer": "routing_engine", "params": {"from": a, "to": b},
        "coordinate_provenance": evidence, "expected": {"status": "route"},
        "assertions": {"positive_metrics": True, "ordered_geometry": True, "ordered_snap_evidence": True},
        "metrics_verification": "unmeasured", "empirical_required": True, "geography": "generated",
        **extra}


def one_way(network, inside):
    for w, way in sorted(network.ways.items()):
        points = [network.nodes[n] for n in way["nodes"]]
        sign = roads.direction(way["tags"])
        if way["tags"].get("highway") in STREETS and open_to_cars(way) and sign and \
                "junction" not in way["tags"] and all(map(inside, points)) and 60 <= length(points) <= 400:
            points = points[::sign]
            whole = length(points)
            yield (along(points, 0.75 * whole), along(points, 0.25 * whole),
                   "Return to a point behind on a one-way street.", f"OSM way {w}")


def banned_turn(network, inside):
    for restriction in sorted((r for rs in network.restrictions.values() for r in rs),
                              key=lambda r: r["id"]):
        via = restriction["via"]
        if not restriction["kind"].startswith("no_") or not inside(network.nodes[via]) or \
                len(restriction["from"]) != 1 or len(restriction["to"]) != 1 or \
                restriction["from"] == restriction["to"]:
            continue
        ends = []
        for w, role in ((restriction["from"][0], -1), (restriction["to"][0], 1)):
            way = network.ways[w]
            nodes = way["nodes"] if way["nodes"][0] == via else way["nodes"][::-1]
            leaving = 1 if way["nodes"][0] == via else -1
            # The turn must be possible apart from the ban: arrive on one way, leave on the other.
            if not open_to_cars(way) or roads.direction(way["tags"]) not in (0, leaving * role):
                break
            points = [network.nodes[n] for n in nodes]
            ends.append(along(points, min(40, 0.5 * length(points))))
        if len(ends) == 2 and ends[0] != ends[1]:
            yield (*ends, f"Pass a junction where OSM records {restriction['kind']}.",
                   f"OSM relation {restriction['id']}")


def components(network):
    """Weakly connected groups of roads that cars may use, largest first."""
    parent = {}

    def find(n):
        while parent.setdefault(n, n) != n:
            parent[n] = parent[parent[n]]
            n = parent[n]
        return n

    usable = {w: way for w, way in network.ways.items() if len(way["nodes"]) > 1 and
              way["tags"].get("highway") in MAIN and not roads.closed_to_cars(way["tags"])}
    for way in usable.values():
        for n in way["nodes"][1:]:
            parent[find(n)] = find(way["nodes"][0])
    groups = {}
    for w, way in usable.items():
        groups.setdefault(find(way["nodes"][0]), []).append(w)
    return sorted(groups.values(), key=len, reverse=True)


def nearest(network, ways, pin):
    """Distance to the closest of the given ways, and that way."""
    return min(((roads.segment_metres(pin, network.nodes[a], network.nodes[b]), w)
                for w in ways for a, b in zip(network.ways[w]["nodes"], network.ways[w]["nodes"][1:])
                if abs(network.nodes[a][0] - pin[0]) < 0.03), default=(None, None))


def disconnected(network, inside, groups, origin):
    main = groups[0]
    for group in groups[1:]:
        way = network.ways[group[0]]
        points = [network.nodes[n] for n in way["nodes"]]
        if open_to_cars(way) and all(map(inside, points)) and length(points) >= 40:
            pin = along(points, length(points) / 2)
            gap = nearest(network, main, pin)[0]
            if gap and gap > 60:
                yield (origin, pin, "Reach a road with no mapped connection to the main network.",
                       f"OSM way {group[0]}, {gap:.0f} m from the connected network")


def build(network, bbox, origin, limit):
    def inside(p):
        return bbox[0] <= p[0] <= bbox[2] and bbox[1] <= p[1] <= bbox[3]

    groups = components(network)
    unreachable = {"expected": {"status": "rejected", "errors": [
        *({"scope": "provider", "code": code, "http_status": 400}
          for code in ("NoRoute", "NoSegment", "442", "171", "ConnectionNotFoundException", "PointNotFoundException")),
        {"scope": "assertion", "code": "SNAP_DISTANCE_EXCEEDED"}]}}
    cases, available = [], {}
    for kind, found, extra in (
            ("one_way_street", list(one_way(network, inside)), {}),
            ("banned_turn", list(banned_turn(network, inside)), {}),
            ("unreachable_point", list(disconnected(network, inside, groups, origin)), unreachable)):
        available[kind] = len(found)
        chosen = random.Random(0).sample(found, min(limit, len(found)))
        for number, item in enumerate(chosen, 1):
            made = case(kind, number, *item, **extra)
            if kind == "unreachable_point":
                made["assertions"] = {"max_snap_m": 50}
            cases.append(made)
    return cases, available, groups


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", type=Path, help="output of osm_roads.py")
    parser.add_argument("--bbox", type=float, nargs=4, required=True, metavar=("W", "S", "E", "N"))
    parser.add_argument("--pins", type=Path, help="JSON object of name to [longitude, latitude]")
    parser.add_argument("--limit", type=int, default=100, help="cases of each kind")
    parser.add_argument("--out", type=Path, required=True, help="new directory outside Git")
    args = parser.parse_args(argv)
    try:
        network = roads.Network(json.loads(args.network.read_text(encoding="utf-8")))
        pins = bench.strict_json(args.pins.read_text(encoding="utf-8")) if args.pins else {}
        origin = next(iter(pins.values()), [(args.bbox[0] + args.bbox[2]) / 2,
                                            (args.bbox[1] + args.bbox[3]) / 2])
        cases, available, groups = build(network, args.bbox, origin, args.limit)
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "legality-cases.jsonl").write_text(
            "".join(json.dumps(c) + "\n" for c in cases), encoding="utf-8")
        bench.read_fixtures(args.out)
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"road-cases: {error}\n")
    unrestricted = [w for w in groups[0] if open_to_cars(network.ways[w])]
    report = {
        "pbf_sha256": network.sha256, "ways": len(network.ways),
        "car_components": len(groups), "ways_in_largest": len(groups[0]),
        "highway": dict(Counter(w["tags"]["highway"] for w in network.ways.values()).most_common(12)),
        "one_way_car_ways": sum(roads.direction(network.ways[w]["tags"]) != 0 for w in groups[0]),
        "restrictions": dict(Counter(r["kind"] for rs in network.restrictions.values() for r in rs)),
        "available": available, "written": dict(Counter(c["category"] for c in cases)), "pins": {},
    }
    for name, pin in pins.items():
        gap, way = nearest(network, unrestricted, pin)
        report["pins"][name] = {"metres_to_open_road": round(gap, 1), "way": way,
                                "road": network.ways[way]["tags"].get("name"),
                                "class": network.ways[way]["tags"]["highway"]}
    print(json.dumps(report, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
