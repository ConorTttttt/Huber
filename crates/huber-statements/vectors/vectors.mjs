// Independent reference for the statement bytes. Shares no code with the Rust crate.
//   node vectors.mjs          check that v1.json is exactly what this file produces
//   node vectors.mjs --write  regenerate it after an intended format change
// Synthetic test keys only: every seed is SHA-256("huber-test/<name>"). Never use them elsewhere.
import assert from "node:assert/strict";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const sha = (x) => createHash("sha256").update(x).digest("hex");
const seed = (name) => sha("huber-test/" + name);
const secret = (name) =>
  createPrivateKey({
    key: Buffer.from("302e020100300506032b657004220420" + seed(name), "hex"),
    format: "der",
    type: "pkcs8",
  });
const pub = (name) =>
  createPublicKey(secret(name))
    .export({ type: "spki", format: "der" })
    .subarray(-32)
    .toString("hex");
const json = JSON.stringify;
const D = (value) => sha(typeof value === "string" ? value : json(value));
const raw = (name, line) => {
  const signature = sign(null, Buffer.from(line), secret(name));
  assert(
    verify(null, Buffer.from(line), createPublicKey(secret(name)), signature),
  );
  return signature.toString("hex");
};
const proof = (name, signer, s) =>
  raw(name, json(["huber.proof", 1, signer, D(s)]));
const approve = (name, s, domain = s.domain) => ({
  key: pub(name),
  signature: raw(name, json(["huber.approve", 1, domain, D(s)])),
});
const certs = JSON.parse(
  readFileSync(new URL("certificates.json", import.meta.url)),
);
const print = (name) => sha(Buffer.from(certs[name], "hex"));

// Context. Genesis and roster are the published SEC-02 design examples.
const NOW = 1799999000,
  LATER = 1800000000;
const members = [
  ["approver-1", "p1", "o1", ["enrol", "resolve"]],
  ["approver-2", "p2", "o2", ["resolve", "roster"]],
  ["approver-3", "p3", "o1", ["succeed", "roster"]],
].map(([name, person, organisation, duties]) => ({
  key: pub(name),
  person,
  organisation,
  duties,
}));
// Admission by one approver is the accepted rule. The replacement rule is synthetic.
const rule = (action, approvals = 1, organisations = 1, support = null) => ({
  action,
  with: support,
  approvals,
  organisations,
});
const policyOf = (...rules) => ({ domain: "huber.policy", version: 1, rules });
const policy = policyOf(rule("admit"), rule("replace-device"));
const genesis = {
  domain: "huber.genesis",
  version: 1,
  market: 1,
  authority: pub("market"),
  witness: pub("witness"),
  members: D(members),
  policy: D(policy),
  salt: "878b2635bc6c1ebae641bd670f1583f01a33c8fd4f478cfdb3554395eb582fa7",
};
const marketplace = D(genesis);
const roster = {
  domain: "huber.roster",
  version: 1,
  marketplace,
  sequence: 1,
  previous: "0".repeat(64),
  members,
  policy: D(policy),
};
const dna = "6a125e94876d088b0debe8ff4e8e2d49d294bb1abce34028787189f0d685f45f";
const challenge = sha("huber-test/challenge");
const other = sha("huber-test/another");
// The same Market number and people, but a different marketplace.
const genesis2 = { ...genesis, salt: other };
const roster2 = { ...roster, marketplace: D(genesis2) };
const bind = (role, participant) => ({
  marketplace,
  participant,
  role,
  agent_version: 1,
  agent: pub(role),
  recovery: role === "passenger" ? pub("recovery") : null,
});
const given = {
  genesis: json(genesis),
  roster: json(roster),
  policy: json(policy),
  binding: bind("passenger", 2),
  epoch: 7,
  now: NOW,
  dna,
  challenge,
  sequence: 1,
  current: certs["passenger-device-1"],
  barred: [],
};
const DRIVER = { binding: bind("driver", 1) };

