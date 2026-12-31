// Shows that the audit catches damage on real conductors. Each control runs one journey,
// damages a vault or the witness's store, and passes only if the run fails for that reason.
// Usage, from int02/: node workload/control.mjs --out <new directory>
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
const controls = {
  // Someone outside the ride holds a record of it.
  "outsider-row": "conflicting-evidence",
  // The Market says a receipt is held, and the vault is gone.
  "missing-vault": "lost-receipt",
  // Another genuine agent signed the completion in the passenger's name.
  "wrong-signer": "unproven-command",
};
const plant = {
  "outsider-row"(agents) {
    const outsider = agents.find((a) => !existsSync(a.vaultPath));
    const r = spawnSync("python3", ["vault.py", outsider.vaultPath], {
      input: JSON.stringify({
        key: outsider.vaultKey,
        id: "1-1-1",
        body: { evidence: {} },
      }),
    });
    if (r.status !== 0) throw Error("Nothing was planted");
  },
  "missing-vault"(agents) {
    rmSync(agents.find((a) => existsSync(a.vaultPath)).vaultPath);
  },
  async "wrong-signer"(agents) {
    const { root } = await import("../runtime.mjs");
    const db = new DatabaseSync(join(root, "witness.sqlite"));
    try {
      const { id, command, statement, signature } = db
        .prepare(
          `SELECT id, outcomes.command, statement, signature FROM outcomes
           JOIN authorship ON authorship.command = id
           WHERE outcomes.command ->> 'action' = 'Acknowledge'`,
        )
        .get();
      const s = JSON.parse(statement);
      const other = agents[s.participant % agents.length];
      const forged = await other.call("author", {
        marketplace: s.marketplace,
        participant: s.participant,
        agent_version: s.agent_version,
        role: s.role,
        command,
      });
      // The same words, honestly signed by the wrong agent.
      if (forged.statement !== statement || forged.signature === signature)
        throw Error("Nothing was planted");
      db.prepare("UPDATE authorship SET signature = ? WHERE command = ?").run(
        forged.signature,
        id,
      );
    } finally {
      db.close();
    }
  },
};

async function journey(kind, rest) {
  const { beforeStop } = await import("../runtime.mjs");
  const { agents } = await import("../bridge.mjs");
  const { beforeCommands } = await import("./audit.mjs");
  // The witness refuses to reopen a store with a wrong signature, so that one is planted
  // after it reopens. The others come before the audit, which registers itself later.
  (kind === "wrong-signer" ? beforeCommands : beforeStop).push(async () =>
    plant[kind]([...agents.values()]),
  );
  process.argv.splice(2, Infinity, ...rest);
  await import("./journey.mjs");
}

async function main(out) {
  const { campaign, plan } = await import("./run.mjs");
  for (const [kind, expected] of Object.entries(controls)) {
    const dir = join(resolve(out), kind);
    await campaign({
      out: dir,
      planned: plan(["lost-response"], 1),
      seed: "control",
      diagnostics: false,
      timeoutMs: 420000,
      facts: { id: kind, control: kind },
      command: [process.execPath, self, "--journey", kind],
      log: () => {},
    });
    const run = JSON.parse(
      readFileSync(join(dir, "runs/lost-response-001/run.json"), "utf8"),
    );
    const caught =
      run.exit.code === 0 && run.failures.join() === expected && run.audited;
    console.log(`${kind}: ${caught ? "caught" : "MISSED"} (${run.failures})`);
    if (!caught) process.exitCode = 2;
  }
}

const [flag, value, ...rest] = process.argv.slice(2);
if (flag === "--journey") await journey(value, rest);
else if (flag === "--out" && value) await main(value);
else throw Error("Usage: node workload/control.mjs --out <new directory>");
