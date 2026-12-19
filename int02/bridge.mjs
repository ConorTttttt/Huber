// Loopback only. Browser requests never select a conductor by an untrusted actor ID.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { once } from "node:events";
import {
  Agent,
  authoritySeed,
  canaries,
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

export function vault(agent, trip) {
  const e = trip.agreement.evidence;
  const result = spawnSync(
    "python3",
    ["vault.py", resolve(agent.dir, "private.db")],
    {
      input: JSON.stringify({
        key: agent.vaultKey,
        id: JSON.parse(e.terms).reservation,
        body: { evidence: e, route: trip.route, synthetic: canaries },
      }),
      encoding: "utf8",
      timeout: 5000,
    },
  );
  if (result.status !== 0) throw Error("Vault unavailable");
  return result.stdout.trim();
}

async function reconcile(agent, actor, s, t) {
  const a = t.agreement;
  if (!a) return;
  const e = a.evidence;
  const bytes = JSON.stringify(e);
  if (e && agent.seen.get(t.agreement_digest) !== bytes) {
    try {
      const start = performance.now();
      const digest = await agent.call("verify", e);
      if (digest !== t.agreement_digest) throw Error("Digest mismatch");
      measure("verify", start);
      const recording = performance.now();
      vault(agent, t);
      const signature = await agent.call("retain", e);
      if (!a.retained) {
        const result = await market("command", {
          actor,
          action: "Retain",
          id: "retain-" + actor + "-" + digest,
          signature,
          market: s.market,
          epoch: s.epoch,
          request: t.terms.request,
          revision: 5,
          expiry: t.terms.deadline,
        });
        if (result.error) throw Error("Archive rejected");
      }
      agent.seen.set(digest, bytes);
      measure("record", recording);
    } catch (err) {
      t.phase = "Recording";
      t.steps = [];
      t.offline = false;
      a.established = false;
      a.failure =
        String(err).includes("signature") || String(err).includes("mismatch")
          ? "Verification failed"
          : "Recovery pending";
    }
  }
  a.verified = !!e && agent.seen.get(t.agreement_digest) === bytes;
  delete a.terms;
  delete a.evidence;
}

const uuid = /^[0-9a-f-]{36}$/;
const reject = () => {
  throw Object.assign(Error("Rejected"), { status: 403 });
};
function summary(result, id) {
  return { version: 1, event: result.event, id, error: result.error };
}
async function request(agent, actor, path, body) {
  if (!agent.online) throw Error("Agent unavailable");
  if (path.startsWith("status/")) {
    const [, id, place, ...extra] = path.split("/");
    if (
      id !== String(actor) ||
      extra.length ||
      (place && !/^lan-[a-z-]+$/.test(place))
    )
      reject();
    const s = await market(path);
    for (const t of s.trips) await reconcile(agent, actor, s, t);
    return { ...s, agent: agent.raw };
  }
  if (path.startsWith("outcome/")) {
    const id = path.slice(8);
    if (!uuid.test(id)) reject();
    return summary(await market("outcome/" + actor + "-" + id), id);
  }
  if (path !== "command") reject();
  const c = JSON.parse(body);
  if (
    c.actor !== actor ||
    !uuid.test(c.id) ||
    "signature" in c ||
    c.action === "Retain"
  )
    reject();
  const id = c.id;
  c.id = actor + "-" + id;
  if (c.action === "Sign") {
    const s = await market("status/" + actor);
    const t = s.trips.find((t) => t.terms.request === c.request);
    if (
      !t?.agreement ||
      t.phase !== "ReservationPending" ||
      c.digest !== t.agreement_digest ||
      c.revision !== t.revision ||
      c.epoch !== s.epoch ||
      c.market !== s.market
    ) {
      return summary({ event: "Outcome", error: "Stale" }, id);
    }
    delete c.digest;
    const start = performance.now();
    c.signature = await agent.call("consent", t.agreement.terms);
    measure("consent", start);
  }
  const start = performance.now();
  const result = await market("command", c);
  if (c.action === "Accept" && !result.error) measure("prepare", start);
  return summary(result, id);
}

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
      request(agent, actor, req.url.slice(4), body),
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
