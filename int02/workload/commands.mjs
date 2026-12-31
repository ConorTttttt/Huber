// Checks that every command the witness decided was signed by its own participant, without
// the Rust or zome code that wrote and checked it first. Names faults, never content.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { digest as sha, signed } from "./evidence.mjs";

const drivers = [1, 4, 5];
const allowed = {
  passenger: ["Request", "Cancel", "Verify", "Acknowledge", "Dispute"],
  driver: [
    "Available",
    "Away",
    "Accept",
    "Decline",
    "Approach",
    "Arrive",
    "Start",
    "Progress",
    "Report",
  ],
};
// One accepted command for each, by this person, or a completed ride was not agreed.
const steps = [
  ["Request", "passenger"],
  ["Accept", "driver"],
  ["Sign", "passenger"],
  ["Sign", "driver"],
  ["Retain", "passenger"],
  ["Retain", "driver"],
  ["Approach", "driver"],
  ["Arrive", "driver"],
  ["Verify", "passenger"],
  ["Start", "driver"],
  ["Progress", "driver"],
  ["Report", "driver"],
  ["Acknowledge", "passenger"],
];
const uuid = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const parse = (text) => {
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : undefined;
  } catch {}
};

function command(row, rows, { epoch, market, marketplace, agents }) {
  const c = parse(row.command);
  if (!c) return { problems: ["command-schema"] };
  const problems = [];
  const wrong = (name, bad) => bad && problems.push(name);
  // Undefined fields are left out, exactly as the signed form leaves them out.
  const canonical = JSON.stringify({
    id: c.id,
    actor: c.actor,
    request: c.request,
    revision: c.revision,
    action: c.action,
    epoch: c.epoch,
    market: c.market,
    expiry: c.expiry,
    driver: c.driver,
    signature: c.signature,
    route: c.route ?? null,
    quote_digest: c.quote_digest ?? null,
  });
  wrong("command-bytes", canonical !== row.command);
  const hash = sha(row.command);
  wrong("command-digest", row.digest !== hash);
  wrong("command-epoch", c.epoch !== epoch);
  wrong("command-market", c.market !== market);
  const role = drivers.includes(c.actor) ? "driver" : "passenger";
  wrong(
    "command-role",
    !agents.has(c.actor) ||
      !["Sign", "Retain", ...allowed[role]].includes(c.action),
  );
  const form =
    c.action === "Retain"
      ? `retain-${c.actor}-[0-9a-f]{64}`
      : `${c.actor}-${uuid}`;
  wrong(
    "command-id",
    c.id !== row.id || !new RegExp(`^${form}$`).test(String(row.id)),
  );
  const result = parse(row.result);
  const known =
    result?.event === "Outcome" &&
    result.id === row.id &&
    (result.error === null || typeof result.error === "string");
  wrong("result", !known);

  wrong("no-signature", !rows.length);
  wrong("repeated-signature", rows.length > 1);
  for (const { statement, signature } of rows) {
    const s = parse(statement) ?? {};
    const expected = {
      domain: "huber.command",
      version: 1,
      marketplace,
      participant: c.actor,
      agent_version: 1,
      role,
      id: row.id,
      command: hash,
    };
    const differ = Object.keys(expected).filter((k) => s[k] !== expected[k]);
    for (const k of differ) problems.push("statement-" + k);
    wrong(
      "statement-bytes",
      !differ.length && statement !== JSON.stringify(expected),
    );
    wrong(
      "signature",
      !signed(
        agents.get(c.actor),
        JSON.stringify(["huber.proof", 1, "agent", sha(String(statement))]),
        signature,
      ),
    );
  }
  return { c, accepted: known && result.error === null, problems };
}

// `trust` is { epoch, market, marketplace, agents }, with each agent key taken from its
// conductor. `rides` are the completed ones, as { request, passenger, driver }.
export function checkCommands({ outcomes, authorship }, trust, rides) {
  const problems = {};
  const note = (name) => (problems[name] = (problems[name] ?? 0) + 1);
  const accepted = [];
  let verified = 0;
  for (const row of outcomes) {
    const r = command(
      row,
      authorship.filter((a) => a.command === row.id),
      trust,
    );
    r.problems.forEach(note);
    if (!r.problems.length) verified++;
    if (r.accepted) accepted.push(r.c);
  }
  const ids = new Set(outcomes.map((o) => o.id));
  for (const a of authorship)
    if (!ids.has(a.command)) note("signature-without-command");
  for (const ride of rides) {
    const taken = accepted.filter(
      (c) =>
        c.request === ride.request && !["Available", "Away"].includes(c.action),
    );
    for (const [action, role] of steps) {
      const n = taken.filter(
        (c) => c.action === action && c.actor === ride[role],
      ).length;
      if (!n) note("missing-step");
      if (n > 1) note("repeated-step");
    }
    for (const c of taken)
      if (!steps.some(([a, role]) => c.action === a && c.actor === ride[role]))
        note("unexpected-step");
  }
  return {
    decided: outcomes.length,
    accepted: accepted.length,
    verified,
    completedRides: rides.length,
    problems,
  };
}

// Throws if the store is missing or cannot be read.
export function readCommands(home) {
  const db = new DatabaseSync(join(home, "witness.sqlite"), { readOnly: true });
  try {
    db.exec("BEGIN");
    return {
      outcomes: db
        .prepare(
          "SELECT id, lower(hex(digest)) AS digest, command, result FROM outcomes",
        )
        .all(),
      authorship: db
        .prepare("SELECT command, statement, signature FROM authorship")
        .all(),
    };
  } finally {
    db.close();
  }
}
// What the marketplace was founded with, from the file written before its store existed.
export function founded(home) {
  const { epoch, genesis } = JSON.parse(
    readFileSync(join(home, "founding"), "utf8"),
  );
  return {
    epoch,
    market: JSON.parse(genesis).market,
    marketplace: sha(genesis),
  };
}
