#!/usr/bin/env python3
"""Recompute every table in RESULTS.md. Deterministic: same inputs, same bytes. Under a minute.

Money is in minor units of the synthetic price sheet, shown as units with two decimals.
"""
import csv
import json
import math
import random
import statistics
from pathlib import Path

from data_sets import HERE, PACKAGE_A, REQUEST_SETS, EVIDENCE, UTRECHT_SHA256, load, package_a_rows, pool, valencia
from policy import (POLICIES, Route, Sheet, cheapest, decide, distinct, fare, fastest, frontier,
                    shortest, split, weighted, within)

SHEET = Sheet()
OUT = []
STUDY = "2 alternatives + shortest"


def p(values, percent):
    """Nearest rank, as in the repository's benchmark."""
    ordered = sorted(values)
    return ordered[math.ceil(len(ordered) * percent / 100) - 1]


def money(x):
    return f"{x / 100:.2f}"


def table(title, head, rows, note=""):
    OUT.extend([f"## {title}", "", *([note, ""] if note else []), "| " + " | ".join(head) + " |",
                "|" + "---|" * len(head), *("| " + " | ".join(map(str, r)) + " |" for r in rows), ""])


def results(routes, policy, sheet=SHEET):
    """One record for each trip, against the fastest route offered."""
    rows = []
    for trip, offered in routes.items():
        chosen, price, quick = decide(policy, offered, sheet)
        base = fare(sheet, quick.metres, quick.seconds)
        rows.append({"trip": trip, "metres": chosen.metres, "seconds": chosen.seconds, "fare": price,
                     "d_metres": chosen.metres - quick.metres, "d_seconds": chosen.seconds - quick.seconds,
                     "d_fare": price - base, "detour": 100 * (chosen.seconds / quick.seconds - 1),
                     "base": base, "base_s": quick.seconds, "moved": chosen != quick})
    return rows


def mean(rows, key):
    return statistics.fmean(r[key] for r in rows)


def check(raw):
    """The recovered candidates must give exactly the committed package A results."""
    committed = package_a_rows()
    routes = pool(raw, REQUEST_SETS[STUDY])
    assert set(routes) == set(committed) and len(routes) == 272
    for trip, offered in routes.items():
        quick, short = fastest(offered, SHEET), shortest(within(offered, 15), SHEET)
        got = [quick.metres, quick.seconds, short.metres, short.seconds,
               fare(SHEET, quick.metres, quick.seconds), fare(SHEET, short.metres, short.seconds)]
        row = committed[trip]
        assert got == [int(row[k]) for k in ("fastest_m", "fastest_s", "balanced_m", "balanced_s",
                                             "fare_fastest", "fare_balanced")], trip
    summary = json.loads((EVIDENCE / "summary.json").read_text())["policies"]
    for name, key in PACKAGE_A.items():
        r = pool(raw, REQUEST_SETS[name])
        want = summary[key]["fare"]
        assert sum(x["base"] for x in results(r, "A")) == want["total_fastest"]
        assert sum(x["fare"] for x in results(r, "C")) == want["total_without_cap"]
        assert sum(x["fare"] for x in results(r, "H")) == want["total_with_cap"]
        assert sum(x["fare"] for x in results(r, "D")) == want["total_if_cheapest_were_chosen"]


