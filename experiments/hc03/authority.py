"""Private process boundary. The launcher supplies the store, clock and fault schedule."""

import fcntl
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
from pathlib import Path

from cryptography.exceptions import InvalidSignature

from wire import Ed25519PrivateKey, digest, encode, pack, public, require, verify

worker = Path(__file__).resolve().parent / "target/debug/hc03"
GENESIS = "0" * 64


def fault(point):
    if os.environ.get("HC03_FAULT") == point:
        os.kill(os.getpid(), signal.SIGKILL)


def connect(path, create=False):
    db = sqlite3.connect(
        path.as_uri() + ("?mode=rwc" if create else "?mode=rw"),
        uri=True,
        isolation_level=None,
    )
    db.execute("PRAGMA synchronous=FULL")
    return db


def initialize(root):
    root.mkdir(mode=0o700)
    g = connect(root / "guard", True)
    g.execute(
        "CREATE TABLE fence(epoch INTEGER,seed BLOB,pk TEXT,head TEXT,candidate TEXT)"
    )
    k = Ed25519PrivateKey.generate()
    g.execute(
        "INSERT INTO fence VALUES(1,?,?,?,NULL)",
        (k.private_bytes_raw(), public(k), GENESIS),
    )
    db = connect(root / "ledger", True)
    db.executescript("""
 PRAGMA user_version=1;
 CREATE TABLE commands(actor TEXT, nonce TEXT, request TEXT, PRIMARY KEY(actor,nonce));
 CREATE TABLE outcomes(seq INTEGER PRIMARY KEY, actor TEXT, nonce TEXT, response TEXT, UNIQUE(actor,nonce));
 CREATE TABLE checkpoint(seq INTEGER PRIMARY KEY, state TEXT);
 CREATE TRIGGER immutable BEFORE UPDATE ON outcomes BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER retain BEFORE DELETE ON outcomes BEGIN SELECT RAISE(ABORT,'immutable'); END;
 """)
    return [1, public(k)]


def recover(db, g):
    require(db.execute("PRAGMA user_version").fetchone() == (1,), "schema")
    require(db.execute("PRAGMA quick_check").fetchone() == ("ok",), "integrity")
    epoch, seed, pk, head, candidate = g.execute("SELECT * FROM fence").fetchone()
    key = Ed25519PrivateKey.from_private_bytes(seed)
    require(public(key) == pk, "key mismatch")
    fault("recovery")
    # Small lab databases only. Recompute the whole committed prefix, including rejected outcomes.
    tip = GENESIS
    state = None
    last = 0
    sql = """SELECT seq,actor,nonce,request,response,state FROM outcomes
 JOIN commands USING(actor,nonce) JOIN checkpoint USING(seq) ORDER BY seq"""
    n = 0
    for n, row in enumerate(db.execute(sql), 1):
        seq, _actor, _nonce, _raw, response, snapshot = row
        require(n == seq, "sequence")
        tip = digest(encode([tip, *row]))
        state = json.loads(snapshot)
        last = json.loads(response)[6]
    for table in ("commands", "outcomes", "checkpoint"):
        require(
            db.execute("SELECT count(*) FROM " + table).fetchone()[0] == n, "incomplete"
        )
    require(tip in (head, candidate), "rollback")
    if candidate is not None:
        g.execute("UPDATE fence SET head=?,candidate=NULL", (tip,))
    return [epoch, pk], key, tip, n, state, last


