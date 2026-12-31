#!/usr/bin/env python3
"""GEO-02 synthetic routing benchmark. Python 3.10+, standard library only."""
from __future__ import annotations

import argparse
import csv
import hashlib
import http.client
import ipaddress
import json
import math
import os
import re
import socket
import sys
import threading
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from decimal import Decimal, ROUND_CEILING, localcontext
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlencode, urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "geo-02"
PROFILES = {"osrm": "driving", "valhalla": "auto", "graphhopper": "car", "huber": "auto"}
LOCAL = {
    "osrm": "http://127.0.0.1:15000",
    "valhalla": "http://127.0.0.1:18002",
    "graphhopper": "http://127.0.0.1:18989",
    "huber": "http://127.0.0.1:4319",
}
PUBLIC = (
    "project-osrm.org", "osrm.org", "openstreetmap.de", "openstreetmap.org",
    "openstreetmap.fr", "valhalla1.openstreetmap.de", "valhalla.github.io",
    "graphhopper.com", "routing.openstreetmap.de", "gis-ops.com",
)
PRIVATE = tuple(map(ipaddress.ip_network, (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7",
)))
STATUSES = ("PASSED", "FAILED", "SKIPPED", "UNEXECUTED")
MAX_BODY = 8 * 1024 * 1024
U32_MAX = 2**32 - 1
GEOMETRY_ENDPOINT_TOLERANCE_M = 2

# Huber facade contract: contracts/geo-02. The tests compare these values with the
# contract samples copied to fixtures/geo-02/contract.
HUBER_PROFILES = ("auto", "taxi")
HUBER_MARKETPLACE = "1"  # sheet.market in fixtures/lancaster.json
HUBER_REQUEST = {"route": ("from", "to"), "search": ("text", "area"), "reverse": ("point",)}
HUBER_SUCCESS = {
    "route": {"marketplace_id", "road_distance_metres", "estimated_duration_seconds",
              "from_snap", "to_snap", "geometry", "provider", "routing_profile"},
    "search": {"marketplace_id", "results", "provider"},
    "reverse": {"marketplace_id", "result", "provider"},
}
HUBER_ERRORS = {
    400: ("invalid_request", "invalid_coordinates"),
    401: ("authentication_failed",),
    403: ("authorisation_failed",),
    413: ("payload_too_large",),
    415: ("unsupported_media_type",),
    422: ("outside_service_area", "identical_endpoints", "excessive_snap_distance", "no_route"),
    429: ("rate_limited",),
    502: ("malformed_response", "provider_authentication_failed", "provider_authorisation_failed"),
    503: ("provider_unavailable", "provider_rate_limited"),
    504: ("timeout",),
}
HUBER_MAX_POINTS = 10_000
HUBER_MAX_RESULTS = 20
HUBER_ENDPOINT_TOLERANCE_DEG = Decimal("0.0000005")


class Rejected(ValueError):
    """An observed error with a code whose namespace is explicit."""

    def __init__(self, scope, code):
        super().__init__(code)
        self.scope = scope
        self.code = code


@dataclass(frozen=True)
class Endpoint:
    scheme: str
    address: str
    port: int
    prefix: str


def endpoint(url, allow_private=False):
    if any(c.isspace() or ord(c) < 32 for c in url) or any(c in url for c in "\\?#"):
        raise ValueError("invalid endpoint URL")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or "@" in parts.netloc:
        raise ValueError("expected an HTTP(S) base URL without credentials")
    host = parts.hostname.rstrip(".").lower()
    if any(host == domain or host.endswith("." + domain) for domain in PUBLIC):
        raise ValueError("public demo endpoints are blocked")
    if host == "localhost":
        host = "127.0.0.1"
    try:
        address = ipaddress.ip_address(host)
    except ValueError as error:
        raise ValueError("use localhost or a literal IP address; DNS is disabled") from error
    if "%" in host or getattr(address, "ipv4_mapped", None) is not None:
        raise ValueError("scoped and IPv4-mapped IPv6 literals are not supported")
    if not (address.is_loopback or allow_private and any(address in net for net in PRIVATE)):
        raise ValueError("endpoint must be loopback or an explicitly opted-in private IP")
    prefix = parts.path.rstrip("/")
    if not re.fullmatch(r"(?:/[a-zA-Z0-9._~-]+)*", prefix) or any(
        segment in (".", "..") for segment in prefix.split("/")
    ):
        raise ValueError("invalid base path")
    port = parts.port
    if port == 0:
        raise ValueError("invalid port")
    return Endpoint(parts.scheme, str(address), port or (443 if parts.scheme == "https" else 80),
                    prefix)


def bad_constant(_):
    raise ValueError("non-finite JSON number")


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field")
        result[key] = value
    return result


def strict_json(data, **kwargs):
    return json.loads(data, parse_constant=bad_constant, object_pairs_hook=unique_object, **kwargs)


def numeric(value):
    return type(value) in (int, float, Decimal) and (
        value.is_finite() if isinstance(value, Decimal) else
        not isinstance(value, float) or math.isfinite(value)
    )


def point(value):
    if (not isinstance(value, list) or len(value) != 2 or
            not all(numeric(v) for v in value) or
            not -180 <= value[0] <= 180 or not -90 <= value[1] <= 90):
        raise ValueError("expected [longitude, latitude]")
    return [float(v) for v in value]


def named_point(value):
    """The facade's {lat, lon} object, returned in the harness's [longitude, latitude] order."""
    if not isinstance(value, dict) or set(value) != {"lat", "lon"}:
        raise ValueError("expected a point with lat and lon")
    return point([value["lon"], value["lat"]])