def comparison(routes, name):
    n, all_rows = len(routes), {k: results(routes, k) for k in POLICIES}
    cheap = {r["trip"]: (r["metres"], r["seconds"]) for r in all_rows["D"]}
    main, tails = [], []
    for k, (label, _) in POLICIES.items():
        rows = all_rows[k]
        d, savings = [r["d_fare"] for r in rows], [-r["d_fare"] for r in rows]
        main.append([k, label, money(mean(rows, "fare")), money(statistics.fmean(d)), f"{statistics.median(d) / 100:.2f}",
                     f"{100 * sum(x < 0 for x in d) / n:.1f}%", f"{100 * sum(x > 0 for x in d) / n:.1f}%",
                     money(max(0, max(d))), sum(r["moved"] for r in rows),
                     sum((r["metres"], r["seconds"]) != cheap[r["trip"]] for r in rows)])
        tails.append([k, f"{mean(rows, 'd_metres'):.0f}", max(r["d_metres"] for r in rows), f"{mean(rows, 'd_seconds'):.0f}",
                      p([r["d_seconds"] for r in rows], 95), max(r["d_seconds"] for r in rows),
                      f"{p([r['detour'] for r in rows], 95):.1f}%", f"{max(r['detour'] for r in rows):.1f}%",
                      sum(r["detour"] > 15 for r in rows), money(p(savings, 95)), money(max(savings))])
    table(f"{name}: fares against the fastest route offered",
          ["", "Policy", "Mean fare", "Mean change", "Median change", "Cheaper", "Dearer", "Largest increase",
           "Route differs from A", "Route differs from D"], main, f"{n} trips.")
    table(f"{name}: distance, time and tails",
          ["", "Mean m", "Most m added", "Mean s added", "p95 s", "Most s", "p95 detour in time", "Worst detour",
           "Trips over 15%", "p95 saving", "Largest saving"], tails)
    return all_rows


def moved_only(rows):
    lines = []
    for k in "BCDEFG":
        r = [x for x in rows[k] if x["moved"]]
        saved = [-x["d_fare"] for x in r]
        rate = [60 * s / x["d_seconds"] for s, x in zip(saved, r) if x["d_seconds"]]
        lines.append([k, len(r), money(statistics.fmean(saved)), money(statistics.median(saved)),
                      f"{statistics.fmean(x['d_seconds'] for x in r):.0f}", money(statistics.median(rate)),
                      sum(s < 10 for s in saved), sum(v < 15 for v in rate)])
    table("Valencia: only the trips whose route changes",
          ["", "Trips", "Mean saving", "Median saving", "Mean s added", "Median saving per extra minute",
           "Saving under 0.10", "Saving under 0.15 a minute"], lines)


def bands(routes, rows):
    lines = []
    for low, high in ((0, 3000), (3000, 6000), (6000, 12000), (12000, 99999)):
        keep = {t for t, o in routes.items() if low <= fastest(o, SHEET).metres < high}
        d = [r for r in rows["D"] if r["trip"] in keep]
        c = [r for r in rows["C"] if r["trip"] in keep]
        lines.append([f"{low / 1000:.0f} to {high / 1000:.0f} km" if high < 99999 else f"over {low / 1000:.0f} km",
                      len(d), money(mean(d, "base")), money(mean(d, "d_fare")),
                      f"{100 * mean(d, 'd_fare') / mean(d, 'base'):.1f}%", f"{mean(d, 'd_seconds'):.0f}",
                      sum(r["d_fare"] > 0 for r in c)])
    table("Valencia: policy D by length of the fastest route",
          ["Length", "Trips", "Fastest fare", "Mean change", "Share", "Mean s added", "Dearer under C"], lines)


