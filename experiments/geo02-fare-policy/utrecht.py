#!/usr/bin/env python3
"""Second map: candidate routes, CPU, memory and load on a local Valhalla with Utrecht's roads.

Not a replacement for Valencia. Trips are random pairs of street nodes from a fixed seed, and are
written as numbers, never as positions. Reuses the repository's request list and road-rule audit
without changing them. See README.md for how to start the container.
"""
import importlib.util
import json
import os
import random
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / "tools/geo-benchmark"
sys.path.insert(0, str(TOOLS))
spec = importlib.util.spec_from_file_location("route_choice", TOOLS / "route-choice.py")
rc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rc)

SEED, TRIPS, MAX_SNAP = 20270101, 300, 50
BBOX = (5.00, 52.00, 5.20, 52.15)
QUOTES = {
    "one route": ["default"],
    "2 alternatives": ["alternates"],
    "2 alternatives + shortest": ["alternates", "shortest"],
    "2 alternatives + shortest + half distance": ["alternates", "shortest", "distance_50"],
}


def inside(name, command):
    return subprocess.run(["docker", "exec", name, "sh", "-c", command],
                          capture_output=True, text=True, check=True).stdout


def cpu_ms(name):
    """Processor time used by the container, on a cgroup v1 or v2 host."""
    v1 = inside(name, "cat /sys/fs/cgroup/cpuacct/cpuacct.usage 2>/dev/null || true")
    return int(v1) / 1e6 if v1 else int(inside(name, "cat /sys/fs/cgroup/cpu.stat").split()[1]) / 1e3


def pairs(network):
    streets = {"residential", "unclassified", "tertiary", "secondary", "primary"}
    nodes = sorted({n for w in network.ways.values()
                    if w["tags"].get("highway") in streets and not rc.roads.closed_to_cars(w["tags"])
                    for n in w["nodes"][1:-1]})
    west, south, east, north = BBOX
    nodes = [network.nodes[n] for n in nodes
             if west <= network.nodes[n][0] <= east and south <= network.nodes[n][1] <= north]
    chooser = random.Random(SEED)
    return [tuple(chooser.sample(nodes, 2)) for _ in range(TRIPS)]


def candidates(network, engine):
    lines, kinds, failed = [], Counter(), 0
    for number, (a, b) in enumerate(pairs(network)):
        try:
            found = {request: engine.routes(a, b, extra)[0] for request, extra in rc.REQUESTS.items()}
        except (ValueError, rc.bench.Rejected):
            failed += 1
            continue
        for request, routes in found.items():
            for place, r in enumerate(routes):
                checked = rc.roads.audit(network, r["line"])
                snap = max(rc.bench.haversine_m(p, e) for p, e in zip((a, b), r["ends"]))
                why = [v["kind"] for v in checked["violations"]] or \
                    ["off the extracted roads"] * (checked["matched_share"] < 0.95) or ["snap"] * (snap > MAX_SNAP)
                kinds.update(set(why))
                lines.append(f"CAND u{number:03} {request} {place} {r['metres']} {r['seconds']} 0 {int(bool(why))} 0")
    (HERE / "data/utrecht-candidates.txt").write_text("\n".join(lines) + "\n")
    return {"map_sha256": network.sha256, "seed": SEED, "trips_asked": TRIPS, "trips_failed": failed,
            "routes": len(lines), "routes_dropped": dict(kinds)}


def cost(network, engine, name):
    trips, rows = pairs(network), []

    def quote(trip, names):
        started = time.perf_counter()
        for request in names:
            engine.routes(*trip, rc.REQUESTS[request])
        return (time.perf_counter() - started) * 1000

    for label, names in QUOTES.items():
        for clients in (1, 2, 4, 8):
            before, started = cpu_ms(name), time.perf_counter()
            with ThreadPoolExecutor(clients) as executor:
                times = list(executor.map(lambda t: quote(t, names), trips))
            wall = time.perf_counter() - started
            rows.append({"quote": label, "provider_calls": len(names), "clients": clients,
                         **{k: round(v, 1) for k, v in rc.spread(times).items()},
                         "quotes_per_second": round(len(trips) / wall, 1),
                         "server_cpu_ms_per_quote": round((cpu_ms(name) - before) / len(trips), 2)})
    peak = inside(name, "grep VmHWM /proc/1/status").split()[1]
    return {"map_sha256": network.sha256, "trips": len(trips), "workers": 2, "host_cpus": os.cpu_count(),
            "peak_resident_mib": round(int(peak) / 1024), "rows": rows}


def main(mode, roads, endpoint, name):
    network = rc.roads.Network(json.loads(Path(roads).read_text()))
    engine = rc.Valhalla(endpoint, 10)
    result = candidates(network, engine) if mode == "candidates" else cost(network, engine, name)
    (HERE / f"results/utrecht-{mode}.json").write_text(json.dumps(result, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
