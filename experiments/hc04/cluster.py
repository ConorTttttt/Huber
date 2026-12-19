"""Disposable loopback etcd. Run only on a private lab host."""

import subprocess, tempfile, time
from pathlib import Path
from witness import Etcd, bootstrap, route
import crash as c

urls = [f"http://127.0.0.1:{p}" for p in range(32379, 32385)]
peers = ",".join(f"m{i}={urls[i+3]}" for i in range(3))
nodes = {}


def start(i, replacement=False):
    nodes[i] = subprocess.Popen(
        [
            "etcd",
            "--name",
            f"m{i}",
            "--data-dir",
            str(root / ("replacement" if replacement else str(i))),
            "--listen-client-urls",
            urls[i],
            "--advertise-client-urls",
            urls[i],
            "--listen-peer-urls",
            urls[i + 3],
            "--initial-advertise-peer-urls",
            urls[i + 3],
            "--initial-cluster-state",
            "existing" if replacement else "new",
            "--initial-cluster",
            peers,
            "--initial-cluster-token",
            root.name,
        ],
        stderr=log,
    )


def kill(i):
    p = nodes.pop(i)
    p.kill()
    p.wait()


def ready():
    for _ in range(100):
        assert all(p.poll() is None for p in nodes.values())
        try:
            statuses = {i: Etcd(urls[i]).post("maintenance/status", {}) for i in nodes}
            leader = next(
                i
                for i, r in statuses.items()
                if r.get("leader") == r["header"]["member_id"]
            )
            Etcd(urls[leader]).read()
            return leader
        except (StopIteration, OSError):
            time.sleep(0.1)
    raise TimeoutError


def check():
    for i in range(3):
        start(i)
    leader = ready()
    store = Etcd(urls[leader])
    c.pin = bootstrap(store)
    rev, old = store.read()
    q = c.reserve(1)
    route(store, q)
    assert not store.cas(rev, old)
    confirm = c.cmd("confirm", 4, req=q)
    receipt = route(store, confirm)
    assert c.outcome(receipt, c.pin, confirm)["phase"] == "Confirmed"
    last, state = store.read()
    assert last > rev
    t = time.monotonic()
    kill(leader)
    new = ready()
    store = Etcd(urls[new])
    assert route(store, confirm) == receipt
    print("leader", leader, "to", new, "retry ms", round(1000 * (time.monotonic() - t)))
    assert (
        "Busy"
        in c.outcome(route(store, (other := c.reserve(2, c.x, c.d))), c.pin, other)[
            "error"
        ]
    )
    assert not store.cas(last, state)
    lease = store.post("lease/grant", {"TTL": "2"})
    store.post("kv/put", {"key": "dHRs", "value": "MQ==", "lease": lease["ID"]})
    time.sleep(4)
    assert not store.post("kv/range", {"key": "dHRs"}).get("kvs")
    subprocess.run(
        ["etcdctl", "--endpoints", urls[new], "snapshot", "save", str(root / "snap")],
        check=True,
    )
    subprocess.run(
        [
            "etcdutl",
            "snapshot",
            "restore",
            str(root / "snap"),
            "--data-dir",
            str(root / "restored"),
        ],
        check=True,
    )
    kill(next(i for i in nodes if i != new))
    try:
        route(store, c.reserve(3))
    except OSError:
        print("no quorum: unavailable")
    else:
        raise AssertionError
    kill(new)
    for i in range(3):
        start(i)
    store = Etcd(urls[ready()])
    assert route(store, confirm) == receipt
    leader = ready()
    store = Etcd(urls[leader])
    follower = next(i for i in nodes if i != leader)
    member = Etcd(urls[follower]).post("maintenance/status", {})["header"]["member_id"]
    kill(follower)
    store.post("cluster/member/remove", {"ID": member})
    time.sleep(6)  # Allow the surviving peer links to stabilize before reconfiguration.
    store.post("cluster/member/add", {"peerURLs": [urls[follower + 3]]})
    start(follower, True)
    ready()
    replacement = Etcd(urls[follower])
    assert replacement.post("maintenance/status", {})["header"]["member_id"] != member
    assert route(replacement, confirm) == receipt
    print("replacement preserved outcome")
    print("restart preserved outcome, revisions", rev, last, store.read()[0])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryFile() as log:
        root = Path(tmp)
        try:
            check()
        except Exception:
            log.seek(0)
            print(log.read()[-1500:])
            raise
        finally:
            for i in list(nodes):
                kill(i)
