import json
from pathlib import Path
import secrets
import tempfile
import unittest

import recovery as r
from vault import put


class Recovery(unittest.TestCase):
    def test_offline_recovery(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            cell, offsite, replacement = [root / n for n in ("cell", "offline", "new")]
            for path in (cell, offsite, replacement):
                path.mkdir()
            key = secrets.token_hex(32)
            (cell / "vault-key").write_text(key)
            marker = "place-synthetic-123"
            row = dict(key=key, id="42", body=marker)
            put(cell / "private.db", row)
            archive, credential = root / "copy", offsite / "credential"
            r.backup(cell, archive, credential)
            self.assertNotIn(marker.encode(), archive.read_bytes())
            with self.assertRaises(FileNotFoundError):
                r.restore(replacement, archive, offsite / "missing")
            bad = offsite / "wrong"
            bad.write_text(json.dumps([key, r.digest(archive)]))
            with tempfile.TemporaryDirectory() as other, self.assertRaises(r.cipher.DatabaseError):
                r.restore(Path(other), archive, bad)
            def interrupt():
                raise InterruptedError()
            with self.assertRaises(InterruptedError):
                r.install(cell, r.current(cell), interrupt)
            self.assertEqual(r.current(cell)[1], key)
            r.install(cell, r.current(cell))
            r.restore(replacement, archive, credential)
            keys = {key}
            for directory in (replacement, cell):
                db, new = r.current(directory)
                keys.add(new)
                put(db, dict(row, key=new))
                with self.assertRaises(ValueError):
                    put(db, dict(row, key=new, body="conflict"))
            self.assertEqual(len(keys), 3)
            with self.assertRaises(ValueError):
                r.restore(cell, archive, credential)
            archive.write_bytes(archive.read_bytes()[:-1])
            with tempfile.TemporaryDirectory() as other, self.assertRaises(ValueError):
                r.restore(Path(other), archive, credential)


if __name__ == "__main__":
    unittest.main()
