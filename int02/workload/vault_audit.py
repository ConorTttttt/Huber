"""Read one participant's vault without changing it. Prints counts, never content."""
import json
import re
import sys
from pathlib import Path
from sqlcipher3 import dbapi2 as cipher


def audit(path, key, expected):
    """`expected` maps each reservation this participant should hold to its evidence."""
    if not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("key")
    held = {name: {"rows": 0, "matching": 0} for name in expected}
    if not Path(path).exists():
        return {"held": held, "other": 0}
    db = cipher.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        db.execute(f"""PRAGMA key="x'{key}'" """)
        rows = db.execute("SELECT reservation, body FROM evidence").fetchall()
    finally:
        db.close()
    other = 0
    for name, body in rows:
        if name not in expected:
            other += 1
            continue
        held[name]["rows"] += 1
        held[name]["matching"] += json.loads(body)["evidence"] == expected[name]
    return {"held": held, "other": other}


if __name__ == "__main__":
    try:
        data = json.load(sys.stdin)
        print(json.dumps(audit(sys.argv[1], data["key"], data["expected"])))
    except Exception:
        sys.exit("vault audit unavailable")
