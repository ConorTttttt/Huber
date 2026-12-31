#!/usr/bin/env python3
"""Independent vectors for the mobile clients. Shares no code with the Rust protocol.

golden-v2.json repeats the frozen vector in int02/protocol/src/lib.rs, which has no signatures.
signed-v2.json adds signatures from public, worthless test seeds. Never use these keys elsewhere.
Needs `cryptography`. Run with --check to compare without writing.
"""
import hashlib
import json
import pathlib
import sys

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def compact(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def vector(passenger, driver, authority):
    terms = compact({
        "domain": "huber.ride", "version": 2, "market": 1, "epoch": 7, "request": 42,
        "reservation": "1-7-42", "passenger": passenger, "driver": driver,
        "quote": "33" * 32, "authority": authority, "revision": 5, "expiry": 100,
        "outcome": "Confirmed",
    })
    digest = hashlib.sha256(terms.encode()).hexdigest()
    receipt = compact(["huber.commit", 2, digest, 5, "Confirmed"])
    return {
        "terms": terms, "digest": digest,
        "consent_passenger": compact(["huber.consent", 2, "passenger", digest]),
        "consent_driver": compact(["huber.consent", 2, "driver", digest]),
        "receipt": receipt,
        "retained_passenger": compact(["huber.retained", 2, "passenger", receipt]),
        "retained_driver": compact(["huber.retained", 2, "driver", receipt]),
    }


def signed():
    seeds = [Ed25519PrivateKey.from_private_bytes(bytes([n]) * 32) for n in (1, 2, 3)]
    passenger, driver, market = seeds
    v = vector(*(k.public_key().public_bytes_raw().hex() for k in seeds))
    sign = lambda k, name: k.sign(v[name].encode()).hex()
    evidence = {
        "terms": v["terms"], "passenger": sign(passenger, "consent_passenger"),
        "driver": sign(driver, "consent_driver"), "seal": sign(market, "receipt"),
    }
    return v | {
        "passenger": passenger.public_key().public_bytes_raw().hex(),
        "driver": driver.public_key().public_bytes_raw().hex(),
        "authority": market.public_key().public_bytes_raw().hex(),
        "signature_retained_driver": sign(driver, "retained_driver"),
        "evidence": evidence, "evidence_json": compact(evidence),
    }


here = pathlib.Path(__file__).parent.parent / "fixtures"
stale = False
for name, value in {
    "golden-v2.json": vector("11" * 32, "22" * 32, "44" * 32),
    "signed-v2.json": signed(),
}.items():
    text = json.dumps(value, indent=2) + "\n"
    if "--check" in sys.argv:
        stale |= (here / name).read_text() != text
    else:
        (here / name).write_text(text)
sys.exit("fixtures differ from the generator" if stale else 0)