def thresholds(routes):
    lines = []
    for limit in (0, 5, 8, 10, 12, 15, 18, 20, 25, 30, 50, 10_000):
        d, c, extra = [], [], []
        for offered in routes.values():
            kept = within(distinct(offered), limit)
            quick, a, b = fastest(kept, SHEET), cheapest(kept, SHEET), shortest(kept, SHEET)
            base = fare(SHEET, quick.metres, quick.seconds)
            d.append(fare(SHEET, a.metres, a.seconds) - base)
            c.append(fare(SHEET, b.metres, b.seconds) - base)
            extra.append(a.seconds - quick.seconds)
        lines.append([f"{limit}%" if limit < 10_000 else "none", money(statistics.fmean(d)), sum(x < 0 for x in d),
                      f"{statistics.fmean(extra):.0f}", max(extra), sum(x > 0 for x in c), money(max(c))])
    table("Valencia: the time limit", ["Limit", "D: mean change", "D: trips cheaper", "D: mean s added", "D: most s added",
                                       "C: trips dearer", "C: largest increase"], lines)
    lines = []
    for low, high in ((0, 5), (5, 10), (10, 15), (15, 20), (20, 30), (30, 10_000)):
        saved, added = [], []
        for offered in routes.values():
            offered = distinct(offered)
            a, b = (cheapest(within(offered, x), SHEET) for x in (low, high))
            if a != b:
                saved.append(fare(SHEET, a.metres, a.seconds) - fare(SHEET, b.metres, b.seconds))
                added.append(b.seconds - a.seconds)
        lines.append([f"{low}% to {high}%" if high < 10_000 else f"{low}% to none", len(saved), money(statistics.fmean(saved)),
                      f"{statistics.fmean(added):.0f}", money(60 * sum(saved) / sum(added))])
    table("Valencia: what each step of the limit buys under D",
          ["Limit raised from", "Trips that change", "Mean further saving", "Mean further seconds", "Saving per further minute"], lines)
    near, jumps = 0, []
    for offered in routes.values():
        kept = distinct(offered)
        quick, best = fastest(kept, SHEET), cheapest(within(kept, 15), SHEET)
        others = [r for r in within(kept, 15) if r != best]
        if best == quick:
            continue
        nxt = cheapest(others, SHEET)
        jump = fare(SHEET, nxt.metres, nxt.seconds) - fare(SHEET, best.metres, best.seconds)
        if best.seconds * 100 > quick.seconds * 113:
            near += 1
            jumps.append(jump)
    table("Valencia: trips where a small time change flips the limit", ["Chosen by D between 13% and 15%", "Mean fare jump if lost", "Largest"],
          [[near, money(statistics.fmean(jumps)), money(max(jumps))]])


def request_sets(raw):
    lines, prices = [], {}
    for name, names in REQUEST_SETS.items():
        routes = pool(raw, names)
        rows = results(routes, "D")
        prices[name] = {r["trip"]: r["fare"] for r in rows}
        count = [len({(r.metres, r.seconds) for r in o}) for o in routes.values()]
        lines.append([name, len(names), f"{statistics.fmean(count):.2f}", sum(c == 1 for c in count),
                      money(mean(rows, "base")), money(mean(rows, "fare")), f"{mean(rows, 'seconds') / 60:.2f}"])
    full, study = prices["All seven"], prices[STUDY]
    for row in lines:
        mine = prices[row[0]]
        row += [sum(mine[t] > full[t] for t in full), money(max(mine[t] - full[t] for t in full)),
                sum(mine[t] < full[t] for t in full)]
    table("Valencia: policy D depends on which routes are requested",
          ["Request", "Provider calls", "Mean different routes", "Trips with one route", "Mean fastest fare", "Mean D fare",
           "Mean minutes", "Dearer than all seven", "By at most", "Cheaper than all seven"], lines,
          "Routes count as different when metres or seconds differ. Cheaper than all seven happens when more "
          "requests find a faster route, which tightens the time limit.")
    lost = [prices["2 alternatives"][t] - study[t] for t in study]
    table("Valencia: if the `shortest` request fails and only the alternatives are used",
          ["Trips with another fare", "Dearer", "Mean change", "Largest"],
          [[sum(x != 0 for x in lost), sum(x > 0 for x in lost), money(statistics.fmean(lost)), money(max(lost))]])


