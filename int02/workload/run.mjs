// Repeats INT-02 journeys, each in its own process and empty state directory.
// Usage, from int02/: node workload/run.mjs --out <new directory> [options]
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createConnection } from "node:net";
import { cpus, release, tmpdir, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { writeReport } from "./report.mjs";
import {
  campaignSchema,
  conclude,
  exitCode,
  privacyFindings,
} from "./results.mjs";
import { names, scenarios } from "./scenarios.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
const attempt = (fn) => {
  try {
    return fn();
  } catch {}
};

// One round of every scenario before the next, so machine drift touches all of them.
export function plan(list, runs, first = 1) {
  const planned = [];
  for (let index = first; index < first + runs; index++)
    for (const scenario of list)
      planned.push({
        id: scenario + "-" + String(index).padStart(3, "0"),
        scenario,
        index,
        sequence: planned.length + 1,
      });
  return planned;
}

// Everything a run starts inherits its state directory, including detached browsers.
function family(home) {
  const wanted = "INT02_HOME=" + home;
  return readdirSync("/proc")
    .filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid)
    .filter((p) =>
      attempt(() => {
        // The state letter follows the parenthesised name. A zombie is already dead.
        const stat = readFileSync(`/proc/${p}/stat`, "utf8");
        if (stat[stat.lastIndexOf(")") + 2] === "Z") return false;
        return readFileSync(`/proc/${p}/environ`, "utf8")
          .split("\0")
          .includes(wanted);
      }),
    )
    .map(Number);
}
async function sweep(home) {
  // Exiting processes need a moment. Only what remains counts as left over.
  for (let i = 0; i < 20 && family(home).length; i++) await delay(100);
  const left = family(home);
  for (const pid of left) attempt(() => process.kill(pid, "SIGKILL"));
  for (let i = 0; i < 50 && family(home).length; i++) await delay(100);
  return left.length;
}

function secrets(home) {
  const files = ["network", "authority"].map((f) => join(home, f));
  for (const e of attempt(() => readdirSync(home, { withFileTypes: true })) ??
    [])
    if (e.isDirectory())
      for (const f of ["password", "session", "vault-key"])
        files.push(join(home, e.name, f));
  const heads = attempt(
    () => JSON.parse(readFileSync(join(home, "founding"), "utf8")).heads,
  );
  return [
    ...files.flatMap((f) => attempt(() => readFileSync(f, "utf8")) ?? []),
    ...(heads ? [heads] : []),
  ];
}

export async function campaign(options) {
  const {
    out,
    planned,
    seed,
    diagnostics,
    timeoutMs,
    keepFailed,
    signal,
    facts = {},
    command = [process.execPath, join(here, "journey.mjs")],
    log = console.log,
  } = options;
  if (existsSync(out) && readdirSync(out).length)
    throw Error("Choose a new results directory. Earlier evidence is kept.");
  mkdirSync(join(out, "runs"), { recursive: true, mode: 0o700 });
  // The plan is on disk before the first run, so a missing result is visible.
  save(join(out, "campaign.json"), {
    schema: campaignSchema,
    seed,
    diagnostics,
    timeoutMs,
    ...facts,
    planned,
  });
  for (const p of planned) {
    if (signal?.aborted) break;
    const dir = join(out, "runs", p.id);
    mkdirSync(dir, { mode: 0o700 });
    const home = mkdtempSync(join(tmpdir(), "rel01-"));
    const startedAt = new Date().toISOString();
    const start = performance.now();
    // Replaced below. Survives if this process dies first.
    save(join(dir, "run.json"), {
      ...conclude(p, { stopped: "interrupted" }),
      startedAt,
      durationMs: null,
    });
    const console = [];
    const child = spawn(
      command[0],
      [...command.slice(1), p.scenario, String(p.index), seed],
      {
        cwd: resolve(here, ".."),
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          INT02_HOME: home,
          INT02_DIAGNOSTICS: diagnostics ? "1" : "",
          INT02_SAVE_LOGS: "",
        },
      },
    );
    for (const s of [child.stdout, child.stderr])
      s.on("data", (d) => keepFailed && console.push(d));
    let stopped;
    const stop = (why) => {
      stopped ??= why;
      for (const pid of family(home))
        attempt(() => process.kill(pid, "SIGKILL"));
    };
    const timer = setTimeout(() => stop("timeout"), timeoutMs);
    const abort = () => stop("interrupted");
    signal?.addEventListener("abort", abort);
    const exit = await new Promise((done) => {
      child.once("error", () => done({ code: null, signal: null }));
      child.once("exit", (code, sig) => done({ code, signal: sig }));
    });
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    const leftover = stopped ? 0 : await sweep(home);
    if (stopped) await sweep(home);

    const observed = {
      exit,
      stopped,
      leftover,
      child: attempt(() =>
        JSON.parse(readFileSync(join(home, "journey.json"), "utf8")),
      ),
    };
    const events = attempt(() =>
      readFileSync(join(home, "diagnostics.jsonl"), "utf8"),
    );
    if (events)
      observed.events = events
        .split("\n")
        .flatMap((l) => attempt(() => JSON.parse(l)) ?? []);
    const times = {
      startedAt,
      durationMs: Math.round(performance.now() - start),
    };
    let run = { ...conclude(p, observed), ...times };
    const findings = privacyFindings(
      JSON.stringify(run) + (events ?? ""),
      secrets(home),
    );
    if (findings.length) {
      // Report that it happened and withhold what was found.
      run = {
        ...conclude(p, { exit, stopped, leftover }),
        ...times,
        outcome: "failed",
        failures: [...run.failures, "private-data-in-results"],
        privacyFindings: findings,
      };
    } else if (events)
      writeFileSync(join(dir, "events.jsonl"), events, { mode: 0o600 });
    save(join(dir, "run.json"), run);
    if (keepFailed && run.outcome !== "passed") {
      writeFileSync(join(home, "console.log"), Buffer.concat(console), {
        mode: 0o600,
      });
      log("  private state kept in " + home);
    } else rmSync(home, { recursive: true, force: true });
    log(
      `${p.sequence}/${planned.length} ${p.id} ${run.outcome} ${Math.round(run.durationMs / 1000)}s ${run.failures.join(", ")}`,
    );
  }
}

