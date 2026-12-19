"""Synthetic fault campaigns. This separate test client owns fixture keys only."""

import json
import os
import resource
import shutil
import sqlite3
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from cryptography.exceptions import InvalidSignature

from wire import (
    Ed25519PrivateKey,
    command,
    consent,
    digest,
    encode,
    live,
    outcome,
    pack,
    public,
    signed,
    terms,
)

p, d, x, y = [Ed25519PrivateKey.generate() for _ in range(4)]
attempts = 0


def invoke(msg=None, mode="submit", fault="", now=100, deny=False):
    r = subprocess.run(
        args=["python3", "authority.py", root, mode],
        check=False,
        input=encode(msg),
        capture_output=True,
        text=True,
        env=dict(os.environ, HC03_TIME=str(now), HC03_FAULT=fault),
        timeout=15,
    )
    if fault:
        assert r.returncode == -9 and not r.stdout, (fault, r.stderr)
    elif deny:
        assert r.returncode == 1 and r.stderr.strip() == "rejected", r
    else:
        assert not r.returncode, r.stderr
        return json.loads(r.stdout)


def reserve(i, a=p, b=d):
    global attempts
    attempts += 1
    t = terms(i, public(a), public(b), 250)
    intent = {
        "terms": t,
        "passenger": signed(a, consent("passenger", t)),
        "driver": signed(b, consent("driver", t)),
    }
    return command(a, pin, "reserve", i, 0, 240, digest(t), intent)


def cmd(op, rev, a=p, req=None):
    v = json.loads((req or first)[0])
    return command(a, pin, op, v[8], rev, 235, v[11])


def check(q, phase=None, error=None, now=100):
    r = invoke(q, now=now)
    v = outcome(r, pin, q)
    if error:
        assert error in v["error"], v
    else:
        assert v["phase"] == phase, v
    return r


def audit():
    with sqlite3.connect(root / "ledger") as db:
        seen = set()
        for (s,) in db.execute("select state from checkpoint"):
            state = json.loads(s)
            if not state:
                continue
            drivers = set()
            passengers = set()
            for ride in state["market"]["rides"].values():
                if ride["phase"] in (
                    "ReservationPending",
                    "Confirmed",
                    "DriverEnRoute",
                    "DriverArrived",
                    "PickupVerified",
                    "InProgress",
                ):
                    t = ride["terms"]
                    assert (
                        t["driver"] not in drivers and t["passenger"] not in passengers
                    )
                    drivers.add(t["driver"])
                    passengers.add(t["passenger"])
        for raw, res in db.execute(
            "select request,response from outcomes join commands using(actor,nonce)"
        ):
            q = json.loads(raw)
            if (
                q[7] in ("confirm", "agree", "dispute", "cancel")
                and "error" not in json.loads(res)[-1]
            ):
                key = (
                    q[8],
                    "decision" if q[7] in ("agree", "dispute") else "allocation",
                )
                assert key not in seen
                seen.add(key)


def reset(path):
    global root, pin, first
    root = path
    pin = invoke(mode="init")
    first = reserve(1)


