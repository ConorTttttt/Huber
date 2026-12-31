// What a front end needs to reach the witness, and what an operator needs to found one.
// Nothing here can author a command: that takes a participant's own agent key.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";
const json = JSON.stringify;
export const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const raw = (key) =>
  key.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
export const publicKey = (seed) =>
  raw(
    createPublicKey(
      createPrivateKey({
        key: Buffer.from("302e020100300506032b657004220420" + seed, "hex"),
        type: "pkcs8",
        format: "der",
      }),
    ),
  );

/// The marketplace that every signature names. Its one approver is a placeholder whose private
/// key is never kept, so nobody can be admitted until SEC-02 enrolment founds a real one.
export function charter(receipts, heads) {
  const policy = json({
    domain: "huber.policy",
    version: 1,
    rules: [{ action: "admit", with: null, approvals: 1, organisations: 1 }],
  });
  const members = [
    {
      key: raw(generateKeyPairSync("ed25519").publicKey),
      person: "placeholder",
      organisation: "placeholder",
      duties: ["enrol"],
    },
  ];
  const genesis = json({
    domain: "huber.genesis",
    version: 1,
    market: 1,
    authority: publicKey(receipts),
    witness: publicKey(heads),
    members: sha256(json(members)),
    policy: sha256(policy),
    salt: randomBytes(32).toString("hex"),
  });
  const roster = json({
    domain: "huber.roster",
    version: 1,
    marketplace: sha256(genesis),
    sequence: 1,
    previous: "0".repeat(64),
    members,
    policy: sha256(policy),
  });
  return { genesis, roster, policy };
}

const nonce = () => randomBytes(32).toString("hex");
const denied = () => Object.assign(Error("Denied"), { status: 403 });
function unwrap(reply) {
  if ("ok" in reply) return reply.ok;
  if (reply.reason === "Suspended") throw denied();
  throw Error("Witness refused: " + reply.refused);
}

/// The Market's three paths as witness operations. `rpc` delivers one request and its reply.
export function front(rpc) {
  return async function market(path, signed) {
    const [kind, id, pickup] = path.split("/");
    if (kind === "status")
      return unwrap(await rpc({ op: "status", actor: Number(id), pickup }));
    if (kind === "outcome") {
      const reply = await rpc({ op: "outcome", id, nonce: nonce() });
      if (reply.refused === "Unknown") return { version: 1, event: "Unknown" };
      return JSON.parse(unwrap(reply).evidence.receipt.outcome.result);
    }
    if (kind !== "command") throw denied();
    const { command, statement, signature } = signed;
    const submission = {
      id: JSON.parse(command).id,
      digest: sha256(command),
      command,
      statement,
      signature,
    };
    // Time and other rides move the head too. The same bytes are safe to send again.
    for (let attempt = 0; attempt < 8; attempt++) {
      const { head } = unwrap(await rpc({ op: "head", nonce: nonce() }));
      const expected = {
        sequence: JSON.parse(head).sequence,
        digest: sha256(head),
      };
      const reply = await rpc({
        op: "submit",
        submission: { ...submission, expected },
      });
      if (reply.refused === "Stale") continue;
      const error = {
        Rejected: reply.reason,
        Conflict: "Conflict",
        Malformed: "Invalid",
      }[reply.refused];
      if (error && error !== "Suspended")
        return { version: 1, event: "Outcome", id: submission.id, error };
      return JSON.parse(unwrap(reply).outcome.result);
    }
    throw Error("Witness busy");
  };
}
