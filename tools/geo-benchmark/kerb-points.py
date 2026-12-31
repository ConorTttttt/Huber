#!/usr/bin/env python3
"""Propose a kerbside pickup point near each landmark, from OSM tags. Standard library only.

Prefers a street beside a mapped taxi rank, then the nearest named street open to cars. The
result is a proposal for review. OSM does not say whether stopping there is legal or safe.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import sys
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("audit_routes", Path(__file__).with_name("audit-routes.py"))
roads = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(roads)

STREETS = {"residential", "unclassified", "tertiary", "secondary", "living_street"}
RANK_STREETS = STREETS | {"primary", "service", "tertiary_link", "secondary_link"}
LIMITED = {"no", "private", "permit", "customers", "delivery", "destination", "agricultural", "forestry"}
RANK_M, STREET_M = 500, 500


def open_street(tags, kinds):
    return (tags.get("highway") in kinds and not roads.closed_to_cars(tags)
            and not any(tags.get(k) in LIMITED for k in ("motorcar", "motor_vehicle", "vehicle", "access"))
            and not any(k.endswith(":conditional") for k in tags)
            and not any(tags.get(k, "no") != "no" for k in ("bridge", "tunnel"))
            and "junction" not in tags)


def project(p, a, b):
    k = math.cos(math.radians(p[1]))
    dx, dy = (b[0] - a[0]) * k, b[1] - a[1]
    size = dx * dx + dy * dy
    t = 0 if size == 0 else max(0, min(1, ((p[0] - a[0]) * k * dx + (p[1] - a[1]) * dy) / size))
    return [round(a[0] + t * (b[0] - a[0]), 6), round(a[1] + t * (b[1] - a[1]), 6)]


def nearest(network, p, kinds, limit, named=False):
    best = None
    for identifier, way in network["ways"].items():
        tags = way["tags"]
        if not open_street(tags, kinds) or (named and "name" not in tags):
            continue
        line = [network["nodes"][str(n)] for n in way["nodes"]]
        for a, b in zip(line, line[1:]):
            q = project(p, a, b)
            d = roads.metres(p, q)
            if d <= limit and (best is None or d < best[0]):
                best = (d, q, int(identifier), tags)
    return best


def propose(network, pins, ranks):
    result = {}
    for name, p in pins.items():
        near = sorted((roads.metres(p, r["at"]), r["id"], r["at"]) for r in ranks)
        found = []
        for d, rank, at in near[:3]:
            street = nearest(network, at, RANK_STREETS, 40) if d <= RANK_M else None
            if street:
                found.append({"basis": f"taxi rank {rank}", "point": street[1], "way": street[2],
                              "street": street[3].get("name"), "class": street[3]["highway"],
                              "from_landmark_m": round(roads.metres(p, street[1]))})
        street = nearest(network, p, STREETS, STREET_M, named=True)
        if street:
            found.append({"basis": "nearest named street open to cars", "point": street[1],
                          "way": street[2], "street": street[3]["name"], "class": street[3]["highway"],
                          "from_landmark_m": round(street[0])})
        result[name] = found
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", type=Path, help="output of osm_roads.py")
    parser.add_argument("--pins", type=Path, required=True)
    parser.add_argument("--taxi", type=Path, required=True, help="osmium GeoJSON of amenity=taxi")
    args = parser.parse_args(argv)
    ranks = []
    for f in json.loads(args.taxi.read_text(encoding="utf-8"))["features"]:
        flat = f["geometry"]["coordinates"]
        while isinstance(flat[0][0] if isinstance(flat[0], list) else flat[0], list):
            flat = flat[0]
        points = flat if isinstance(flat[0], list) else [flat]
        ranks.append({"id": f["id"], "at": [sum(p[i] for p in points) / len(points) for i in (0, 1)]})
    found = propose(json.loads(args.network.read_text(encoding="utf-8")),
                    json.loads(args.pins.read_text(encoding="utf-8")), ranks)
    for name, options in found.items():
        for option in options or [None]:
            print(json.dumps({"landmark": name, **(option or {"basis": "none found"})}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
