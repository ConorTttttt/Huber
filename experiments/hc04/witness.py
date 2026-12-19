"""Trusted service. Only signed commands cross the participant interface."""

import base64
import json
import sqlite3
import sys
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hc03"))
import authority
from wire import digest, encode, require, verify


def b64(data):
    return base64.b64encode(data).decode()


class Local:
    def __init__(self, path):
        self.path = path.resolve()

    def create(self):
        with sqlite3.connect(self.path) as db:
            db.execute(
                "CREATE TABLE commits(rev INTEGER PRIMARY KEY, body TEXT NOT NULL)"
            )

    def connect(self):
        return authority.connect(self.path)

    def read(self):
        with self.connect() as db:
            row = db.execute(
                "SELECT rev,body FROM commits ORDER BY rev DESC LIMIT 1"
            ).fetchone()
            return (row[0], json.loads(row[1])) if row else (0, None)

    def cas(self, rev, value):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            if (
                db.execute("SELECT coalesce(max(rev),0) FROM commits").fetchone()[0]
                != rev
            ):
                return False
            db.execute("INSERT INTO commits VALUES(?,?)", (rev + 1, encode(value)))
            return True


class Etcd:
    key = b64(b"/hc04/market/1")

    def __init__(self, url):
        self.url = url

    def post(self, path, body):
        req = urllib.request.Request(
            self.url + "/v3/" + path,
            encode(body).encode(),
            {"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=2) as res:
            return json.load(res)

    def read(self):
        rows = self.post("kv/range", {"key": self.key, "serializable": False}).get(
            "kvs", []
        )
        if not rows:
            return 0, None
        return int(rows[0]["mod_revision"]), json.loads(
            base64.b64decode(rows[0]["value"])
        )

    def cas(self, rev, value):
        return self.post(
            "kv/txn",
            {
                "compare": [
                    {
                        "key": self.key,
                        "target": "MOD",
                        "result": "EQUAL",
                        "mod_revision": str(rev),
                    }
                ],
                "success": [
                    {
                        "request_put": {
                            "key": self.key,
                            "value": b64(encode(value).encode()),
                        }
                    }
                ],
            },
        ).get("succeeded", False)


FILES = ("guard", "ledger")


def snapshot(root):
    return {name: b64((root / name).read_bytes()) for name in FILES}


def bootstrap(store):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / "initial"
        pin = authority.initialize(root)
        initial = dict(
            market=1,
            identity=pin[1],
            pin=pin,
            rotation=[[0, pin]],
            sequence=0,
            previous=None,
            head=authority.GENESIS,
            history={},
            files=snapshot(root),
        )
        require(store.cas(0, initial), "already provisioned")
        return pin


def restore(root, state):
    for name in FILES:
        (root / name).write_bytes(base64.b64decode(state["files"][name]))
    pin, _, head, n, _, _ = authority.recover(
        authority.connect(root / "ledger"), authority.connect(root / "guard")
    )
    require(
        state["market"] == 1
        and state["rotation"][0][1][1] == state["identity"]
        and (pin, head, n) == (state["pin"], state["head"], state["sequence"]),
        "invalid checkpoint",
    )


def execute(store, msg, now=100, *, rotate_from=None, stop=lambda point: None):
    # rotate_from is an operator-only expected pin, never supplied by RPC.
    rev, state = store.read()
    require(state is not None, "unprovisioned")
    old = state["pin"]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        restore(root, state)
        if rotate_from is not None:
            require(old == rotate_from, "stale rotation")
            reply = authority.submit(root, None, now, True)
            state["rotation"].append([state["sequence"], reply])
            state["pin"] = reply
        else:
            require(
                len(encode(msg)) <= 8192 and isinstance(msg, list) and len(msg) == 2,
                "size",
            )
            raw, sig = msg
            index = digest(raw)
            if index in state["history"]:
                verify(json.loads(raw)[5], raw, sig)
                return state["history"][index]
            # HC03 privately signs its staged candidate. Never expose a losing signature.
            reply = authority.submit(root, msg, now)
            stop("prepared")
            state["history"][index] = reply
            state["sequence"] += 1
            state["previous"] = state["head"]
            with authority.connect(root / "guard") as g:
                state["head"] = g.execute("SELECT head FROM fence").fetchone()[0]
        state["files"] = snapshot(root)
        stop("before-cas")
        require(store.cas(rev, state), "retry")
        stop("committed")
        return reply


def route(store, msg, now=100):
    for _ in range(8):
        try:
            return execute(store, msg, now)
        except ValueError as e:
            if str(e) != "retry":
                raise
    raise TimeoutError("contention")
