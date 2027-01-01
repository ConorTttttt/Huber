"""Edge cases from the GEO-02 fare brief, numbered as in the brief. Run: python3 -m unittest -v

Invented numbers unless a test says it reads recorded routes. Provider failures here exercise the
contract model. The real adapter's own failure tests are in crates/huber-geo-providers.
"""
import importlib.util
import itertools
import json
import random
import unittest
from pathlib import Path

from contract import Refused, quote
from data_sets import REQUEST_SETS, pool, valencia
from policy import (POLICIES, U32, Invalid, Route, Sheet, cheapest, decide, distinct, fare, frontier, knee,
                    split, weighted, within)

HERE = Path(__file__).resolve().parent
S = Sheet()


def raw(metres=5000, seconds=600, line="a", **extra):
    return {"metres": metres, "seconds": seconds, "line": line, **extra}


def refusal(alternates, short):
    try:
        quote({"alternates": alternates, "shortest": short}, S)
    except Refused as error:
        return str(error)
    return None


def pick(policy, *routes):
    return decide(policy, [Route(*r) for r in routes], S)[0].line


class Cases(unittest.TestCase):
    def test_shared_vectors(self):
        for case in json.loads((HERE / "vectors.json").read_text())["cases"]:
            with self.subTest(case["name"]):
                routes = [Route(*r) for r in case["routes"]]
                if case["chosen"] is None:
                    self.assertRaises(Invalid, decide, "D", routes, S)
                else:
                    chosen, price, _ = decide("D", routes, S)
                    self.assertEqual((chosen.line, price), (case["chosen"], case["total"]))

    def test_01_equal_duration(self):
        for policy in POLICIES:
            self.assertEqual(pick(policy, (6000, 600, "long"), (5000, 600, "short")), "short", policy)

    def test_02_equal_cost(self):
        self.assertEqual(fare(S, 5000, 660), fare(S, 5163, 600))
        self.assertEqual(pick("D", (5000, 660, "slow"), (5163, 600, "quick")), "quick")
        self.assertEqual(pick("C", (5000, 660, "slow"), (5163, 600, "quick")), "slow")

    def test_03_zero_and_near_zero(self):
        self.assertRaises(Invalid, decide, "D", [Route(0, 60)], S)
        self.assertEqual(refusal([raw(0, 60)], [raw(0, 60)]), "MalformedResponse")
        self.assertEqual(split(S, 1, 1), (450, 9, 459))

    def test_04_missing_duration(self):
        broken = raw()
        del broken["seconds"]
        self.assertEqual(refusal([raw(), broken], [raw()]), "MalformedResponse")

    def test_05_negative_or_malformed(self):
        for bad in (-1, 0, 1.5, float("nan"), float("inf"), "600", None, True, U32 + 1):
            self.assertEqual(refusal([raw(seconds=bad)], [raw()]), "MalformedResponse", bad)
            self.assertEqual(refusal([raw(metres=bad)], [raw()]), "MalformedResponse", bad)

    def test_06_overflow(self):
        big = Sheet(U32, U32, U32, U32, 10_000)
        # The largest sheet and route still fit in 64 bits at a unit size of 1000 m and 60 s.
        self.assertLess(fare(big, U32, U32), 2**64)
        self.assertGreater(U32 * 115, U32)  # Why the limit must be compared in 64 bits.
        self.assertRaises(Invalid, fare, S, U32 + 1, 1)

    def test_07_rounding(self):
        # 135 minor units per 1000 m: half a unit is reached between 3 m and 4 m.
        self.assertEqual([split(Sheet(minimum=0), m, 0)[0] for m in (3, 4, 11, 12)], [260, 261, 261, 262])
        # 22 per 60 s: 1 s is 0.37, 2 s is 0.73.
        self.assertEqual([split(Sheet(minimum=0), 0, t)[0] for t in (1, 2)], [260, 261])
        # Exactly half a unit goes up, for each component and for the 2% fee.
        half = Sheet(0, 1, 1, 0, 200)
        self.assertEqual([split(half, 499, 0)[0], split(half, 500, 0)[0]], [0, 1])
        self.assertEqual([split(half, 0, 29)[0], split(half, 0, 30)[0]], [0, 1])
        self.assertEqual([split(Sheet(b, 0, 0, 0, 200), 0, 0)[1] for b in (24, 25, 74, 75)], [0, 1, 1, 2])
        # Components round on their own, so a longer trip never gets cheaper.
        for policy_sheet in (S, half):
            fares = [fare(policy_sheet, m, 100) for m in range(0, 3000)]
            self.assertEqual(fares, sorted(fares))

    def test_08_order(self):
        routes = [Route(5000, 600, "b"), Route(5000, 600, "a"), Route(4800, 650, "c"), Route(7000, 500, "d")]
        for policy in POLICIES:
            self.assertEqual(len({decide(policy, list(o), S) for o in itertools.permutations(routes)}), 1, policy)

    def test_09_duplicates(self):
        one, two = Route(5000, 600, "a", "alternates[0]"), Route(5000, 600, "a", "shortest[0]")
        self.assertEqual(distinct([two, one, two]), [one])
        for policy in POLICIES:
            self.assertEqual(decide(policy, [one, two, Route(4000, 900, "z")], S),
                             decide(policy, [two, one, Route(4000, 900, "z"), one], S))

    def test_10_disconnected(self):
        self.assertEqual(refusal("NoRoute", "NoRoute"), "NoRoute")
        self.assertEqual(refusal([raw()], "NoRoute"), "NoRoute")
        self.assertEqual(refusal([], [raw()]), "MalformedResponse")

    def test_11_banned_turn_is_found_by_the_offline_audit(self):
        # Huber cannot see a banned turn at quote time. The repository's audit finds it offline.
        path = HERE.parents[1] / "tools/geo-benchmark/audit-routes.py"
        spec = importlib.util.spec_from_file_location("audit_routes", path)
        audit = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(audit)
        nodes = {"1": [-0.38, 39.47], "2": [-0.379, 39.47], "3": [-0.379, 39.471], "4": [-0.378, 39.47]}
        ways = {"1": {"nodes": [1, 2], "tags": {"highway": "residential"}},
                "2": {"nodes": [2, 3], "tags": {"highway": "residential"}},
                "3": {"nodes": [2, 4], "tags": {"highway": "residential", "motor_vehicle": "no"}}}
        network = audit.Network({"pbf_sha256": "0" * 64, "nodes": nodes, "ways": ways, "rivers": [], "restrictions": [
            {"id": 9, "from": [1], "to": [2], "via": 2, "kind": "no_left_turn"}]})

        def kinds(*path):
            return [v["kind"] for v in audit.audit(network, [nodes[n] for n in path])["violations"]]
        self.assertEqual(kinds("1", "2", "3"), ["forbidden_turn"])
        self.assertEqual(kinds("1", "2", "4"), ["closed_to_cars"])

    def test_12_timeout_gives_no_price(self):
        for code in ("Timeout", "ProviderUnavailable", "ProviderRateLimited"):
            self.assertEqual(refusal([raw()], code), code)
            self.assertEqual(refusal(code, [raw()]), code)
        with self.assertRaisesRegex(Refused, "ProviderUnavailable"):
            quote({"alternates": [raw()]}, S)

    def test_13_another_graph_can_change_the_fare(self):
        # Recorded routes. A faster road appears, the limit tightens, and the fare goes UP.
        trip = "mestalla-suecia>manises-centre"
        routes = pool(valencia(), REQUEST_SETS["2 alternatives + shortest"])[trip]
        before = decide("D", routes, S)
        after = decide("D", routes + [Route(10092, 700)], S)
        self.assertEqual((before[1], after[1]), (1847, 1917))
        self.assertLess(after[0].seconds, before[0].seconds)

    def test_14_accepted_fare_ignores_later_times(self):
        accepted = quote({"alternates": [raw()], "shortest": [raw()]}, S)
        later = quote({"alternates": [raw(seconds=900)], "shortest": [raw(seconds=900)]}, S)
        self.assertEqual((accepted["fare"], later["fare"]), (1178, 1290))
        # Nothing recomputes `accepted`. A new estimate is a new quote, never a change to this one.

    def test_15_cheap_crawl_is_refused_by_a_limit_only(self):
        routes = ((12000, 900, "fast"), (6000, 1800, "crawl"))
        self.assertEqual([pick(p, *routes) for p in "ABCDEF"], ["fast", "crawl", "fast", "fast", "fast", "crawl"])

    def test_16_longer_but_cheaper(self):
        routes = ((5000, 600, "long"), (4950, 680, "short"))
        self.assertEqual((pick("C", *routes), pick("D", *routes)), ("short", "long"))
        self.assertLess(fare(S, 5000, 600), fare(S, 4950, 680))

    def test_17_unrealistically_fast(self):
        honest = [raw(9000, 700, "a"), raw(7000, 780, "b")]
        fake = raw(9000, 100, "ghost")
        # Without a speed check, a false time removes every honest route.
        self.assertEqual(pick("D", (9000, 700, "a"), (7000, 780, "b"), (9000, 100, "ghost")), "ghost")
        self.assertEqual(refusal(honest + [fake], honest), "MalformedResponse")

    def test_18_nothing_passes(self):
        self.assertEqual(refusal([raw(snap=51)], [raw(snap=51)]), "ExcessiveSnapDistance")
        self.assertEqual(refusal([raw(in_area=False)], [raw(in_area=False)]), "OutsideServiceArea")
        self.assertIsNone(refusal([raw(snap=50)], [raw(snap=51)]))