def fixture_point(value):
    return named_point(value) if isinstance(value, dict) else point(value)


def haversine_m(a, b):
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2)**2 + (
        math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2)**2
    )
    return 2 * 6371008.8 * math.asin(math.sqrt(min(1, max(0, h))))


def line_string(value):
    if not isinstance(value, dict) or value.get("type") != "LineString":
        raise ValueError("expected a GeoJSON LineString")
    coords = value.get("coordinates")
    if not isinstance(coords, list) or len(coords) < 2:
        raise ValueError("LineString must have at least two positions")
    coords = [point(p) for p in coords]
    if all(p == coords[0] for p in coords):
        raise ValueError("degenerate LineString")
    return {"type": "LineString", "coordinates": coords}


def polyline_points(encoded, precision, canonical=False):
    """Decode positions. The contract also requires canonical deltas of at most six groups."""
    if not isinstance(encoded, str) or precision not in (5, 6):
        raise ValueError("invalid encoded polyline")
    values = []
    current = shift = 0
    for char in encoded:
        byte = ord(char) - 63
        if not 0 <= byte <= 63 or shift >= (30 if canonical else 35):
            raise ValueError("invalid polyline character or delta")
        current |= (byte & 31) << shift
        if byte & 32:
            shift += 5
            continue
        if canonical and shift and byte == 0:
            raise ValueError("non-minimal polyline delta")
        values.append(~(current >> 1) if current & 1 else current >> 1)
        current = shift = 0
    if shift or len(values) % 2:
        raise ValueError("truncated polyline")
    lat = lon = 0
    scale = 10**precision
    coords = []
    for dlat, dlon in zip(values[::2], values[1::2]):
        lat += dlat
        lon += dlon
        coords.append(point([lon / scale, lat / scale]))
    return coords


def decode_polyline(encoded, precision):
    return line_string({"type": "LineString", "coordinates": polyline_points(encoded, precision)})


def metric(value, scale=1, integer=False):
    if integer and type(value) is not int:
        raise ValueError("expected integer metrics")
    if not numeric(value) or not 0 < value <= Decimal(U32_MAX) / scale:
        raise ValueError("metric outside positive u32 range after conversion")
    number = Decimal(str(value))
    with localcontext() as context:
        context.prec = max(context.prec, len(number.as_tuple().digits) + 4)
        exact = number * scale
    rounded = int(exact.to_integral_value(rounding=ROUND_CEILING))
    native = float(exact)
    if native <= 0 or not 1 <= rounded <= U32_MAX:
        raise ValueError("metric outside supported numeric range")
    return native, rounded


def stop_socket(sock):
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


def request(ep, method, path, body, timeout, observation):
    """A fresh direct connection per attempt, with bounded body and no redirects."""
    cls = http.client.HTTPSConnection if ep.scheme == "https" else http.client.HTTPConnection
    conn = cls(ep.address, ep.port, timeout=timeout)
    deadline = time.monotonic() + timeout
    timer = None
    try:
        conn.connect()
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        conn.sock.settimeout(remaining)
        # Enforce a wall-clock I/O deadline even on a trickling response.
        timer = threading.Timer(remaining, stop_socket, args=(conn.sock,))
        timer.daemon = True
        timer.start()
        headers = {"Accept": "application/json"}
        if body is not None:
            body = json.dumps(body, allow_nan=False).encode()
            headers["Content-Type"] = "application/json"
        conn.request(method, ep.prefix + path, body, headers)
        with conn.getresponse() as response:
            observation["http_status"] = response.status
            observation["headers"] = response.headers
            raw = response.read(MAX_BODY + 1)
        if time.monotonic() >= deadline:
            raise TimeoutError
    except ConnectionRefusedError as error:
        raise Rejected("transport", "CONNECTION_REFUSED") from error
    except TimeoutError as error:
        raise Rejected("transport", "TIMEOUT") from error
    except (OSError, http.client.HTTPException) as error:
        if time.monotonic() >= deadline:
            raise Rejected("transport", "TIMEOUT") from error
        raise Rejected("transport", "IO_ERROR") from error
    finally:
        if timer:
            timer.cancel()
        conn.close()
    status = observation["http_status"]
    if 300 <= status < 400:
        raise Rejected("transport", "REDIRECT_BLOCKED")
    if len(raw) > MAX_BODY:
        raise Rejected("response_validation", "RESPONSE_TOO_LARGE")
    return status, raw


def profile_name(provider, profile):
    value = profile or PROFILES[provider]
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", value):
        raise ValueError("invalid profile name")
    allowed = {"valhalla": (PROFILES["valhalla"],), "huber": HUBER_PROFILES}.get(provider)
    if allowed and value not in allowed:
        raise ValueError("the comparison uses the passenger-car profile")
    return value


def marketplace_id(value):
    if (not isinstance(value, str) or not re.fullmatch(r"0|[1-9][0-9]{0,19}", value) or
            int(value) >= 2**64):
        raise ValueError("marketplace ID must be a canonical decimal u64 string")
    return value


def huber_request(params, marketplace):
    """Send only contract fields. Malformed fixture values pass through for the facade to reject."""
    operation = params.get("operation", "route")
    if operation not in HUBER_REQUEST:
        raise ValueError("unsupported Huber operation")
    body = {"marketplace_id": marketplace}
    for field in HUBER_REQUEST[operation]:
        if field in params:
            value = params[field]
            if field in ("from", "to", "point") and isinstance(value, list) and len(value) == 2:
                value = {"lat": value[1], "lon": value[0]}
            body[field] = value
    return "POST", "/v1/geo/" + operation, body


