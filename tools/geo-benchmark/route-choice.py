#!/usr/bin/env python3
"""Measure the balanced-route rule and travel-time matrices on a running Valhalla.

Balanced rule: among the routes offered, take the shortest whose estimated time is within 15%
of the fastest. Fares use the synthetic price sheet and are shown with and without a cap at the
fastest route's fare. Standard library only. Points must be synthetic or public landmarks.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import random
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from harness import bench

SPEC = importlib.util.spec_from_file_location("audit_routes", Path(__file__).with_name("audit-routes.py"))
roads = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(roads)

LIMIT_PERCENT = 15
REQUESTS = {
    "default": {},
    "alternates": {"alternates": 2},
    "shortest": {"costing_options": {"auto": {"shortest": True}}},
    **{f"distance_{x}": {"costing_options": {"auto": {"use_distance": x / 100}}} for x in (25, 50, 75, 100)},
}
# What Huber could send for each quote. "everything" only shows what the cheaper ones miss.
POLICIES = {
    "default_only": ["default"],
    "alternates": ["alternates"],
    "default_and_shortest": ["default", "shortest"],
    "alternates_and_shortest": ["alternates", "shortest"],
    "alternates_and_distance_50": ["alternates", "distance_50"],
    "everything": list(REQUESTS),
}
RESTRICTED = {"private", "destination", "customers", "delivery"}


def fare(sheet, metres, seconds):
    """The same integer arithmetic as PriceSheet::quote in huber-core, without waiting."""
    subtotal = sheet["base"]
    for unit, amount in ((sheet["distance"], metres), (sheet["travel"], seconds)):
        subtotal += (amount * unit["rate"] + unit["size"] // 2) // unit["size"]
    driver = max(subtotal, sheet["minimum"])
    return driver + (driver * sheet["fee_bps"] + 5000) // 10000


def allowed(routes, limit_percent=LIMIT_PERCENT):
    fastest = min(r["seconds"] for r in routes)
    return [r for r in routes if r["seconds"] * 100 <= fastest * (100 + limit_percent)]


def choose(routes):
    """Fewest metres within the time limit, then least time, then the order offered."""
    return min(allowed(routes), key=lambda r: (r["metres"], r["seconds"]))


def quickest(routes):
    return min(routes, key=lambda r: (r["seconds"], r["metres"]))


def cut_through(network, coordinates):
    """Metres on restricted-access or service roads, other than at the two ends of the trip."""
    kinds = []
    for a, b in zip(coordinates, coordinates[1:]):
        tags = [network.ways[o[0]]["tags"] for o in network.steps(a, b)]
        limited = bool(tags) and all(
            t.get("highway") in ("service", "track") or
            any(t.get(k) in RESTRICTED for k in ("motorcar", "motor_vehicle", "vehicle", "access"))
            for t in tags)
        # An unmatched piece only occurs at an end, inside a segment.
        kinds.append((limited or not tags, limited, roads.metres(a, b)))
    while kinds and kinds[0][0]:
        kinds.pop(0)
    while kinds and kinds[-1][0]:
        kinds.pop()
    return round(sum(m for _, limited, m in kinds if limited))


class Valhalla:
    def __init__(self, url, timeout):
        self.endpoint, self.timeout = bench.endpoint(url), timeout

    def post(self, path, body):
        seen, started = {}, time.perf_counter()
        status, raw = bench.request(self.endpoint, "POST", path, body, self.timeout, seen)
        elapsed = (time.perf_counter() - started) * 1000
        if status != 200:
            raise ValueError(f"HTTP {status} from {path}")
        return json.loads(raw), elapsed

    def routes(self, a, b, extra):
        body = bench.route_request("valhalla", "auto", {"from": a, "to": b})[2]
        data, elapsed = self.post("/route", {**body, "directions_type": "none", **extra})
        found = []
        for answer in [data, *data.get("alternates", [])]:
            r = bench.normalize_route("valhalla", answer, {})
            found.append({"metres": r["metres"], "seconds": r["travel_seconds"],
                          "line": r["geometry"]["coordinates"], "ends": r["snapped_endpoints"]})
        return found, elapsed

    def matrix(self, sources, targets):
        def places(points):
            return [{"lon": x, "lat": y} for x, y in points]
        data, elapsed = self.post("/sources_to_targets", {
            "sources": places(sources), "targets": places(targets), "costing": "auto",
            "units": "kilometers", "verbose": False})
        table = data["sources_to_targets"]
        return table["durations"], table["distances"], elapsed


def spread(values):
    p = bench.percentiles(values)
    return {"p50": p["p50"], "p95": p["p95"], "max": max(values, default=None)}


def balanced(engine, network, points, sheet, runs, workers):
    trips = [(a, b) for a in points for b in points if a != b]
    engine.routes(points[trips[0][0]], points[trips[0][1]], {})  # Warm up.
    pool, latency, findings, dropped, offered = {}, {k: [] for k in REQUESTS}, Counter(), Counter(), Counter()
    failed, unstable, snaps = [], 0, {}
    for trip in trips:
        pool[trip] = {}
        for name, extra in REQUESTS.items():
            answers = []
            for _ in range(runs):
                try:
                    found, elapsed = engine.routes(points[trip[0]], points[trip[1]], extra)
                except (ValueError, bench.Rejected) as error:
                    failed.append(["-to-".join(trip), name, str(error)])
                    break
                latency[name].append(elapsed)
                answers.append([(r["metres"], r["seconds"]) for r in found])
            else:
                unstable += any(a != answers[0] for a in answers)
                if name == "alternates":
                    offered[len(found) - 1] += 1
                keep = []
                for position, r in enumerate(found):
                    checked = roads.audit(network, r["line"])
                    kinds = {v["kind"] for v in checked["violations"]}
                    snap = max(bench.haversine_m(points[p], e) for p, e in zip(trip, r["ends"]))
                    if name == "default":
                        snaps.update({p: round(bench.haversine_m(points[p], e), 1) for p, e in zip(trip, r["ends"])})
                    findings.update(f"{name}:{k}" for k in kinds)
                    if kinds or checked["matched_share"] < 0.95 or snap > 50:
                        dropped[f"{name}:{'rule' if kinds else 'snap' if snap > 50 else 'unmatched'}"] += 1
                        continue
                    keep.append({"metres": r["metres"], "seconds": r["seconds"], "from": f"{name}[{position}]",
                                 "cut_through_m": cut_through(network, r["line"])})
                pool[trip][name] = keep

    usable = [t for t in trips if len(pool[t]) == len(REQUESTS) and pool[t]["default"]]
    results, rows = {}, []
    best = {t: choose([r for name in REQUESTS for r in pool[t][name]]) for t in usable}
    for policy, names in POLICIES.items():
        chosen, base, cheapest = {}, {}, {}
        for t in usable:
            routes = [r for name in names for r in pool[t][name]] or pool[t]["default"]
            chosen[t], base[t] = choose(routes), quickest(routes)
            cheapest[t] = min(fare(sheet, r["metres"], r["seconds"]) for r in allowed(routes))
        changed = [t for t in usable if chosen[t]["metres"] < base[t]["metres"]]
        price = {t: (fare(sheet, base[t]["metres"], base[t]["seconds"]),
                     fare(sheet, chosen[t]["metres"], chosen[t]["seconds"])) for t in usable}
        higher = [new - old for old, new in price.values() if new > old]
        serial = [sum(x) for x in zip(*(latency[n] for n in names))]
        results[policy] = {
            "trips": len(usable), "route_differs_from_fastest": len(changed),
            "metres_saved_percent": spread([100 * (1 - chosen[t]["metres"] / base[t]["metres"]) for t in usable]),
            "seconds_added_percent": spread([100 * (chosen[t]["seconds"] / base[t]["seconds"] - 1) for t in usable]),
            "fare": {
                "total_valhalla_first_choice": sum(
                    fare(sheet, pool[t]["default"][0]["metres"], pool[t]["default"][0]["seconds"]) for t in usable),
                "total_fastest": sum(o for o, _ in price.values()),
                "total_without_cap": sum(n for _, n in price.values()),
                "total_with_cap": sum(min(p) for p in price.values()),
                "total_if_cheapest_were_chosen": sum(cheapest.values()),
                "higher_than_fastest": len(higher), "largest_increase": max(higher, default=0),
                "lower_than_fastest": sum(n < o for o, n in price.values()),
                "largest_decrease": max(o - n for o, n in price.values()),
            },
            "finds_best_known_route": sum(chosen[t]["metres"] <= best[t]["metres"] * 1.005 for t in usable),
            "metres_over_best_known_percent": spread(
                [100 * (chosen[t]["metres"] / best[t]["metres"] - 1) for t in usable]),
            "chosen_with_cut_through_over_100_m": sum(chosen[t]["cut_through_m"] > 100 for t in usable),
            "fastest_with_cut_through_over_100_m": sum(base[t]["cut_through_m"] > 100 for t in usable),
            "requests_one_after_another_ms": spread(serial),
        }
        if policy == "alternates_and_shortest":
            for t in usable:
                rows.append({"trip": "-to-".join(t), "fastest_m": base[t]["metres"],
                             "fastest_s": base[t]["seconds"], "balanced_m": chosen[t]["metres"],
                             "balanced_s": chosen[t]["seconds"], "from": chosen[t]["from"],
                             "cut_through_m": chosen[t]["cut_through_m"],
                             "fare_fastest": price[t][0], "fare_balanced": price[t][1],
                             "fare_capped": min(price[t])})

    def quote(trip):
        started = time.perf_counter()
        for name in ("alternates", "shortest"):
            engine.routes(points[trip[0]], points[trip[1]], REQUESTS[name])
        return (time.perf_counter() - started) * 1000
    with ThreadPoolExecutor(workers) as executor:
        loaded = list(executor.map(quote, usable))
    return {
        "trips_asked": len(trips), "trips_usable": len(usable), "failed": failed,
        "metres_to_the_road": dict(sorted(snaps.items())), "unstable_answers": unstable,
        "extra_routes_offered": dict(sorted(offered.items())), "rule_findings": dict(findings),
        "dropped_routes": dict(dropped),
        "latency_ms": {k: spread(v) for k, v in latency.items()},
        f"alternates_and_shortest_{workers}_clients_ms": spread(loaded), "policies": results}, rows


def matrix(engine, network, points, bbox, seed, rounds):
    west, south, east, north = bbox
    chooser = random.Random(seed)
    streets = {"residential", "unclassified", "tertiary", "secondary", "primary"}
    nodes = sorted({n for w in network.ways.values()
                    if w["tags"].get("highway") in streets and not roads.closed_to_cars(w["tags"])
                    for n in w["nodes"][1:-1]})
    nodes = [n for n in nodes if west <= network.nodes[n][0] <= east and south <= network.nodes[n][1] <= north]
    pickups = list(points.items())
    engine.matrix([network.nodes[nodes[0]]], [pickups[0][1]])
    sizes = {}
    for size in (5, 10, 25, 50):
        times, different, lost, empty, asked = [], 0, [], 0, 0
        shortlist = Counter()
        for _ in range(rounds):
            fleet = [network.nodes[n] for n in chooser.sample(nodes, size)]
            for _, pickup in pickups:
                durations, _, elapsed = engine.matrix(fleet, [pickup])
                times.append(elapsed)
                seconds = [row[0] for row in durations]
                empty += sum(s is None for s in seconds)
                reached = [i for i, s in enumerate(seconds) if s is not None]
                if not reached:
                    continue
                asked += 1
                line = sorted(reached, key=lambda i: roads.metres(fleet[i], pickup))
                best = min(reached, key=lambda i: seconds[i])
                different += seconds[line[0]] > seconds[best]
                lost.append(seconds[line[0]] - seconds[best])
                for k in (3, 5, 10):
                    shortlist[k] += seconds[best] in [seconds[i] for i in line[:k]]
        sizes[size] = {
            "rankings": asked, "unreached_pairs": empty, "latency_ms": spread(times),
            "straight_line_picks_slower_driver": different, "seconds_lost": spread(lost),
            "best_driver_in_nearest": {k: shortlist[k] for k in sorted(shortlist) if k < size},
        }
    # The same pairs through /route, for agreement and speed.
    fleet = [network.nodes[n] for n in chooser.sample(nodes, 20)]
    seconds_off, metres_off, single = [], [], []
    durations, distances, whole = engine.matrix(fleet, [p for _, p in pickups])
    for i, driver in enumerate(fleet):
        for j, (_, pickup) in enumerate(pickups):
            try:
                found, elapsed = engine.routes(driver, pickup, {})
            except (ValueError, bench.Rejected):
                continue
            if durations[i][j] is None:
                continue
            single.append(elapsed)
            seconds_off.append(abs(durations[i][j] - found[0]["seconds"]))
            metres_off.append(abs(distances[i][j] * 1000 - found[0]["metres"]))
    return {
        "seed": seed, "fleet_sizes": sizes,
        "against_single_routes": {
            "pairs": len(single), "seconds_apart": spread(seconds_off), "metres_apart": spread(metres_off),
            "pairs_over_30_s_apart": sum(s > 30 for s in seconds_off),
            "one_matrix_ms": whole, "all_single_routes_ms": sum(single)}}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", type=Path, help="output of osm_roads.py for the graph's own PBF")
    parser.add_argument("--points", type=Path, required=True, help="JSON object of name to [lon, lat]")
    parser.add_argument("--sheet", type=Path, required=True, help="JSON with a price sheet under 'sheet'")
    parser.add_argument("--bbox", type=float, nargs=4, required=True, metavar=("W", "S", "E", "N"))
    parser.add_argument("--endpoint", default="http://127.0.0.1:18002")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--rounds", type=int, default=10, help="random fleets for each fleet size")
    parser.add_argument("--seed", type=int, default=20261231)
    parser.add_argument("--timeout", type=float, default=10)
    parser.add_argument("--rows", type=Path, help="also write one line for each trip here")
    args = parser.parse_args(argv)
    network = roads.Network(json.loads(args.network.read_text(encoding="utf-8")))
    points = json.loads(args.points.read_text(encoding="utf-8"))
    engine = Valhalla(args.endpoint, args.timeout)
    routes, rows = balanced(engine, network, points, json.loads(args.sheet.read_text())["sheet"],
                            args.runs, args.workers)
    report = {"pbf_sha256": network.sha256, "balanced": routes,
              "matrix": matrix(engine, network, points, args.bbox, args.seed, args.rounds)}
    if args.rows and rows:
        with args.rows.open("w", encoding="utf-8") as stream:
            print(*rows[0], sep=",", file=stream)
            for row in rows:
                print(*row.values(), sep=",", file=stream)
    json.dump(report, sys.stdout, indent=1)
    print()
    return 0 if routes["trips_usable"] else 2


if __name__ == "__main__":
    sys.exit(main())
