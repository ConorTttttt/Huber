"""Run from int02 with PYTHONPATH=. and the pinned SQLCipher binding."""
import tempfile
from pathlib import Path
from vault import put
from workload.vault_audit import audit

key = "ab" * 32
evidence = {"terms": "t", "passenger": "p", "driver": "d", "seal": "s"}
with tempfile.TemporaryDirectory() as folder:
    path = str(Path(folder, "private.db"))
    empty = {"rows": 0, "matching": 0, "other": 0}
    assert audit(path, key, "1-1-1", evidence) == empty
    assert not Path(path).exists(), "an audit must not create a vault"
    put(path, {"key": key, "id": "1-1-1", "body": {"evidence": evidence, "route": []}})
    before = Path(path).read_bytes()
    assert audit(path, key, "1-1-1", evidence) == {"rows": 1, "matching": 1, "other": 0}
    altered = {**evidence, "seal": "x"}
    assert audit(path, key, "1-1-1", altered) == {"rows": 1, "matching": 0, "other": 0}
    assert audit(path, key, "1-1-2", evidence) == {"rows": 0, "matching": 0, "other": 1}
    assert Path(path).read_bytes() == before
    try:
        audit(path, "cd" * 32, "1-1-1", evidence)
    except Exception:
        pass
    else:
        raise AssertionError("wrong key")
print("vault audit passed")
