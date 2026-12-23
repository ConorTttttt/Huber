import secrets
import tempfile
import unittest
from pathlib import Path

from sqlcipher3 import dbapi2 as cipher
from vault import put


class VaultTest(unittest.TestCase):
    def test_private_reopen_and_conflict(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "agent.db"
            marker = "PRIVATE-" + secrets.token_hex(16)
            record = {"id": "1-9-1", "key": secrets.token_hex(32), "body": marker}
            self.assertTrue(put(path, record))
            put(path, record)
            self.assertNotIn(marker.encode(), path.read_bytes())
            with self.assertRaises(ValueError):
                put(path, {**record, "body": "changed"})
            with self.assertRaises(cipher.DatabaseError):
                put(path, {**record, "key": secrets.token_hex(32)})
            put(path, record)


if __name__ == "__main__":
    unittest.main()
