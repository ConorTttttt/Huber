// The witness host. Only the pinned Market front end may connect, and only to these operations.
// Who is suspended comes from this host's own policy file, never from a request.
import { createServer } from "node:https";
import { X509Certificate } from "node:crypto";
import { read } from "./device.mjs";
import { body, deny } from "./session.mjs";
import { found, open } from "../witness.mjs";
const { signer, heads, epoch, ...charter } = JSON.parse(read("founding"));
const config = {
  path: "/state/witness.sqlite",
  receipts: signer,
  heads,
  key_version: 1,
};
if (process.argv[2] === "found") {
  const agents = [1, 2, 3, 4, 5].map((slot) => {
    const entry = JSON.parse(read(slot));
    if (entry.slot !== slot || entry.market !== 1) deny();
    return entry.agent;
  });
  found(config, { epoch, agents, ...charter });
  console.log("founded");
  process.exit();
}
const witness = await open(config);
let applied;
async function enforce() {
  const text = read("suspended");
  if (text === applied) return;
  const reply = await witness.rpc({
    op: "standing",
    suspended: JSON.parse(text),
  });
  if (!reply.ok) throw Error("Invalid policy");
  applied = text;
}
await enforce();
// Suspension must also cancel pending rides while nobody is asking.
setInterval(() => enforce().catch(() => console.error("Policy failed")), 1000);
const { cert } = JSON.parse(read("frontend"));
const peer = new X509Certificate(cert).fingerprint256;
const allowed = ["head", "submit", "outcome", "links", "status"];
createServer(
  {
    ...JSON.parse(read("tls")),
    ca: cert,
    requestCert: true,
    rejectUnauthorized: true,
    minVersion: "TLSv1.3",
  },
  async (req, res) => {
    try {
      if (
        req.url !== "/" ||
        req.method !== "POST" ||
        req.socket.getPeerCertificate().fingerprint256 !== peer
      )
        deny();
      const input = JSON.parse(await body(req));
      if (!allowed.includes(input?.op)) deny();
      await enforce();
      res.end(JSON.stringify(await witness.rpc(input)));
    } catch (e) {
      res.writeHead(e.status === 403 ? 403 : 503).end();
    }
  },
).listen(4444, "0.0.0.0", () => console.log("Witness ready"));
