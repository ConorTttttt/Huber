import json, os, resource, shutil, sqlite3, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

from witness import Local, bootstrap, execute, restore, route
import crash as c
from wire import outcome, command


def denied(fn):
    try:
        fn()
    except (ValueError, sqlite3.Error, c.InvalidSignature):
        return
    raise AssertionError("accepted")


def fail(store, q, point, rotation=None):
    def stop(stage):
        if point == stage:
            os._exit(71)

    pid = os.fork()
    if pid == 0:
        tempfile.tempdir = str(store.path.parent)
        execute(store, q, rotate_from=rotation, stop=stop)
        os._exit(1)
    assert os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]) == 71


def run(path):
    source = path / "witness"
    store = Local(source)
    store.create()
    old = c.pin = bootstrap(store)
    backup = path / "backup"
    shutil.copyfile(source, backup)
    first = c.reserve(1)
    rival = c.reserve(2, c.x, c.d)
    other = c.reserve(3, c.p, c.y)
    # Disposable authority replicas contain even the obsolete HC03 signing key.
    for name in ("A", "B"):
        local = path / name
        local.mkdir()
        restore(local, store.read()[1])
    for point in ("prepared", "before-cas"):
        fail(store, first, point)
        assert store.read()[1]["sequence"] == 0
    barrier = Barrier(2)

    def race(msg):
        try:
            return execute(
                Local(source),
                msg,
                stop=lambda s: barrier.wait(5) if s == "before-cas" else None,
            )
        except ValueError as e:
            assert str(e) == "retry"

    with ThreadPoolExecutor(2) as pool:
        responses = list(pool.map(race, [first, rival]))
    assert responses.count(None) == 1
    if responses[0] is None:
        first, rival = rival, first
        passenger = c.x
        other = c.reserve(4, c.x, c.y)
    else:
        passenger = c.p
    assert outcome(route(store, first), old, first)["phase"] == "ReservationPending"
    for msg in (rival, other):
        assert "Busy" in outcome(route(store, msg), old, msg)["error"]
    confirm = c.cmd("confirm", 4, passenger, first)
    cancel = c.cmd("cancel", 4, passenger, first)
    fail(store, confirm, "committed")
    start = time.perf_counter()
    receipt = route(Local(source), confirm)
    print("recover ms", round((time.perf_counter() - start) * 1000, 2))
    assert outcome(receipt, old, confirm)["phase"] == "Confirmed"
    assert "error" in outcome(route(store, cancel), old, cancel)
    fail(store, None, "before-cas", old)
    assert store.read()[1]["pin"] == old
    stale_rev, stale_state = store.read()
    fail(store, None, "committed", old)
    assert not store.cas(stale_rev, stale_state)
    state = store.read()[1]
    c.pin = state["pin"]
    assert (
        c.pin[0] == 2
        and state["identity"] == old[1]
        and state["rotation"] == [[0, old], [5, c.pin]]
    )
    denied(lambda: outcome(receipt, c.pin, confirm))
    denied(lambda: execute(store, None, rotate_from=old))
    for name, files in (("A", ["ledger"]), ("B", ["guard", "ledger"])):
        local = path / name
        # Refresh then restore selected files from genesis.
        restore(local, state)
        original = path / ("original" + name)
        original.mkdir()
        restore(original, Local(backup).read()[1])
        for file in files:
            shutil.copyfile(original / file, local / file)
        with sqlite3.connect(local / "guard") as g:
            epoch, key = g.execute("SELECT epoch,pk FROM fence").fetchone()
        stale = command(
            passenger,
            [epoch, key],
            "cancel",
            json.loads(first[0])[8],
            4,
            235,
            json.loads(first[0])[11],
        )
        if name == "B":
            denied(lambda: route(store, stale))
        else:
            assert "error" in outcome(route(store, stale), c.pin, stale)
        assert route(store, confirm) == receipt
        restore(local, store.read()[1])
        c.root = local
        c.audit()
    query = c.cmd("status", 0, passenger, first)
    assert outcome(route(store, query), c.pin, query)["phase"] == "Confirmed"
    denied(lambda: route(Local(path / "missing"), c.reserve(55)))
    # New signatures cannot reuse a request or change its quote.
    reused = c.reserve(json.loads(first[0])[8], c.x, c.y)
    assert "error" in outcome(route(store, reused), c.pin, reused)
    bad = json.loads(c.reserve(56)[0])
    terms = json.loads(bad[-1]["terms"])
    terms["minor"] += 1
    text = c.encode(terms)
    bad[11] = c.digest(text)
    bad[-1] = dict(
        terms=text,
        passenger=c.signed(c.p, c.consent("passenger", text)),
        driver=c.signed(c.d, c.consent("driver", text)),
    )
    wrong = c.pack(c.p, bad)
    assert "terms" in outcome(route(store, wrong), c.pin, wrong)["error"]
    # Expiry must still apply through the remote commit boundary.
    pending = c.reserve(
        57, c.Ed25519PrivateKey.generate(), c.Ed25519PrivateKey.generate()
    )
    assert (
        outcome(route(store, pending), c.pin, pending)["phase"] == "ReservationPending"
    )
    status = c.cmd("status", 0, passenger, first)
    # Fresh challenge after delayed confirmation cannot use the old pin.
    denied(lambda: c.live(receipt, route(store, status), c.pin, confirm, status, 101))
    late = command(
        passenger,
        c.pin,
        "status",
        json.loads(first[0])[8],
        0,
        300,
        json.loads(first[0])[11],
    )
    route(store, late, 251)
    restore(local, store.read()[1])
    with sqlite3.connect(local / "ledger") as db:
        rides = json.loads(
            db.execute(
                "SELECT state FROM checkpoint ORDER BY seq DESC LIMIT 1"
            ).fetchone()[0]
        )["market"]["rides"]
        assert rides["57"]["phase"] == "Expired"
    c.audit()
    # Full domain loss (including the witness) admits an incompatible cancellation.
    lost = Local(backup)
    route(lost, first)
    assert outcome(route(lost, cancel), old, cancel)["phase"] == "Cancelled"
    print(
        "5 injected exits, 2 restored replicas, stale receipt rejected, full rollback fork reproduced"
    )


def timings(path):
    store = Local(path / "bench")
    store.create()
    c.pin = bootstrap(store)
    samples = []
    for i in range(1, 31):
        a, b = [c.Ed25519PrivateKey.generate() for _ in range(2)]
        q = c.reserve(i, a, b)
        confirm = c.cmd("confirm", 4, a, q)
        start = time.perf_counter()
        route(store, q)
        assert outcome(route(store, confirm), c.pin, confirm)["phase"] == "Confirmed"
        samples.append((time.perf_counter() - start) * 1000)
    c.root = path / "audit"
    c.root.mkdir()
    restore(c.root, store.read()[1])
    c.audit()
    print(
        "30/30 reserve + confirm ms p50/p95/p99",
        *[round(sorted(samples)[i], 2) for i in (14, 28, 29)]
    )
    for who in (resource.RUSAGE_SELF, resource.RUSAGE_CHILDREN):
        r = resource.getrusage(who)
        print("cpu s", round(r.ru_utime + r.ru_stime, 3), "peak KiB", r.ru_maxrss)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        run(Path(tmp))
        timings(Path(tmp))