const cases = [];
const add = (kind, name, envelope, expect = "ok", context = {}) => {
  assert(!cases.some((c) => c.kind === kind && c.name === name), name);
  cases.push({ kind, name, expect, given: context, envelope });
};

// ---- Ride commands, in the exact field order of int01's Command.
const uuid = "3f2a6c1e-0b7d-4e58-9a41-5c6d7e8f9012";
const quote = sha("huber-test/quote");
const agreement = sha("huber-test/agreement");
const command = (action, x = {}) => {
  const actor = x.actor ?? 2;
  const presence = action === "Available" || action === "Away";
  const c = {
    id:
      action === "Retain" ? `retain-${actor}-${agreement}` : `${actor}-${uuid}`,
    actor,
    request: presence ? 0 : 42,
    revision: presence || action === "Request" ? 0 : 5,
    action,
    epoch: 7,
    market: 1,
    expiry: NOW + 60,
    ...(action === "Request" ? { driver: 1 } : {}),
    ...(action === "Sign" || action === "Retain"
      ? {
          signature: raw(
            actor === 1 ? "driver" : "passenger",
            json(["huber.consent", 2, "synthetic", agreement]),
          ),
        }
      : {}),
    route: action === "Request" ? ["lan-station", "lan-uni"] : null,
    quote_digest: quote,
  };
  for (const [key, value] of Object.entries(x)) {
    assert(key in c, key);
    c[key] = value;
  }
  return c;
};
const authorship = (c, x = {}) => {
  const text = typeof c === "string" ? c : json(c);
  const { id, actor } = JSON.parse(text);
  return {
    domain: "huber.command",
    version: 1,
    marketplace,
    participant: actor,
    agent_version: 1,
    role: actor === 1 ? "driver" : "passenger",
    id,
    command: D(text),
    ...x,
  };
};
const signed = (c, x = {}, by, signer = "agent") => {
  const s = authorship(c, x);
  return {
    command: typeof c === "string" ? c : json(c),
    statement: json(s),
    signature: proof(by ?? s.role, signer, s),
  };
};
const PASSENGER_ONLY = [
  "Request",
  "Cancel",
  "Verify",
  "Acknowledge",
  "Dispute",
];
const DRIVER_ONLY = [
  "Available",
  "Away",
  "Accept",
  "Decline",
  "Approach",
  "Arrive",
  "Start",
  "Progress",
  "Report",
];
for (const a of [...PASSENGER_ONLY, "Sign", "Retain"])
  add("command", `passenger ${a}`, signed(command(a)));
for (const a of [...DRIVER_ONLY, "Sign", "Retain"])
  add("command", `driver ${a}`, signed(command(a, { actor: 1 })), "ok", DRIVER);
// Correctly signed by the wrong role, so only the role rule can refuse them.
for (const a of DRIVER_ONLY)
  add("command", `passenger signs ${a}`, signed(command(a)), "Role");
for (const a of PASSENGER_ONLY)
  add(
    "command",
    `driver signs ${a}`,
    signed(command(a, { actor: 1 })),
    "Role",
    DRIVER,
  );

const ack = command("Acknowledge");
const good = signed(ack);
const bad = (name, envelope, expect, context) =>
  add("command", name, envelope, expect, context);