def against_best_known(raw, name):
    """D promises never to cost more than the fastest route OFFERED. Judge it against all seven requests."""
    full = {t: fastest(distinct(o), SHEET) for t, o in pool(raw, REQUEST_SETS["All seven"]).items() if o}
    lines = []
    for label, names in REQUEST_SETS.items():
        rows = results({t: o for t, o in pool(raw, names).items() if t in full}, "D")
        up = [r["fare"] - fare(SHEET, full[r["trip"]].metres, full[r["trip"]].seconds) for r in rows]
        late = [r["seconds"] * 100 > full[r["trip"]].seconds * 115 for r in rows]
        lines.append([label, len(names), money(mean(rows, "fare")), money(statistics.fmean(up)),
                      sum(r["base_s"] == full[r["trip"]].seconds for r in rows), sum(late),
                      f"{max(100 * (r['seconds'] / full[r['trip']].seconds - 1) for r in rows):.1f}%",
                      sum(x > 0 for x in up), money(max(up))])
    table(f"{name}: policy D judged against the fastest route any request found",
          ["Request", "Provider calls", "Mean D fare", "Mean change", "Trips where the fastest known is offered", "Over 15% slower",
           "Worst", "Dearer", "Largest increase"], lines, f"{len(full)} trips. Faster routes than these may exist.")


def noise(routes):
    """SIMULATION. No second Valencia map exists in the evidence, so perturb every route at random."""
    lines = []
    for label, size in (("1%", 0.01), ("3%", 0.03), ("5%", 0.05)):
        for k in ("A", "C", "D", "E", "F", "G"):
            chooser, moves, switched = random.Random(20270101), [], 0
            for _ in range(20):
                for offered in routes.values():
                    offered = distinct(offered)
                    changed = [Route(max(1, round(r.metres * (1 + chooser.uniform(-size / 5, size / 5)))),
                                     max(1, round(r.seconds * (1 + chooser.uniform(-size, size)))), str(i))
                               for i, r in enumerate(offered)]
                    old, new = decide(k, offered, SHEET), decide(k, changed, SHEET)
                    moves.append(abs(new[1] - old[1]))
                    switched += offered[int(new[0].line)] != old[0]
            lines.append([label, k, f"{100 * switched / len(moves):.1f}%", money(statistics.fmean(moves)),
                          money(p(moves, 95)), money(max(moves))])
    table("SIMULATION: random changes to every route's time",
          ["Time change up to", "Policy", "Another route chosen", "Mean fare move", "p95", "Largest"], lines,
          "20 draws for each trip. Distance changes by up to a fifth as much. The noise is invented.")


def weighted_requests(raw, routes):
    lines = []
    for name in ("default", "distance_25", "distance_50", "distance_75", "distance_100", "shortest"):
        d, detour = [], []
        for trip, offered in routes.items():
            r, q = raw[trip][name][0], fastest(distinct(offered), SHEET)
            d.append(fare(SHEET, r.metres, r.seconds) - fare(SHEET, q.metres, q.seconds))
            detour.append(100 * (r.seconds / q.seconds - 1))
        lines.append([name, money(statistics.fmean(d)), sum(x < 0 for x in d), sum(x > 0 for x in d), money(max(d)),
                      f"{max(detour):.1f}%", sum(x > 15 for x in detour)])
    table("Valencia: taking one weighted route straight from Valhalla",
          ["Request", "Mean change against A", "Cheaper", "Dearer", "Largest increase", "Worst detour", "Trips over 15%"], lines,
          "`distance_N` is Valhalla's `use_distance` option at N/100. One call, no choice by Huber. A is the fastest of the studied request.")


def fairness(routes, rows):
    lines = []
    for k in "ACDEFG":
        by = {r["trip"]: r for r in rows[k]}
        gaps = [abs(by[t]["fare"] - by[">".join(reversed(t.split(">")))]["fare"]) for t in by if t < ">".join(reversed(t.split(">")))]
        lines.append([k, len(gaps), money(statistics.median(gaps)), money(p(gaps, 95)), money(max(gaps))])
    table("Valencia: there and back", ["", "Pairs", "Median gap", "p95", "Largest"], lines,
          "The fare from X to Y against Y to X. One-way streets make real differences, so zero is not the target.")
    beaten = []
    for t, offered in routes.items():
        a = fastest(distinct(offered), SHEET)
        beaten.append(fare(SHEET, a.metres, a.seconds) - min(fare(SHEET, r.metres, r.seconds) for r in offered))
    table("Valencia: what A charges over the cheapest route offered", ["Trips", "Mean", "p95", "Largest"],
          [[sum(x > 0 for x in beaten), money(statistics.fmean(beaten)), money(p(beaten, 95)), money(max(beaten))]])


