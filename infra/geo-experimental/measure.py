#!/usr/bin/env python3
"""Build, benchmark, break and restart each experimental provider, one at a time.

Uses the pinned Compose stack after setup.sh. Writes reports to an ignored directory.
Standard library only. Times depend on this host and are not production figures.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / "tools" / "geo-benchmark"
COMPOSE = ["docker", "compose", "-f", str(HERE / "compose.experimental.yaml"), "--profile", "*"]
PORTS = {"valhalla": 18002, "osrm": 15000, "graphhopper": 18989, "photon": 12322}
AREA = os.environ.get("GEO_AREA", "valencia")
PIN = json.loads((HERE / "areas.json").read_text(encoding="utf-8"))[AREA]
FIXTURES = HERE.parents[1] / PIN["fixtures"]


def run(*command, check=True):
    result = subprocess.run(command, capture_output=True, text=True)
    if check and result.returncode:
        raise RuntimeError(f"{' '.join(command[-4:])}: {result.stderr.strip()[-600:]}")
    return result


def container(service):
    return run(*COMPOSE, "ps", "-aq", service).stdout.strip()


def peak_memory(identifier):
    """The kernel's peak for the container. Includes page cache charged to it."""
    for path in (f"/sys/fs/cgroup/memory/docker/{identifier}/memory.max_usage_in_bytes",
                 f"/sys/fs/cgroup/system.slice/docker-{identifier}.scope/memory.peak",
                 f"/sys/fs/cgroup/docker/{identifier}/memory.peak"):
        try:
            return int(Path(path).read_text())
        except (OSError, ValueError):
            continue
    return None


def memory_now(identifier):
    return run("docker", "stats", "--no-stream", "--format", "{{.MemUsage}}", identifier).stdout.strip()


def ready(service):
    return run(str(HERE / "verify.sh"), service, check=False).returncode == 0


def wait_ready(service, started, limit=900):
    while not ready(service):
        state = run("docker", "inspect", "--format", "{{.State.Status}} {{.State.ExitCode}}",
                    container(service)).stdout.strip()
        if not state.startswith("running"):
            raise RuntimeError(f"{service} stopped: {state}. Read its container log")
        if time.monotonic() - started > limit:
            raise RuntimeError(f"{service} did not answer a real query within {limit} s")
        time.sleep(0.25)
    return round(time.monotonic() - started, 2)


def versions(service, state):
    """Engine version from the running service where it reports one, otherwise from its image."""
    image = run("docker", "inspect", "--format", "{{.Config.Image}}", container(service)).stdout.strip()
    engine = {"valhalla": "3.9.3", "osrm": "26.11.0", "graphhopper": "11.2", "photon": "1.3.0"}[service]
    port, path = PORTS[service], {"valhalla": "/status", "graphhopper": "/info"}.get(service)
    if path:
        reported = json.loads(run("curl", "--noproxy", "127.0.0.1", "-fsS",
                                  f"http://127.0.0.1:{port}{path}").stdout)["version"]
        if not reported.startswith(engine):
            raise RuntimeError(f"{service} reports {reported}, expected {engine}")
    found = {"image": image, "engine_version": engine}
    if service == "photon":
        return {**found, "dataset_version": Path(PIN["photon"]["url"]).name.removesuffix(".jsonl.zst") + "-" + AREA}
    source = json.loads((state / "input" / f"{AREA}.json").read_text())
    return {**found, "pbf_sha256": source["sha256"],
            "dataset_version": "geofabrik-" + Path(source["source_url"]).name.removesuffix(".osm.pbf")}


def benchmark(service, meta, out, name, *extra, fixtures=FIXTURES):
    report = out / f"{service}-{name}.json"
    result = run(sys.executable, str(TOOLS / "benchmark-routing.py"), "--provider", service,
                 "--endpoint", f"http://127.0.0.1:{PORTS[service]}",
                 "--engine-version", meta["engine_version"], "--dataset-version", meta["dataset_version"],
                 "--pbf-sha256", meta["pbf_sha256"],
                 "--profile-evidence", "infra/geo-experimental at " + run(
                     "git", "-C", str(HERE), "rev-parse", "HEAD").stdout.strip(),
                 "--fixtures", str(fixtures), "--json", str(report), *extra, check=False)
    if result.returncode == 2:
        raise RuntimeError(result.stderr.strip())
    return json.loads(report.read_text())


def without_times(log):
    """Drop fractional clock times. The seconds of 23:20:39.512 look like the latitude 39.5.

    A number with its own decimal point after the comma, as in 23:20:39,39.5, is not a fraction.
    """
    return re.sub(r"\d{2}:\d{2}:\d{2}[.,]\d+(?![\d]|\.\d)", "", log)


def finds(text, points, words):
    """The log lines that hold a trip position or a searched word.

    A short number such as 39.5 is also an elapsed time in GraphHopper's log, "t(total):  39.51". So a
    coordinate counts alone only with four decimals or more. Otherwise both must be on one line.
    """
    def holds(line, point):
        exact = [str(c) for c in point if len(str(c).partition(".")[2]) >= 4]
        return any(c in line for c in exact) if exact else all(str(c) in line for c in point)
    return [line for line in without_times(text).splitlines()
            if any(holds(line, p) for p in points) or any(w in line for w in words)]


def coordinates_in_logs(identifier):
    """Whether the engine wrote a benchmark position or a word from a search to its log."""
    logs = run("docker", "logs", identifier)
    cases = [json.loads(line)["params"] for line in (FIXTURES / "route-cases.jsonl").read_text().splitlines()]
    points = {tuple(case[end]) for case in cases for end in ("from", "to")}
    lookups = json.loads((FIXTURES / "geocoding-lookups.json").read_text())
    found = finds(logs.stdout + "\n" + logs.stderr, points,
                  {case["text"].split()[0] for case in lookups["search"] if "near" in case})
    for line in found[:3]:
        print("log finding, digits hidden:", re.sub(r"\d", "0", line)[:200], file=sys.stderr)
    return bool(found)