def submit(root, msg, now, rotate=False):
    with (root / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        db = connect(root / "ledger")
        g = connect(root / "guard")
        db.execute("BEGIN IMMEDIATE")
        pin, key, tip, n, state, last = recover(db, g)
        require(now >= last, "clock rollback")
        if rotate:
            k = Ed25519PrivateKey.generate()
            g.execute(
                "UPDATE fence SET epoch=epoch+1,seed=?,pk=?",
                (k.private_bytes_raw(), public(k)),
            )
            return [pin[0] + 1, public(k)]
        require(type(msg) == list and len(msg) == 2, "envelope")
        raw, sig = msg
        v = json.loads(raw)
        require(type(v) == list and len(v) == 13 and encode(v) == raw, "schema")
        require(encode(v[:5]) == encode(["hc03.command", 1, 1, *pin]), "fence")
        actor, nonce, op, i, rev, expires, binding, intent = v[5:]
        verify(actor, raw, sig)
        require(
            type(nonce) == str
            and len(nonce) == 32
            and bytes.fromhex(nonce).hex() == nonce,
            "nonce",
        )
        require(
            all(type(x) == int for x in [i, rev, expires])
            and 0 < i < 2**32
            and 0 <= rev < 2**32,
            "number",
        )
        require(type(binding) == str and len(binding) == 64, "binding")
        require(
            op
            in (
                "reserve",
                "confirm",
                "cancel",
                "status",
                "start",
                "report",
                "agree",
                "dispute",
            ),
            "operation",
        )
        old = db.execute(
            "SELECT request,response FROM commands JOIN outcomes USING(actor,nonce) WHERE actor=? AND nonce=?",
            (actor, nonce),
        ).fetchone()
        if old:
            require(old[0] == raw, "id conflict")
            db.rollback()
            return pack(key, json.loads(old[1]))
        require(now < expires <= now + 600, "expired")
        if op == "reserve":
            require(
                rev == 0
                and type(intent) == dict
                and set(intent) == {"terms", "passenger", "driver"}
                and digest(intent["terms"]) == binding,
                "intent",
            )
        else:
            require(
                intent is None
                and state is not None
                and str(i) in state["bindings"]
                and state["bindings"][str(i)]["digest"] == binding,
                "request",
            )
        fault("before-command")
        db.execute("INSERT INTO commands VALUES(?,?,?)", (actor, nonce, raw))
        fault("journal")
        if op == "reserve":
            fault("before-allocation")
        value = {
            "state": state,
            "now": now,
            "who": actor,
            "id": i,
            "revision": rev,
            "op": op,
            "intent": intent,
        }
        r = subprocess.run(
            args=[worker],
            input=encode(value),
            text=True,
            capture_output=True,
            timeout=10,
            check=False,
        )
        require(r.returncode == 0, "worker")
        change = json.loads(r.stdout)
        if "error" in change:
            result = {"error": change["error"]}
        else:
            state = change["state"]
            result = change["result"]
        if op == "cancel":
            fault("cancellation")
        if op == "agree":
            fault("eligibility")
        response = ["hc03.outcome", 1, 1, *pin, digest(raw), now, n + 1, result]
        db.execute(
            "INSERT INTO outcomes VALUES(?,?,?,?)",
            (n + 1, actor, nonce, encode(response)),
        )
        fault("mutation")
        snapshot = encode(state)
        db.execute("INSERT INTO checkpoint VALUES(?,?)", (n + 1, snapshot))
        fault("checkpoint")
        next_tip = digest(
            encode([tip, n + 1, actor, nonce, raw, encode(response), snapshot])
        )
        g.execute("UPDATE fence SET candidate=?", (next_tip,))
        fault("prepared")
        db.commit()
        fault("committed")
        if op == "confirm":
            fault("after-confirm")
        g.execute("UPDATE fence SET head=?,candidate=NULL", (next_tip,))
        fault("before-sign")
        reply = pack(key, response)
        fault("signed")
        return reply


if __name__ == "__main__":
    os.umask(0o077)
    root = Path(sys.argv[1]).resolve()
    mode = sys.argv[2]
    try:
        if mode == "init":
            res = initialize(root)
        else:
            data = sys.stdin.buffer.read(8193)
            require(len(data) <= 8192, "size")
            require(mode in ("submit", "rotate"), "mode")
            res = submit(
                root,
                json.loads(data) if mode == "submit" else None,
                int(os.environ.get("HC03_TIME", time.time())),
                mode == "rotate",
            )
        print(encode(res))
    except (
        InvalidSignature,
        ValueError,
        TypeError,
        KeyError,
        sqlite3.Error,
        RecursionError,
        OverflowError,
        AttributeError,
    ):
        sys.exit("rejected")