bad(
  "driver key signs as the passenger",
  signed(ack, {}, "driver"),
  "Signature",
);
bad(
  "market key signs as the passenger",
  signed(ack, {}, "market"),
  "Signature",
);
bad(
  "approver key signs as the passenger",
  signed(ack, {}, "approver-1"),
  "Signature",
);
bad(
  "device key signs a command",
  signed(ack, {}, "passenger-device-1", "device"),
  "Signature",
);
bad(
  "agent key signs a transport line",
  signed(ack, {}, "passenger", "device"),
  "Signature",
);
bad(
  "valid passenger command under the driver binding",
  good,
  "Participant",
  DRIVER,
);
bad(
  "role claimed in the statement differs",
  signed(ack, { role: "driver" }, "passenger"),
  "Role",
);
bad(
  "actor inside the command differs",
  signed(command("Acknowledge", { actor: 1 }), {
    participant: 2,
    role: "passenger",
  }),
  "Participant",
);
bad(
  "wrong ride",
  { ...good, command: json({ ...ack, request: 43 }) },
  "CommandDigest",
);
bad(
  "wrong revision",
  { ...good, command: json({ ...ack, revision: 6 }) },
  "CommandDigest",
);
bad(
  "wrong action",
  { ...good, command: json({ ...ack, action: "Dispute" }) },
  "CommandDigest",
);
bad(
  "wrong ride with a matching statement",
  { ...signed({ ...ack, request: 43 }), signature: good.signature },
  "Signature",
);
bad(
  "command moved to another ID",
  { ...good, command: json({ ...ack, id: "2-" + uuid.replace("3f", "4f") }) },
  "CommandDigest",
);
bad(
  "statement names another ID",
  signed(ack, { id: "2-" + uuid.replace("3f", "4f") }),
  "CommandId",
);
bad(
  "ID owned by the other participant",
  signed(command("Acknowledge", { id: "1-" + uuid })),
  "CommandId",
);
bad(
  "retention ID of the other participant",
  signed(command("Retain", { id: `retain-1-${agreement}` })),
  "CommandId",
);
bad(
  "ordinary command under a retention ID",
  signed(command("Acknowledge", { id: `retain-2-${agreement}` })),
  "CommandId",
);
bad(
  "wrong marketplace",
  signed(ack, { marketplace: D(genesis2) }),
  "Marketplace",
);
bad("same command replayed at another marketplace", good, "Marketplace", {
  genesis: json(genesis2),
  roster: json(roster2),
});
bad(
  "wrong market number",
  signed(command("Acknowledge", { market: 2 })),
  "Marketplace",
);
bad("replayed after an epoch change", good, "Epoch", { epoch: 8 });
bad("retired key version", good, "KeyVersion", {
  binding: { ...given.binding, agent_version: 2, agent: pub("passenger-2") },
});
bad(
  "new version signed by the old key",
  signed(ack, { agent_version: 2 }),
  "Signature",
  {
    binding: { ...given.binding, agent_version: 2, agent: pub("passenger-2") },
  },
);
bad("expired request", signed(command("Request", { expiry: NOW })), "Expired");
bad(
  "expired cancellation",
  signed(command("Cancel", { expiry: NOW })),
  "Expired",
);
bad(
  "expired and forged",
  signed(command("Cancel", { expiry: NOW }), {}, "driver"),
  "Signature",
);
bad(
  "ride step from an offline queue",
  signed(command("Acknowledge", { expiry: NOW - 600 })),
  "ok",
);
for (const [what, by] of [
  ["consent", ["huber.consent", 2, "passenger", D(authorship(ack))]],
  ["retention", ["huber.retained", 2, "passenger", D(authorship(ack))]],
  ["head", ["huber.head", 1, "committed", D(authorship(ack))]],
  ["approval", ["huber.approve", 1, "huber.command", D(authorship(ack))]],
  ["bare command digest", ["huber.proof", 1, "agent", D(ack)]],
])
  bad(
    `${what} line as authorship`,
    { ...good, signature: raw("passenger", json(by)) },
    "Signature",
  );
bad(
  "session challenge as authorship",
  {
    ...good,
    signature: raw("passenger", "huber.session.v2/" + D(authorship(ack))),
  },
  "Signature",
);
bad(
  "statement signed directly",
  { ...good, signature: raw("passenger", good.statement) },
  "Signature",
);
const enrolLike = { domain: "huber.enrol", version: 1 };
bad(
  "another statement type",
  { ...good, statement: json({ ...authorship(ack), ...enrolLike }) },
  "Malformed",
);
bad("version 2", signed(ack, { version: 2 }), "Malformed");
// The six-field form in the SEC-02 design, before role and ID were added.
{
  const { role, id, ...old } = authorship(ack);
  bad(
    "design draft without role and ID",
    {
      ...good,
      statement: json(old),
      signature: proof("passenger", "agent", old),
    },
    "Malformed",
  );
}

