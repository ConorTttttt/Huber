"""Synthetic HC-03 messages. Strict JSON with Ed25519 signatures."""

import hashlib
import json
import secrets
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def encode(v):
    return json.dumps(v, separators=(",", ":"), ensure_ascii=True, allow_nan=False)


def digest(v):
    return hashlib.sha256(v.encode()).hexdigest()


def public(k):
    return k.public_key().public_bytes_raw().hex()


def signed(key, text):
    return key.sign(text.encode()).hex()


def verify(pk, text, sig):
    require(
        len(pk) == 64 and bytes.fromhex(pk).hex() == pk and len(sig) == 128, "encoding"
    )
    Ed25519PublicKey.from_public_bytes(bytes.fromhex(pk)).verify(
        bytes.fromhex(sig), text.encode()
    )


def pack(key, v):
    text = encode(v)
    return [text, signed(key, text)]


def unpack(pair, pk):
    require(type(pair) == list and len(pair) == 2, "envelope")
    text, sig = pair
    verify(pk, text, sig)
    v = json.loads(text)
    require(encode(v) == text, "canonical")
    return v


def consent(role, text):
    return encode(["hc02.consent", 1, role, digest(text)])


price = json.loads(
    (Path(__file__).resolve().parents[2] / "fixtures/lancaster.json").read_text()
)


def terms(i, p, d, expires):
    return encode(
        {
            "domain": "hc02.terms",
            "version": 1,
            "market": 1,
            "request": i,
            "passenger": p,
            "driver": d,
            "quote": digest(encode(price)),
            "minor": price["fare"]["total"],
            "expires": expires,
            "note": "",
        }
    )


def command(key, pin, op, i, rev, expires, binding, intent=None, nonce=None):
    return pack(
        key,
        [
            "hc03.command",
            1,
            1,
            *pin,
            public(key),
            nonce or secrets.token_hex(16),
            op,
            i,
            rev,
            expires,
            binding,
            intent,
        ],
    )


def outcome(reply, pin, request):
    v = unpack(reply, pin[1])
    require(
        v[:5] == ["hc03.outcome", 1, 1, *pin] and v[5] == digest(request[0]),
        "wrong outcome",
    )
    return v[-1]


def live(receipt, status, pin, confirmation, query, now):
    a = outcome(receipt, pin, confirmation)
    b = outcome(status, pin, query)
    req = json.loads(query[0])
    require(
        req[7] == "status"
        and req[10] > now
        and json.loads(confirmation[0])[7] == "confirm",
        "challenge",
    )
    require(
        a == b and a.get("phase") == "Confirmed" and a["binding"]["expires"] > now,
        "historical only",
    )
    return a


__all__ = ["Ed25519PrivateKey"]
