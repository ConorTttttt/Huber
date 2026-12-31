#!/usr/bin/env python3
"""Compare Photon alone with a reviewed landmark list checked first. Standard library only.

The list must find every one of its own names, so that figure is not a result. What matters is
what Photon misses alone, how partly typed names do, and whether the list hijacks other searches.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import sys
import unicodedata
from pathlib import Path

from harness import bench

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("benchmark_geocoding", HERE / "benchmark-geocoding.py")
photon = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(photon)
FOLDER = bench.FIXTURES / "valencia"
SHORTEST_PREFIX = 5


def plain(text):
    """Lower case, with no accents or punctuation."""
    folded = unicodedata.normalize("NFKD", text.casefold())
    words = re.sub(r"[^a-z0-9]+", " ", "".join(c for c in folded if not unicodedata.combining(c))).split()
    return " ".join(words)


def find(landmarks, text):
    """Landmarks whose name is the text, otherwise those with a name starting with it."""
    wanted = plain(text)
    names = {entry["id"]: {plain(n) for group in entry["names"].values() for n in group} for entry in landmarks}
    exact = [i for i, known in names.items() if wanted in known]
    if exact or len(wanted) < SHORTEST_PREFIX:
        return exact
    return [i for i, known in names.items() if any(n.startswith(wanted) for n in known)]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--landmarks", type=Path, default=FOLDER / "pickup-points.json")
    parser.add_argument("--lookups", type=Path, default=FOLDER / "geocoding-lookups.json")
    parser.add_argument("--endpoint", default="http://127.0.0.1:12322")
    args = parser.parse_args(argv)
    landmarks = json.loads(args.landmarks.read_text(encoding="utf-8"))["landmarks"]
    lookups = json.loads(args.lookups.read_text(encoding="utf-8"))
    endpoint, area = bench.endpoint(args.endpoint), lookups["search_area"]
    whole, part, clashes = {}, {"cases": 0, "photon": 0, "list": 0, "list_offers_several": 0}, []
    for entry in landmarks:
        case = {"near": entry["landmark_position"], "within_m": entry["found_within_m"]}
        for language, group in entry["names"].items():
            tally = whole.setdefault(language, {"names": 0, "photon_first": 0, "photon_missed": []})
            for name in group:
                tally["names"] += 1
                row = photon.lookup("search", {**case, "id": name, "text": name}, area, endpoint, 5)
                if row["outcome"] == "PASSED":
                    tally["photon_first"] += 1
                else:
                    tally["photon_missed"].append([name, row["reason"]])
                if find(landmarks, name) != [entry["id"]]:
                    clashes.append(name)
                half = name[:max(SHORTEST_PREFIX, len(name) * 6 // 10)].strip()
                if half != name:
                    part["cases"] += 1
                    row = photon.lookup("search", {**case, "id": half, "text": half}, area, endpoint, 5)
                    part["photon"] += row["outcome"] == "PASSED"
                    offered = find(landmarks, half)
                    part["list"] += entry["id"] in offered
                    part["list_offers_several"] += len(offered) > 1
    taken = {c["id"]: found for c in lookups["search"] if (found := find(landmarks, c["text"]))}
    json.dump({"whole_names": whole, "first_60_percent_typed": part, "names_shared_by_landmarks": clashes,
               "existing_searches_answered_by_the_list": taken}, sys.stdout, indent=1, ensure_ascii=False)
    print()
    return 1 if clashes else 0


if __name__ == "__main__":
    sys.exit(main())
