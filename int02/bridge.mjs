// Loopback only. Browser requests never select a conductor by an untrusted actor ID.
import { request } from "./participant.mjs";
export { vault } from "./participant.mjs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { once } from "node:events";
import {
  Agent,
  authoritySeed,
  cleanup,
  measure,
  network,
  root,
  sync,
} from "./runtime.mjs";

export const agents = new Map();
let worker, lines, server;
let pending = Promise.resolve();
const slots = [1, 2, 3, 4, 5];
export async function startMarket() {
  worker = spawn(resolve("../target/debug/int01"), ["--int02"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
  worker.stdin.on("error", () => {});
  worker.stdin.write(
    JSON.stringify([
      resolve(root, "market.sqlite"),
      slots.map((i) => agents.get(i).raw),
      authoritySeed,
    ]) + "\n",
  );
  if ((await lines.next()).value !== "true")
    throw Error("Market binding failed");
}
export async function stopMarket() {
  if (worker && worker.exitCode === null && !worker.signalCode) {
    const exit = once(worker, "exit");
    worker.kill("SIGKILL");
    await exit;
  }
}
export function market(path, command) {
  const job = pending.then(async () => {
    if (worker.exitCode !== null || worker.signalCode) throw Error("offline");
    worker.stdin.write(
      JSON.stringify(["/v1/" + path, command ? JSON.stringify(command) : ""]) +
        "\n",
    );
    const reply = JSON.parse((await lines.next()).value);
    if (!reply) throw Error("unavailable");
    return reply;
  });
  pending = job.catch(() => {});
  return job;
}

export async function restart(id) {
  const agent = agents.get(id);
  const key = agent.raw;
  const start = performance.now();
  await agent.start();
  await agent.install();
  if (agent.raw !== key) {
    agent.online = false;
    throw Error("Agent changed");
  }
  measure("restart", start);
}

const reject = () => {
  throw Object.assign(Error("Rejected"), { status: 403 });
};
async function serve(req, res) {
  const origin = req.headers.origin;
  if (
    origin &&
    !["http://localhost:3000", "http://127.0.0.1:3000"].includes(origin)
  ) {
    res.writeHead(403).end();
    return;
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  try {
    const actor = slots.find(
      (i) => req.headers.authorization === "Bearer " + agents.get(i).token,
    );
    if (!actor || req.method !== "POST" || !req.url.startsWith("/v1/"))
      reject();
    const agent = agents.get(actor);
    if (!agent.online) {
      res.writeHead(503).end();
      return;
    }
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8192) reject();
    }
    const job = (agent.queue ?? Promise.resolve()).then(() =>
      request(agent, actor, req.url.slice(4), body, market),
    );
    agent.queue = job.catch(() => {});
    const result = await job;
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify(result));
  } catch (err) {
    res.writeHead(err.status === 403 ? 403 : 503).end();
  }
}
export async function boot(isolated = false) {
  await network();
  for (const i of slots) {
    if (isolated && i !== 1) await network();
    const agent = new Agent(String(i));
    agents.set(i, agent);
    await agent.start();
    await agent.install();
    console.log("Connected actor", i);
  }
  if (!isolated) await sync([...agents.values()]);
  await startMarket();
  server = createServer(serve);
  server.listen(4318, "127.0.0.1");
  await once(server, "listening");
  console.log("INT-02 ready on loopback 4318");
}
export async function shutdown() {
  server?.close();
  await stopMarket();
  await cleanup();
}
