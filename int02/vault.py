"""One participant, one SQLCipher file. Inputs and results stay on private pipes."""
import json
import re
import sys
from sqlcipher3 import dbapi2 as cipher


def put(path, data):
    key = data["key"]
    if not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("key")
    db = cipher.connect(path)
    db.execute(f"""PRAGMA key="x'{key}'" """)
    version = db.execute("PRAGMA cipher_version").fetchone()
    if not version:
        raise ValueError("SQLCipher required")
    db.execute("PRAGMA synchronous=FULL")
    db.execute("CREATE TABLE IF NOT EXISTS evidence(reservation TEXT PRIMARY KEY, body TEXT NOT NULL)")
    db.execute("BEGIN IMMEDIATE")
    body = json.dumps(data["body"], sort_keys=True, separators=(",", ":"))
    db.execute("INSERT OR IGNORE INTO evidence VALUES(?,?)", (data["id"], body))
    stored = db.execute("SELECT body FROM evidence WHERE reservation=?", (data["id"],)).fetchone()[0]
    if stored != body:
        raise ValueError("conflicting agreement")
    db.commit()
    db.close()
    return version[0]


if __name__ == "__main__":
    try:
        print(put(sys.argv[1], json.load(sys.stdin)))
    except Exception:
        sys.exit("private storage unavailable")
