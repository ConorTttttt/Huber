"""Reference semantic checks for contract fixtures and future adapter conformance."""
import json
from decimal import Decimal
from math import ceil
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry
from referencing.jsonschema import DRAFT202012

ROOT = Path(__file__).resolve().parent
FORMATS = FormatChecker()
MAX_U32 = 2**32 - 1
MAX_U64 = 2**64 - 1
POLYLINE_SCALE = 10**6
MAX_POINTS = 10_000
# A longitude delta can span the complete WGS84 longitude interval.
MAX_ENCODED_DELTA = 2 * 360 * POLYLINE_SCALE


def reject_non_json_number(value):
    raise ValueError(f"{value} is outside JSON's number grammar")


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=reject_non_json_number)


@FORMATS.checks("uint64-decimal", raises=ValueError)
def is_marketplace_id(value):
    if not isinstance(value, str):
        return True  # The schema checks type.
    return (
        1 <= len(value) <= 20
        and value.isascii()
        and value.isdecimal()
        and value == str(int(value))
        and int(value) <= MAX_U64
    )


def normalize_metric(value, *, allow_zero=False):
    """Use exact provider decimals already converted to metres or seconds."""
    if type(value) not in (int, Decimal):
        raise ValueError("Expected an integer or exact decimal provider metric")
    if isinstance(value, Decimal) and not value.is_finite():
        raise ValueError("Expected a finite provider metric")
    if value < 0 or (not allow_zero and value == 0) or value > MAX_U32:
        raise ValueError("Provider metric outside the permitted range")
    return ceil(value)


def decode_polyline6(value):
    """Decode canonical signed deltas into integer (latitude, longitude) pairs."""
    if not 4 <= len(value) <= 12 * MAX_POINTS:
        raise ValueError("Invalid polyline length")
    position = 0

    def read_delta():
        encoded = 0
        for group in range(6):
            if position + group >= len(value):
                break
            chunk = ord(value[position + group]) - 63
            if not 0 <= chunk <= 63:
                break
            payload = chunk & 31
            encoded |= payload << (5 * group)
            if not chunk & 32:
                if (group and payload == 0) or encoded > MAX_ENCODED_DELTA:
                    break
                magnitude = encoded >> 1
                delta = -magnitude - 1 if encoded & 1 else magnitude
                return delta, group + 1
        raise ValueError("Invalid or oversized polyline delta")

    points = []
    lat = lon = 0
    while position < len(value):
        lat_delta, size = read_delta()
        position += size
        lon_delta, size = read_delta()
        position += size
        lat += lat_delta
        lon += lon_delta
        if abs(lat) > 90 * POLYLINE_SCALE or abs(lon) > 180 * POLYLINE_SCALE:
            raise ValueError("Polyline coordinate outside WGS84")
        points.append((lat, lon))
        if len(points) > MAX_POINTS:
            raise ValueError("Too many polyline points")
    if len(points) < 2:
        raise ValueError("Polyline needs at least two points")
    return points


@FORMATS.checks("polyline6", raises=ValueError)
def is_polyline6(value):
    return not isinstance(value, str) or bool(decode_polyline6(value))


def require_upstream_polyline6(value, *, known_precision):
    """The provider adapter must establish precision from the provider protocol."""
    if type(known_precision) is not int or known_precision != 6:
        raise ValueError("Upstream encoded geometry must have known precision 6")
    return decode_polyline6(value)


def validate_geometry_endpoints(route):
    """After schema validation, compare the ordered shape ends with the snaps."""
    geometry = route["geometry"]
    if geometry["format"] == "polyline6":
        points = [
            (Decimal(lon) / POLYLINE_SCALE, Decimal(lat) / POLYLINE_SCALE)
            for lat, lon in decode_polyline6(geometry["value"])
        ]
    else:
        points = geometry["value"]["coordinates"]
    tolerance = Decimal("0.0000005")
    for snap, (lon, lat) in zip(("from_snap", "to_snap"), (points[0], points[-1])):
        point = route[snap]["point"]
        for coordinate, expected in ((lon, point["lon"]), (lat, point["lat"])):
            if abs(Decimal(str(coordinate)) - Decimal(str(expected))) > tolerance:
                raise ValueError("Geometry endpoint disagrees with its snapped point")


def validate_area(area):
    """Check ordering after the SearchRequest has passed schema validation."""
    if not (area["west"] < area["east"] and area["south"] < area["north"]):
        raise ValueError("Search area is empty, inverted or wraps the antimeridian")


def validate_route_request(request):
    """After schema validation, require distinct WGS84 endpoints."""
    start, end = request["from"], request["to"]
    same_latitude = start["lat"] == end["lat"]
    same_longitude = start["lon"] == end["lon"] or abs(start["lon"]) == abs(end["lon"]) == 180
    if same_latitude and (same_longitude or abs(start["lat"]) == 90):
        raise ValueError("Route endpoints are identical")


def load_documents():
    return {
        "route-response.schema.json": load_json(ROOT / "route-response.schema.json"),
        **{
            name: yaml.safe_load((ROOT / name).read_text(encoding="utf-8"))
            for name in ("routing.openapi.yaml", "geocoding.openapi.yaml")
        },
    }


def schema_validator(documents, filename, pointer=""):
    registry = Registry().with_resources(
        ((ROOT / name).as_uri(), DRAFT202012.create_resource(document))
        for name, document in documents.items()
    )
    uri = (ROOT / filename).as_uri()
    return Draft202012Validator(
        {"$ref": f"{uri}{pointer}"}, registry=registry, format_checker=FORMATS
    )
