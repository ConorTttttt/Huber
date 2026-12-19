import { AdminWebsocket, AppWebsocket } from "@holochain/client";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = mkdtempSync(resolve("run-"));
const children = new Set();
const seed = randomUUID();
const origin = "hc01-local-test";
const installed_app_id = "hc01";
const socket = (port) => ({
  url: new URL("ws://127.0.0.1:" + port),
  wsClientOptions: { origin },
});

async function port() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const value = s.address().port;
  s.close();
  return value;
}

const diagnostics = { sqliteLocks: 0, staleSignals: 0, closedConnections: 0 };
function countDiagnostics(data) {
  const line = data.toString();
  diagnostics.sqliteLocks += (line.match(/database is locked/g) || []).length;
  diagnostics.staleSignals += (line.match(/stale signal/g) || []).length;
  diagnostics.closedConnections += (
    line.match(/Connection closed by remote/g) || []
  ).length;
  if (process.env.HC01_VERBOSE) process.stderr.write(data);
}
function launch(binary, args, password = "") {
  const proc = spawn(binary, args, {
    env: { ...process.env, RUST_LOG: "error" },
  });
  children.add(proc);
  proc.stdin.end(password);
  proc.stdout.on("data", countDiagnostics);
  proc.stderr.on("data", countDiagnostics);
  proc.once("exit", () => children.delete(proc));
  return proc;
}

async function stop(proc) {
  if (!children.has(proc)) return;
  const done = once(proc, "exit");
  proc.kill("SIGTERM");
  const timeout = setTimeout(() => proc.kill("SIGKILL"), 5000);
  await done;
  clearTimeout(timeout);
}

export async function cleanup() {
  await Promise.all([...children].map(stop));
  console.log("Local runtime diagnostic matches", diagnostics);
  rmSync(root, { recursive: true, force: true });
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
export async function network() {
  const p = await port();
  endpoint = "http://127.0.0.1:" + p;
  const srv = launch("kitsune2-bootstrap-srv-iroh-relay", [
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
  password = randomUUID();
  signals = [];
  constructor(name) {
    this.dir = resolve(root, name);
    mkdirSync(this.dir);
  }
  async start() {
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
      "holochain",
      ["--piped", "--config-path", config],
      this.password,
    );
    this.admin = await until(async () => {
      if (!children.has(this.proc)) throw Error("conductor exited");
      return AdminWebsocket.connect(socket(adminPort)).catch(() => false);
    }, "admin unavailable");
  }
  async install(authority) {
    const info = await this.admin.installApp({
      installed_app_id,
      agent_key: this.key,
      network_seed: seed,
      source: { type: "path", value: resolve("bundle/hc01.happ") },
      roles_settings: {
        market: {
          type: "provisioned",
          value: { modifiers: { properties: { authority: [...authority] } } },
        },
      },
    });
    this.key = info.agent_pub_key;
    await this.admin.enableApp({ installed_app_id });
    [this.cell] = await this.admin.listCellIds();
    await this.admin.authorizeSigningCredentials(this.cell);
    await this.connect();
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
    await this.app.client.close();
    await this.admin.client.close();
    await stop(this.proc);
  }
  call(fn_name, payload = null) {
    return this.app.callZome({
      role_name: "market",
      zome_name: "rides",
      fn_name,
      payload,
    });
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
}
