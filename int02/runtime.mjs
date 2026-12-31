import { AdminWebsocket, AppWebsocket } from "@holochain/client";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  randomBytes,
  createPrivateKey,
  createPublicKey,
  verify,
} from "node:crypto";
import {
  appendFileSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  statSync,
} from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createDiagnostics } from "./diagnostics.mjs";

// Local development only. Never store run data under the Vite project.
process.umask(0o077);
if (!process.env.INT02_HOME)
  throw Error("Set INT02_HOME outside this checkout");
export const root = resolve(process.env.INT02_HOME);
if (root.startsWith(resolve("..") + "/") || root === resolve(".."))
  throw Error("Choose an external state directory");
mkdirSync(root, { recursive: true, mode: 0o700 });
if (statSync(root).mode & 0o077) throw Error("Use an owner-only INT02_HOME");
const children = new Set();
export const random = () => randomBytes(32).toString("hex");
function secret(path) {
  if (!existsSync(path))
    writeFileSync(path, random(), { flag: "wx", mode: 0o600 });
  return readFileSync(path, "utf8");
}
const participant = process.env.SEC01_SLOT;
const seed = participant
  ? process.env.SEC01_NETWORK
  : secret(resolve(root, "network"));
export const authoritySeed = participant
  ? undefined
  : secret(resolve(root, "authority"));
const privateKey = participant
  ? undefined
  : createPrivateKey({
      key: Buffer.from(
        "302e020100300506032b657004220420" + authoritySeed,
        "hex",
      ),
      type: "pkcs8",
      format: "der",
    });
const authority = participant
  ? Buffer.from(process.env.SEC01_PUBLIC, "hex")
  : createPublicKey(privateKey)
      .export({ type: "spki", format: "der" })
      .subarray(-32);
export const metrics = {};
export function measure(label, start) {
  (metrics[label] ??= []).push(
    Math.round((performance.now() - start) * 100) / 100,
  );
}
export const canaries = [];
let leak = false;
export function cleanLogs() {
  return !leak;
}
const origin = "int02-local-test";
const installed_app_id = "int02";
const socket = (port) => ({
  url: new URL("ws://127.0.0.1:" + port),
  defaultTimeout: 120000,
  wsClientOptions: { origin },
});

async function port() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const value = s.address().port;
  s.close();
  return value;
}

// Off by default. Writes identifiers, timings and error classes, never payloads.
const recorder =
  process.env.INT02_DIAGNOSTICS === "1"
    ? createDiagnostics(resolve(root, "diagnostics.jsonl"))
    : undefined;
const closed = [];
// For the repeated workload. Process names and exit codes only.
export const observed = { exits: [], diagnostics: undefined };
export const beforeStop = [];
const diagnostics = { sqliteLocks: 0, staleSignals: 0, closedConnections: 0 };
function countDiagnostics(data) {
  if (participant || process.env.INT02_SAVE_LOGS === "1")
    appendFileSync(resolve(root, "runtime.log"), data);
  const line = data.toString();
  diagnostics.sqliteLocks += (line.match(/database is locked/g) || []).length;
  diagnostics.staleSignals += (line.match(/stale signal/g) || []).length;
  diagnostics.closedConnections += (
    line.match(/Connection closed by remote/g) || []
  ).length;
  leak ||= canaries.some((c) => line.includes(c));
}
function launch(name, binary, args, password = "") {
  const proc = spawn(binary, args, {
    env: { ...process.env, RUST_LOG: "error" },
  });
  children.add(proc);
  if (recorder) {
    recorder.note("launch", name);
    recorder.log(name, proc.stdout);
    recorder.log(name, proc.stderr);
    proc.label = name;
    closed.push(once(proc, "close"));
    proc.once("exit", (code, signal) =>
      recorder.note("exit", name, {
        code,
        signal,
        deliberate: !!proc.stopping,
      }),
    );
  }
  proc.stdin.end(password);
  proc.stdout.on("data", countDiagnostics);
  proc.stderr.on("data", countDiagnostics);
  proc.once("exit", (code, signal) => {
    children.delete(proc);
    observed.exits.push({
      process: name,
      code,
      signal,
      deliberate: !!proc.stopping,
      injected: !!proc.injected,
    });
  });
  return proc;
}

async function stop(proc) {
  if (!children.has(proc)) return;
  proc.stopping = true;
  recorder?.note("stop", proc.label);
  const done = once(proc, "exit");
  proc.kill("SIGTERM");
  const timeout = setTimeout(() => proc.kill("SIGKILL"), 5000);
  await done;
  clearTimeout(timeout);
}

export async function cleanup() {
  // An inspection must never keep a conductor running.
  for (const inspect of beforeStop) await inspect().catch(() => {});
  await Promise.all([...children].map(stop));
  observed.matches = diagnostics;
  console.log("Local runtime diagnostic matches", diagnostics);
  if (!recorder) return;
  // Output can still be in the pipe after a process exits.
  await Promise.race([Promise.all(closed), delay(2000)]);
  observed.diagnostics = recorder.summary(canaries);
  console.log(
    "Runtime diagnostics summary",
    JSON.stringify(observed.diagnostics, null, 2),
  );
}

export async function until(fn, reason, ms = 30000) {
  const limit = Date.now() + ms;
  do {
    const result = await fn();
    if (result) return result;
    await delay(250);
  } while (Date.now() < limit);
  throw new Error(reason);
}

let endpoint;
let relays = 0;
export async function network() {
  const p = await port();
  endpoint = "http://127.0.0.1:" + p;
  const srv = launch("relay-" + ++relays, "kitsune2-bootstrap-srv-iroh-relay", [
    "--listen",
    "127.0.0.1:" + p,
    "--quic-bind-addr",
    "127.0.0.1:0",
  ]);
  await until(
    async () => {
      if (!children.has(srv)) throw Error("relay exited");
      return fetch(endpoint).catch(() => false);
    },
    "relay failed",
    5000,
  );
}

