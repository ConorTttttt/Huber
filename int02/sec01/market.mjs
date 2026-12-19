// The authority accepts pinned client certificates, never browser bearers or Lair credentials.
import { createServer } from "node:https";
import { X509Certificate } from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { read } from "./device.mjs";
import { body, deny } from "./session.mjs";
const roster = [1, 2, 3, 4, 5].map((slot) => {
  const entry = JSON.parse(read(slot));
  if (entry.slot !== slot || entry.market !== 1) deny();
  return {
    ...entry,
    fingerprint: new X509Certificate(entry.cert).fingerprint256,
  };
});
if (new Set(roster.map((e) => e.fingerprint)).size !== 5) deny();
const worker = spawn("../target/debug/int01", ["--sec01"], {
  stdio: ["pipe", "pipe", "inherit"],
});
const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
async function rpc(data) {
  worker.stdin.write(JSON.stringify(data) + "\n");
  const result = JSON.parse((await lines.next()).value);
  if (!result) throw Error("Worker failure");
  return result;
}
await rpc(["/state/market.sqlite", roster.map((e) => e.agent), read("signer")]);
function handle(peer, { slot, market, agent, path, command: c }) {
  const device = roster.find((e) => e.fingerprint === peer.fingerprint256);
  const suspended = JSON.parse(read("suspended"));
  if (
    !Array.isArray(suspended) ||
    !suspended.every((x) => [1, 2, 3, 4, 5].includes(x))
  )
    throw Error("Invalid policy");
  if (
    !device ||
    slot !== device.slot ||
    market !== 1 ||
    device.agent !== agent ||
    suspended.includes(slot)
  )
    deny();
  const approved = JSON.parse(read(slot));
  if (
    approved.slot !== slot ||
    approved.market !== market ||
    approved.cert !== device.cert ||
    approved.agent !== agent
  )
    deny();
  if (path === "check") return { version: 1 };
  const id = new RegExp("^" + slot + "-[a-f0-9-]{36}$");
  if (path === "command") {
    if (c?.actor !== slot || c.market !== 1) deny();
    if (
      c.action === "Retain"
        ? !new RegExp("^retain-" + slot + "-[a-f0-9]{64}$").test(c.id)
        : !id.test(c.id)
    )
      deny();
  } else if (
    typeof path !== "string" ||
    !(
      new RegExp("^status/" + slot + "(/lan-[a-z-]+)?$").test(path) ||
      (path.startsWith("outcome/") && id.test(path.slice(8)))
    )
  )
    deny();
  return rpc(["/v1/" + path, c ? JSON.stringify(c) : "", suspended]);
}
let queue = Promise.resolve();
createServer(
  {
    ...JSON.parse(read("tls")),
    ca: roster.map((d) => d.cert),
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: "TLSv1.3",
  },
  async (req, res) => {
    try {
      if (req.url !== "/" || req.method !== "POST") deny();
      const peer = req.socket.getPeerCertificate();
      const input = JSON.parse(await body(req));
      const job = queue.then(() => handle(peer, input));
      queue = job.catch(() => {});
      res.end(JSON.stringify(await job));
    } catch (e) {
      res.writeHead(e.status === 403 ? 403 : 503).end();
    }
  },
).listen(4443, "0.0.0.0", () => console.log("Market ready"));
