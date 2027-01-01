// A replaceable front end. It accepts pinned client certificates, never browser bearers or Lair
// credentials, and relays to the witness. It holds no bookings, no signing key and no fallback:
// what a participant did not sign, it cannot get committed.
import { createServer } from "node:https";
import { X509Certificate } from "node:crypto";
import { existsSync } from "node:fs";
import { read } from "./device.mjs";
import { body, deny } from "./session.mjs";
import { front } from "../authority.mjs";
import { witness } from "./link.mjs";
// An older layout kept bookings here. Dropping it silently would drop its holds.
if (existsSync("/state/market.sqlite")) throw Error("Use fresh state");
const market = front(witness);
const roster = [1, 2, 3, 4, 5].map((slot) => {
  const entry = JSON.parse(read(slot));
  if (entry.slot !== slot || entry.market !== 1) deny();
  return {
    ...entry,
    fingerprint: new X509Certificate(entry.cert).fingerprint256,
  };
});
if (new Set(roster.map((e) => e.fingerprint)).size !== 5) deny();
function handle(peer, input) {
  const { slot, market: number, agent, path, command: signed, ask } = input;
  const device = roster.find((e) => e.fingerprint === peer.fingerprint256);
  if (
    !device ||
    slot !== device.slot ||
    number !== 1 ||
    device.agent !== agent
  )
    deny();
  const approved = JSON.parse(read(slot));
  if (
    approved.slot !== slot ||
    approved.market !== number ||
    approved.cert !== device.cert ||
    approved.agent !== agent
  )
    deny();
  // The witness's evidence passes through unread. The participant checks it.
  const { nonce, after } = ask ?? {};
  if (
    path !== "check" &&
    (typeof nonce !== "string" ||
      !/^[0-9a-f]{64}$/.test(nonce) ||
      !(after === null || (Number.isSafeInteger(after) && after >= 0)))
  )
    deny();
  // The witness refuses a suspended participant.
  if (path === "check")
    return market("status/" + slot).then(() => ({ version: 1 }));
  const id = new RegExp("^" + slot + "-[a-f0-9-]{36}$");
  if (path === "command") {
    // Turns away another slot's traffic early. Consent is the signature the witness checks.
    const c = JSON.parse(signed?.command);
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
  return market(path, signed, { nonce, after });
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