def outage(service, meta, out, fixtures, name):
    """One real route request while the provider is down. It must fail and carry no route."""
    row = benchmark(service, meta, out, name, "--timeout", "2", fixtures=fixtures)["rows"][0]
    return {"error": f"{row['error_scope']}/{row['error_code']}", "route_returned": bool(row["route"]),
            "latency_ms": round(row["latency_ms"], 1)}


def measure(service, state, out, runs, legality=None):
    result = {"service": service}
    run(*COMPOSE, "rm", "-sf", service)
    started = time.monotonic()
    if service == "osrm":
        built = run(*COMPOSE, "run", "--rm", "--no-deps", "osrm", "osrm-build")
        result["osrm_build_s"] = round(time.monotonic() - started, 2)
        # The build container is gone, so use the peak that each OSRM step prints.
        peaks = re.findall(r"peak bytes used: (\d+)", built.stdout + built.stderr)
        result["osrm_build_peak_bytes"] = max(map(int, peaks), default=None)
        started = time.monotonic()
    run(*COMPOSE, "up", "-d", "--no-deps", service)
    result["first_start_to_answer_s"] = wait_ready(service, started)
    identifier = container(service)
    result.update(versions(service, state))
    if service == "photon":
        report = out / "photon.json"
        run(sys.executable, str(TOOLS / "benchmark-geocoding.py"), "--lookups",
            str(FIXTURES / "geocoding-lookups.json"), "--engine-version", "1.3.0",
            "--dataset-version", result["dataset_version"], "--runs", str(runs),
            "--json", str(report), check=False)
        found = json.loads(report.read_text())
        result["lookups"] = {k: found[k] for k in ("cases", "passed", "stable", "latency_ms")}
        result["lookups"]["failed"] = {r["id"]: r["reason"] for r in found["rows"] if r["reason"]}
    else:
        for name, concurrency in (("serial", "1"), ("concurrent4", "4")):
            report = benchmark(service, result, out, name, "--warmup", "1", "--runs", str(runs),
                               "--concurrency", concurrency)
            summary = report["by_execution"]["routing_engine"]
            result[name] = {k: summary[k] for k in (
                "counts", "successful_route_latency_ms", "snap_distance_m")}
            result[name]["max_route_latency_ms"] = max(
                (r["latency_ms"] for r in report["rows"] if r["phase"] == "measured" and r["route"]),
                default=None)
            result[name]["unstable"] = len(summary["repeatability"]["unstable_ids"])
        if legality:
            summary = benchmark(service, result, out, "legality", fixtures=legality)["by_execution"]
            result["legality"] = summary["routing_engine"]["counts"]
    result["coordinates_in_logs"] = coordinates_in_logs(identifier)
    result["memory_after_load"] = memory_now(identifier)
    result["peak_memory_bytes"] = peak_memory(identifier)
    volume = {"valhalla": "/state", "osrm": "/state", "graphhopper": "/state", "photon": "/data"}[service]
    result["data_volume_kib"] = int(run("docker", "exec", identifier, "du", "-sk", volume)
                                    .stdout.split()[0])
    if service != "photon":
        fixtures = out / "outage"
        fixtures.mkdir(exist_ok=True)
        source = FIXTURES / "route-cases.jsonl"
        (fixtures / "one-cases.jsonl").write_text(next(
            line for line in source.open(encoding="utf-8") if json.loads(line)["category"] == "valid_road_routing"))
        run("docker", "pause", identifier)
        try:
            result["frozen"] = outage(service, result, out, fixtures, "frozen")
        finally:
            run("docker", "unpause", identifier)
        run("docker", "kill", identifier)
        result["killed"] = outage(service, result, out, fixtures, "killed")
        started = time.monotonic()
        run("docker", "start", identifier)
    else:
        run("docker", "kill", identifier)
        started = time.monotonic()
        run("docker", "start", identifier)
    result["restart_after_kill_to_answer_s"] = wait_ready(service, started)
    if service != "photon":
        # A restarted container has a fresh memory counter, so this excludes building the graph.
        benchmark(service, result, out, "after-restart", "--runs", "1")
        result["serving_peak_memory_bytes"] = peak_memory(container(service))
    run(*COMPOSE, "stop", service)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("services", nargs="*", default=list(PORTS), metavar="SERVICE",
                        help=f"any of {', '.join(PORTS)}")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--legality", type=Path, help="case directory from road-cases.py")
    parser.add_argument("--out", type=Path, default=HERE / "results")
    args = parser.parse_args()
    if set(args.services) - set(PORTS):
        parser.error("unknown service")
    config = json.loads(run(*COMPOSE, "config", "--format", "json").stdout)
    state = Path(next(v["source"] for v in config["services"]["photon"]["volumes"]
                      if v["target"] == "/jars")).parent
    args.out.mkdir(parents=True, exist_ok=True)
    summary, failed = {"area": AREA, "host_cpus": os.cpu_count(), "results": []}, False
    for service in args.services:
        try:
            result = measure(service, state, args.out, args.runs, args.legality)
            summary["results"].append(result)
            failed |= result["coordinates_in_logs"]
        except (RuntimeError, OSError, KeyError, ValueError) as error:
            failed = True
            summary["results"].append({"service": service, "status": "NOT MEASURED", "reason": str(error)})
        (args.out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
