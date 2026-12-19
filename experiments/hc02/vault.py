"""One short-lived process per operation. Synthetic keys arrive on stdin only."""

import json
import pathlib
import re
import sqlite3
import sys
import time

from sqlcipher3 import dbapi2 as cipher


def connect(path, key):
    if key is None and path.name != "plain":
        raise ValueError("only the plaintext control may omit a key")
    if key is not None and not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("invalid key")
    db = (cipher if key else sqlite3).connect(path)
    if key:
        db.execute(f"""PRAGMA key = "x'{key}'" """)
        if not db.execute("PRAGMA cipher_version").fetchone():
            raise RuntimeError("SQLCipher required")
    return db


def execute(path, req):
    key = req.get("key")
    db = connect(path, key)
    db.execute(
        "CREATE TABLE IF NOT EXISTS journal (request INTEGER, stage TEXT, body TEXT, PRIMARY KEY(request,stage))"
    )
    op = req["op"]
    start = time.monotonic_ns()
    if op == "put":
        db.execute("BEGIN IMMEDIATE")
        args = (req["id"], req["stage"], req["body"])
        db.execute("INSERT OR IGNORE INTO journal VALUES(?,?,?)", args)
        stored = db.execute(
            "SELECT body FROM journal WHERE request=? AND stage=?", args[:2]
        ).fetchone()
        if stored[0] != args[2]:
            db.rollback()
            raise ValueError("conflicting stage")
        db.commit()
    elif op == "delete":
        db.execute("DELETE FROM journal")
        db.commit()
    elif op != "read":
        raise ValueError("operation")
    micros = (time.monotonic_ns() - start) // 1000
    rows = list(db.execute("SELECT request,stage,body FROM journal ORDER BY rowid"))
    version = db.execute(
        "PRAGMA cipher_version" if key else "SELECT sqlite_version()"
    ).fetchone()[0]
    db.close()
    return {
        "version": version,
        "rows": rows,
        "transaction_us": micros,
        "size": path.stat().st_size,
    }


if __name__ == "__main__":
    request = json.load(sys.stdin)
    try:
        print(json.dumps(execute(pathlib.Path(sys.argv[1]), request)))
    except (cipher.DatabaseError, sqlite3.DatabaseError, ValueError):
        sys.exit("vault rejected operation")
