"""Control experiment only. No conductor files are opened."""

import sqlite3
import tempfile
import time
from pathlib import Path

with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "control.db"
    a, b = (sqlite3.connect(path, timeout=0.1, isolation_level=None) for _ in range(2))
    assert a.execute("PRAGMA journal_mode=WAL").fetchone()[0] == "wal"
    a.execute("CREATE TABLE sample(i INTEGER)")
    for code in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_BUSY_SNAPSHOT):
        a.execute("BEGIN")
        a.execute("SELECT * FROM sample").fetchall()
        b.execute("BEGIN IMMEDIATE")
        b.execute("INSERT INTO sample VALUES(1)")
        if code == sqlite3.SQLITE_BUSY_SNAPSHOT:
            b.commit()
        start = time.monotonic_ns()
        try:
            a.execute("INSERT INTO sample VALUES(2)")
        except sqlite3.OperationalError as err:
            print(
                err.sqlite_errorname,
                err.sqlite_errorcode,
                (time.monotonic_ns() - start) // 1000,
                "us",
            )
            assert err.sqlite_errorcode == code
        else:
            raise AssertionError("expected lock")
        a.rollback()
        b.commit()
        a.execute("INSERT INTO sample VALUES(3)")
    a.close()
    b.close()
