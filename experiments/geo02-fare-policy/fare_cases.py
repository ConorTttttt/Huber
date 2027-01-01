"""Writes data/fare-cases.json: random sheets and journeys priced by policy.py, for fare-check/."""
import json
import random

from data_sets import HERE
from policy import U32, Sheet, fare

r = random.Random(5)
rows = []
for i in range(2000):
    top = U32 if i % 4 == 0 else 5000
    sheet = (r.randrange(top + 1), r.randrange(top + 1), r.randrange(top + 1), r.randrange(top + 1), r.randrange(10_001))
    trip = (r.randrange(U32 + 1), r.randrange(U32 + 1)) if i % 2 == 0 else (r.randrange(40_000), r.randrange(4_000))
    rows.append([*sheet, *trip, fare(Sheet(*sheet), *trip)])
(HERE / "data/fare-cases.json").write_text("[\n" + ",\n".join(json.dumps(x) for x in rows) + "\n]\n")
