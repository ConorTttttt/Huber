"""Local witness administrator tool. The Market cannot read or change this policy. Serialize updates and atomically publish one policy."""
import fcntl
import json
import os
from pathlib import Path
import sys
import tempfile


def change(directory, operation, slot):
    with (directory / "policy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        path = directory / "suspended"
        policy = json.loads(path.read_text())
        if (not isinstance(policy, list) or operation not in ("suspend", "resume")
                or any(type(i) is not int or i not in range(1, 6) for i in [slot, *policy])):
            raise ValueError("invalid policy")
        blocked = set(policy)
        if operation == "suspend":
            blocked.add(slot)
        else:
            blocked.discard(slot)
        with tempfile.NamedTemporaryFile(dir=directory, mode="w", delete=False) as out:
            json.dump(sorted(blocked), out)
            out.flush()
            os.fsync(out.fileno())
        os.replace(out.name, path)
        fd = os.open(directory, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


if __name__ == "__main__":
    os.umask(0o077)
    change(Path(os.environ["SEC01_HOME"]) / "witness", sys.argv[1], int(sys.argv[2]))
