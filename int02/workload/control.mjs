// Shows that the audit catches damage on real conductors. Each control runs one journey,
// damages a vault before the audit and passes only if the run fails for that reason.
// Usage, from int02/: node workload/control.mjs --out <new directory>
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
const controls = {
  // Someone outside the ride holds a record of it.
  "outsider-row": "conflicting-evidence",
  // The Market says a receipt is held, and the vault is gone.
  "missing-vault": "lost-receipt",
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
};

async function journey(kind, rest) {
  const { beforeStop } = await import("../runtime.mjs");
  const { agents } = await import("../bridge.mjs");
  // Registered before the journey registers its audit, so it runs first.
  beforeStop.push(async () => plant[kind]([...agents.values()]));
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
