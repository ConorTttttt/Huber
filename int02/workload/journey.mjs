// One run in one process, started by run.mjs from int02/ with a fresh INT02_HOME.
// Usage: node workload/journey.mjs <scenario> <index> <seed>
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { classifyCallError } from "../diagnostics.mjs";
import { beforeStop, cleanLogs, metrics, observed, root } from "../runtime.mjs";
import { shutdown } from "../bridge.mjs";
import { audit, sampler } from "./audit.mjs";
import { choices, protocol } from "./protocol.mjs";
import { scenarios } from "./scenarios.mjs";

const [name, index, seed] = process.argv.slice(2);
const scenario = scenarios[name];
if (!scenario) throw Error("Unknown scenario");
const state = {
  step: "start",
  completed: false,
  failure: null,
  faults: {},
  commandRetries: 0,
  falseConfirmations: 0,
  polls: { total: 0, unavailable: 0 },
};
const { id, ...plan } = choices(seed, name, Number(index));
if (!scenario.browser) state.plan = plan;

// Error text can quote a page or a payload, so keep the kind and our own line only.
function describe(error) {
  const frames = String(error?.stack).matchAll(
    /(?:file:\/\/)?[^\s()]*\/((?:int02|tests)\/[\w./-]+\.mjs):(\d+)/g,
  );
  const frame = [...frames]
    .map((m) => m[1] + ":" + m[2])
    .find((f) => !/^int02\/(runtime|diagnostics)\.mjs/.test(f));
  const kind =
    { AssertionError: "assertion", TimeoutError: "browser-timeout" }[
      error?.name
    ] ?? classifyCallError(error);
  return { kind, step: state.step, at: frame ?? "unknown" };
}

const resources = sampler();
beforeStop.push(async () => {
  resources.read();
  state.resources = resources.finish();
  state.audit = await Promise.race([
    audit().catch((error) => ({ unavailable: describe(error) })),
    delay(60000, { unavailable: { kind: "timeout" } }, { ref: false }),
  ]);
});
try {
  if (scenario.browser) {
    state.step = "browser-journey";
    process.argv.splice(2, Infinity, ...scenario.browser);
    await import("../../tests/int02.mjs");
    // The journey asserts both of these itself. The numbers come from its timers.
    state.faults["market-kill"] = metrics.partialRecovery ?? [];
    state.faults["conductor-restart"] = metrics.restart ?? [];
  } else {
    try {
      await protocol(name, { ...plan, id }, state);
    } finally {
      await shutdown();
    }
  }
  state.completed = true;
} catch (error) {
  state.failure = describe(error);
}
writeFileSync(
  resolve(root, "journey.json"),
  JSON.stringify({ ...state, metrics, ...observed, cleanLogs: cleanLogs() }),
  { mode: 0o600 },
);
process.exit(state.completed ? 0 : 1);
