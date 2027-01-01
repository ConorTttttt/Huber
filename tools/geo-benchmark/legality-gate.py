#!/usr/bin/env python3
"""Fail when the chosen router broke an audited road rule, or when the proof is incomplete.

Reads the reports from benchmark-routing.py and the audits from audit-routes.py. Exit status 1
means the provider broke a rule. 2 means that the evidence is missing, malformed or incomplete.
Other providers are listed and never decide the result.

The audit reads the same OpenStreetMap file as the routers. A pass shows that the router followed
the rules in that map that the audit covers, not that the map or a journey is legally correct.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

from harness import bench

AREAS = Path(__file__).resolve().parents[2] / "infra" / "geo-experimental" / "areas.json"
MATCHED = 0.999  # Share of a route's length that the audit found on the map. Real runs give 1.0.


class Incomplete(Exception):
    """The evidence cannot show whether a rule was broken."""


def need(condition, message):
    if not condition:
        raise Incomplete(message)


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise Incomplete(f"{path.name}: {error}") from error


def corpus(directory, counts):
    """The case IDs that must run, as {id: whether a refusal is an accepted answer}."""
    try:
        cases = [c for c in bench.read_fixtures(directory) if c["layer"] == "routing_engine"]
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise Incomplete(f"case list {directory}: {error}") from error
    found = dict(Counter(c["category"] for c in cases))
    need(found == counts, f"case list has {found}, expected {counts}")
    return {c["id"]: c["expected"]["status"] == "rejected" for c in cases}


def measured(report, provider, sha256, cases):
    """The case IDs that got a route, after checking that every case ran and repeats agree."""
    settings = report["configuration"]
    need(settings["provider"] == provider, f"report is for {settings['provider']}")
    need(settings["metadata"]["pbf_sha256"] == sha256, "report is for another map")
    answers = {}
    for row in report["rows"]:
        if row["phase"] == "measured" and row["layer"] == "routing_engine":
            answers.setdefault(row["id"], []).append(
                row["route"]["geometry"]["coordinates"] if row["route"] else None)
    missing, extra = sorted(cases.keys() - answers), sorted(answers.keys() - cases)
    need(not missing and not extra, f"{len(missing)} cases never ran {missing[:5]}, {len(extra)} unknown {extra[:5]}")
    for name, routes in answers.items():
        # audit-routes.py reads only the first route of each case.
        need(all(r == routes[0] for r in routes), f"{name}: repeats took different routes")
        need(routes[0] is not None or cases[name], f"{name}: no route")
    return {name for name, routes in answers.items() if routes[0] is not None}


def violations(audits, provider, sha256, routed):
    """The provider's violations, after checking that the audit covered every route."""
    mine = [a for a in audits if a["provider"] == provider]
    need(len(mine) == 1, f"{len(mine)} audits of {provider}, expected 1")
    audit = mine[0]
    need(audit["pbf_sha256"] == sha256, "audit is for another map")
    rows = {row["id"]: row for row in audit["rows"]}
    need(len(rows) == len(audit["rows"]) == audit["routes"], "audit rows are repeated or missing")
    need(rows.keys() == routed, f"{len(rows.keys() ^ routed)} routes were not audited")
    found = [(name, v) for name, row in sorted(rows.items()) for v in row["violations"]]
    need(all(isinstance(v["kind"], str) for _, v in found), "a violation has no kind")
    tally = Counter(kind for row in audit["rows"] for kind in {v["kind"] for v in row["violations"]})
    need(dict(tally) == audit["routes_with"], "audit totals differ from its rows")
    if not found:
        loose = [n for n, row in rows.items() if not MATCHED <= row["matched_share"] <= 1.001]
        need(not loose, f"{len(loose)} routes do not follow the map {loose[:5]}")
    return found


def check(results, provider, sha256, suites):
    """Return (violations, problems) over every suite of {name: (case directory, counts)}."""
    need(suites, "no suite was given")
    broken, problems = [], []
    for suite, (directory, counts) in suites.items():
        try:
            need(counts, "areas.json gives no case counts")
            routed = measured(load(results / f"{provider}-{suite}.json"), provider, sha256,
                              corpus(directory, counts))
            need(routed, "no route was measured")
            found = violations(load(results / f"audit-{suite}.json"), provider, sha256, routed)
            broken += [(suite, *item) for item in found]
            print(f"{provider} {suite}: {len(routed)} routes audited, {len(found)} violations")
        except Incomplete as error:
            problems.append(f"{suite}: {error}")
        except (KeyError, TypeError, AttributeError, IndexError, ValueError) as error:
            problems.append(f"{suite}: malformed evidence, {type(error).__name__}: {error}")
    return broken, problems


def compare(results, providers, suites):
    """Print the other providers' results. Nothing here changes the exit status."""
    for provider in providers:
        for suite in suites:
            try:
                audit = next(a for a in load(results / f"audit-{suite}.json") if a["provider"] == provider)
                print(f"{provider} {suite} (comparison only): {audit['routes']} routes audited, "
                      f"routes with a violation {audit['routes_with']}")
            except (Incomplete, StopIteration, KeyError, TypeError) as error:
                print(f"{provider} {suite} (comparison only): no audit, {type(error).__name__}")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path, help="directory with PROVIDER-SUITE.json and audit-SUITE.json")
    parser.add_argument("--area", default="valencia", help="block of areas.json with the map hash and case counts")
    parser.add_argument("--areas", type=Path, default=AREAS)
    parser.add_argument("--provider", default="valhalla")
    parser.add_argument("--compare", nargs="*", default=[])
    parser.add_argument("--suite", action="append", required=True, metavar="NAME=CASE_DIRECTORY")
    args = parser.parse_args(argv)
    try:
        area = load(args.areas)[args.area]
        suites = {name: (Path(directory), area["audited_cases"].get(name))
                  for name, _, directory in (s.partition("=") for s in args.suite)}
        need(suites.keys() == area["audited_cases"].keys(),
             f"suites {sorted(suites)} differ from areas.json {sorted(area['audited_cases'])}")
        broken, problems = check(args.results, args.provider, area["map"]["sha256"], suites)
    except (Incomplete, KeyError, TypeError, AttributeError) as error:
        broken, problems = [], [f"{type(error).__name__}: {error}"]
    compare(args.results, args.compare, [s.partition("=")[0] for s in args.suite])
    for suite, name, violation in broken:
        print(f"BROKEN RULE {args.provider} {suite} {name}: {json.dumps(violation)}")
    for problem in problems:
        print(f"INCOMPLETE {args.provider} {problem}")
    if not broken and not problems:
        print("PASSED for the rules the audit covers. This is not proof that the map or a journey is legal.")
    return 1 if broken else 2 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
