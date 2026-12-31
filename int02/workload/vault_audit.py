"""Read one participant's vault without changing it. Prints counts, never content."""
import json
import re
import sys
from pathlib import Path
from sqlcipher3 import dbapi2 as cipher


def audit(path, key, reservation, evidence):
    if not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("key")
    if not Path(path).exists():
        return {"rows": 0, "matching": 0, "other": 0}
    db = cipher.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        db.execute(f"""PRAGMA key="x'{key}'" """)
        rows = db.execute("SELECT reservation, body FROM evidence").fetchall()
    finally:
        db.close()
    mine = [json.loads(body)["evidence"] for name, body in rows if name == reservation]
    return {
        "rows": len(mine),
        "matching": sum(e == evidence for e in mine),
        "other": len(rows) - len(mine),
    }


if __name__ == "__main__":
    try:
        data = json.load(sys.stdin)
        print(json.dumps(audit(sys.argv[1], data["key"], data["reservation"], data["evidence"])))
    except Exception:
        sys.exit("vault audit unavailable")
