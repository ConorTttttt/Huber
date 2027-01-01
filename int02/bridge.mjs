// Loopback only. Browser requests never select a conductor by an untrusted actor ID.
import { request } from "./participant.mjs";
export { vault } from "./participant.mjs";
import { charter, front, publicKey, sha256 } from "./authority.mjs";
import { Floor, proven } from "./floor.mjs";
import { found, open } from "./witness.mjs";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { once } from "node:events";
import {
  Agent,
  authoritySeed,
  cleanup,
  measure,
  network,
  random,
  root,
  sync,
} from "./runtime.mjs";

export const agents = new Map();
let witness, server;
const slots = [1, 2, 3, 4, 5];
const store = resolve(root, "witness.sqlite");
const founding = resolve(root, "founding");
/// Runs once for each state directory. A store that later goes missing is never replaced.
function foundOnce() {
  const first = !existsSync(founding);
  if (first) {
    const heads = random();
    const made = { heads, epoch: Date.now(), ...charter(authoritySeed, heads) };
    writeFileSync(founding, JSON.stringify(made), { flag: "wx", mode: 0o600 });
    const { epoch, genesis, roster, policy } = made;
    const keys = slots.map((i) => agents.get(i).raw);
    found(config(heads), { epoch, agents: keys, genesis, roster, policy });
  }
  const { epoch, genesis, heads } = JSON.parse(readFileSync(founding, "utf8"));
  const trust = {
    epoch,
    marketplace: sha256(genesis),
    witness: publicKey(heads),
    key_version: 1,
  };
  for (const [i, agent] of agents) {
    agent.trust = trust;
    agent.floor = new Floor(floorPath(i), trust);
    if (first) agent.floor.create();
    agent.floor.show();
  }
}
// Beside each participant's vault, not with the witness. One host still holds both here.
const floorPath = (i) => resolve(root, String(i), "floor.json");
const config = (heads) => ({
  path: store,
  receipts: authoritySeed,
  heads,
  key_version: 1,
});
export async function startMarket() {
  witness = await open(config(JSON.parse(readFileSync(founding)).heads));
}
export const stopMarket = async () => witness?.stop();
/// What a relay sees. Participants use it only through `proven`.
export const market = front((request) => witness.rpc(request));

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
      request(
        agent,
        actor,
        req.url.slice(4),
        body,
        proven(agent.floor, actor, market),
      ),
    );
    agent.queue = job.catch(() => {});
    const result = await job;
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify(result));
  } catch (err) {
    if (err.conflict) console.error("History conflict", err.message);
    res.writeHead(err.status === 403 ? 403 : 503).end();
  }
}
export async function boot(isolated = false) {
  // Before any conductor opens: an older directory's bookings are not known here.
  if (existsSync(resolve(root, "market.sqlite")))
    throw Error("Use fresh state");
  if (existsSync(founding) && !slots.every((i) => existsSync(floorPath(i))))
    throw Error("Missing history floor");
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
  foundOnce();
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
