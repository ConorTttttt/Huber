// Run from hc01. Reuse the original launcher and operation matcher without patching either.
import { Agent, network, sync, cleanup } from "../hc01/lab.mjs";
import { converge } from "../hc02/observe.mjs";
import { verify, createPublicKey, createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const peers = [new Agent("first"), new Agent("second")],
  results = [];
const [a, b] = peers;
const bytes = (x) => Buffer.from(x, "base64url");
async function storage(agent) {
  const records = await agent.admin.agentInfo({ dna_hashes: null });
  for (const record of records) {
    const { agentInfo, signature } = JSON.parse(record);
    const info = JSON.parse(agentInfo);
    const pk = Buffer.from(agent.key).subarray(3, 35);
    if (!bytes(info.agent).subarray(0, 32).equals(pk)) continue;
    assert.ok(
      bytes(info.space)
        .subarray(0, 32)
        .equals(Buffer.from(agent.cell[0]).subarray(3, 35)),
    );
    const key = createPublicKey({
      format: "jwk",
      key: { kty: "OKP", crv: "Ed25519", x: pk.toString("base64url") },
    });
    assert.ok(
      verify(null, Buffer.from(agentInfo), key, bytes(signature)),
      "agent signature",
    );
    assert.ok(
      !info.isTombstone && Number(info.expiresAt) > Date.now() * 1000,
      "inactive",
    );
    return info.storageArc;
  }
  throw Error("own signed arc missing");
}
function covers(arc, loc) {
  if (arc === null) return false;
  assert.ok(
    Array.isArray(arc) && arc.length === 2,
    "arc " + JSON.stringify(arc),
  );
  const [l, r] = arc;
  return l <= r ? l <= loc && loc <= r : loc >= l || loc <= r;
}
async function measure(name, start, rejected = 0) {
  const before = await Promise.all(peers.map(storage));
  const row = await converge(peers, name, start, 70000);
  const after = await Promise.all(peers.map(storage));
  const dumps = await Promise.all(peers.map((x) => x.dump()));
  const unresolved = [],
    outside = [],
    short = [],
    changed = [];
  for (const op of row.ops) {
    const record = dumps[op.author].source_chain_dump.records.find(
      (x) => x.action.header.action_seq === op.seq,
    );
    assert.equal(
      createHash("sha256").update(record.action_address).digest("hex"),
      op.action,
    );
    const basis = {
      CreateRecord: record.action_address,
      AgentActivity: record.action.header.author,
      CreateEntry: record.action.data.entry_hash,
    }[op.kind];
    assert.equal(basis.length, 39);
    const loc = Buffer.from(basis).readUInt32LE(35);
    op.targets.forEach((target, i) => {
      const pair = [op.author, op.seq, op.kind, i];
      if (covers(before[i], loc) !== covers(after[i], loc)) changed.push(pair);
      else if (!covers(after[i], loc)) outside.push(pair);
      else {
        if (!(target.integrated <= 20000)) short.push(pair);
        if (target.integrated === undefined) unresolved.push(pair);
      }
    });
  }
  const summary = {
    name,
    rejected,
    before,
    after,
    short,
    unresolved,
    outside,
    changed,
  };
  console.log("coverage", JSON.stringify(summary));
  results.push({ ...row, ...summary });
  writeFileSync(process.argv[2], JSON.stringify(results) + "\n");
}
try {
  await network();
  await a.start();
  a.key = await a.admin.generateAgentPubKey();
  await a.install(a.key);
  const write = () => a.call("publish_policy", 1);
  await write();
  await b.start();
  await b.install(a.key);
  await b.call("history");
  await sync(peers);
  await measure("late", performance.now());
  let start = performance.now();
  for (let i = 0; i < 4; i++) await write();
  await measure("serial", start);
  start = performance.now();
  const burst = await Promise.allSettled(Array.from({ length: 4 }, write));
  await measure(
    "concurrent",
    start,
    burst.filter((x) => x.status === "rejected").length,
  );
  start = performance.now();
  // Independent authors, same non-policy workload. Policy writes require the policy authority.
  await Promise.all(
    peers.map(async (x) => {
      for (let i = 0; i < 2; i++)
        await x.admin.authorizeSigningCredentials(x.cell);
    }),
  );
  await measure("independent grants", start);
  await b.close();
  await write();
  start = performance.now();
  await b.start();
  await b.connect();
  await sync(peers);
  await measure("rejoin", start);
} finally {
  await cleanup();
}