export class Agent {
  signals = [];
  constructor(name) {
    this.name = participant ?? name;
    this.dir = resolve(root, name);
    mkdirSync(this.dir, { recursive: true });
    this.password = secret(resolve(this.dir, "password"));
    this.vaultPath = resolve(this.dir, "private.db");
    if (participant && existsSync(resolve(this.dir, "current"))) {
      const generation = readFileSync(resolve(this.dir, "current"), "utf8");
      if (!/^[a-f0-9]{32}$/.test(generation)) throw Error("Invalid generation");
      this.vaultPath = resolve(this.dir, generation + ".db");
      this.vaultKey = readFileSync(
        resolve(this.dir, generation + ".key"),
        "utf8",
      );
    } else {
      if (
        participant &&
        existsSync(this.vaultPath) &&
        !existsSync(resolve(this.dir, "vault-key"))
      )
        throw Error("Missing vault credential");
      this.vaultKey = secret(resolve(this.dir, "vault-key"));
    }
    this.token = participant ? undefined : secret(resolve(this.dir, "session"));
    this.seen = new Map();
  }
  async start() {
    const started = performance.now();
    const adminPort = await port();
    const config = resolve(this.dir, "config.yaml");
    writeFileSync(
      config,
      JSON.stringify({
        data_root_path: this.dir,
        keystore: {
          type: "lair_server_in_proc",
          lair_root: resolve(this.dir, "ks"),
        },
        admin_interfaces: [
          {
            driver: {
              type: "websocket",
              port: adminPort,
              allowed_origins: origin,
            },
          },
        ],
        network: {
          bootstrap_url: endpoint,
          relay_url: endpoint,
          request_timeout_s: 5,
          target_arc_factor: 1,
          advanced: { irohTransport: { relayAllowPlainText: true } },
        },
      }),
    );
    this.proc = launch(
      this.name,
      "holochain",
      ["--piped", "--config-path", config],
      this.password,
    );
    this.admin = await until(
      async () => {
        if (!children.has(this.proc)) throw Error("conductor exited");
        return AdminWebsocket.connect(socket(adminPort)).catch(() => false);
      },
      "admin unavailable",
      60000,
    );
    measure("startup", started);
    recorder?.note("ready", this.name);
    this.seen.clear();
    this.online = false;
  }
  async install() {
    const started = performance.now();
    const apps = await this.admin.listApps({});
    let info = apps.find((a) => a.installed_app_id === installed_app_id);
    if (!info) {
      info = await this.admin.installApp({
        installed_app_id,
        agent_key: this.key,
        network_seed: seed,
        source: { type: "path", value: resolve("bundle/int02.happ") },
        roles_settings: {
          market: {
            type: "provisioned",
            value: { modifiers: { properties: { authority: [...authority] } } },
          },
        },
      });
    }
    this.key = info.agent_pub_key;
    this.raw = Buffer.from(this.key).subarray(3, 35).toString("hex");
    await this.admin.enableApp({ installed_app_id });
    this.cell = await until(
      async () =>
        (await this.admin.listCellIds()).find((cell) =>
          Buffer.from(cell[1]).equals(Buffer.from(this.key)),
        ),
      "Cell unavailable",
      90000,
    );
    await this.admin.authorizeSigningCredentials(this.cell);
    await this.connect();
    const challenge = random();
    const proof = await this.call("session", challenge);
    const pub = createPublicKey({
      key: Buffer.from("302a300506032b6570032100" + this.raw, "hex"),
      type: "spki",
      format: "der",
    });
    if (
      !verify(
        null,
        Buffer.from("huber.session.v2/" + challenge),
        pub,
        Buffer.from(proof, "hex"),
      )
    )
      throw Error("Agent binding failed");
    this.app.client.socket.addEventListener("close", () => {
      this.online = false;
    });
    this.online = true;
    this.proc.once("exit", () => {
      this.online = false;
    });
    measure("initialize", started);
  }
  async connect() {
    const { port } = await this.admin.attachAppInterface({
      port: 0,
      allowed_origins: origin,
      installed_app_id,
    });
    const { token } = await this.admin.issueAppAuthenticationToken({
      installed_app_id,
    });
    this.app = await AppWebsocket.connect({ ...socket(port), token });
    this.app.on("signal", (s) => {
      if (s.value?.zome_name === "rides") this.signals.push(s.value.payload);
    });
  }
  async close() {
    this.online = false;
    await this.app.client.close();
    await this.admin.client.close();
    await stop(this.proc);
  }
  // Fault injection. The process gets no chance to flush or say goodbye.
  async crash() {
    this.online = false;
    this.proc.stopping = this.proc.injected = true;
    recorder?.note("stop", this.name, { injected: true });
    const done = once(this.proc, "exit");
    this.proc.kill("SIGKILL");
    await done;
  }
  call(fn_name, payload = null) {
    const send = () =>
      this.app.callZome(
        {
          role_name: "market",
          zome_name: "rides",
          fn_name,
          payload,
        },
        30000,
      );
    return recorder ? recorder.call(this.name, fn_name, payload, send) : send();
  }
  dump() {
    return this.admin.dumpFullState({ cell_id: this.cell });
  }
}

export async function sync(agents) {
  const agent_infos = (
    await Promise.all(
      agents.map((a) => a.admin.agentInfo({ dna_hashes: null })),
    )
  ).flat();
  await Promise.all(agents.map((a) => a.admin.addAgentInfo({ agent_infos })));
  recorder?.note("peer-exchange", "all");
}