def route_request(provider, profile, params, marketplace=HUBER_MARKETPLACE):
    if provider == "huber":
        # Market configuration selects the profile, so the contract has no profile field here.
        return huber_request(params, marketplace)
    a, b = [point(params[key]) for key in ("from", "to")]
    if provider == "osrm":
        coordinates = ";".join(f"{lon},{lat}" for lon, lat in (a, b))
        return "GET", f"/route/v1/{quote(profile)}/{coordinates}?overview=full&geometries=geojson", None
    if provider == "valhalla":
        return "POST", "/route", {
            "locations": [{"lon": lon, "lat": lat, "type": "break"} for lon, lat in (a, b)],
            "costing": profile, "units": "kilometers", "shape_format": "polyline6",
        }
    return "POST", "/route", {
        "points": [a, b], "profile": profile, "points_encoded": False, "calc_points": True,
        "way_point_max_distance": 0,  # Keep every vertex, as the other engines do.
    }


def huber_headers(status, headers):
    if (headers.get("Cache-Control") or "").strip().lower() != "no-store":
        raise Rejected("response_validation", "MISSING_NO_STORE")
    if status == 401 and not (headers.get("WWW-Authenticate") or "").strip():
        raise Rejected("response_validation", "MISSING_AUTH_CHALLENGE")


def huber_error_codes(status, operation):
    if status == 422 and operation != "route":
        return ("outside_service_area",)
    return HUBER_ERRORS.get(status, ())


def huber_envelope(status, data, operation):
    if status == 200:
        if set(data) != HUBER_SUCCESS[operation]:
            raise Rejected("response_validation", "INVALID_HUBER_ENVELOPE")
        return data
    error = data.get("error")
    if (set(data) != {"error"} or not isinstance(error, dict) or set(error) != {"code"} or
            not isinstance(error["code"], str) or
            error["code"] not in huber_error_codes(status, operation)):
        raise Rejected("response_validation", "INVALID_HUBER_ENVELOPE")
    raise Rejected("huber", error["code"])


def huber_metadata(data, metadata):
    """Check the shared response fields and return the provider block."""
    provider = data["provider"]
    fields = ("id", "software_version", "map_dataset_version")
    if (not isinstance(provider, dict) or set(provider) != {*fields, "map_attribution"} or
            any(not isinstance(value, str) for value in provider.values()) or
            any(not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:+-]{0,127}", provider[key])
                for key in fields) or
            len(provider["map_attribution"]) > 512 or not provider["map_attribution"].strip() or
            data["marketplace_id"] != metadata.get("marketplace_id", HUBER_MARKETPLACE) or
            provider["software_version"] != metadata.get("engine_version") or
            provider["map_dataset_version"] != metadata.get("dataset_version") or
            "routing_profile" in data and
            data["routing_profile"] != metadata.get("profile", PROFILES["huber"])):
        raise Rejected("response_validation", "MISSING_OR_MISMATCHED_METADATA")
    return provider


def huber_geometry(value):
    if not isinstance(value, dict) or set(value) != {"format", "value"}:
        raise ValueError("expected geometry format and value")
    shape = value["value"]
    if value["format"] == "polyline6":
        if not isinstance(shape, str) or len(shape) > 12 * HUBER_MAX_POINTS:
            raise ValueError("invalid polyline6 value")
        coords = polyline_points(shape, 6, canonical=True)
    elif value["format"] == "geojson":
        if (not isinstance(shape, dict) or set(shape) != {"type", "coordinates"} or
                shape["type"] != "LineString" or not isinstance(shape["coordinates"], list)):
            raise ValueError("expected a GeoJSON LineString")
        coords = shape["coordinates"]
        for position in coords:
            point(position)
    else:
        raise ValueError("unknown geometry format")
    if not 2 <= len(coords) <= HUBER_MAX_POINTS:
        raise ValueError("geometry point count outside the contract")
    return coords


def normalize_huber_route(data, metadata):
    huber_metadata(data, metadata)
    try:
        metres, metres_int = metric(data["road_distance_metres"], integer=True)
        seconds, seconds_int = metric(data["estimated_duration_seconds"], integer=True)
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_OR_MISSING_METRICS") from error
    snaps = [data["from_snap"], data["to_snap"]]
    try:
        for snap in snaps:
            if not isinstance(snap, dict) or set(snap) != {"point", "snap_distance_metres"}:
                raise ValueError("invalid snapped endpoint")
            distance = snap["snap_distance_metres"]
            if type(distance) is not int or not 0 <= distance <= U32_MAX:
                raise ValueError("invalid snap distance")
        snapped = [named_point(snap["point"]) for snap in snaps]
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_SNAPPED_WAYPOINTS") from error
    try:
        coords = huber_geometry(data["geometry"])
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_GEOMETRY") from error
    for position, snap in zip((coords[0], coords[-1]), snaps):
        for actual, expected in zip(position, (snap["point"]["lon"], snap["point"]["lat"])):
            if abs(Decimal(str(actual)) - Decimal(str(expected))) > HUBER_ENDPOINT_TOLERANCE_DEG:
                raise Rejected("response_validation", "GEOMETRY_ENDPOINT_MISMATCH")
    return {
        "metres": metres_int, "travel_seconds": seconds_int,
        "native_metres": metres, "native_seconds": seconds,
        "geometry": {"type": "LineString", "coordinates": [point(p) for p in coords]},
        "snapped_endpoints": snapped, "snap_evidence": "huber_snapped_endpoints",
        "reported_snap_distances_m": [snap["snap_distance_metres"] for snap in snaps],
    }


