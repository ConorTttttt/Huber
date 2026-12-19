"""One synthetic mTLS negotiation. Kill endpoints after durable writes before ACK."""

import json, multiprocessing as mp, os, socket, sqlite3, ssl, subprocess, tempfile
from pathlib import Path
from witness import Local, bootstrap, route
from wire import (
    Ed25519PrivateKey,
    public,
    encode,
    terms,
    consent,
    signed,
    command,
    digest,
    outcome,
    verify,
)


def provision(name):
    folder = root / name
    folder.mkdir()
    subprocess.run(
        [
            "openssl",
            "req",
            "-new",
            "-x509",
            "-newkey",
            "ed25519",
            "-nodes",
            "-days",
            "1",
            "-subj",
            "/CN=" + name,
            "-addext",
            "subjectAltName=DNS:" + name,
            "-keyout",
            folder / "key",
            "-out",
            folder / "cert",
        ],
        check=True,
        capture_output=True,
    )
    with sqlite3.connect(folder / "messages") as db:
        db.execute("CREATE TABLE queue(id TEXT PRIMARY KEY,body TEXT)")
    k = Ed25519PrivateKey.generate()
    (folder / "actor").write_bytes(k.private_bytes_raw())
    return public(k)


def key(name):
    return Ed25519PrivateKey.from_private_bytes((root / name / "actor").read_bytes())


def remember(name, label, body):
    with sqlite3.connect(root / name / "messages") as db:
        db.execute("INSERT OR IGNORE INTO queue VALUES(?,?)", (label, encode(body)))
        return json.loads(
            db.execute("SELECT body FROM queue WHERE id=?", (label,)).fetchone()[0]
        )


def context(name, peer, server):
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER if server else ssl.PROTOCOL_TLS_CLIENT)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_3
    ctx.load_cert_chain(root / name / "cert", root / name / "key")
    ctx.load_verify_locations(root / peer / "cert")
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


def send(stream, msg):
    stream.sendall((encode(msg) + "\n").encode())


def read(stream):
    line = stream.makefile("rb").readline(8193)
    if not line:
        raise EOFError
    if len(line) > 8192:
        raise ValueError
    return json.loads(line)


def rpc(name, peer, port, msg):
    label = peer + digest(encode(msg))
    body = remember(name, "out" + label, msg)
    for _ in range(3):
        try:
            with socket.create_connection(
                ("127.0.0.1", port), timeout=5
            ) as sock, context(name, peer, False).wrap_socket(
                sock, server_hostname=peer
            ) as stream:
                send(stream, body)
                return remember(name, "in" + label, read(stream))
        except (OSError, EOFError):
            continue
    raise TimeoutError(peer)


def serve(listener, name, peer, target, drop):
    listener.settimeout(10)
    with listener.accept()[0] as sock, context(name, peer, True).wrap_socket(
        sock, server_side=True
    ) as stream:
        body = read(stream)
        label = digest(encode(body))
        remember(name, "in" + label, body)
        if name == "driver":
            assert body == terms(1, p, d, 250)
            reply = signed(key(name), consent(name, body))
        elif name == "authority":
            reply = rpc(name, "witness", target, body)
        else:
            reply = route(Local(root / name / "db"), body)
        reply = remember(name, "out" + label, reply)
        if drop:
            os._exit(72)
        send(stream, reply)


def supervise(listener, name, peer, target, count):
    for i in range(count):
        proc = mp.Process(target=serve, args=(listener, name, peer, target, i == 0))
        proc.start()
        proc.join(12)
        assert proc.exitcode == (72 if not i else 0)


def passenger(driver, authority, pin):
    t = terms(1, p, d, 250)
    sig = rpc("passenger", "driver", driver, t)
    verify(d, consent("driver", t), sig)
    a = key("passenger")
    intent = dict(terms=t, driver=sig, passenger=signed(a, consent("passenger", t)))
    for op, rev, phase in [
        ("reserve", 0, "ReservationPending"),
        ("confirm", 4, "Confirmed"),
    ]:
        msg = command(a, pin, op, 1, rev, 240, digest(t), intent if not rev else None)
        reply = rpc("passenger", "authority", authority, msg)
        assert outcome(reply, pin, msg)["phase"] == phase


if __name__ == "__main__":
    mp.set_start_method("fork")
    os.umask(0o077)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        p, d, *_ = map(provision, ["passenger", "driver", "authority", "witness"])
        store = Local(root / "witness" / "db")
        store.create()
        pin = bootstrap(store)
        listeners = [socket.create_server(("127.0.0.1", 0)) for _ in range(3)]
        ports = [l.getsockname()[1] for l in listeners]
        jobs = [
            mp.Process(target=supervise, args=(l, *args))
            for l, args in zip(
                listeners,
                [
                    ("driver", "passenger", None, 2),
                    ("authority", "passenger", ports[2], 3),
                    ("witness", "authority", None, 4),
                ],
            )
        ]
        jobs.append(mp.Process(target=passenger, args=(*ports[:2], pin)))
        try:
            for j in jobs:
                j.start()
            for j in reversed(jobs):
                j.join(25)
                assert j.exitcode == 0
            assert store.read()[1]["sequence"] == 2
            print("3 interrupted replies, 2 durable decisions, confirmed")
        finally:
            for l in listeners:
                l.close()
            for j in jobs:
                if j.is_alive():
                    j.terminate()