def uncertainty(rows):
    chooser = random.Random(7)
    points = sorted({x for r in rows["D"] for x in r["trip"].split(">")})
    lines = []
    for k in "CDEFG":
        by, means = {r["trip"]: r["d_fare"] for r in rows[k]}, []
        for _ in range(2000):
            weight = {x: 0 for x in points}
            for x in chooser.choices(points, k=len(points)):
                weight[x] += 1
            pairs = [(weight[a] * weight[b], by[f"{a}>{b}"]) for a in points for b in points if a != b]
            means.append(sum(w * v for w, v in pairs) / sum(w for w, _ in pairs))
        each = [statistics.fmean(v for t, v in by.items() if x not in t.split(">")) for x in points]
        lines.append([k, money(statistics.fmean(by.values())), f"{money(p(means, 2.5))} to {money(p(means, 97.5))}",
                      f"{money(min(each))} to {money(max(each))}"])
    table("Valencia: how far the mean change could move with other points", ["", "Mean change", "95% interval", "Leaving out one point"],
          lines, "Resamples the 17 points, not the 272 trips, because trips that share a point are related.")


def drivers(routes, rows):
    lines = []
    for k in "ABCDEFG":
        out = []
        for r in rows[k]:
            driver, coop, _ = split(SHEET, r["metres"], r["seconds"])
            out.append((driver, coop, r["metres"] / 1000, r["seconds"] / 3600))
        pay, coop, km, hours = (sum(x[i] for x in out) for i in range(4))
        n = len(out)
        lines.append([k, money(pay / n), money(coop / n), f"{km / n:.2f}", f"{60 * hours / n:.2f}", money(pay / hours),
                      *(money((pay - c * km) / hours) for c in (15, 30, 45)),
                      *(money((pay - 30 * km) / (hours + n * idle / 60)) for idle in (5, 10))])
    table("Driver: pay under the current price sheet",
          ["", "Driver share", "Cooperative", "km", "Minutes", "Per driving hour", "Less 0.15/km", "Less 0.30/km", "Less 0.45/km",
           "Less 0.30/km, 5 idle min a trip", "Less 0.30/km, 10 idle min a trip"], lines,
          "Driving hour means estimated time with the passenger. Running costs and idle time are assumptions.")

    def gap(k, cost):
        total = 0
        for r in rows[k]:
            a = split(SHEET, r["metres"] - r["d_metres"], r["base_s"])[0]
            total += split(SHEET, r["metres"], r["seconds"])[0] - a - cost * r["d_metres"] / 1000
        return total / len(rows[k])
    table("Driver: change in pay per trip after running costs, against A",
          ["", *(f"{c / 100:.2f}/km" for c in (0, 15, 30, 45, 60))],
          [[k, *(money(gap(k, c)) for c in (0, 15, 30, 45, 60))] for k in "CDEFG"])

    d = rows["D"]
    a_pay = [split(SHEET, r["metres"] - r["d_metres"], r["base_s"])[0] for r in d]
    d_pay = [split(SHEET, r["metres"], r["seconds"])[0] for r in d]
    fee = [split(SHEET, r["metres"], r["seconds"])[1] for r in d]
    total = statistics.fmean(r["fare"] for r in d)
    lines = [["Driver gets the full share of the shown route (today's sheet)", money(statistics.fmean(d_pay)), money(total), money(statistics.fmean(fee))]]
    for part, label in ((1, "Driver is paid as if on the fastest route, cooperative funds it"),
                        (0.5, "Saving split evenly with the driver, cooperative funds it")):
        topup = statistics.fmean((a - b) * part for a, b in zip(a_pay, d_pay))
        lines.append([label, money(statistics.fmean(d_pay) + topup), money(total), money(statistics.fmean(fee) - topup)])
    for cut in (10, 20, 25):
        lines.append([f"Same passenger price, {cut}% commission instead of 2% on top", money(total * (1 - cut / 100)), money(total), money(total * cut / 100)])
    table("Driver: other ways to share the same policy D fare", ["Assumption", "Driver", "Passenger", "Cooperative keeps"], lines,
          "Averages for each trip. None of these is implemented except the first.")

    lines = []
    for slow in (1.0, 1.25, 1.5, 2.0):
        pay = sum(d_pay) - 30 * sum(r["metres"] for r in d) / 1000
        hours = sum(r["seconds"] for r in d) * slow / 3600
        metered = statistics.fmean(fare(SHEET, r["metres"], round(r["seconds"] * slow)) for r in d)
        lines.append([f"{slow:.2f} times the estimate", money(total), money(metered), money(metered - total), money(pay / hours),
                      money((pay + sum(22 * r["seconds"] * (slow - 1) / 60 for r in d)) / hours)])
    table("Fixed fare or meter when the trip is slower than estimated, policy D",
          ["Actual time", "Fixed fare", "Metered fare", "Carried by the driver if fixed", "Driver per hour, fixed", "Driver per hour, metered"],
          lines, "Less 0.30/km. The slowdowns are assumptions. No drive has been timed.")


