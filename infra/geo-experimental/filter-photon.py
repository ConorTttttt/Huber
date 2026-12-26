#!/usr/bin/env python3
"""Keep Photon places with centroids in the Lancaster experiment area."""

import json
import sys


stream = iter(line for line in sys.stdin if line.strip())
header = next(stream)
metadata = json.loads(header)
if metadata["type"] != "NominatimDumpFile":
    sys.exit("Expected a Nominatim dump header")
details = metadata["content"]
if details["version"] != "0.1.0" or details["features"]["has_addresslines"] is not False:
    sys.exit("Lancaster filtering requires schema 0.1.0 with inline addresses")
sys.stdout.write(header)

places = 0
for line in stream:
    record = json.loads(line)
    if record["type"] == "CountryInfo":
        sys.stdout.write(line)
    elif record["type"] == "Place":
        # Keep the whole place record, including any alternate classifications.
        for entry in record["content"]:
            if entry.get("country_code") != "gb" or "centroid" not in entry:
                continue
            lon, lat = entry["centroid"]
            if -2.92 <= lon <= -2.67 and 53.98 <= lat <= 54.12:
                sys.stdout.write(line)
                places += 1
                break

if not places:
    sys.exit("No Lancaster places in the input")
print(f"Selected {places} place records", file=sys.stderr)