def normalize_lookup(operation, data, metadata):
    huber_metadata(data, metadata)
    if operation == "search":
        matches = data["results"]
    else:
        matches = [] if data["result"] is None else [data["result"]]
    try:
        if not isinstance(matches, list) or len(matches) > HUBER_MAX_RESULTS:
            raise ValueError("invalid result list")
        results = []
        for match in matches:
            if (not isinstance(match, dict) or set(match) != {"point", "label"} or
                    not isinstance(match["label"], str) or len(match["label"]) > 512 or
                    not match["label"].strip()):
                raise ValueError("invalid labelled point")
            results.append({"point": named_point(match["point"]), "label": match["label"]})
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_LOOKUP_RESULT") from error
    return {"results": results}


def assert_lookup(lookup, params, assertions):
    area = params.get("area")
    if area and any(
        not (area["west"] <= lon <= area["east"] and area["south"] <= lat <= area["north"])
        for lon, lat in (match["point"] for match in lookup["results"])
    ):
        raise Rejected("assertion", "RESULT_OUTSIDE_AREA")
    count = len(lookup["results"])
    if not assertions.get("min_results", 0) <= count <= assertions.get(
        "max_results", HUBER_MAX_RESULTS
    ):
        raise Rejected("assertion", "RESULT_COUNT")


def provider_error(provider, status, data):
    if provider == "osrm" and status == 400 and data.get("code") in ("NoRoute", "NoSegment"):
        raise Rejected("provider", data["code"])
    code = data.get("error_code")
    if provider == "valhalla" and status == 400 and type(code) is int and code in (170, 171, 442):
        raise Rejected("provider", str(code))
    if provider == "graphhopper" and status == 400 and isinstance(data.get("hints"), list):
        prefix = "com.graphhopper.util.exceptions."
        for hint in data["hints"]:
            detail = hint.get("details") if isinstance(hint, dict) else None
            if detail in (prefix + "ConnectionNotFoundException", prefix + "PointNotFoundException"):
                raise Rejected("provider", detail.removeprefix(prefix))


def response_data(provider, status, raw, operation="route"):
    if status != 200 and (provider != "huber" and status != 400):
        raise Rejected("transport", f"HTTP_{status}")
    try:
        data = strict_json(raw, parse_float=Decimal)
    except (ValueError, ArithmeticError, RecursionError) as error:
        raise Rejected("response_validation", "MALFORMED_JSON") from error
    if not isinstance(data, dict):
        raise Rejected("response_validation", "INCORRECT_RESPONSE_TYPE")
    if provider == "huber":
        return huber_envelope(status, data, operation)
    provider_error(provider, status, data)
    if status != 200:
        raise Rejected("transport", f"HTTP_{status}")
    return data


def native_route(provider, data):
    """Read provider-native response fields. Coordinates are normalized afterward."""
    if provider == "osrm":
        if data.get("code") != "Ok":
            raise Rejected("response_validation", "INVALID_ROUTE_STATUS")
        route = data["routes"][0]
        return (route["distance"], route["duration"], 1, 1, route.get("geometry"),
                [w.get("location") for w in data.get("waypoints", [])], "osrm_waypoints")
    if provider == "valhalla":
        trip = data["trip"]
        if type(trip.get("status")) is not int or trip["status"] != 0 or trip.get("units") != "kilometers":
            raise Rejected("response_validation", "INVALID_ROUTE_STATUS")
        legs = trip.get("legs")
        if not isinstance(legs, list) or len(legs) != 1:
            raise Rejected("response_validation", "INVALID_GEOMETRY")
        try:
            geometry = decode_polyline(legs[0]["shape"], 6)
        except (ValueError, TypeError, KeyError) as error:
            raise Rejected("response_validation", "INVALID_GEOMETRY") from error
        # trip.locations echo input positions. The routed shape supplies the actual endpoints.
        coords = geometry["coordinates"]
        return (trip["summary"]["length"], trip["summary"]["time"], 1000, 1, geometry,
                [coords[0], coords[-1]], "valhalla_routed_shape_endpoints")
    if "message" in data:
        raise Rejected("response_validation", "INVALID_ROUTE_STATUS")
    route = data["paths"][0]
    waypoints = route.get("snapped_waypoints")
    snapped = waypoints.get("coordinates") if isinstance(waypoints, dict) and (
        waypoints.get("type") == "LineString"
    ) else None
    return (route["distance"], route["time"], 1, Decimal("0.001"),
            route.get("points"), snapped, "graphhopper_snapped_waypoints")


def normalize_route(provider, data, metadata):
    if provider == "huber":
        return normalize_huber_route(data, metadata)
    try:
        distance, duration, dscale, tscale, geometry, snaps, source = native_route(
            provider, data
        )
        metres, metres_int = metric(distance, dscale)
        seconds, seconds_int = metric(duration, tscale)
    except (KeyError, IndexError, TypeError, AttributeError, ValueError, ArithmeticError) as error:
        if isinstance(error, Rejected):
            raise
        raise Rejected("response_validation", "INVALID_OR_MISSING_METRICS") from error
    try:
        geometry = line_string(geometry)
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_GEOMETRY") from error
    if not isinstance(snaps, list) or len(snaps) != 2 or any(s is None for s in snaps):
        raise Rejected("response_validation", "MISSING_SNAPPED_WAYPOINTS")
    try:
        snaps = [point(s) for s in snaps]
    except ValueError as error:
        raise Rejected("response_validation", "INVALID_SNAPPED_WAYPOINTS") from error
    return {
        "metres": metres_int, "travel_seconds": seconds_int,
        "native_metres": metres, "native_seconds": seconds, "geometry": geometry,
        "snapped_endpoints": snaps, "snap_evidence": source,
    }


