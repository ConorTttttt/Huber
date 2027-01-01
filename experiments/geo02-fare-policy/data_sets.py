"""Reads the candidate lists and checks them against the committed package A evidence."""
import csv
import hashlib
from collections import defaultdict
from pathlib import Path

from policy import Route

HERE = Path(__file__).resolve().parent
EVIDENCE = HERE.parents[1] / "docs/development/evidence/geo02-package-a-2026-12-31"
VALENCIA_SHA256 = "dd5c178ad16810dbc2ed051f4aa3716602975b7230560928aa76af46dbc1a7f3"
UTRECHT_SHA256 = "1dc77faf0ec9308fe03a49661d438ae0898bb0bca3b86c269a5298bd7ad40ea4"
REQUEST_SETS = {
    "First choice only": ("default",),
    "2 alternatives": ("alternates",),
    "First choice + shortest": ("default", "shortest"),
    "2 alternatives + shortest": ("alternates", "shortest"),
    "2 alternatives + half distance": ("alternates", "distance_50"),
    "2 alternatives + shortest + half distance": ("alternates", "shortest", "distance_50"),
    "Shortest + 0.75 distance": ("shortest", "distance_75"),
    "2 alternatives + shortest + 0.75 distance": ("alternates", "shortest", "distance_75"),
    "All seven": ("default", "alternates", "shortest", "distance_25", "distance_50", "distance_75", "distance_100"),
}
PACKAGE_A = {"First choice only": "default_only", "2 alternatives": "alternates",
             "First choice + shortest": "default_and_shortest", "2 alternatives + shortest": "alternates_and_shortest",
             "2 alternatives + half distance": "alternates_and_distance_50", "All seven": "everything"}


def load(path, expected=None):
    """{trip: {request: [Route]}} without routes that failed a check."""
    raw = Path(path).read_bytes()
    if expected and hashlib.sha256(raw).hexdigest() != expected:
        raise SystemExit(f"{path} is not the recorded file")
    trips = defaultdict(lambda: defaultdict(list))
    for line in raw.decode().splitlines():
        _, trip, request, place, metres, seconds, toll, dropped, cut = line.split()
        if dropped == "0":
            trips[trip][request].append(Route(int(metres), int(seconds), source=f"{request}[{place}]"))
    return trips


def valencia():
    return load(HERE / "data/valencia-candidates.txt", VALENCIA_SHA256)


def pool(trips, names):
    return {t: [r for n in names for r in by[n]] for t, by in trips.items()}


def package_a_rows():
    with (EVIDENCE / "trips.csv").open() as stream:
        return {r["trip"].replace("-to-", ">"): r for r in csv.DictReader(stream)}
