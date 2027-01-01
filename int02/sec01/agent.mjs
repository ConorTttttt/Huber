import { createServer } from "node:http";
import { request as https } from "node:https";
import { unlinkSync, existsSync, readFileSync } from "node:fs";
import { read, credential, publish } from "./device.mjs";
import { Sessions, deny, body } from "./session.mjs";
const slot = Number(process.env.SEC01_SLOT);
if (![1, 2, 3, 4, 5].includes(slot)) deny();
const { cert: marketCert } = JSON.parse(read("market"));
const trust = JSON.parse(read("witness"));
process.env.SEC01_PUBLIC = trust.authority;
process.env.SEC01_NETWORK = trust.network;
const device = credential("slot" + slot);
const { Agent, network, cleanup, metrics, canaries, cleanLogs } =
  await import("../runtime.mjs");
const { request } = await import("../participant.mjs");
const { Floor, proven } = await import("../floor.mjs");
const agent = new Agent("cell");
agent.trust = trust;
// Kept outside the cell, so a vault backup or rotation never carries or lowers it.
const floor = new Floor("/state/floor.json", trust);
if (!existsSync("/state/public") && !floor.exists) floor.create();
floor.show();
const sessions = new Sessions(slot);
const reset = () => publish("pair", sessions.reset());
const marker = "SEC01-place-" + slot + "-synthetic";
canaries.push(marker);
async function market(path, command, ask) {
  return new Promise((resolve, reject) => {
    const req = https(
      {
        host: "market",
        port: 4443,
        ...device,
        ca: marketCert,
        agent: false,
        method: "POST",
        minVersion: "TLSv1.3",
      },
      (res) => {
        let data = "";
        res.on("data", (part) => (data += part));
        res.on("end", () => {
          // End this pairing when Market explicitly withdraws access.
          if (res.statusCode === 403) reset();
          if (res.statusCode !== 200)
            return reject(
              Object.assign(Error("Market unavailable"), {
                status: res.statusCode,
              }),
            );
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.setTimeout(6000, () => req.destroy(Error("Timeout")));
    req.on("error", reject);
    req.end(
      JSON.stringify({ slot, market: 1, agent: agent.raw, path, command, ask }),
    );
  });
}
let queue = Promise.resolve();
async function serve(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const origin = req.headers.origin;
  if (origin !== "http://127.0.0.1:3000") return res.writeHead(403).end();
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  try {
    if (req.method !== "POST" || !req.url.startsWith("/v1/")) deny();
    const path = req.url.slice(4),
      raw = await body(req);
    const guard = () => sessions.check(req.headers.authorization);
    const job = queue.then(async () => {
      if (path === "login") {
        const { code, actor, market: region } = JSON.parse(raw);
        const token = sessions.login(code, actor, region);
        unlinkSync("/state/pair");
        await market("check");
        sessions.check("Bearer " + token);
        return { version: 1, token };
      }
      guard();
      if (path === "logout") {
        reset();
        return { version: 1 };
      }
      const result = await request(
        agent,
        slot,
        path,
        raw,
        proven(floor, slot, async (p, c, ask) => {
          guard();
          return market(p, c, ask);
        }),
        guard,
      );
      guard();
      return result;
    });
    queue = job.catch(() => {});
    res.end(JSON.stringify(await job));
  } catch (e) {
    if (e.conflict) console.error("History conflict", e.message);
    res.writeHead(e.status === 403 ? 403 : 503).end();
  }
}
async function report() {
  const { integration_dump: ops, source_chain_dump: chain } =
    await agent.dump();
  const records = chain.records.filter((r) => r.action.data.entry_type?.App);
  const markers = [marker, "lan-station", "lan-uni"];
  const leak = (v) =>
    typeof v === "string" || v instanceof Uint8Array
      ? markers.some((m) => Buffer.from(v).includes(m))
      : v && typeof v === "object"
        ? Array.isArray(v) && v.every(Number.isInteger)
          ? leak(Buffer.from(v))
          : Object.values(v).some(leak)
        : false;
  const safe =
    cleanLogs() &&
    !leak(readFileSync("/state/runtime.log")) &&
    !leak(ops) &&
    !leak(chain) &&
    !agent.signals.length &&
    (!existsSync(agent.vaultPath) || !leak(readFileSync(agent.vaultPath)));
  console.log(
    "inspection",
    JSON.stringify({
      safe,
      records: records.length,
      ops: ops.integrated.length,
      agents: (await agent.admin.agentInfo({ dna_hashes: null })).length,
      rss: readFileSync("/proc/" + agent.proc.pid + "/status", "utf8").match(
        /VmRSS:.*/,
      )?.[0],
      metrics,
    }),
  );
}
process.on("SIGUSR2", reset);
process.on("SIGHUP", () =>
  report().catch(() => console.error("Inspection failed")),
);
process.on("SIGTERM", async () => {
  await cleanup();
  process.exit();
});
await network();
await agent.start();
await agent.install();
if (
  existsSync("/state/public") &&
  JSON.parse(read("public")).agent !== agent.raw
)
  throw Error("Unexpected agent succession");
publish(
  "public",
  JSON.stringify({ agent: agent.raw, cert: device.cert, slot, market: 1 }),
);
reset();
createServer(serve).listen(4320, "0.0.0.0", () => console.log("ready", slot));