def path_offsets(coords, position):
    """Distance from a position to each leg of a path, on a local plane."""
    scale = math.cos(math.radians(position[1]))
    local = [((lon - position[0]) * scale * 111_195, (lat - position[1]) * 111_195)
             for lon, lat in coords]
    offsets = []
    for (ax, ay), (bx, by) in zip(local, local[1:]):
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = 0 if length == 0 else max(0, min(1, -(ax * dx + ay * dy) / length))
        offsets.append(math.hypot(ax + t * dx, ay + t * dy))
    return offsets


def assert_network(coords, reference):
    """Check a path against points on ways that were reviewed in one pinned PBF."""
    def near(item):
        return min(path_offsets(coords, item["point"])) <= item["within_m"]

    if reference.get("must_pass_any") and not any(map(near, reference["must_pass_any"])):
        raise Rejected("assertion", "REQUIRED_WAY_NOT_USED")
    if any(map(near, reference.get("must_avoid", []))):
        raise Rejected("assertion", "FORBIDDEN_WAY_USED")


def valid_reference(reference):
    if not isinstance(reference, dict) or set(reference) - {
        "pbf_sha256", "must_pass_any", "must_avoid", "evidence"
    } or not re.fullmatch(r"[0-9a-f]{64}", str(reference.get("pbf_sha256"))) or not isinstance(
        reference.get("evidence"), str
    ):
        return False
    items = reference.get("must_pass_any", []) + reference.get("must_avoid", [])
    for item in items:
        if set(item) != {"way", "point", "within_m"} or type(item["way"]) is not int or not (
            numeric(item["within_m"]) and item["within_m"] > 0
        ):
            return False
        point(item["point"])
    return True


def assert_route(route, params, assertions, max_snap_m):
    a, b = (fixture_point(params[key]) for key in ("from", "to"))
    snaps = route["snapped_endpoints"]
    coords = route["geometry"]["coordinates"]
    if max(haversine_m(coords[0], snaps[0]), haversine_m(coords[-1], snaps[1])) > (
        GEOMETRY_ENDPOINT_TOLERANCE_M
    ):
        raise Rejected("assertion", "GEOMETRY_ENDPOINT_ORDER")
    offsets = [haversine_m(a, snaps[0]), haversine_m(b, snaps[1])]
    route["snap_distances_m"] = offsets
    if sum(offsets) > haversine_m(a, snaps[1]) + haversine_m(b, snaps[0]) + (
        GEOMETRY_ENDPOINT_TOLERANCE_M
    ):
        raise Rejected("assertion", "SNAP_ENDPOINT_ORDER")
    limit = assertions.get("max_snap_m", max_snap_m)
    if max(offsets + route.get("reported_snap_distances_m", [])) > limit:
        raise Rejected("assertion", "SNAP_DISTANCE_EXCEEDED")


def grade(expected, observed_status, scope=None, code=None, http_status=None):
    if expected["status"] != observed_status:
        return "FAILED"
    if observed_status == "rejected" and not any(
        e["scope"] == scope and e["code"] == code and
        ("http_status" not in e or e["http_status"] == http_status)
        for e in expected["errors"]
    ):
        return "FAILED"
    return "PASSED"


def read_fixtures(directory):
    fixtures = []
    for path in sorted(directory.glob("*-cases.jsonl")):
        with path.open(encoding="utf-8") as stream:
            fixtures.extend(strict_json(line) for line in stream if line.strip())
    seen = set()
    for case in fixtures:
        identifier = case["id"]
        if not re.fullmatch(r"[a-z0-9-]+", identifier) or identifier in seen:
            raise ValueError(f"invalid or duplicate fixture ID: {identifier}")
        seen.add(identifier)
        if any(not isinstance(case[key], str) or not case[key].strip() for key in (
            "description", "category", "coordinate_provenance", "metrics_verification"
        )):
            raise ValueError(f"{identifier}: missing fixture information")
        if case["layer"] not in ("routing_engine", "application_validation", "fault_injection"):
            raise ValueError(f"{identifier}: unknown execution layer")
        if type(case["empirical_required"]) is not bool:
            raise ValueError(f"{identifier}: expected an empirical execution flag")
        if not isinstance(case["params"], dict) or not isinstance(case["assertions"], dict):
            raise ValueError(f"{identifier}: invalid parameters or assertions")
        if case["layer"] == "fault_injection" and case["fault_mode"] not in (
            "direct_transport", "adapter_through_upstream"
        ):
            raise ValueError(f"{identifier}: invalid fault mode")
        expected = case["expected"]
        operation = case["params"].get("operation", "route")
        if operation not in HUBER_REQUEST:
            raise ValueError(f"{identifier}: unknown operation")
        success = "route" if operation == "route" else "lookup"
        if expected["status"] not in (success, "rejected"):
            raise ValueError(f"{identifier}: unknown expected result")
        if expected["status"] == "rejected" and (not expected.get("errors") or any(
            not e.get("code") or not e.get("scope") for e in expected["errors"]
        )):
            raise ValueError(f"{identifier}: missing expected error codes")
        if any(e["scope"] == "huber" and
               e["code"] not in huber_error_codes(e.get("http_status"), operation)
               for e in expected.get("errors", [])):
            raise ValueError(f"{identifier}: Huber error is not in the GEO-02 contract")
        limit = case["assertions"].get("max_snap_m")
        if limit is not None and (not numeric(limit) or limit < 0):
            raise ValueError(f"{identifier}: invalid snap limit")
        if "network_reference" in case and not valid_reference(case["network_reference"]):
            raise ValueError(f"{identifier}: invalid network reference")
        if case["layer"] == "routing_engine" and not case.get("pending"):
            for key in ("from", "to"):
                point(case["params"][key])
    if not fixtures:
        raise ValueError("empty fixture suite")
    return sorted(fixtures, key=lambda case: case["id"])


