import unittest
from copy import deepcopy
from decimal import Decimal

from jsonschema import Draft202012Validator, ValidationError
from openapi_spec_validator import OpenAPIV31SpecValidator, validate
from openapi_spec_validator.readers import read_from_filename

from validate_contract import (
    MAX_POINTS,
    MAX_U32,
    ROOT,
    load_documents,
    load_json,
    normalize_metric,
    reject_non_json_number,
    require_upstream_polyline6,
    schema_validator,
    validate_area,
    validate_geometry_endpoints,
    validate_route_request,
)

ROUTING = "routing.openapi.yaml"
GEOCODING = "geocoding.openapi.yaml"
SCHEMA = "route-response.schema.json"
OPERATIONS = (
    (ROUTING, "/v1/geo/route", "route_request", "route_geojson"),
    (GEOCODING, "/v1/geo/search", "search_request", "search_result"),
    (GEOCODING, "/v1/geo/reverse", "reverse_request", "reverse_result"),
)


class ContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.documents = load_documents()
        cls.good = load_json(ROOT / "fixtures/positive.json")
        cls.bad = load_json(ROOT / "fixtures/negative.json")

    def schema(self, filename=SCHEMA, pointer=""):
        return schema_validator(self.documents, filename, pointer)

    def operation_schema(self, filename, path, message):
        escaped_path = path.replace("/", "~1")
        return self.schema(filename, f"#/paths/{escaped_path}/post/{message}/content/application~1json/schema")

    def response(self, filename, path, status):
        escaped_path = path.replace("/", "~1")
        # Validate a reference to the response's schema. Response objects are OpenAPI
        # objects, so resolve those references before interpreting the JSON Schema.
        document = self.documents[filename]
        response = document["paths"][path]["post"]["responses"][status]
        pointer = f"#/paths/{escaped_path}/post/responses/{status}"
        if "$ref" in response:
            target, fragment = response["$ref"].split("#", 1)
            filename = target.removeprefix("./") or filename
            pointer = f"#{fragment}"
        return self.schema(filename, pointer + "/content/application~1json/schema")

    def test_document_validation(self):
        Draft202012Validator.check_schema(self.documents[SCHEMA])
        for filename in (ROUTING, GEOCODING):
            with self.subTest(filename=filename):
                document, base = read_from_filename(str(ROOT / filename))
                validate(document, base_uri=base, cls=OpenAPIV31SpecValidator)

    def test_success_fixtures_and_external_references(self):
        for filename, path, request, response in OPERATIONS:
            with self.subTest(path=path):
                self.operation_schema(filename, path, "requestBody").validate(self.good[request])
                self.response(filename, path, "200").validate(self.good[response])
        self.response(ROUTING, OPERATIONS[0][1], "200").validate(self.good["route_polyline6"])
        for name in ("route_geojson", "route_polyline6"):
            self.schema().validate(self.good[name])
            validate_geometry_endpoints(self.good[name])

        # Geocoding uses shared point and ID schemas from the external JSON file.
        bad_point = {"marketplace_id": "1", "point": {"lat": 91, "lon": -2}}
        with self.assertRaises(ValidationError):
            self.operation_schema(GEOCODING, OPERATIONS[2][1], "requestBody").validate(bad_point)
        with self.assertRaises(ValidationError):
            self.operation_schema(ROUTING, OPERATIONS[0][1], "requestBody").validate(
                {**self.good["route_request"], "marketplace_id": "18446744073709551616"}
            )

    def test_marketplace_id_round_trip(self):
        validator = self.schema(pointer="#/$defs/MarketplaceId")
        for number in (0, 1, 2**53 + 1, 2**64 - 1):
            with self.subTest(number=number):
                wire = str(number)
                validator.validate(wire)
                self.assertEqual(int(wire), number)
        for wire in self.bad["marketplace_ids"]:
            with self.subTest(wire=wire), self.assertRaises(ValidationError):
                validator.validate(wire)

    def test_wire_metric_ranges(self):
        validator = self.schema(pointer="#/$defs/RouteSuccess")
        for field in ("road_distance_metres", "estimated_duration_seconds"):
            for value in self.bad["road_metrics"]:
                with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                    validator.validate({**self.good["route_geojson"], field: value})
        for value in self.bad["snap_metrics"]:
            candidate = deepcopy(self.good["route_geojson"])
            candidate["to_snap"]["snap_distance_metres"] = value
            with self.subTest(snap=value), self.assertRaises(ValidationError):
                validator.validate(candidate)
        upper = deepcopy(self.good["route_geojson"])
        upper["road_distance_metres"] = upper["estimated_duration_seconds"] = MAX_U32
        upper["to_snap"]["snap_distance_metres"] = MAX_U32
        validator.validate(upper)

    def test_provider_metric_ceiling(self):
        for value, result in (
            ("0.00001", 1), ("5199.01", 5200), ("839.99", 840),
            ("4294967294.00001", MAX_U32), ("4294967295", MAX_U32),
        ):
            with self.subTest(value=value):
                self.assertEqual(normalize_metric(Decimal(value)), result)
        self.assertEqual(normalize_metric(0, allow_zero=True), 0)
        self.assertEqual(normalize_metric(Decimal("0.01"), allow_zero=True), 1)
        for value in [*(Decimal(raw) for raw in self.bad["provider_numbers"]), True, "1", None]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                normalize_metric(value, allow_zero=True)
        with self.assertRaises(ValueError):
            normalize_metric(0)
        for token in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(token=token), self.assertRaises(ValueError):
                reject_non_json_number(token)

    def test_strict_geometry(self):
        validator = self.schema(pointer="#/$defs/Geometry")
        negative = self.bad["geometries"] + [
            {"format": "polyline6", "value": "?" * (2 * (MAX_POINTS + 1))},
            {"format": "polyline6", "value": "?" * (12 * MAX_POINTS + 1)},
            {"format": "polyline6", "value": "~~~~~~????"},
            {"format": "polyline6", "value": "??"},
            {"format": "geojson", "value": {"type": "LineString", "coordinates": [[0, 0]] * (MAX_POINTS + 1)}},
        ]
        for index, geometry in enumerate(negative):
            with self.subTest(index=index), self.assertRaises(ValidationError):
                validator.validate(geometry)
        validator.validate({"format": "polyline6", "value": "?" * (2 * MAX_POINTS)})
        validator.validate({"format": "geojson", "value": {
            "type": "LineString", "coordinates": [[-180, -90], [180, 90]],
        }})

    def test_precision_and_geometry_endpoints(self):
        precision5 = self.bad["mislabeled_polyline5"]
        precision6 = self.good["route_polyline6"]["geometry"]["value"]
        self.assertEqual(require_upstream_polyline6(precision6, known_precision=6),
                         [(54010123, -2810456), (54023456, -2820789)])
        for known in (5, None, "6"):
            with self.subTest(known_precision=known), self.assertRaises(ValueError):
                require_upstream_polyline6(precision5, known_precision=known)
        candidate = deepcopy(self.good["route_polyline6"])
        candidate["geometry"]["value"] = precision5
        # Raw encoded precision is ambiguous. The endpoint agreement catches this
        # mislabeled shape even though it decodes to valid, unrelated WGS84 points.
        self.schema().validate(candidate)
        with self.assertRaises(ValueError):
            validate_geometry_endpoints(candidate)
        swapped = deepcopy(self.good["route_geojson"])
        coordinates = swapped["geometry"]["value"]["coordinates"]
        coordinates[:] = [position[::-1] for position in coordinates]
        self.schema().validate(swapped)
        with self.assertRaises(ValueError):
            validate_geometry_endpoints(swapped)

    def test_search_request_bounds(self):
        request = self.good["search_request"]
        validator = self.operation_schema(GEOCODING, OPERATIONS[1][1], "requestBody")
        validate_area(request["area"])
        for text in (" ", "x" * 257):
            with self.subTest(text_length=len(text)), self.assertRaises(ValidationError):
                validator.validate({**request, "text": text})
        with self.assertRaises(ValueError):
            validate_area({**request["area"], "west": 179, "east": -179})

    def test_identical_route_endpoints(self):
        request = self.good["route_request"]
        validate_route_request(request)
        for start, end in (
            (request["from"], request["from"]),
            ({"lon": -180, "lat": 15}, {"lon": 180, "lat": 15}),
            ({"lon": 0, "lat": 90}, {"lon": 90, "lat": 90}),
        ):
            candidate = {**request, "from": start, "to": end}
            self.operation_schema(ROUTING, OPERATIONS[0][1], "requestBody").validate(candidate)
            with self.subTest(candidate=candidate), self.assertRaises(ValueError):
                validate_route_request(candidate)

    def test_authentication_and_safe_status_envelopes(self):
        for filename, path, _, _ in OPERATIONS:
            operations = self.documents[filename]["paths"][path]
            self.assertEqual(set(operations), {"post"})
            operation = operations["post"]
            self.assertNotIn("parameters", operation)
            self.assertEqual(operation["x-authentication"], {
                "required": True, "scope": "marketplace", "binding": "provisional",
            })
            self.assertEqual(operation["x-max-request-body-bytes"], 4096)
            self.assertTrue(operation["requestBody"]["required"])

            for status, envelopes in self.good["failures"].items():
                validator = self.response(filename, path, status)
                for envelope in envelopes:
                    code = envelope["error"]["code"]
                    with self.subTest(path=path, status=status, envelope=envelope):
                        self.schema().validate(envelope)
                        if filename == GEOCODING and status == "422" and code != "outside_service_area":
                            with self.assertRaises(ValidationError):
                                validator.validate(envelope)
                        else:
                            validator.validate(envelope)

            for status, wrong in (("401", "authorisation_failed"), ("403", "authentication_failed"),
                                  ("429", "provider_rate_limited"), ("503", "rate_limited")):
                with self.subTest(path=path, status=status), self.assertRaises(ValidationError):
                    self.response(filename, path, status).validate({"error": {"code": wrong}})
            with self.assertRaises(ValidationError):
                self.response(filename, path, "401").validate(self.good["route_geojson"])

            for status, response in operation["responses"].items():
                status_ref = response.get("$ref")
                if status_ref:
                    response = self.documents[ROUTING]["components"]["responses"][status_ref.rsplit("/", 1)[1]]
                with self.subTest(path=path, status=status):
                    self.assertEqual(response["headers"]["Cache-Control"]["$ref"].split("#")[1],
                                     "/components/headers/NoStore")
                    if status == "401":
                        self.assertTrue(response["headers"]["WWW-Authenticate"]["required"])
        self.assertEqual(self.documents[ROUTING]["components"]["headers"]["NoStore"],
                         {"required": True, "schema": {"type": "string", "const": "no-store"}})

        for envelope in self.bad["error_envelopes"]:
            with self.subTest(envelope=envelope), self.assertRaises(ValidationError):
                self.schema().validate(envelope)

    def test_required_reproducibility_metadata(self):
        validator = self.schema(pointer="#/$defs/RouteSuccess")
        route = self.good["route_geojson"]
        for field in route["provider"]:
            provider = dict(route["provider"])
            del provider[field]
            with self.subTest(field=field), self.assertRaises(ValidationError):
                validator.validate({**route, "provider": provider})
        with self.assertRaises(ValidationError):
            validator.validate({**route, "routing_profile": "walking"})


if __name__ == "__main__":
    unittest.main()