// Ambiguous encodings, each correctly signed over exactly the bytes sent.
const st = good.statement;
const spelled = (text) => ({
  command: good.command,
  statement: text,
  signature: raw("passenger", json(["huber.proof", 1, "agent", D(text)])),
});
for (const [name, text] of [
  ["leading space", " " + st],
  ["trailing newline", st + "\n"],
  ["inner space", st.replace(":1,", ": 1,")],
  ["unknown field", st.replace(/}$/, ',"note":1}')],
  ["missing field", st.replace('"agent_version":1,', "")],
  ["duplicate field", st.replace('"version":1,', '"version":1,"version":1,')],
  [
    "reordered fields",
    st.replace(
      '"domain":"huber.command","version":1',
      '"version":1,"domain":"huber.command"',
    ),
  ],
  ["uppercase hex", st.replace(marketplace, marketplace.toUpperCase())],
  ["escaped character", st.replace("huber.command", "huber.comman\\u0064")],
  ["exponent number", st.replace('"participant":2', '"participant":2e0')],
  ["fraction", st.replace('"participant":2', '"participant":2.0')],
  ["negative zero", st.replace('"participant":2', '"participant":-0')],
  ["string number", st.replace('"participant":2', '"participant":"2"')],
  ["zero participant", st.replace('"participant":2', '"participant":0')],
  [
    "number above 2^53-1",
    st.replace('"participant":2', '"participant":9007199254740992'),
  ],
  ["unknown role", st.replace('"passenger"', '"operator"')],
  ["byte order mark", "\ufeff" + st],
  ["array form", json(Object.values(authorship(ack)))],
])
  bad(`statement: ${name}`, spelled(text), "Malformed");
bad(
  "statement: too large",
  spelled(st.replace(/}$/, " ".repeat(4096) + "}")),
  "TooLarge",
);
const cmd = json(ack);
for (const [name, text] of [
  ["leading space", " " + cmd],
  ["route omitted", cmd.replace('"route":null,', "")],
  ["null signature", cmd.replace('"route":', '"signature":null,"route":')],
  ["duplicate actor", cmd.replace('"actor":2,', '"actor":2,"actor":2,')],
  ["unknown field", cmd.replace(/}$/, ',"note":1}')],
  ["unknown action", cmd.replace("Acknowledge", "Resolve")],
  [
    "signature on an ordinary action",
    cmd.replace('"route":', `"signature":"${"0".repeat(128)}","route":`),
  ],
  [
    "route on an ordinary action",
    cmd.replace('"route":null', '"route":["lan-station","lan-uni"]'),
  ],
  [
    "driver on an ordinary action",
    cmd.replace('"route":', '"driver":1,"route":'),
  ],
  ["no ride", cmd.replace('"request":42', '"request":0')],
])
  bad(`command: ${name}`, signed(text), "Malformed");
