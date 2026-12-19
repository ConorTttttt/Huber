import assert from "node:assert/strict";
import { test } from "node:test";
import { converge } from "./observe.mjs";
const signature = Buffer.from("author");
const record = {
  signature,
  action_address: Buffer.from("address"),
  action: {
    header: { action_seq: 0 },
    data: { type: "Create", entry_type: "CapGrant" },
  },
};
const op = (kind, sig = signature) => ({
  ChainOp: { [kind]: { signature: sig } },
});
function peer(records, integrated, validation_limbo = []) {
  return {
    dump: async () => ({
      source_chain_dump: { records, published_ops_count: 0 },
      integration_dump: { integrated, validation_limbo, integration_limbo: [] },
    }),
  };
}
const headers = [op("AgentActivity"), op("CreateRecord")];
const owner = peer([record], [...headers, op("CreateEntry")]);
test("same aggregate with wrong action and pending validation cannot pass", async () => {
  const other = peer(
    [],
    [headers[0], op("CreateRecord", Buffer.from("different"))],
    [headers[1]],
  );
  const row = await converge([owner, other], "control", performance.now(), 0);
  assert.deepEqual(row.missing, [[0, 0, "CreateRecord", 1]]);
  assert.equal(row.privateLocal, 1);
  assert.ok(row.ops[0].targets[1].validation_limbo >= 0);
});
test("a private CreateEntry on another peer fails", async () => {
  await assert.rejects(
    converge(
      [owner, peer([], [...headers, op("CreateEntry")])],
      "unexpected",
      performance.now(),
      0,
    ),
    /private entry/,
  );
});