class Properties(unittest.TestCase):
    """Random route sets and price sheets from a fixed seed."""

    def sets(self, count=3000):
        r = random.Random(11)
        for _ in range(count):
            sheet = Sheet(r.randrange(500), r.randrange(300), r.randrange(100), r.randrange(900), r.randrange(2500))
            yield sheet, distinct([Route(r.randrange(1, 20000), r.randrange(60, 2000), str(i))
                                   for i in range(r.randrange(1, 6))]), r

    def test_limited_and_cheapest_rules_never_cost_more_than_the_fastest(self):
        for sheet, routes, _ in self.sets():
            for policy in ("D", "E", "F", "H", "D+"):
                _, price, quick = decide(policy, routes, sheet)
                self.assertLessEqual(price, fare(sheet, quick.metres, quick.seconds))
            for policy, limit in (("C", 115), ("D", 115), ("E", 110), ("H", 115), ("D+", 115)):
                chosen, _, quick = decide(policy, routes, sheet)
                self.assertLessEqual(chosen.seconds * 100, quick.seconds * limit)

    def test_the_cheapest_allowed_price_is_on_the_frontier(self):
        for sheet, routes, _ in self.sets():
            allowed = within(routes, 15)
            best, edge = cheapest(allowed, sheet), cheapest(frontier(allowed), sheet)
            self.assertEqual(fare(sheet, best.metres, best.seconds), fare(sheet, edge.metres, edge.seconds))

    def test_removing_a_route_that_is_neither_fastest_nor_chosen_changes_nothing_in_d(self):
        for sheet, routes, r in self.sets():
            chosen, price, quick = decide("D", routes, sheet)
            others = [x for x in routes if x not in (chosen, quick)]
            if others:
                fewer = [x for x in routes if x != r.choice(others)]
                self.assertEqual(decide("D", fewer, sheet)[:2], (chosen, price))

    def test_the_knee_can_move_when_an_unrelated_route_goes(self):
        routes = [Route(10000, 600, "a"), Route(8900, 660, "b"), Route(8000, 800, "c"), Route(1000, 3000, "far")]
        self.assertNotEqual(knee(distinct(routes), S).line, knee(distinct(routes[:3]), S).line)

    def test_zero_rate_is_policy_d(self):
        for sheet, routes, _ in self.sets(500):
            self.assertEqual(weighted(within(routes, 15), sheet, 0), cheapest(within(routes, 15), sheet))

    def test_recorded_routes_in_any_order(self):
        r = random.Random(3)
        for offered in pool(valencia(), REQUEST_SETS["2 alternatives + shortest"]).values():
            mixed = list(offered)
            r.shuffle(mixed)
            for policy in POLICIES:
                a, b = decide(policy, offered, S), decide(policy, mixed, S)
                self.assertEqual((a[0].metres, a[0].seconds, a[1]), (b[0].metres, b[0].seconds, b[1]))


if __name__ == "__main__":
    unittest.main()
