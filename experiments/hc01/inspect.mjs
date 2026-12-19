import assert from "node:assert/strict";
import { until } from "./lab.mjs";

// Inspect decoded strings AND opaque MessagePack application entry bytes.
function contains(value, needle) {
  if (value instanceof Uint8Array || typeof value === "string")
    return Buffer.from(value).includes(needle);
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value) && value.every(Number.isInteger))
    return Buffer.from(value).includes(needle);
  return Object.entries(value).some(
    ([key, v]) => key.includes(needle) || contains(v, needle),
  );
}

export async function inspect(agents, canaries) {
  const [observer, ...peers] = agents;
  const entryHashes = new Set();
  const noLeaks = (value) => {
    for (const marker of canaries)
      assert.ok(!contains(value, marker), "private marker exposed");
  };
  for (const agent of peers) {
    const { records } = (await agent.dump()).source_chain_dump;
    const grants = records.filter(
      (r) => r.action.data.entry_type === "CapGrant",
    );
    assert.ok(grants.length >= 2);
    const privateRecords = records.filter((r) => r.action.data.entry_type?.App);
    assert.equal(privateRecords.length, 2);
    for (const marker of canaries)
      assert.ok(contains(privateRecords, marker), "missing positive control");
    for (const r of [...grants, ...privateRecords]) {
      const remote = await until(
        () => observer.call("read_public", r.action_address),
        "header unavailable",
      );
      assert.equal(remote.entry, "Hidden");
      const action = remote.signed_action.hashed.content;
      assert.deepEqual(action, r.action);
      assert.deepEqual(action.header.author, agent.key);
      assert.ok(action.header.timestamp && action.header.action_seq);
      assert.equal(action.data.entry_hash.length, 39);
      if (action.data.entry_type?.App)
        entryHashes.add(action.data.entry_hash.toString());
      noLeaks(remote);
    }
    console.log("peer inspection", {
      privateBodies: privateRecords.length,
      grantHeaders: grants.length,
    });
  }
  assert.equal(entryHashes.size, 4);
  for (const agent of agents) {
    const { integration_dump, source_chain_dump } = await agent.dump();
    assert.ok(integration_dump.integrated.length > 0);
    noLeaks(integration_dump);
    assert.ok(!contains(integration_dump, "hc01-inbox"));
    assert.ok(!contains(integration_dump, "CreateLink"));
    assert.equal(
      source_chain_dump.records.filter(
        (r) => r.action.data.type === "CreateLink",
      ).length,
      0,
    );
    const app = source_chain_dump.records.filter(
      (r) => r.action.data.entry_type?.App,
    );
    if (agent === observer) {
      assert.equal(app.length, 1);
      noLeaks(source_chain_dump);
    }
    console.log("DHT snapshot", {
      integrated: integration_dump.integrated.length,
      authored: source_chain_dump.records.length,
    });
  }
}
