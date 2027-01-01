"""Executable model of the contract proposed for GEO-02 WP4b. Policy D with provider answers as input.

A model for tests, not an implementation: no transport, positions or storage. In the application the
checks marked "existing" already belong to crates/huber-geo-providers and crates/huber-geo.
"""
from __future__ import annotations

from policy import Invalid, Route, cheapest, distinct, fare, fastest, whole, within

LIMIT_PERCENT = 15
MAX_SNAP_METRES = 50
MAX_METRES_PER_SECOND = 37  # 133 km/h on average. Proposed. The adapter's existing limit is 71 m/s.
REQUESTS = ("alternates", "shortest")


class Refused(Exception):
    """No quote, with one of huber-geo's existing error codes."""


def checked(raw):
    """One route from a provider, or Refused. `snap` and `in_area` stand for the existing port checks."""
    try:
        metres, seconds = whole(raw["metres"], 1, "metres"), whole(raw["seconds"], 1, "seconds")
        line = raw["line"]
    except (KeyError, TypeError, Invalid) as error:
        raise Refused("MalformedResponse") from error
    if metres > MAX_METRES_PER_SECOND * seconds:
        raise Refused("MalformedResponse")
    return Route(metres, seconds, line)


def quote(answers, sheet):
    """`answers` maps each request to an error code or a list of raw routes."""
    kept, reason = [], None
    for request in REQUESTS:
        answer = answers.get(request, "ProviderUnavailable")
        if isinstance(answer, str):
            raise Refused(answer)  # A missing answer could change the price, so there is no quote.
        if not answer:
            raise Refused("MalformedResponse")
        for raw in answer:
            route = checked(raw)
            if raw.get("snap", 0) > MAX_SNAP_METRES:
                reason = reason or "ExcessiveSnapDistance"
            elif not raw.get("in_area", True):
                reason = reason or "OutsideServiceArea"
            else:
                kept.append(route)
    if not kept:
        raise Refused(reason)
    routes = distinct(kept)
    chosen = cheapest(within(routes, LIMIT_PERCENT), sheet)
    quick = fastest(routes, sheet)
    return {"route": chosen, "fare": fare(sheet, chosen.metres, chosen.seconds),
            "fastest": quick, "fastest_fare": fare(sheet, quick.metres, quick.seconds)}
