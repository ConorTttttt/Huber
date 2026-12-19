import { network, Agent, sync, cleanup } from "../hc01/lab.mjs";
import { passenger, driver, remote } from "./actors.mjs";
import { enc, quote, audit } from "./wire.mjs";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import assert from "node:assert/strict";
import { converge } from "./observe.mjs";
function invoke(cmd, args, obj) {
  const r = spawnSync(cmd, args, {
    input: enc(obj),
    encoding: "utf8",
    timeout: 10000,
  });
  if (r.status !== 0) throw Error(r.stderr || "command failed");
  return JSON.parse(r.stdout);
}
const marker = "SYNTH-HC02-984";
const keys = [0, 1].map(() => randomBytes(32).toString("hex"));
const p = new Agent("passenger"),
  d = new Agent("driver"),
  peers = [p, d];
const root = dirname(p.dir);
const market = (o) => invoke("./target/debug/hc02_authority", [root], o);
const vault = (file, key, req = { op: "read" }) =>
  invoke("python3", ["vault.py", root + "/" + file], { ...req, key });
const reports = [];
function contains(v) {
  if (
    typeof v === "string" ||
    v instanceof Uint8Array ||
    (Array.isArray(v) && v.every(Number.isInteger))
  )
    return Buffer.from(v).includes(marker);
  return v !== null && typeof v === "object" && Object.values(v).some(contains);
}
function context(me, id, authority) {
  const index = peers.indexOf(me);
  return {
    me,
    id,
    authority,
    market,
    io: remote(me, peers[1 - index].key, id),
    journal: (stage, obj) =>
      vault(index, keys[index], { op: "put", stage, id, body: enc(obj) }),
  };
}
async function sample(name) {
  const result = await converge(peers, name, performance.now(), 20000);
  reports.push(result);
  for (const a of peers) {
    const dump = await a.dump();
    assert.ok(!contains(dump.integration_dump));
    assert.equal(contains(dump.source_chain_dump.records), name === "archive");
  }
  return result.expected;
}
try {
  const info = market({ op: "Info" }),
    { authority } = info;
  assert.equal(info.quote, quote);
  await network();
  for (const a of peers) {
    await a.start();
    await a.install(Buffer.from(authority, "hex"));
    await a.call("ready");
  }
  await sync(peers);
  const initial = await sample("initialized");
  let e;
  for (const id of [1, 2]) {
    const [a, b] = await Promise.all([
      passenger(
        context(p, id, authority),
        id === 1 ? "confirmed" : "disputed",
        marker,
      ),
      driver(context(d, id, authority)),
    ]);
    assert.deepEqual(a, b);
    console.log("ride", id, audit(a, authority));
    if (id === 1) e = a;
  }
  assert.equal(await sample("vault"), initial);
  const put = { op: "put", id: 1, stage: "final", body: enc(e) };
  const plain = vault("plain", null, put);
  const encrypted = vault("control", keys[0], put);
  vault(0, keys[0], put);
  console.log(
    "journal sizes",
    keys.map((_, i) => statSync(root + "/" + i).size),
  );
  for (const x of [plain, encrypted])
    console.log(x.version, x.size, x.transaction_us);
  assert.ok(readFileSync(root + "/plain").includes(marker));
  assert.ok(!readFileSync(root + "/state").includes(marker));
  assert.ok(!readFileSync(root + "/0").includes(marker));
  assert.throws(() => vault(0, keys[1]));
  assert.throws(() => vault(0, keys[0], { ...put, body: "conflict" }));
  copyFileSync(root + "/0", root + "/backup");
  assert.equal(vault(0, keys[0], { op: "delete" }).rows.length, 0);
  copyFileSync(root + "/backup", root + "/0");
  const { intent, seal } = e;
  await assert.rejects(
    p.call("accept", [intent, { ...seal, signature: "00".repeat(64) }]),
  );
  await assert.rejects(
    p.call("accept", [
      intent,
      { ...seal, receipt: seal.receipt.replace(",7,5,", ",8,5,") },
    ]),
  );
  for (const change of ["1.0", "-1", '1,"request":1', '1,"extra":0']) {
    await assert.rejects(
      p.call(
        "consent",
        intent.terms.replace('"request":1', '"request":' + change),
      ),
    );
  }
  const objection = await p.call("respond", [
    intent,
    seal,
    e.report,
    "disputed",
  ]);
  assert.throws(
    () =>
      market({ op: "Decide", id: 1, state: "disputed", signature: objection }),
    /conflict/,
  );
  await assert.rejects(p.call("finish", [intent, seal]));
  const [hp, hd] = await Promise.all(peers.map((a) => a.call("archive", e)));
  assert.deepEqual(await p.call("archive", e), hp);
  assert.equal(await sample("archive"), initial + 4);
  assert.equal(await p.call("inspect", hp), true);
  assert.equal(await d.call("inspect", hp), false);
  await d.close();
  await d.start();
  await d.connect();
  await sync(peers);
  assert.equal(await d.call("inspect", hd), true);
  for (const [i, a] of peers.entries()) {
    const saved = vault(i, keys[i]).rows.filter((r) => r[1] === "final");
    assert.equal(saved.length, 2);
    for (const row of saved) {
      const body = JSON.parse(row[2]);
      assert.equal(
        await a.call("audit", body),
        audit(body, authority).eligible,
      );
    }
  }
  if (process.env.RESULTS) {
    writeFileSync(
      process.env.RESULTS + "/fixture.json",
      enc({ authority, evidence: e }) + "\n",
    );
    writeFileSync(process.env.RESULTS + "/live.json", enc(reports) + "\n");
  }
  console.log("PASS: two-party audit and recovery");
} finally {
  await cleanup();
}