MOCK_POINTS = [[-2.7988, 54.0472], [-2.8077, 54.0488]]


def mock_response(fault):
    good = {
        "code": "Ok", "routes": [{
            "distance": 720.25, "duration": 42.75,
            "geometry": {"type": "LineString", "coordinates": MOCK_POINTS},
        }],
        "waypoints": [{"location": p} for p in MOCK_POINTS],
    }
    if fault == "malformed-json":
        return 200, b'{"code":'
    if fault == "wrong-response-type":
        return 200, b"[]"
    if fault in ("nan", "infinity"):
        literal = b"NaN" if fault == "nan" else b"Infinity"
        return 200, json.dumps(good).encode().replace(b"720.25", literal)
    if fault.startswith("http-"):
        return int(fault.removeprefix("http-")), b"{}"
    if fault == "missing-metrics":
        del good["routes"][0]["distance"]
    if fault == "invalid-geometry":
        good["routes"][0]["geometry"]["coordinates"] = [[54, 140], MOCK_POINTS[1]]
    if fault == "missing-waypoints":
        del good["waypoints"]
    return 200, json.dumps(good).encode()


@contextmanager
def fault_server():
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            fault = self.path.split("/", 2)[1]
            if fault in ("slow-response", "timeout"):
                time.sleep(0.35)
            status, raw = mock_response(fault)
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *_args):
            pass

    # Keep a local port allocated without listening to deterministically refuse connects.
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, socket.socket() as refused:
        refused.bind(("127.0.0.1", 0))
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        thread.start()
        try:
            yield server.server_port, refused.getsockname()[1]
        finally:
            server.shutdown()
            thread.join()


def run_case(case, phase, iteration, config, mock_ports):
    direct = case.get("fault_mode") == "direct_transport"
    provider = "osrm" if direct else config["provider"]
    meta = {"profile": "driving", "source": "local_mock"} if direct else config["metadata"]
    row = {
        "id": case["id"], "category": case["category"], "layer": case["layer"],
        "fault_mode": case.get("fault_mode"), "metrics_verification": case["metrics_verification"],
        "phase": phase, "iteration": iteration, "provider": provider, "metadata": meta,
        "expected": case["expected"], "outcome": "UNEXECUTED", "observed_status": None,
        "error_scope": None, "error_code": None, "http_status": None, "latency_ms": None,
        "route": None, "lookup": None, "reason": None, "observed_provider_metadata": {},
    }
    if case.get("pending"):
        row["reason"] = case["pending"]
        return row
    reference = case.get("network_reference")
    if reference is None and any(case["assertions"].get(key) for key in (
        "requires_directed_edge_reference", "requires_bridge_reference",
        "requires_disconnected_graph_reference",
    )):
        row["reason"] = "requires a reviewed network reference and a matching assertion"
        return row
    if case["layer"] == "application_validation" and provider != "huber":
        row["outcome"] = "SKIPPED" if provider else "UNEXECUTED"
        row["reason"] = "requires a Huber adapter"
        return row
    ep = config["endpoint"]
    if direct:
        fault = case["params"]["fault"]
        port = mock_ports[1] if fault == "connection-refused" else mock_ports[0]
        ep = Endpoint("http", "127.0.0.1", port, "/" + fault)
    if ep is None:
        row["reason"] = "provider endpoint not selected"
        return row
    if reference and reference["pbf_sha256"] != meta.get("pbf_sha256"):
        row["reason"] = "the network reference was reviewed in a different PBF"
        return row
    params = case["params"]
    operation = params.get("operation", "route")
    method, path, body = route_request(
        provider, meta["profile"], params, meta.get("marketplace_id", HUBER_MARKETPLACE)
    )
    observation = {}
    timeout = case["params"].get("mock_timeout_s", 2) if direct else config["timeout"]
    start = time.perf_counter_ns()
    try:
        status, raw = request(ep, method, path, body, timeout, observation)
        if provider == "huber":
            huber_headers(status, observation["headers"])
        data = response_data(provider, status, raw, operation)
        if operation == "route":
            row["route"] = normalize_route(provider, data, meta)
        else:
            row["lookup"] = normalize_lookup(operation, data, meta)
        if provider == "osrm" and isinstance(data.get("data_version"), str):
            row["observed_provider_metadata"]["data_version"] = data["data_version"]
        if provider == "huber":
            row["observed_provider_metadata"] = {
                key: data[key] for key in ("marketplace_id", "provider", "routing_profile")
                if key in data
            }
        if operation == "route":
            assert_route(row["route"], params, case["assertions"], config["max_snap_m"])
            if reference:
                assert_network(row["route"]["geometry"]["coordinates"], reference)
            row["observed_status"] = "route"
        else:
            assert_lookup(row["lookup"], params, case["assertions"])
            row["observed_status"] = "lookup"
    except Rejected as error:
        row["observed_status"] = "rejected"
        row["error_scope"], row["error_code"] = error.scope, error.code
    finally:
        row["http_status"] = observation.get("http_status")
        row["latency_ms"] = (time.perf_counter_ns() - start) / 1e6
    row["outcome"] = grade(case["expected"], row["observed_status"], row["error_scope"],
                           row["error_code"], row["http_status"])
    return row


