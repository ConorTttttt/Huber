"""Check a full-coverage run, including every missing (operation, target) pair."""

import json
import sys
from pathlib import Path


def check(row):
    ops = row["ops"]
    assert row["expected"] == len(ops) == len({(o["action"], o["kind"]) for o in ops})
    missing = []
    for o in ops:
        assert len(o["targets"]) == len(row["published"])
        for peer, stages in enumerate(o["targets"]):
            if "integrated" not in stages:
                missing.append([o["author"], o["seq"], o["kind"], peer])
    assert sorted(missing) == sorted(row["missing"])
    return len(missing)


if __name__ == "__main__":
    for path in sys.argv[1:]:
        for row in json.loads(Path(path).read_text()):
            print(path, row["name"], row["ms"], check(row))