def run(path, f):
    reset(path)
    history = []

    def step(q, phase, hit):
        if hit:
            invoke(q, fault=f)
            start = time.monotonic_ns()
        reply = check(q, phase)
        if hit:
            print(f, "retry_us", (time.monotonic_ns() - start) // 1000, flush=True)
        history.append((q, reply))
        return reply

    step(
        first,
        "ReservationPending",
        f
        in [
            "before-command",
            "journal",
            "before-allocation",
            "mutation",
            "checkpoint",
            "prepared",
            "committed",
        ],
    )
    check(reserve(2, x, d), error="Busy")
    check(reserve(3, p, y), error="Busy")
    if f == "cancellation":
        step(cmd("cancel", 4), "Cancelled", True)
        check(cmd("confirm", 4), error="Stale")
    else:
        confirm = cmd("confirm", 4)
        receipt = step(
            confirm,
            "Confirmed",
            f in ["before-sign", "signed", "recovery", "after-confirm"],
        )
        query = cmd("status", 0, d)
        live(receipt, check(query, "Confirmed"), pin, confirm, query, 100)
        check(reserve(4, x, d), error="Busy")
        check(reserve(5, p, y), error="Busy")
        check(cmd("cancel", 4), error="Stale")
        check(cmd("report", 5, d), error="role")
        step(cmd("start", 5), "InProgress", False)
        step(cmd("report", 9, d), "InProgress", False)
        check(reserve(6, x, d), error="Busy")
        step(cmd("agree", 9), "Completed", f == "eligibility")
        check(cmd("dispute", 9), error="Stale")
        q = cmd("status", 0)
        try:
            live(receipt, check(q, "Completed"), pin, confirm, q, 100)
        except ValueError:
            pass
        else:
            raise AssertionError("historical accepted")
    for q, r in history:
        assert invoke(q) == r
    audit()


def adverse(path):
    global pin
    reset(path)
    for index, value in [(2, 2), (3, 0), (8, 0), (10, 100), (10, 101.0), (12, None)]:
        v = json.loads(first[0])
        v[index] = value
        invoke(pack(p, v), deny=True)
    invoke([first[0], "00" * 64], deny=True)
    invoke("x" * 8200, deny=True)
    shutil.copyfile(root / "ledger", path.parent / "stale")
    check(first, "ReservationPending")
    v = json.loads(first[0])
    v[10] -= 1
    invoke(pack(p, v), deny=True)
    check(cmd("confirm", 4, d), error="role")
    check(cmd("confirm", 3), error="Stale")
    check(cmd("status", 0, x), error="role")
    invoke(first, now=99, deny=True)
    good = path.parent / "good"
    shutil.copyfile(root / "ledger", good)
    shutil.copyfile(path.parent / "stale", root / "ledger")
    invoke(first, deny=True)
    shutil.copyfile(good, root / "ledger")
    with sqlite3.connect(root / "ledger") as db:
        db.execute("UPDATE checkpoint SET state='null' WHERE seq=1")
    invoke(first, deny=True)
    shutil.copyfile(good, root / "ledger")
    confirm = cmd("confirm", 4)
    with ThreadPoolExecutor(2) as pool:
        one, two = pool.map(invoke, [confirm, confirm])
    assert one == two
    assert outcome(one, pin, confirm)["phase"] == "Confirmed"
    old = pin
    pin = invoke(mode="rotate")
    assert pin[0] == old[0] + 1 and pin[1] != old[1]
    invoke(first, deny=True)
    q = cmd("status", 0)
    check(q, "Confirmed")
    try:
        outcome(one, pin, confirm)
    except InvalidSignature:
        pass
    else:
        raise AssertionError("stale epoch")
    with sqlite3.connect(root / "guard") as db:
        db.execute("UPDATE fence SET seed=zeroblob(32)")
    invoke(q, deny=True)
    audit()
    # Negative control. Replacing the entire trusted pair defeats local rollback detection.
    reset(path.parent / "whole")
    for name in ["guard", "ledger"]:
        shutil.copyfile(root / name, path.parent / (name + ".old"))
    check(first, "ReservationPending")
    old_confirm = cmd("confirm", 4)
    check(old_confirm, "Confirmed")
    pin = invoke(mode="rotate")
    invoke(first, deny=True)
    for name in ["guard", "ledger"]:
        shutil.copyfile(path.parent / (name + ".old"), root / name)
    # Old epoch public key for this specific database comes from the original command.
    pin = json.loads(first[0])[3:5]
    check(first, "ReservationPending")
    check(cmd("cancel", 4), "Cancelled")
    print("negative control: whole-store restore accepted incompatible history")
    reset(path.parent / "expiry")
    check(first, "ReservationPending")
    late = command(p, pin, "confirm", 1, 4, 300, json.loads(first[0])[11])
    check(late, error="Stale", now=251)
    assert invoke(first, now=251) == invoke(first, now=251)
    reset(path.parent / "dispute")
    check(first, "ReservationPending")
    check(cmd("confirm", 4), "Confirmed")
    check(cmd("start", 5), "InProgress")
    check(cmd("report", 9, d), "InProgress")
    check(cmd("dispute", 9), "Disputed")
    check(reserve(2, x, d), "ReservationPending")
    audit()


if __name__ == "__main__":
    start = time.monotonic()
    with tempfile.TemporaryDirectory() as tmp:
        for f in [
            "before-command",
            "journal",
            "before-allocation",
            "mutation",
            "checkpoint",
            "prepared",
            "committed",
            "after-confirm",
            "before-sign",
            "signed",
            "cancellation",
            "eligibility",
            "recovery",
        ]:
            run(Path(tmp) / f, f)
        adverse(Path(tmp) / "adverse")
    print(
        "OK",
        attempts,
        "reserve messages",
        time.monotonic() - start,
        resource.getrusage(resource.RUSAGE_CHILDREN),
    )