bad(
  "command: request without a quote",
  signed(command("Request", { quote_digest: null })),
  "Malformed",
);
bad(
  "command: route to itself",
  signed(command("Request", { route: ["lan-uni", "lan-uni"] })),
  "Malformed",
);
bad(
  "command: consent without a signature",
  signed(json(command("Sign")).replace(/"signature":"[^"]*",/, "")),
  "Malformed",
);

// Signature and key edge cases.
{
  const L = 2n ** 252n + 27742317777372353535851937790883648493n;
  const le = (hex) =>
    BigInt("0x" + Buffer.from(hex, "hex").reverse().toString("hex"));
  const s = (le(good.signature.slice(64)) + L).toString(16).padStart(64, "0");
  bad(
    "scalar not reduced",
    {
      ...good,
      signature:
        good.signature.slice(0, 64) +
        Buffer.from(s, "hex").reverse().toString("hex"),
    },
    "Signature",
  );
  const identity = "01" + "00".repeat(31);
  const weak = (agent) => ({ binding: { ...given.binding, agent } });
  // R = identity and S = 0 satisfies a lax verifier for every message.
  bad(
    "small-order key",
    { ...good, signature: identity + "00".repeat(32) },
    "Key",
    weak(identity),
  );
  // y = p + 3 decodes to the same point as y = 3 in a lax decoder.
  bad(
    "second spelling of a key",
    good,
    "Key",
    weak("f0" + "ff".repeat(30) + "7f"),
  );
  bad("bytes that are not a point", good, "Key", weak("02" + "00".repeat(31)));
  bad(
    "one signature bit flipped",
    {
      ...good,
      signature:
        good.signature.slice(0, -1) +
        (good.signature.endsWith("0") ? "1" : "0"),
    },
    "Signature",
  );
}

// ---- Enrolment.
const enrolment = (x = {}) => ({
  domain: "huber.enrol",
  version: 1,
  marketplace,
  dna,
  purpose: "join",
  participant: null,
  role: "passenger",
  agent: pub("passenger"),
  device: print("passenger-device-1"),
  recovery: pub("recovery"),
  challenge,
  expiry: LATER,
  ...x,
});
const enrol = (s = enrolment(), x = {}, by = {}) => ({
  statement: json(s),
  certificate: certs[by.cert ?? "passenger-device-1"],
  agent: proof(by.agent ?? "passenger", "agent", s),
  device: proof(by.device ?? "passenger-device-1", "device", s),
  recovery: s.recovery ? proof(by.recovery ?? "recovery", "recovery", s) : null,
  ...x,
});
const E = enrol();
add("enrol", "join", E);
add(
  "enrol",
  "join without a recovery key",
  enrol(enrolment({ recovery: null })),
);
add(
  "enrol",
  "succession request",
  enrol(enrolment({ purpose: "succeed", participant: 2 })),
);
add("enrol", "challenge already used or not issued", E, "Challenge", {
  challenge: other,
});
add("enrol", "expired", E, "Expired", { now: LATER });
add("enrol", "last valid second", E, "ok", { now: LATER - 1 });
add("enrol", "another marketplace with the same number", E, "Marketplace", {
  genesis: json(genesis2),
  roster: json(roster2),
});
add("enrol", "another DNA", E, "Dna", { dna: other });
add(
  "enrol",
  "public agent key without its proof",
  enrol(undefined, {}, { agent: "driver" }),
  "Signature",
);
add(
  "enrol",
  "certificate swapped after signing",
  { ...E, certificate: certs["driver-device-1"] },
  "Certificate",
);
{
  const s = enrolment({ device: print("driver-device-1") });
  add(
    "enrol",
    "someone else's certificate, signed by the agent only",
    enrol(s, {}, { cert: "driver-device-1" }),
    "Signature",
  );
  const p = enrolment({ device: print("p256") });
  add(
    "enrol",
    "certificate without an Ed25519 key",
    enrol(p, {}, { cert: "p256" }),
    "Certificate",
  );
  const same = enrolment({ device: print("passenger") });
  add(
    "enrol",
    "one key as both agent and device",
    enrol(same, {}, { cert: "passenger", device: "passenger" }),
    "Key",
  );
  const cut = E.certificate.slice(0, -2);
  add(
    "enrol",
    "truncated certificate",
    { ...E, certificate: cut },
    "Certificate",
  );
  add(
    "enrol",
    "bytes after the certificate",
    { ...E, certificate: E.certificate + "00" },
    "Certificate",
  );
}
add(
  "enrol",
  "recovery key without its proof",
  enrol(undefined, { recovery: null }),
  "Proofs",
);
add(
  "enrol",
  "proof of an unnamed recovery key",
  enrol(enrolment({ recovery: null }), { recovery: E.recovery }),
  "Proofs",
);
add(
  "enrol",
  "agent proof used as the device proof",
  enrol(undefined, { device: E.agent }),
  "Signature",
);
add(
  "enrol",
  "device proof used as the agent proof",
  enrol(undefined, { agent: E.device }),
  "Signature",
);
add(
  "enrol",
  "consent as a possession proof",
  enrol(undefined, {
    agent: raw(
      "passenger",
      json(["huber.consent", 2, "passenger", D(enrolment())]),
    ),
  }),
  "Signature",
);
add(
  "enrol",
  "join naming a participant",
  enrol(enrolment({ participant: 2 })),
  "Malformed",
);
add(
  "enrol",
  "succession naming nobody",
  enrol(enrolment({ purpose: "succeed" })),
  "Malformed",
);

const admission = (s = enrolment(), x = {}) => ({
  domain: "huber.admit",
  version: 1,
  marketplace,
  roster: D(roster),
  enrol: D(s),
  participant: 2,
  expiry: LATER,
  ...x,
});
const admit = (a = admission(), by = "approver-1", e = E) => ({
  enrol: e,
  admit: { statement: json(a), approval: approve(by, a) },
});
add("admit", "one approver", admit());
add(
  "admit",
  "without the enrol duty",
  admit(undefined, "approver-2"),
  "Approver",
);
add(
  "admit",
  "approved by the market key",
  admit(undefined, "market"),
  "Approver",
);
add(
  "admit",
  "approved by the witness",
  admit(undefined, "witness"),
  "Approver",
);
add(
  "admit",
  "approved by the claimant",
  admit(undefined, "passenger"),
  "Approver",
);
add("admit", "approver barred from the case", admit(), "Approver", {
  barred: [pub("approver-1")],
});
add(
  "admit",
  "approver key with a forged signature",
  (() => {
    const x = admit();
    x.admit.approval.signature = approve("driver", admission()).signature;
    return x;
  })(),
  "Signature",
);
add(
  "admit",
  "a different enrolment",
  admit(admission(enrolment({ role: "driver" }))),
  "Enrolment",
);
add(
  "admit",
  "succession treated as an admission",
  (() => {
    const s = enrolment({ purpose: "succeed", participant: 2 });
    return admit(admission(s), "approver-1", enrol(s));
  })(),
  "Enrolment",
);
add(
  "admit",
  "earlier roster",
  admit(admission(undefined, { roster: other })),
  "Roster",
);
add(
  "admit",
  "expired",
  admit(admission(undefined, { expiry: NOW })),
  "Expired",
);
add(
  "admit",
  "approval of another statement type",
  (() => {
    const x = admit();
    x.admit.approval = approve("approver-1", admission(), "huber.resolve");
    return x;
  })(),
  "Signature",
);
{
  const s = enrolment({ agent: pub("approver-2") });
  add(
    "admit",
    "an approver enrols its own key",
    admit(admission(s), "approver-1", enrol(s, {}, { agent: "approver-2" })),
    "Key",
  );
}

// ---- Certificates.
const change = (action, x = {}) => ({
  domain: "huber.device",
  version: 1,
  marketplace,
  participant: 2,
  agent_version: 1,
  action,
  old: print("passenger-device-1"),
  new: print("passenger-device-2"),
  overlap_until: action === "renew" ? NOW + 86400 : 0,
  challenge,
  expiry: LATER,
  ...x,
});
const device = (s, x = {}) => ({
  statement: json(s),
  certificate: certs["passenger-device-2"],
  agent: proof("passenger", "agent", s),
  new: proof("passenger-device-2", "device", s),
  old: s.action === "renew" ? proof("passenger-device-1", "device", s) : null,
  approval: s.action === "replace" ? approve("approver-1", s) : null,
  ...x,
});
const renew = change("renew"),
  replace = change("replace");
add("device", "renewal", device(renew));
add("device", "replacement", device(replace));
add(
  "device",
  "renewal without the old device",
  device(renew, { old: null }),
  "Proofs",
);
add(
  "device",
  "renewal with an approver instead",
  device(renew, { old: null, approval: approve("approver-1", renew) }),
  "Proofs",
);
add(
  "device",
  "renewal with a forged old device",
  device(renew, { old: proof("driver-device-1", "device", renew) }),
  "Signature",
);
add(
  "device",
  "renewal without the agent",
  device(renew, { agent: proof("driver", "agent", renew) }),
  "Signature",
);
add(
  "device",
  "renewal without the new device",
  device(renew, { new: proof("passenger-device-1", "device", renew) }),
  "Signature",
);
add(
  "device",
  "replacement without an approver",
  device(replace, { approval: null }),
  "Proofs",
);
add(
  "device",
  "replacement approved by the participant",
  device(replace, { approval: approve("passenger", replace) }),
  "Approver",
);
add(
  "device",
  "replacement that keeps the exposed key alive",
  device(change("replace", { overlap_until: NOW + 1 })),
  "Malformed",
);
add("device", "not the current certificate", device(renew), "Certificate", {
  current: certs["driver-device-1"],
});
add("device", "challenge already used", device(renew), "Challenge", {
  challenge: other,
});
add("device", "expired", device(renew), "Expired", { now: LATER });
add("device", "another participant", device(renew), "Participant", DRIVER);

// ---- A marketplace whose own policy differs, with everything else re-signed to match it.
const governed = (p) => {
  const g = { ...genesis, policy: D(p) };
  const r = { ...roster, marketplace: D(g), policy: D(p) };
  const names = { marketplace: D(g) };
  return {
    names,
    roster: D(r),
    context: {
      genesis: json(g),
      roster: json(r),
      policy: json(p),
      binding: { ...given.binding, ...names },
    },
  };
};
for (const [name, p, expect] of [
  ["policy with only the admit rule", policyOf(rule("admit")), "ok"],
  ["policy without an admit rule", policyOf(rule("replace-device")), "Policy"],
  ["policy that needs two approvals", policyOf(rule("admit", 2)), "Policy"],
  [
    "admit rule that needs extra evidence",
    policyOf(rule("admit", 1, 1, "recovery")),
    "Policy",
  ],
]) {
  const m = governed(p);
  const s = enrolment(m.names);
  const a = admission(s, { ...m.names, roster: m.roster });
  add("admit", name, admit(a, "approver-1", enrol(s)), expect, m.context);
}
{
  const m = governed(policyOf(rule("admit")));
  add(
    "device",
    "replacement without a policy rule",
    device(change("replace", m.names)),
    "Policy",
    m.context,
  );
  add(
    "device",
    "renewal needs no policy rule",
    device(change("renew", m.names)),
    "ok",
    m.context,
  );
}
// Same members, same marketplace, another policy: the substitution the genesis must stop.
const pins = (g, r, p) => ({
  genesis: json(g),
  roster: json(r),
  policy: json(p),
});
const loose = policyOf(rule("admit"));
add("pin", "founding roster and policy", pins(genesis, roster, policy));
add(
  "pin",
  "founding roster names another policy",
  pins(genesis, { ...roster, policy: D(loose) }, loose),
  "Policy",
);
add(
  "pin",
  "policy text differs from the roster",
  pins(genesis, roster, loose),
  "Policy",
);
add(
  "pin",
  "founding members differ",
  pins(genesis, { ...roster, members: members.slice(1) }, policy),
  "Roster",
);
add(
  "pin",
  "genesis names another policy",
  pins({ ...genesis, policy: D(loose) }, roster, policy),
  "Marketplace",
);
for (const [name, p] of [
  ["policy without rules", policyOf()],
  [
    "policy rules out of order",
    policyOf(rule("replace-device"), rule("admit")),
  ],
  ["policy rule repeated", policyOf(rule("admit"), rule("admit"))],
  ["policy rule needing nobody", policyOf(rule("admit", 0, 0))],
  [
    "policy with more organisations than approvals",
    policyOf(rule("admit", 1, 2)),
  ],
  ["policy for EndedSafely", policyOf(rule("resolve-ended-safely"))],
]) {
  const m = governed(p).context;
  add(
    "pin",
    name,
    { genesis: m.genesis, roster: m.roster, policy: m.policy },
    "Malformed",
  );
}

// ---- Suspension.
const standing = (x = {}) => ({
  domain: "huber.standing",
  version: 1,
  marketplace,
  participant: 2,
  agent_version: 1,
  sequence: 1,
  state: "suspended",
  reason: "reported-lost",
  expiry: LATER,
  ...x,
});
const suspend = (by, s = standing()) => ({ statement: json(s), by });
const S = standing();
add(
  "suspend",
  "by the participant",
  suspend({ agent: proof("passenger", "agent", S) }),
);
add(
  "suspend",
  "by the recovery key",
  suspend({ recovery: proof("recovery", "recovery", S) }),
);
add(
  "suspend",
  "by any approver",
  suspend({ approver: approve("approver-2", S) }),
);
add(
  "suspend",
  "by the other participant",
  suspend({ agent: proof("driver", "agent", S) }),
  "Signature",
);
add(
  "suspend",
  "by a device key",
  suspend({ agent: proof("passenger-device-1", "device", S) }),
  "Signature",
);
add(
  "suspend",
  "by the market receipt key",
  suspend({ approver: approve("market", S) }),
  "Approver",
);
add(
  "suspend",
  "recovery key never enrolled",
  suspend({ recovery: proof("recovery", "recovery", S) }),
  "Key",
  { binding: { ...given.binding, recovery: null } },
);
add(
  "suspend",
  "replayed",
  suspend({ agent: proof("passenger", "agent", S) }),
  "Sequence",
  { sequence: 2 },
);
{
  const active = standing({ state: "active", reason: "reported-lost" });
  add(
    "suspend",
    "reinstatement is not supported",
    suspend({ approver: approve("approver-1", active) }, active),
    "Malformed",
  );
}

// ---- Provisional: who signed, never whether that is enough.
const resolution = (x = {}) => ({
  domain: "huber.resolve",
  version: 1,
  marketplace,
  roster: D(roster),
  epoch: 7,
  request: 42,
  agreement,
  revision: 5,
  phase: "Confirmed",
  decision: "NoStart",
  observed: sha("huber-test/head"),
  case: sha("huber-test/case"),
  expiry: LATER,
  ...x,
});
const R = resolution();
const file = (s, ...names) => ({
  statement: json(s),
  approvals: names.map((n) => approve(n, s)),
});
add("resolve", "two adjudicators", file(R, "approver-1", "approver-2"));
add(
  "resolve",
  "one signer twice",
  file(R, "approver-1", "approver-1"),
  "Approver",
);
add("resolve", "without the resolve duty", file(R, "approver-3"), "Approver");
add("resolve", "by a party", file(R, "driver"), "Approver");
add("resolve", "no approvals", file(R), "Proofs");
add("resolve", "expired", file(R, "approver-1"), "Expired", { now: LATER });
add(
  "resolve",
  "EndedSafely does not exist",
  file(resolution({ decision: "EndedSafely" }), "approver-1"),
  "Malformed",
);
add(
  "resolve",
  "admission approval reused",
  { statement: json(R), approvals: [approve("approver-1", R, "huber.admit")] },
  "Signature",
);
const succession = {
  domain: "huber.succeed",
  version: 1,
  marketplace,
  roster: D(roster),
  participant: 2,
  from_version: 1,
  old_agent: pub("passenger"),
  new_agent: pub("passenger-2"),
  enrol: sha("huber-test/claim"),
  reason: "lost",
  obligations: D([]),
  observed: sha("huber-test/head"),
  case: sha("huber-test/case"),
  expiry: LATER,
};
add("succeed", "one succession approver", file(succession, "approver-3"));
add("succeed", "by an adjudicator", file(succession, "approver-1"), "Approver");
add("succeed", "by the old key", file(succession, "passenger"), "Approver");

const text =
  json({
    note: "Generated by vectors.mjs with synthetic keys. Do not edit.",
    given,
    cases,
  }).replaceAll('{"kind":', '\n{"kind":') + "\n";
const target = new URL("v1.json", import.meta.url);
if (process.argv[2] === "--write") writeFileSync(target, text);
else assert(readFileSync(target, "utf8") === text, "v1.json is out of date");
const ok = cases.filter((c) => c.expect === "ok").length;
console.log(`${ok} accepted and ${cases.length - ok} refused vectors`);
