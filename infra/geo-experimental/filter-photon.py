#!/usr/bin/env python3
"""Keep Photon places with centroids in one experiment area from areas.json."""

import json
import sys
from pathlib import Path


area = json.loads(Path(__file__).with_name("areas.json").read_text(encoding="utf-8"))[sys.argv[1]]
west, south, east, north = area["bounds"]

stream = iter(line for line in sys.stdin if line.strip())
header = next(stream)
metadata = json.loads(header)
if metadata["type"] != "NominatimDumpFile":
    sys.exit("Expected a Nominatim dump header")
details = metadata["content"]
if details["version"] != "0.1.0" or details["features"]["has_addresslines"] is not False:
    sys.exit("Filtering requires schema 0.1.0 with inline addresses")
sys.stdout.write(header)

places = 0
for line in stream:
    record = json.loads(line)
    if record["type"] == "CountryInfo":
        sys.stdout.write(line)
    elif record["type"] == "Place":
        # Keep the whole place record, including any alternate classifications.
        for entry in record["content"]:
            if entry.get("country_code") != area["photon"]["country"] or "centroid" not in entry:
                continue
            lon, lat = entry["centroid"]
            if west <= lon <= east and south <= lat <= north:
                sys.stdout.write(line)
                places += 1
                break

if not places:
    sys.exit("No places from this area in the input")
print(f"Selected {places} place records", file=sys.stderr)
