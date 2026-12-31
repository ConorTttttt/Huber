// Checks the mirrored command type against the real Market binary, not against a copy of it.
// Every accepted command vector goes to a built int01 worker, and the bytes and digest it
// journals must be exactly those the vectors sign. Synthetic data, one disposable store each.
//   cargo build --locked -p int01 && node crates/huber-statements/tests/int01_parity.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const { cases } = JSON.parse(readFileSync(at("../vectors/v1.json")));
const keys = [1, 2, 3, 4, 5].map((n) => String(n).repeat(64));
const dir = mkdtempSync(join(tmpdir(), "parity-"));
let journalled = 0;
let retained = 0;
try {
  const accepted = cases.filter(
    (c) => c.kind === "command" && c.expect === "ok",
  );
  for (const [i, { name, envelope }] of accepted.entries()) {
    const path = join(dir, i + ".sqlite");
    const lines = [
      [path, keys, "7".repeat(64)],
      ["/v1/command", envelope.command],
    ];
    const run = spawnSync(at("../../../target/debug/int01"), ["--int02"], {
      input: lines.map((l) => JSON.stringify(l) + "\n").join(""),
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(run.status, 0, run.stderr);
    const reply = JSON.parse(run.stdout.trim().split("\n")[1]);
    assert.equal(reply?.event, "Outcome", name);
    const db = new DatabaseSync(path);
    const row = db.prepare("SELECT * FROM outcomes").get();
    db.close();
    if (JSON.parse(envelope.command).action === "Retain") {
      // The Market deliberately does not journal a refused retention.
      assert.equal(row, undefined, name);
      retained++;
      continue;
    }
    assert.equal(row.command, envelope.command, name);
    const digest = createHash("sha256").update(envelope.command).digest("hex");
    assert.equal(Buffer.from(row.digest).toString("hex"), digest, name);
    assert.equal(JSON.parse(envelope.statement).command, digest, name);
    journalled++;
  }
} finally {
  rmSync(dir, { recursive: true });
}
assert(journalled >= 16 && retained === 2);
console.log(
  `${journalled} commands journalled with identical bytes and digest`,
);
