import { setTimeout as delay } from "node:timers/promises";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
const key = (s) => createHash("sha256").update(s).digest("hex");
const stages = ["validation_limbo", "integration_limbo", "integrated"];

// Operation type plus the signature of the exact authored action. Never count
// someone else's operation as satisfying the same numerical target.
export async function converge(agents, name, started, timeout = 30000) {
  const dumps = () => Promise.all(agents.map((a) => a.dump()));
  const initial = await dumps();
  const expected = new Map(),
    localOnly = new Map();
  for (const [i, d] of initial.entries()) {
    for (const r of d.source_chain_dump.records) {
      const data = r.action.data;
      if (
        !["Create", "Dna", "AgentValidationPkg", "InitZomesComplete"].includes(
          data.type,
        )
      )
        throw Error("unmodelled action " + data.type);
      const kinds = ["CreateRecord", "AgentActivity"];
      const hidden =
        data.entry_type === "CapGrant" ||
        data.entry_type?.App?.visibility === "Private";
      if (data.type === "Create" && !hidden) kinds.push("CreateEntry");
      if (hidden) localOnly.set(key(r.signature) + ":CreateEntry", i);
      for (const kind of kinds) {
        const id = key(r.signature) + ":" + kind;
        expected.set(id, {
          author: i,
          seq: r.action.header.action_seq,
          action: key(r.action_address),
          kind,
          targets: agents.map(() => ({})),
        });
      }
    }
  }
  let round = initial,
    privateLocal = 0,
    unknown = 0,
    missing,
    samples = 0;
  const elapsed = () => Math.round(performance.now() - started);
  do {
    samples++;
    missing = [];
    unknown = 0;
    privateLocal = 0;
    for (const [i, d] of round.entries()) {
      const integrated = new Set();
      for (const stage of stages)
        for (const op of d.integration_dump[stage]) {
          if (!op.ChainOp) {
            unknown++;
            continue;
          }
          const [[kind, value]] = Object.entries(op.ChainOp);
          const signed = Array.isArray(value) ? value[0] : value;
          if (!signed.signature)
            throw Error("unknown signed action " + Object.keys(signed));
          const id = key(signed.signature) + ":" + kind;
          const row = expected.get(id);
          if (localOnly.has(id)) {
            if (localOnly.get(id) !== i)
              throw Error("unexpected peer private entry operation");
            privateLocal++;
            continue;
          }
          if (!row) {
            unknown++;
            continue;
          }
          row.targets[i][stage] ??= elapsed();
          if (stage === "integrated") integrated.add(id);
        }
      for (const [id, row] of expected)
        if (!integrated.has(id))
          missing.push([row.author, row.seq, row.kind, i]);
    }
    if (!missing.length || elapsed() >= timeout) break;
    await delay(500);
    round = await dumps();
  } while (true);
  const report = {
    name,
    ms: elapsed(),
    samples,
    expected: expected.size,
    missing,
    privateLocal,
    unknown,
    published: round.map((d) => d.source_chain_dump.published_ops_count),
  };
  console.log(JSON.stringify(report));
  return { ...report, ops: [...expected.values()] };
}