def percentiles(values):
    samples = sorted(values)
    return {
        "samples": len(samples),
        **{f"p{p}": samples[math.ceil(len(samples) * p / 100) - 1] if samples else None
           for p in (50, 95, 99)},
    }


def repeatability(rows):
    groups = defaultdict(list)
    for row in rows:
        if row["observed_status"] is not None:
            groups[row["id"]].append(row)
    checked = stable = 0
    unstable_ids = []
    for identifier, group in sorted(groups.items()):
        if len(group) < 2:
            continue
        checked += 1
        signatures = {
            json.dumps([r[key] for key in (
                "observed_status", "error_scope", "error_code", "http_status", "route",
                "lookup", "observed_provider_metadata"
            )], sort_keys=True, allow_nan=False)
            for r in group
        }
        if len(signatures) == 1:
            stable += 1
        else:
            unstable_ids.append(identifier)
    return {"checked_cases": checked, "stable_cases": stable, "unstable_ids": unstable_ids}


def snap_summary(rows):
    """Straight-line displacement of both endpoints, once per measured case."""
    offsets, seen = [], set()
    for row in rows:
        if row["route"] and row["id"] not in seen and "snap_distances_m" in row["route"]:
            seen.add(row["id"])
            offsets.extend(row["route"]["snap_distances_m"])
    return {**percentiles(offsets), "max": max(offsets, default=None)}


def summarize(rows):
    counted = Counter(r["outcome"] for r in rows)
    counts = {key: counted[key] for key in STATUSES}
    attempted = counts["PASSED"] + counts["FAILED"]
    return {
        "counts": counts, "correct": counts["PASSED"], "attempted": attempted,
        "correctness_rate": counts["PASSED"] / attempted if attempted else None,
        "successful_route_latency_ms": percentiles(
            r["latency_ms"] for r in rows if r["observed_status"] == "route" and r["outcome"] == "PASSED"
        ),
        "successful_lookup_latency_ms": percentiles(
            r["latency_ms"] for r in rows if r["observed_status"] == "lookup" and r["outcome"] == "PASSED"
        ),
        "rejection_or_error_latency_ms": percentiles(
            r["latency_ms"] for r in rows if r["observed_status"] == "rejected" or r["outcome"] == "FAILED"
        ),
        "snap_distance_m": snap_summary(rows),
        "repeatability": repeatability(rows),
    }


def process_snapshot(pid):
    if pid is None:
        return None
    try:
        fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        return {
            "start_ticks": int(fields[19]),
            "cpu_s": (int(fields[11]) + int(fields[12])) / os.sysconf("SC_CLK_TCK"),
            "rss_bytes": int(fields[21]) * os.sysconf("SC_PAGE_SIZE"),
        }
    except (OSError, ValueError, IndexError, AttributeError):
        return None


def process_usage(pid, before, after):
    if before is None or after is None or before["start_ticks"] != after["start_ticks"]:
        return {"pid": pid, "status": "unavailable"}
    return {
        "pid": pid, "status": "observed", "cpu_seconds": after["cpu_s"] - before["cpu_s"],
        "rss_before_bytes": before["rss_bytes"], "rss_after_bytes": after["rss_bytes"],
    }


def run_benchmark(cases, args, config):
    rows = []
    provider_before = process_snapshot(args.provider_pid)
    client_before = process_snapshot(os.getpid())
    run_mocks = any(c.get("fault_mode") == "direct_transport" for c in cases)
    mock_context = fault_server() if run_mocks else nullcontext(None)
    with mock_context as ports, ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        for phase, count in (("warmup", args.warmup), ("measured", args.runs)):
            for iteration in range(1, count + 1):
                rows.extend(pool.map(
                    lambda case: run_case(case, phase, iteration, config, ports), cases
                ))
    measured = [r for r in rows if r["phase"] == "measured"]
    groups = {
        "direct_mock": [r for r in measured if r["fault_mode"] == "direct_transport"],
        "routing_engine": [r for r in measured if r["layer"] == "routing_engine"],
        "application_validation": [r for r in measured if r["layer"] == "application_validation"],
        "adapter_through_upstream": [
            r for r in measured if r["fault_mode"] == "adapter_through_upstream"
        ],
    }
    return {
        "schema_version": 1, "configuration": {
            "suite": args.suite, "provider": config["provider"], "metadata": config["metadata"],
            "timeout_s": config["timeout"], "max_snap_m": config["max_snap_m"],
            "runs": args.runs, "warmup": args.warmup, "concurrency": args.concurrency,
            "fixture_set_sha256": hashlib.sha256(json_text(cases).encode()).hexdigest(),
        },
        "summary": summarize(measured), "by_execution": {k: summarize(v) for k, v in groups.items()},
        "resources": {
            "client": process_usage(os.getpid(), client_before, process_snapshot(os.getpid())),
            "provider": process_usage(
                args.provider_pid, provider_before, process_snapshot(args.provider_pid)
            ),
        },
        "rows": rows,
    }


def json_text(value):
    return json.dumps(value, indent=2, sort_keys=True, allow_nan=False) + "\n"


