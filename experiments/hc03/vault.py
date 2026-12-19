"""File-backed key providers for synthetic tests only."""

import json
import os
import secrets
import tempfile
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.keywrap import aes_key_unwrap, aes_key_wrap
from sqlcipher3 import dbapi2 as sql

from wire import Ed25519PrivateKey, encode, require


def replace(path, data):
    tmp = path.with_suffix(".pending")
    with tmp.open("wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)
    fd = os.open(path.parent, os.O_DIRECTORY)
    os.fsync(fd)
    os.close(fd)


class FileProvider:
    def __init__(self, path):
        self.path = path

    def create(self):
        with self.path.open("xb") as f:
            f.write(secrets.token_bytes(32))

    def wrap(self, key):
        return aes_key_wrap(self.path.read_bytes(), key)

    def unwrap(self, wrapped):
        return aes_key_unwrap(self.path.read_bytes(), wrapped)


class Vault:
    def __init__(self, path, create=False):
        self.path = path
        provider = FileProvider(path / "device")
        if create:
            path.mkdir(mode=0o700)
            provider.create()
            replace(path / "wrapped", provider.wrap(secrets.token_bytes(32)))
        key = provider.unwrap((path / "wrapped").read_bytes())
        self.db = sql.connect(str(path / "history"))
        self.db.execute(f"""PRAGMA key="x'{key.hex()}'" """)
        require(self.db.execute("PRAGMA cipher_version").fetchone(), "SQLCipher")
        if create:
            self.db.execute("CREATE TABLE events(stage TEXT PRIMARY KEY, body TEXT)")
            self.save(
                "identity", Ed25519PrivateKey.generate().private_bytes_raw().hex()
            )
            self.db.commit()

    def get(self, stage):
        r = self.db.execute(
            "SELECT body FROM events WHERE stage=?", (stage,)
        ).fetchone()
        require(r is not None, "not ready")
        return json.loads(r[0])

    def save(self, stage, v):
        self.db.execute("INSERT OR IGNORE INTO events VALUES (?,?)", (stage, encode(v)))
        require(self.get(stage) == v, "conflict")

    def key(self):
        return Ed25519PrivateKey.from_private_bytes(bytes.fromhex(self.get("identity")))


def backup(path, archive, recovery):
    provider = FileProvider(path / "device")
    key = provider.unwrap((path / "wrapped").read_bytes())
    # Archive is created only with all SQLite connections closed.
    nonce = secrets.token_bytes(12)
    ciphertext = AESGCM(recovery.read_bytes()).encrypt(
        nonce, key + (path / "history").read_bytes(), b"hc03.backup.v1"
    )
    replace(archive, nonce + ciphertext)


def restore(path, archive, recovery):
    blob = archive.read_bytes()
    data = AESGCM(recovery.read_bytes()).decrypt(
        blob[:12], blob[12:], b"hc03.backup.v1"
    )
    require(not path.exists(), "refuse to replace an existing vault")
    # An interrupted rekey leaves the source backup unchanged.
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        staging = Path(tmp) / "restored"
        staging.mkdir(mode=0o700)
        provider = FileProvider(staging / "device")
        provider.create()
        replace(staging / "wrapped", provider.wrap(data[:32]))
        replace(staging / "history", data[32:])
        v = Vault(staging)
        require(v.db.execute("PRAGMA integrity_check").fetchone() == ("ok",), "restore")
        identity = v.get("identity")
        fresh = secrets.token_bytes(32)
        v.db.execute(f"""PRAGMA rekey="x'{fresh.hex()}'" """)
        v.db.close()
        replace(staging / "wrapped", provider.wrap(fresh))
        reopened = Vault(staging)
        require(identity == reopened.get("identity"), "rekey")
        reopened.db.close()
        staging.rename(path)