const listening = (port) =>
  new Promise((done) => {
    const s = createConnection(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), done(true)));
    s.once("error", () => done(false));
  });

async function main() {
  const { values: v } = parseArgs({
    options: {
      out: { type: "string" },
      scenarios: { type: "string", default: names.join(",") },
      runs: { type: "string", default: "20" },
      first: { type: "string", default: "1" },
      seed: { type: "string", default: "rel01" },
      timeout: { type: "string", default: "420" },
      "no-diagnostics": { type: "boolean", default: false },
      "keep-failed": { type: "boolean", default: false },
    },
  });
  const list = v.scenarios.split(",");
  const [runs, first, seconds] = [v.runs, v.first, v.timeout].map(Number);
  if (
    !v.out ||
    !list.every((s) => Object.hasOwn(scenarios, s)) ||
    new Set(list).size !== list.length ||
    ![runs, first, seconds].every((n) => Number.isSafeInteger(n) && n > 0) ||
    !/^[\w.-]{1,40}$/.test(v.seed)
  )
    throw Error(
      "Usage: node workload/run.mjs --out <new directory> [--scenarios " +
        names.join(",") +
        "] [--runs 20] [--first 1] [--seed rel01] [--timeout 420] [--no-diagnostics] [--keep-failed]",
    );
  if (await listening(4318))
    throw Error("Port 4318 is in use. Run one campaign at a time on a host.");
  if (list.some((s) => scenarios[s].browser) && !(await listening(3000)))
    throw Error("normal and delayed need Vite on 127.0.0.1:3000");
  const git = (...args) =>
    execFileSync("git", args, { cwd: here, encoding: "utf8" }).trim();
  const facts = {
    id: "c" + Date.now().toString(36) + "-" + process.pid.toString(36),
    commit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain") !== "",
    holochain: execFileSync("holochain", ["--version"], { encoding: "utf8" })
      .trim()
      .replace(/^holochain /, ""),
    preload: !!process.env.LD_PRELOAD,
    environment: {
      node: process.version,
      kernel: release(),
      cpus: cpus().length,
      cpu: cpus()[0]?.model ?? "unknown",
      memoryMiB: Math.round(totalmem() / 1048576),
      ipv6: existsSync("/proc/net/if_inet6"),
      githubRun: process.env.GITHUB_RUN_ID ?? null,
    },
  };
  const stop = new AbortController();
  for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => stop.abort());
  const out = resolve(v.out);
  await campaign({
    out,
    planned: plan(list, runs, first),
    seed: v.seed,
    diagnostics: !v["no-diagnostics"],
    timeoutMs: seconds * 1000,
    keepFailed: v["keep-failed"],
    signal: stop.signal,
    facts,
  });
  const report = writeReport([out], out);
  console.log(`${report.verdict}. See ${join(out, "report.md")}`);
  process.exitCode = exitCode(report);
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
