"""Route-selection and fare policies for the GEO-02 study. Integers only, standard library only.

Research code. Nothing in the application imports it. `fare` repeats PriceSheet::quote from
crates/huber-core; fare-check/ compares the two over every route used here.
"""
from __future__ import annotations

from dataclasses import dataclass

U32, U64 = 2**32 - 1, 2**64 - 1
DEFAULT_RIDER_RATE = 15  # Minor units per extra minute. An assumption of this study, not a decision.


class Invalid(ValueError):
    """The input cannot be priced. No fare is produced."""


@dataclass(frozen=True)
class Sheet:
    base: int = 260
    per_km: int = 135
    per_min: int = 22
    minimum: int = 450
    fee_bps: int = 200


@dataclass(frozen=True)
class Route:
    """One checked route. `line` identifies its geometry and only settles exact ties."""
    metres: int
    seconds: int
    line: str = ""
    source: str = ""


def whole(value, low, name):
    if type(value) is not int or not low <= value <= U32:
        raise Invalid(f"{name} must be an integer from {low} to {U32}")
    return value


def split(sheet, metres, seconds):
    """(driver, cooperative, total) in minor units. Each component rounds half up."""
    for name in ("base", "per_km", "per_min", "minimum"):
        whole(getattr(sheet, name), 0, name)
    if whole(sheet.fee_bps, 0, "fee_bps") > 10_000:
        raise Invalid("fee_bps")
    whole(metres, 0, "metres")
    whole(seconds, 0, "seconds")
    subtotal = sheet.base + (metres * sheet.per_km + 500) // 1000 + (seconds * sheet.per_min + 30) // 60
    driver = max(subtotal, sheet.minimum)
    cooperative = (driver * sheet.fee_bps + 5000) // 10000
    if driver + cooperative > U64:
        raise Invalid("overflow")
    return driver, cooperative, driver + cooperative


def fare(sheet, metres, seconds):
    return split(sheet, metres, seconds)[2]


def distinct(routes):
    """Checked routes without repeats, in an order that does not depend on the provider."""
    for r in routes:
        whole(r.metres, 1, "metres")
        whole(r.seconds, 1, "seconds")
    unique = {(r.seconds, r.metres, r.line): r for r in sorted(routes, key=lambda r: r.source, reverse=True)}
    if not unique:
        raise Invalid("no route")
    return [unique[k] for k in sorted(unique)]


def within(routes, percent):
    """Routes with seconds / fastest <= 1 + percent / 100, compared without division."""
    fastest = min(r.seconds for r in routes)
    return [r for r in routes if r.seconds * 100 <= fastest * (100 + percent)]


def frontier(routes):
    """Routes that no other route beats on both time and distance."""
    kept = []
    for r in sorted(routes, key=lambda r: (r.seconds, r.metres, r.line)):
        if not kept or r.metres < kept[-1].metres:
            kept.append(r)
    return kept


def fastest(routes, sheet):
    return min(routes, key=lambda r: (r.seconds, r.metres, r.line))


def shortest(routes, sheet):
    return min(routes, key=lambda r: (r.metres, r.seconds, r.line))


def cheapest(routes, sheet):
    return min(routes, key=lambda r: (fare(sheet, r.metres, r.seconds), r.seconds, r.metres, r.line))


def weighted(routes, sheet, rate=DEFAULT_RIDER_RATE):
    """Least fare plus `rate` for each minute, in 1/60 minor units. Ties go to the faster route."""
    return min(routes, key=lambda r: (60 * fare(sheet, r.metres, r.seconds) + rate * r.seconds,
                                      r.seconds, r.metres, r.line))


def knee(routes, sheet):
    """Frontier route with the least sum of normalised extra time and extra distance."""
    line = frontier(routes)
    t0, t1, m0, m1 = line[0].seconds, line[-1].seconds, line[-1].metres, line[0].metres
    return min(line, key=lambda r: ((r.seconds - t0) * (m1 - m0) + (r.metres - m0) * (t1 - t0),
                                    fare(sheet, r.metres, r.seconds), r.seconds, r.metres, r.line))


# name: (description, choice). Each choice gets the output of distinct().
POLICIES = {
    "A": ("Fastest", fastest),
    "B": ("Shortest, no time limit", shortest),
    "C": ("Shortest within 15%", lambda r, s: shortest(within(r, 15), s)),
    "D": ("Cheapest within 15%", lambda r, s: cheapest(within(r, 15), s)),
    "E": ("Cheapest within 10%", lambda r, s: cheapest(within(r, 10), s)),
    "F": ("Fare plus 0.15 a minute, no time limit", weighted),
    "G": ("Pareto frontier, knee point", knee),
    "H": ("C, charged at most the fastest route's fare", lambda r, s: shortest(within(r, 15), s)),
    "D+": ("Cheapest within 15%, if it saves 0.15 a minute", lambda r, s: weighted(within(r, 15), s)),
}


def decide(policy, routes, sheet):
    """(route to show, fare to charge, fastest route)."""
    routes = distinct(routes)
    quick = fastest(routes, sheet)
    chosen = POLICIES[policy][1](routes, sheet)
    price = fare(sheet, chosen.metres, chosen.seconds)
    if policy == "H":
        price = min(price, fare(sheet, quick.metres, quick.seconds))
    return chosen, price, quick