def write_csv(stream, rows):
    fields = [
        "id", "category", "layer", "fault_mode", "metrics_verification", "phase", "iteration",
        "provider", "metadata", "expected", "outcome", "observed_status", "error_scope",
        "error_code", "http_status", "latency_ms", "route", "lookup", "reason", "observed_provider_metadata",
        "engine_version", "dataset_version", "pbf_sha256", "metres", "travel_seconds",
        "native_metres", "native_seconds",
    ]
    writer = csv.DictWriter(stream, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    for row in rows:
        metrics = row["route"] or {}
        flat = {
            **row, **{key: row["metadata"].get(key) for key in (
                "engine_version", "dataset_version", "pbf_sha256"
            )}, **{key: metrics.get(key) for key in (
                "metres", "travel_seconds", "native_metres", "native_seconds"
            )},
        }
        writer.writerow({
            key: json.dumps(value, sort_keys=True, allow_nan=False) if isinstance(value, dict)
            else value for key, value in flat.items()
        })


def pbf_sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def configuration(args):
    if not (1 <= args.concurrency <= 128 and args.runs >= 1 and args.warmup >= 0):
        raise ValueError("require concurrency 1–128, at least one run and nonnegative warmups")
    if not 0 < args.timeout < threading.TIMEOUT_MAX:
        raise ValueError("timeout must be positive and within the platform timer range")
    if not math.isfinite(args.max_snap_m) or args.max_snap_m < 0:
        raise ValueError("snap limit must be finite and nonnegative")
    if args.provider_pid is not None and args.provider_pid <= 0:
        raise ValueError("invalid provider PID")
    meta = {}
    ep = None
    if args.provider:
        if args.suite == "faults":
            raise ValueError("direct fault tests do not use a live provider")
        for field in ("engine_version", "dataset_version", "profile_evidence"):
            if not getattr(args, field) or not getattr(args, field).strip():
                raise ValueError(f"--{field.replace('_', '-')} is required for provider runs")
        if not args.pbf and not args.pbf_sha256:
            raise ValueError("--pbf or --pbf-sha256 is required for provider runs")
        digest = pbf_sha256(args.pbf) if args.pbf else args.pbf_sha256.lower()
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise ValueError("invalid PBF SHA-256")
        ep = endpoint(args.endpoint or LOCAL[args.provider], args.allow_private_staging)
        meta = {
            "engine_version": args.engine_version, "dataset_version": args.dataset_version,
            "pbf_sha256": digest, "pbf_checksum_source": "computed" if args.pbf else "operator",
            "profile": profile_name(args.provider, args.profile),
            "profile_evidence": args.profile_evidence, "profile_intent": "passenger_car",
            "source": "operator", "endpoint": args.endpoint or LOCAL[args.provider],
        }
        if args.provider == "huber":
            meta["marketplace_id"] = marketplace_id(args.marketplace_id or HUBER_MARKETPLACE)
        elif args.marketplace_id is not None:
            raise ValueError("--marketplace-id applies only to the Huber provider")
    elif any((args.endpoint, args.allow_private_staging, args.profile, args.engine_version,
              args.dataset_version, args.profile_evidence, args.pbf, args.pbf_sha256,
              args.provider_pid is not None, args.marketplace_id is not None)):
        raise ValueError("provider options require --provider")
    return {
        "endpoint": ep, "provider": args.provider, "metadata": meta,
        "timeout": args.timeout, "max_snap_m": args.max_snap_m,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", choices=("live", "faults", "all"), default="live")
    parser.add_argument("--fixtures", type=Path, default=FIXTURES)
    parser.add_argument("--provider", choices=PROFILES)
    parser.add_argument("--endpoint")
    parser.add_argument("--allow-private-staging", action="store_true")
    parser.add_argument("--profile")
    parser.add_argument("--marketplace-id",
                        help=f"Huber marketplace, a decimal u64 (default {HUBER_MARKETPLACE})")
    parser.add_argument("--profile-evidence", help="provenance for passenger-car graph/cost configuration")
    parser.add_argument("--engine-version")
    parser.add_argument("--dataset-version")
    pbf = parser.add_mutually_exclusive_group()
    pbf.add_argument("--pbf", type=Path)
    pbf.add_argument("--pbf-sha256")
    parser.add_argument("--provider-pid", type=int)
    parser.add_argument("--timeout", type=float, default=5)
    parser.add_argument("--max-snap-m", type=float, default=250)
    parser.add_argument("--warmup", type=int, default=0)
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--concurrency", type=int, default=1)
    parser.add_argument("--json", type=Path, help="full report path (stdout if omitted)")
    parser.add_argument("--csv", type=Path, help="per-attempt CSV path")
    args = parser.parse_args(argv)
    try:
        config = configuration(args)
        cases = read_fixtures(args.fixtures)
        if args.json and args.csv and args.json.resolve() == args.csv.resolve():
            raise ValueError("JSON and CSV need distinct output paths")
        cases = [
            c for c in cases if args.suite == "all" or
            (c.get("fault_mode") == "direct_transport") == (args.suite == "faults")
        ]
        report = run_benchmark(cases, args, config)
        payload = json_text(report)
        if args.json:
            args.json.write_text(payload, encoding="utf-8")
        else:
            sys.stdout.write(payload)
        if args.csv:
            with args.csv.open("w", encoding="utf-8", newline="") as stream:
                write_csv(stream, report["rows"])
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(2, f"benchmark: {error}\n")
    if any(r["outcome"] == "FAILED" for r in report["rows"]):
        return 1
    if args.provider == "huber" and report["summary"]["repeatability"]["unstable_ids"]:
        return 1
    if args.suite in ("live", "all") and report["by_execution"]["routing_engine"]["attempted"] == 0:
        return 2
    if args.suite in ("faults", "all") and report["by_execution"]["direct_mock"]["attempted"] == 0:
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