def sheets(routes):
    options = {"Synthetic sheet: 1.35/km, 0.22/min": Sheet(), "1.35/km, no time charge": Sheet(per_min=0),
               "1.35/km, 0.35/min": Sheet(per_min=35), "0.85/km, 0.35/min": Sheet(200, 85, 35, 500, 500),
               "0.85/km, 0.70/min": Sheet(per_km=85, per_min=70), "0.40/km, 0.70/min": Sheet(per_km=40, per_min=70),
               "No distance charge, 0.70/min": Sheet(per_km=0, per_min=70)}
    lines = []
    for label, s in options.items():
        a, c, d = (results(routes, k, s) for k in "ACD")
        lines.append([label, f"{1000 * s.per_min / s.per_km:.0f} m" if s.per_km else "none", money(mean(a, "fare")), money(mean(c, "d_fare")), sum(r["d_fare"] > 0 for r in c),
                      money(max(0, max(r["d_fare"] for r in c))), money(mean(d, "d_fare")),
                      sum(r["d_fare"] > 0 for r in d), sum(r["moved"] for r in d),
                      sum((x["metres"], x["seconds"]) != (y["metres"], y["seconds"]) for x, y in zip(c, d))])
    table("Price sheets: C can cost more, D cannot",
          ["Sheet", "Metres worth one minute", "Mean fastest fare", "C: mean change", "C: trips dearer", "C: largest increase",
           "D: mean change", "D: trips dearer", "D: routes changed", "C and D differ"], lines,
          "Only the first sheet is Huber's, and it is synthetic. The others are invented to test the rules.")
    lines = []
    for rate in (0, 5, 10, 15, 25, 50, 100):
        for limit in (15, None):
            d = []
            for offered in routes.values():
                offered = distinct(offered)
                kept = within(offered, limit) if limit else offered
                q, x = fastest(offered, SHEET), weighted(kept, SHEET, rate)
                d.append((fare(SHEET, x.metres, x.seconds) - fare(SHEET, q.metres, q.seconds), x.seconds - q.seconds, 100 * (x.seconds / q.seconds - 1)))
            lines.append([money(rate), f"{60 * rate / 100:.0f}", "15%" if limit else "none", sum(x[0] < 0 for x in d), money(statistics.fmean(x[0] for x in d)),
                          f"{statistics.fmean(x[1] for x in d):.0f}", f"{max(x[2] for x in d):.1f}%"])
    table("Weighted objective: how much a passenger's minute is worth",
          ["Value of a minute", "Same, per hour", "Time limit", "Trips cheaper", "Mean change", "Mean s added", "Worst detour"], lines,
          "F has no time limit, D+ has 15%. At 0.00 they become \"cheapest\" without a limit, and D.")


