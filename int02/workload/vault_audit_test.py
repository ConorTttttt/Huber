"""Run from int02 with PYTHONPATH=. and the pinned SQLCipher binding."""
import tempfile
from pathlib import Path
from vault import put
from workload.vault_audit import audit

key = "ab" * 32
evidence = {"terms": "t", "passenger": "p", "driver": "d", "seal": "s"}
with tempfile.TemporaryDirectory() as folder:
    path = str(Path(folder, "private.db"))
    wanted = {"1-1-1": evidence}
    held = lambda rows, matching: {"1-1-1": {"rows": rows, "matching": matching}}
    assert audit(path, key, wanted) == {"held": held(0, 0), "other": 0}
    assert not Path(path).exists(), "an audit must not create a vault"
    put(path, {"key": key, "id": "1-1-1", "body": {"evidence": evidence, "route": []}})
    before = Path(path).read_bytes()
    assert audit(path, key, wanted) == {"held": held(1, 1), "other": 0}
    altered = {"1-1-1": {**evidence, "seal": "x"}}
    assert audit(path, key, altered) == {"held": held(1, 0), "other": 0}
    # A participant outside the ride should hold nothing at all.
    assert audit(path, key, {}) == {"held": {}, "other": 1}
    assert Path(path).read_bytes() == before
    try:
        audit(path, "cd" * 32, wanted)
    except Exception:
        pass
    else:
        raise AssertionError("wrong key")
print("vault audit passed")
