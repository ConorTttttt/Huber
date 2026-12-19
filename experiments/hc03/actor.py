"""Single synthetic ride per vault. Each invocation starts without process memory."""

import json
import os
import secrets
import signal
import sys
from pathlib import Path

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives.keywrap import InvalidUnwrap
from sqlcipher3.dbapi2 import DatabaseError

from vault import Vault, backup, replace, restore
from wire import (
    command,
    consent,
    digest,
    encode,
    live,
    outcome,
    pack,
    public,
    require,
    signed,
    terms,
    unpack,
    verify,
)


def run(root, role, action, now):
    private = root / role
    bus = root / "bus"

    def read(name):
        return json.loads((bus / name).read_text())

    if action == "restore":
        restore(private, root / (role + ".archive"), root / (role + ".recovery"))
        return
    if action == "backup":
        with (root / (role + ".recovery")).open("xb") as f:
            f.write(secrets.token_bytes(32))
        backup(private, root / (role + ".archive"), root / (role + ".recovery"))
        return
    v = Vault(private, action == "init")
    key = v.key()
    me = public(key)
    if action == "init":
        v.save("pin", read("pin"))
        v.db.commit()
        replace(bus / role, encode(me).encode())
        return
    pin = v.get("pin")
    if action == "pair":
        v.save("pair", [read("p"), read("d")])
        v.db.commit()
        return
    p, d = v.get("pair")
    require(me == {"p": p, "d": d}[role], "pair")

    def send(name, value):
        v.save("out:" + name, value)
        v.db.commit()
        if os.environ.get("ACTOR_FAULT") == "before-send":
            os.kill(os.getpid(), signal.SIGKILL)
        replace(bus / name, encode(value).encode())

    def receive(name):
        value = read(name)
        v.save("in:" + name, value)
        return value

    def issue(name, op, r):
        text = v.get("terms")
        require(now < json.loads(text)["expires"], "expired")
        intent = v.get("intent") if op == "reserve" else None
        msg = command(key, pin, op, 1, r, now + 100, digest(text), intent)
        v.save("pending:" + name, msg)
        send(name, msg)

    def accept(name, phase):
        q = v.get("pending:" + name)
        reply = receive(name + ".reply")
        result = outcome(reply, pin, q)
        require(
            result["phase"] == phase
            and result["binding"]["digest"] == digest(v.get("terms")),
            "binding",
        )
        return reply

    if action.startswith("retry-"):
        name = action[6:]
        send(name, v.get("out:" + name))
    elif role == "p" and action == "offer":
        text = terms(1, p, d, now + 200)
        v.save("terms", text)
        send("proposal", [text, signed(key, consent("passenger", text))])
    elif role == "d" and action == "consent":
        text, ps = receive("proposal")
        expiry = json.loads(text)["expires"]
        require(
            type(expiry) == int
            and now < expiry <= now + 300
            and terms(1, p, d, expiry) == text,
            "terms",
        )
        verify(p, consent("passenger", text), ps)
        ds = signed(key, consent("driver", text))
        v.save("terms", text)
        v.save("intent", {"terms": text, "passenger": ps, "driver": ds})
        send("consent", ds)
    elif role == "p" and action == "reserve":
        text, ps = v.get("out:proposal")
        ds = receive("consent")
        verify(d, consent("driver", text), ds)
        v.save("intent", {"terms": text, "passenger": ps, "driver": ds})
        issue("reserve", "reserve", 0)
    elif role == "p" and action == "confirm":
        accept("reserve", "ReservationPending")
        issue("confirm", "confirm", 4)
    elif action == "retain":
        if role == "p":
            reply = accept("confirm", "Confirmed")
            pair = [v.get("pending:confirm"), reply]
        else:
            pair = receive("evidence")
        q, r = pair
        claim = unpack(q, p)
        require(
            claim[:6] == ["hc03.command", 1, 1, *pin, p]
            and claim[7:10] == ["confirm", 1, 4]
            and claim[11] == digest(v.get("terms")),
            "confirmation",
        )
        result = outcome(r, pin, q)
        require(
            result["phase"] == "Confirmed" and result["binding"]["digest"] == claim[11],
            "receipt",
        )
        v.save("receipt", pair)
        if role == "p":
            send("evidence", pair)
        else:
            send("ack", pack(key, ["hc03.ack", digest(encode(pair))]))
    elif role == "p" and action == "ack":
        require(
            unpack(receive("ack"), d) == ["hc03.ack", digest(encode(v.get("receipt")))],
            "ack",
        )
        v.save("acknowledged", True)
    elif action == "lookup":
        issue(role + "-status", "status", 0)
    elif action == "reconcile":
        name = role + "-status"
        reply = accept(name, "Confirmed")
        confirmation, receipt = v.get("receipt")
        live(receipt, reply, pin, confirmation, v.get("pending:" + name), now)
        v.save("reconciled", True)
    elif action == "start" and role == "p":
        require(v.get("reconciled"), "reconcile first")
        issue("start", "start", 5)
    elif action == "report" and role == "d":
        require(v.get("reconciled"), "reconcile first")
        start = receive("start")
        require(
            unpack(start, p)[7] == "start"
            and outcome(receive("start.reply"), pin, start)["phase"] == "InProgress",
            "start",
        )
        issue("report", "report", 9)
    elif action in ("agree", "dispute") and role == "p":
        report = receive("report")
        claim = unpack(report, d)
        require(
            claim[7:10] == ["report", 1, 9] and claim[11] == digest(v.get("terms")),
            "report",
        )
        result = outcome(receive("report.reply"), pin, report)
        require(
            result["binding"]["report"] and not result["eligible"], "unacknowledged"
        )
        issue(action, action, 9)
    elif action == "resolve":
        for which in ("dispute", "agree"):
            q = receive(which)
            claim = unpack(q, p)
            require(
                claim[7] == which and claim[11] == digest(v.get("terms")), "decision"
            )
            result = outcome(receive(which + ".reply"), pin, q)
            if which == "dispute":
                require(
                    result["phase"] == "Disputed"
                    and not result["eligible"]
                    and not result["paid"],
                    "disputed",
                )
            else:
                require(result.get("error") == "Stale", "conflicting response")
        v.save("resolution", "disputed")
    elif action == "audit":
        intent = v.get("intent")
        for r, pk in [("passenger", p), ("driver", d)]:
            verify(pk, consent(r, intent["terms"]), intent[r])
        q, reply = v.get("receipt")
        result = outcome(reply, pin, q)
        require(
            result["binding"]["digest"] == digest(intent["terms"])
            and result["phase"] == "Confirmed",
            "audit",
        )
        require(
            v.get("reconciled") and (role == "d" or v.get("acknowledged")), "pending"
        )
        print(digest(encode([intent, q, reply])))
    else:
        raise ValueError("step")
    v.db.commit()
    v.db.close()


if __name__ == "__main__":
    os.umask(0o077)
    root, role, action, clock = sys.argv[1:]
    try:
        require(role in ("p", "d"), "role")
        run(Path(root), role, action, int(clock))
    except (
        InvalidTag,
        InvalidSignature,
        InvalidUnwrap,
        DatabaseError,
        OSError,
        ValueError,
        KeyError,
    ):
        sys.exit("actor rejected step")