def providers():
    """Three routers on the 241 older trips. One route each, so this is route and map disagreement only."""
    path = EVIDENCE.parent / "geo02-valencia-2026-12-31/trips.csv"
    with path.open() as stream:
        rows = [r for r in csv.DictReader(stream) if r["trip"] != "offshore-destination"]
    price = {e: [fare(SHEET, int(r[f"{e}_m"]), int(r[f"{e}_s"])) for r in rows] for e in ("valhalla", "osrm", "graphhopper")}
    lines = []
    for a, b in (("valhalla", "osrm"), ("valhalla", "graphhopper"), ("osrm", "graphhopper")):
        gap = [100 * abs(x - y) / min(x, y) for x, y in zip(price[a], price[b])]
        lines.append([f"{a} and {b}", len(gap), f"{statistics.median(gap):.1f}%", f"{p(gap, 95):.1f}%", f"{max(gap):.1f}%",
                      money(statistics.fmean(price[a]) - statistics.fmean(price[b]))])
    table("Valencia: the same trip priced from another router's first route",
          ["Routers", "Trips", "Median fare gap", "p95", "Largest", "Mean difference"], lines,
          "From the older evidence of 2026-12-31, whose trip ends are landmark centres. A fare depends on the provider.")


def main():
    raw = valencia()
    check(raw)
    routes = pool(raw, REQUEST_SETS[STUDY])
    count = [len({(r.metres, r.seconds) for r in o}) for o in routes.values()]
    front = [len(frontier(distinct(o))) for o in routes.values()]
    dup = sum(len(o) for o in routes.values())
    repeated = sum(len(o) - c for o, c in zip(routes.values(), count))
    table("Evidence used", ["Item", "Count"], [
        ["Candidate routes in the file, all seven requests", sum(len(v) for t in raw.values() for v in t.values())],
        ["Routes dropped by a check", 0], ["Directed trips", len(routes)], ["Unordered pairs of points", len(routes) // 2],
        ["Points", 17], [f"Routes from the studied request ({STUDY})", dup],
        ["of which repeat another route's metres and seconds", repeated],
        *([f"Trips with {k} different route{'s' * (k > 1)}", count.count(k)] for k in sorted(set(count))),
        *([f"Trips with {k} route{'s' * (k > 1)} on the time and distance frontier", front.count(k)] for k in sorted(set(front))),
        ["Fastest average speed of any route, km/h", f"{max(3.6 * r.metres / r.seconds for o in routes.values() for r in o):.0f}"]])
    rows = comparison(routes, "Valencia")
    moved_only(rows)
    bands(routes, rows)
    thresholds(routes)
    request_sets(raw)
    against_best_known(raw, "Valencia")
    weighted_requests(raw, routes)
    fairness(routes, rows)
    uncertainty(rows)
    noise(routes)
    sheets(routes)
    drivers(routes, rows)
    providers()
    utrecht = load(HERE / "data/utrecht-candidates.txt", UTRECHT_SHA256)
    against_best_known(utrecht, "Utrecht")
    other = pool(utrecht, REQUEST_SETS[STUDY])
    comparison({t: o for t, o in other.items() if o}, "Utrecht")
    with (HERE / "results/valencia-by-trip.csv").open("w") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["trip", *(f"{k}_{f}" for k in POLICIES for f in ("metres", "seconds", "fare"))])
        for i, trip in enumerate(routes):
            out.writerow([trip, *(rows[k][i][f] for k in POLICIES for f in ("metres", "seconds", "fare"))])
    text = "# Generated tables\n\nWritten by `analyse.py`. Do not edit. [RESULTS.md](../RESULTS.md) explains them.\n\n"
    (HERE / "results/tables.md").write_text(text + "\n".join(OUT))


if __name__ == "__main__":
    main()
