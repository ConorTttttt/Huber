// State from before the witness is refused before anything in it is touched.
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = join(import.meta.dirname, "..");
function old(files) {
  const root = mkdtempSync(join(tmpdir(), "fresh-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}
const contents = (root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .sort()
    .map((path) => [path, readFileSync(path, "utf8")]);

for (const [name, files, reason] of [
  ["an older directory", { "market.sqlite": "bookings" }, /Use fresh state/],
  [
    "a directory that lost a history floor",
    { founding: "{}", "2/floor.json": "{}" },
    /Missing history floor/,
  ],
])
test(`INT-02 refuses ${name} before starting a conductor`, () => {
  const root = old({
    ...files,
    authority: "01".repeat(32),
    network: "02".repeat(32),
    "1/ks": "key",
  });
  const before = contents(root);
  const code = `
    const { boot } = await import("./bridge.mjs");
    await boot().then(() => process.exit(0), (e) => (console.error(e.message), process.exit(3)));
  `;
  const r = spawnSync("node", ["--input-type=module", "-e", code], {
    cwd,
    // Nothing may be launched, so nothing can be found.
    env: { PATH: join(process.execPath, ".."), INT02_HOME: root },
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(r.status, 3);
  assert.match(r.stderr, reason);
  assert.deepEqual(contents(root), before);
});

for (const kept of ["market/market.sqlite", "market/signer"])
  for (const step of ["init", "found"])
    test(`SEC-01 ${step} refuses an older ${kept}`, () => {
      const root = old({ [kept]: "old", "market/public": "pinned", "1/market": "pinned" });
      const before = contents(root);
      const bin = old({ docker: '#!/bin/sh\necho called >>"$0.log"\necho rootless\n' });
      spawnSync("chmod", ["+x", join(bin, "docker")]);
      const r = spawnSync("bash", ["sec01/fleet.sh", step], {
        cwd,
        env: {
          PATH: `${bin}:${join(process.execPath, "..")}:${process.env.PATH}`,
          SEC01_HOME: root,
          // Any environment with a python3 satisfies the script.
          VIRTUAL_ENV: "/usr",
        },
        encoding: "utf8",
        timeout: 20000,
      });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /fresh state/i);
      assert.deepEqual(readdirSync(bin), ["docker"], "Docker was used");
      assert.deepEqual(contents(root), before);
    });
