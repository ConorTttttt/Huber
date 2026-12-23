"""Offline participant vault maintenance. Never run against a live participant."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys

from sqlcipher3 import dbapi2 as cipher


def write(path, text):
    with path.open("x") as stream:
        stream.write(text)
        stream.flush()
        os.fsync(stream.fileno())
    sync(path.parent)


def sync(path):
    fd = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def current(root):
    if not (root / "current").exists():
        return root / "private.db", (root / "vault-key").read_text()
    name = (root / "current").read_text()
    if not re.fullmatch("[0-9a-f]{32}", name):
        raise ValueError("invalid generation")
    return root / (name + ".db"), (root / (name + ".key")).read_text()


def connect(path, key):
    if not path.is_file() or not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("missing vault or credential")
    db = cipher.connect(str(path))
    db.execute(f"""PRAGMA key="x'{key}'" """)
    if not db.execute("PRAGMA cipher_version").fetchone():
        raise ValueError("SQLCipher unavailable")
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("invalid evidence")
    return db


def export(source, target, key):
    # Copy the fixed evidence schema only. Detect corruption before selecting a generation.
    db = connect(*source)
    try:
        with target.open("xb"):
            pass
        db.execute(f"""ATTACH DATABASE ? AS replica KEY "x'{key}'" """, (str(target),))
        db.execute("PRAGMA replica.synchronous=FULL")
        db.execute("SELECT sqlcipher_export('replica')")
        db.execute("DETACH DATABASE replica")
        check = connect(target, key)
        try:
            query = "SELECT reservation, body FROM evidence ORDER BY reservation"
            if list(db.execute(query)) != list(check.execute(query)):
                raise ValueError("incomplete copy")
        finally:
            check.close()
    finally:
        db.close()
    sync(target.parent)


def backup(root, archive, credential):
    if credential.parent.resolve() == archive.parent.resolve():
        raise ValueError("use separate recovery storage")
    key = secrets.token_hex(32)
    export(current(root), archive, key)
    # Keep the trusted digest with the separately protected high-entropy key.
    write(credential, json.dumps([key, digest(archive)]))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install(root, source, before_switch=lambda: None):
    name = secrets.token_hex(16)
    key = secrets.token_hex(32)
    write(root / (name + ".key"), key)
    export(source, root / (name + ".db"), key)
    pointer = root / (name + ".pending")
    write(pointer, name)
    before_switch()
    os.replace(pointer, root / "current")
    sync(root)


def restore(root, archive, credential):
    if any(root.iterdir()):
        raise ValueError("restore only to empty evidence directory")
    key, expected = json.loads(credential.read_text())
    if digest(archive) != expected:
        raise ValueError("backup mismatch")
    install(root, (archive, key))


if __name__ == "__main__":
    os.umask(0o077)
    action, *args = sys.argv[1:]
    paths = list(map(Path, args))
    if action == "rotate":
        root, = paths
        install(root, current(root))
    elif action == "backup":
        backup(*paths)
    elif action == "restore":
        restore(*paths)
    else:
        sys.exit("expected backup, restore or rotate")
