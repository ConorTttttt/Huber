"""Orchestrate public files and process exits. No private key or vault access."""

import os
import resource
import subprocess
import tempfile
import time
from pathlib import Path


def actor(role, step, clock=100, kill=False, reject=False):
    proc = subprocess.run(
        args=["python3", "actor.py", root, role, step, str(clock)],
        check=False,
        capture_output=True,
        env=dict(os.environ, ACTOR_FAULT="before-send" if kill else ""),
    )
    assert proc.returncode == (-9 if kill else 1 if reject else 0), (
        role,
        step,
        proc.stderr,
    )
    return proc.stdout


def authority(name, lose=False):
    data = b"" if name == "pin" else (bus / name).read_bytes()
    result = subprocess.run(
        ["python3", "authority.py", root / "a", "init" if name == "pin" else "submit"],
        input=data,
        capture_output=True,
        env=dict(os.environ, HC03_TIME="100"),
        check=True,
    )
    if not lose:
        (bus / (name if name == "pin" else name + ".reply")).write_bytes(result.stdout)


def scenario():
    authority("pin")
    for r in "pd":
        actor(r, "init")
    for r in "pd":
        actor(r, "pair")
    actor("p", "offer", kill=True)
    actor("d", "retain", reject=True)
    actor("p", "retry-proposal")
    actor("d", "consent", clock=301, reject=True)
    actor("d", "consent", kill=True)
    actor("d", "retry-consent")
    actor("d", "consent")
    actor("p", "reserve")
    authority("reserve")
    actor("p", "confirm", kill=True)
    actor("p", "retry-confirm")
    authority("confirm", lose=True)
    actor("p", "retain", reject=True)
    actor("p", "retry-confirm")
    authority("confirm")
    actor("p", "retain", kill=True)
    actor("d", "retain", reject=True)
    actor("p", "retry-evidence")
    actor("d", "retain", kill=True)
    actor("p", "ack", reject=True)
    actor("d", "retry-ack")
    actor("p", "ack")
    for r in "pd":
        actor(r, "lookup")
        authority(r + "-status")
        actor(r, "reconcile")
    for role, step in [
        ("p", "start"),
        ("d", "report"),
        ("p", "dispute"),
        ("p", "agree"),
    ]:
        actor(role, step)
        authority(step)
    for r in "pd":
        actor(r, "resolve")
    a = actor("p", "audit", clock=500)
    assert a and a == actor("d", "audit", clock=500)
    actor("d", "backup")
    # Move the old device aside without reading any credential.
    (root / "d").rename(root / "retired")
    actor("d", "audit", reject=True)
    archive = root / "d.archive"
    data = archive.read_bytes()
    archive.write_bytes(data[:-1] + bytes([data[-1] ^ 1]))
    actor("d", "restore", reject=True)
    archive.write_bytes(data)
    actor("d", "restore")
    assert a == actor("d", "audit", clock=500)
    (root / "d/device").rename(root / "lost")
    actor("d", "audit", reject=True)
    (root / "d.recovery").rename(root / "missing")
    actor("d", "restore", reject=True)


if __name__ == "__main__":
    start = time.monotonic()
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        bus = root / "bus"
        bus.mkdir()
        scenario()
    print(
        "OK 5 actor SIGKILLs, archived audit",
        time.monotonic() - start,
        resource.getrusage(resource.RUSAGE_CHILDREN),
    )
