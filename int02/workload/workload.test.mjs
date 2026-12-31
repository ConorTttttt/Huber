// Synthetic processes and records. No conductor runs here.
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { checkCommands, founded, readCommands } from "./commands.mjs";
import { check, digest, inventory, judge } from "./evidence.mjs";
import { writeReport } from "./report.mjs";
import {
  aggregate,
  conclude,
  distribution,
  exitCode,
  privacyFindings,
  render,
} from "./results.mjs";
import { campaign, plan } from "./run.mjs";
import { names, scenarios } from "./scenarios.mjs";

const temp = () => mkdtempSync(join(tmpdir(), "rel01-test-"));

// Evidence -----------------------------------------------------------------
const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    raw: publicKey
      .export({ type: "spki", format: "der" })
      .subarray(-32)
      .toString("hex"),
    sign: (v) =>
      sign(null, Buffer.from(JSON.stringify(v)), privateKey).toString("hex"),
  };
};
function agreement(change = {}) {
  const [passenger, driver, authority] = [pair(), pair(), pair()];
  const terms = JSON.stringify({
    domain: "huber.ride",
    version: 2,
    market: 1,
    epoch: 7,
    request: 42,
    reservation: "1-7-42",
    passenger: passenger.raw,
    driver: driver.raw,
    quote: "33".repeat(32),
    authority: authority.raw,
    revision: 5,
    expiry: 100,
    outcome: "Confirmed",
    ...change,
  });
  const hash = digest(terms);
  return {
    evidence: {
      terms,
      passenger: passenger.sign(["huber.consent", 2, "passenger", hash]),
      driver: driver.sign(["huber.consent", 2, "driver", hash]),
      seal: authority.sign(["huber.commit", 2, hash, 5, "Confirmed"]),
    },
    expected: {
      epoch: 7,
      request: 42,
      passenger: passenger.raw,
      driver: driver.raw,
      authority: authority.raw,
      digest: hash,
    },
  };
}
test("shares the frozen protocol vector with the Rust test", () => {
  const rust = readFileSync(
    new URL("../protocol/src/lib.rs", import.meta.url),
    "utf8",
  );
  const k = (n) => String(n).repeat(64);
  const terms = `{"domain":"huber.ride","version":2,"market":1,"epoch":7,"request":42,"reservation":"1-7-42","passenger":"${k(1)}","driver":"${k(2)}","quote":"${k(3)}","authority":"${k(4)}","revision":5,"expiry":100,"outcome":"Confirmed"}`;
  assert.ok(rust.includes(`let hash = "${digest(terms)}"`));
});
test("accepts canonical evidence and names each fault", () => {
  const { evidence, expected } = agreement();
  assert.deepEqual(check(evidence, expected), []);
  const swapped = { ...evidence, passenger: evidence.driver };
  assert.deepEqual(check(swapped, expected), ["passenger-signature"]);
  assert.deepEqual(check({ ...evidence, seal: "00" }, expected), [
    "market-seal",
  ]);
  assert.deepEqual(check({ ...evidence, terms: "{" }, expected), ["schema"]);
  assert.ok(
    check(
      { ...evidence, terms: evidence.terms.replace(":100", ": 100") },
      expected,
    ).includes("canonical-bytes"),
  );
  // Correctly signed by everyone, but not what this version of the protocol allows.
  for (const change of [
    { version: 3 },
    { revision: 6 },
    { extra: 1 },
    { quote: "x" },
  ]) {
    const a = agreement(change);
    assert.deepEqual(check(a.evidence, a.expected), ["canonical-bytes"]);
  }
});

test("refuses signatures that only decode to the right bytes", () => {
  const { evidence, expected } = agreement();
  for (const [field, problem] of [
    ["passenger", "passenger-signature"],
    ["driver", "driver-signature"],
    ["seal", "market-seal"],
  ]) {
    const s = evidence[field];
    for (const text of [
      s + "zz",
      s + "0",
      s + "00",
      s + " ",
      s + "\n",
      " " + s,
      s.slice(0, -1),
      s.toUpperCase(),
      "",
      undefined,
      [s],
    ])
      assert.deepEqual(
        check({ ...evidence, [field]: text }, expected),
        [problem],
        `${field} ${JSON.stringify(text)}`,
      );
  }
});
test("refuses evidence with extra fields or no terms", () => {
  const { evidence, expected } = agreement();
  for (const change of [{ note: "x" }, { terms: "null" }, { terms: undefined }])
    assert.deepEqual(check({ ...evidence, ...change }, expected), ["schema"]);
});
test("the inventory covers participants who should hold nothing", () => {
  const found = inventory(
    [1, 2, 3, 4, 5],
    [{ reservation: "1-7-42", evidence: "e", parties: [2, 4] }],
  );
  assert.deepEqual(
    [...found].map(([slot, held]) => [slot, [...held.keys()]]),
    [
      [1, []],
      [2, ["1-7-42"]],
      [3, []],
      [4, ["1-7-42"]],
      [5, []],
    ],
  );
});

const party = (slot, change = {}) => ({
  slot,
  ack: true,
  vault: { rows: 1, matching: 1, other: 0 },
  markers: 1,
  ...change,
});
const audited = (a = party(2), b = party(4), more = {}) => ({
  agreements: [{ problems: [], participants: [a, b] }],
  strayMarkers: 0,
  strayRows: 0,
  vaultsRead: 5,
  chainsRead: 5,
  commands: {
    decided: 16,
    accepted: 16,
    verified: 16,
    completedRides: 1,
    problems: {},
  },
  ...more,
});
const counts = (audit, completed = true) => {
  const { held, lost, duplicate, conflicting, unsettled } = judge(
    audit,
    completed,
  );
  return [held, lost, duplicate, conflicting, unsettled];
};
test("classifies receipts", () => {
  const none = { rows: 0, matching: 0, other: 0 };
  assert.deepEqual(counts(audited()), [2, 0, 0, 0, 0]);
  assert.deepEqual(counts(audited(party(2, { vault: none }))), [1, 1, 0, 0, 0]);
  assert.deepEqual(counts(audited(party(2, { markers: 0 }))), [1, 1, 0, 0, 0]);
  assert.deepEqual(counts(audited(party(2, { ack: false }))), [1, 1, 0, 0, 0]);
  assert.deepEqual(counts(audited(party(2, { markers: 2 }))), [2, 0, 1, 0, 0]);
  const altered = { rows: 1, matching: 0, other: 0 };
  assert.deepEqual(
    counts(audited(party(2, { vault: altered }))),
    [1, 1, 0, 1, 0],
  );
  assert.deepEqual(
    counts(audited(undefined, undefined, { strayMarkers: 1 })),
    [2, 0, 0, 1, 0],
  );
  assert.deepEqual(
    counts(audited(undefined, undefined, { strayRows: 1 })),
    [2, 0, 0, 1, 0],
  );
  // A journey that claims success without any agreement lost both receipts.
  assert.deepEqual(
    counts({ agreements: [], strayMarkers: 0, strayRows: 0 }),
    [0, 2, 0, 0, 0],
  );
});
test("an interrupted journey is unsettled unless the Market says a copy exists", () => {
  const pending = party(2, { ack: false, markers: 0 });
  assert.deepEqual(counts(audited(pending), false), [1, 0, 0, 0, 1]);
  assert.deepEqual(
    counts(audited(party(2, { markers: 0 })), false),
    [1, 1, 0, 0, 0],
  );
});

// Signed commands -----------------------------------------------------------
const sha = digest;
// A store as the witness writes it, for one completed ride by passenger 2 and driver 1.
function store() {
  const keys = new Map([1, 2, 3, 4, 5].map((id) => [id, pair()]));
  const trust = {
    epoch: 7,
    market: 1,
    marketplace: "ab".repeat(32),
    agents: new Map([...keys].map(([id, k]) => [id, k.raw])),
  };
  const outcomes = [];
  const authorship = [];
  const add = (
    actor,
    action,
    { signer = actor, error = null, ...more } = {},
  ) => {
    const n = String(outcomes.length).padStart(12, "0");
    const id =
      action === "Retain"
        ? `retain-${actor}-${"cd".repeat(32)}`
        : `${actor}-00000000-0000-4000-8000-${n}`;
    const command = JSON.stringify({
      id,
      actor,
      request: 42,
      revision: 0,
      action,
      epoch: 7,
      market: 1,
      expiry: 100,
      ...more,
      route: null,
      quote_digest: null,
    });
    const statement = JSON.stringify({
      domain: "huber.command",
      version: 1,
      marketplace: trust.marketplace,
      participant: actor,
      agent_version: 1,
      role: [1, 4, 5].includes(actor) ? "driver" : "passenger",
      id,
      command: sha(command),
    });
    const signature = keys
      .get(signer)
      .sign(["huber.proof", 1, "agent", sha(statement)]);
    outcomes.push({
      id,
      digest: sha(command),
      command,
      result: JSON.stringify({ version: 1, event: "Outcome", id, error }),
    });
    authorship.push({ command: id, statement, signature });
  };
  const ride = [
    [2, "Request"],
    [1, "Accept"],
    [2, "Sign"],
    [1, "Sign"],
    [2, "Retain"],
    [1, "Retain"],
    [1, "Approach"],
    [1, "Arrive"],
    [2, "Verify"],
    [1, "Start"],
    [1, "Progress"],
    [1, "Report"],
    [2, "Acknowledge"],
  ];
  return { trust, outcomes, authorship, add, ride, keys };
}
const rides = [{ request: 42, passenger: 2, driver: 1 }];
function judged(change = () => {}, build = (s) => s.ride) {
  const s = store();
  for (const [actor, action, more] of build(s)) s.add(actor, action, more);
  change(s);
  return checkCommands(s, s.trust, rides);
}
const problems = (...args) => judged(...args).problems;

test("accepts the frozen signed command vectors and refuses the forged ones", () => {
  const { given, cases } = JSON.parse(
    readFileSync(
      new URL("../../crates/huber-statements/vectors/v1.json", import.meta.url),
      "utf8",
    ),
  );
  const agents = new Map([[2, given.binding.agent]]);
  const verdict = ({ envelope: { command, statement, signature } }) => {
    const { id } = JSON.parse(command);
    return checkCommands(
      {
        outcomes: [
          {
            id,
            digest: sha(command),
            command,
            result: JSON.stringify({ event: "Outcome", id, error: null }),
          },
        ],
        authorship: [{ command: id, statement, signature }],
      },
      { epoch: 7, market: 1, marketplace: given.binding.marketplace, agents },
      [],
    ).problems;
  };
  const named = (test) => cases.filter((c) => c.kind === "command" && test(c));
  const good = named(
    (c) => c.expect === "ok" && c.name.startsWith("passenger"),
  );
  assert.equal(good.length, 7);
  for (const c of good) assert.deepEqual(verdict(c), {}, c.name);
  // Cases with their own binding or clock test rules that this check does not have.
  const forged = named(
    (c) =>
      c.expect === "Signature" &&
      !Object.keys(c.given).length &&
      JSON.parse(c.envelope.command).actor === 2,
  );
  assert.ok(forged.length > 10);
  for (const c of forged) assert.ok(verdict(c).signature, c.name);
});
test("accepts a completed ride, with refused commands signed too", () => {
  const r = judged(undefined, (s) => [
    ...s.ride,
    [4, "Available", { request: 0 }],
    [2, "Verify", { error: "Stale" }],
  ]);
  assert.deepEqual(r, {
    decided: 15,
    accepted: 14,
    verified: 15,
    completedRides: 1,
    problems: {},
  });
});
test("names a wrong signer, a missing signature and a moved one", () => {
  const swap = (s, change) => (
    (s.ride[12] = [2, "Acknowledge", change]),
    s.ride
  );
  assert.deepEqual(
    problems(undefined, (s) => swap(s, { signer: 1 })),
    { signature: 1 },
  );
  assert.deepEqual(
    problems((s) => s.authorship.pop()),
    { "no-signature": 1 },
  );
  // Same signer, another of their own commands.
  assert.deepEqual(
    problems((s) => (s.authorship[12].signature = s.authorship[8].signature)),
    { signature: 1 },
  );
  // Statement and signature moved together still belong to the other command.
  assert.deepEqual(
    problems((s) => {
      const { statement, signature } = s.authorship[8];
      Object.assign(s.authorship[12], { statement, signature });
    }),
    { "statement-id": 1, "statement-command": 1 },
  );
  assert.deepEqual(
    problems((s) => (s.authorship[12].signature += "zz")),
    { signature: 1 },
  );
  assert.deepEqual(
    problems((s) => s.authorship.push(s.authorship[0])),
    { "repeated-signature": 1 },
  );
  assert.deepEqual(
    problems((s) => s.authorship.push({ ...s.authorship[0], command: "x" })),
    { "signature-without-command": 1 },
  );
});
test("names a statement that says something else, correctly signed", () => {
  for (const [field, value] of [
    ["domain", "huber.ride"],
    ["version", 2],
    ["marketplace", "00".repeat(32)],
    ["participant", 3],
    ["agent_version", 2],
    ["role", "driver"],
    ["id", "x"],
    ["command", "00".repeat(32)],
  ])
    assert.deepEqual(
      problems((s) => {
        const a = s.authorship[12];
        a.statement = JSON.stringify({
          ...JSON.parse(a.statement),
          [field]: value,
        });
        a.signature = s.keys
          .get(2)
          .sign(["huber.proof", 1, "agent", sha(a.statement)]);
      }),
      { ["statement-" + field]: 1 },
    );
  assert.deepEqual(
    problems((s) => {
      const a = s.authorship[12];
      a.statement += " ";
      a.signature = s.keys
        .get(2)
        .sign(["huber.proof", 1, "agent", sha(a.statement)]);
    }),
    { "statement-bytes": 1 },
  );
});
test("names a stored command that differs from the marketplace or its record", () => {
  assert.deepEqual(
    problems((s) => (s.trust.epoch = 8)),
    { "command-epoch": 13 },
  );
  assert.deepEqual(
    problems((s) => (s.trust.market = 2)),
    { "command-market": 13 },
  );
  assert.deepEqual(
    problems((s) => (s.outcomes[0].digest = "00".repeat(32))),
    { "command-digest": 1 },
  );
  assert.deepEqual(
    problems((s) => (s.outcomes[0].command = "[]"))["command-schema"],
    1,
  );
  // An unreadable result is never counted as an accepted step.
  assert.deepEqual(
    problems((s) => (s.outcomes[0].result = "{}")),
    { result: 1, "missing-step": 1 },
  );
});
test("a completed ride needs each step once, by the right person", () => {
  for (let i = 0; i < 13; i++)
    assert.deepEqual(
      problems(undefined, (s) => s.ride.filter((_, n) => n !== i)),
      { "missing-step": 1 },
    );
  const last = (step) => (s) => [...s.ride.slice(0, 12), step];
  assert.deepEqual(
    problems(undefined, last([2, "Acknowledge", { error: "Stale" }])),
    { "missing-step": 1 },
  );
  // Genuinely signed, by the other passenger and then by the driver.
  assert.deepEqual(problems(undefined, last([3, "Acknowledge"])), {
    "missing-step": 1,
    "unexpected-step": 1,
  });
  assert.deepEqual(problems(undefined, last([1, "Acknowledge"])), {
    "command-role": 1,
    "missing-step": 1,
    "unexpected-step": 1,
  });
  assert.deepEqual(
    problems(undefined, (s) => [...s.ride, [2, "Acknowledge"]]),
    { "repeated-step": 1 },
  );
});
test("reads the store without changing it, and never invents one", () => {
  const home = temp();
  assert.throws(() => readCommands(home));
  assert.throws(() => founded(home));
  assert.ok(!existsSync(join(home, "witness.sqlite")));
  writeFileSync(
    join(home, "witness.sqlite"),
    "not a database, but long enough",
  );
  assert.throws(() => readCommands(home));
  const other = temp();
  const db = new DatabaseSync(join(other, "witness.sqlite"));
  db.exec(`CREATE TABLE outcomes(id, digest, command, result);
    CREATE TABLE authorship(command, statement, signature);
    INSERT INTO outcomes VALUES ('a', x'AB', 'c', 'r');`);
  db.close();
  assert.equal(readCommands(other).outcomes[0].digest, "ab");
  const genesis = '{"market":1}';
  writeFileSync(join(other, "founding"), JSON.stringify({ epoch: 7, genesis }));
  assert.deepEqual(founded(other), {
    epoch: 7,
    market: 1,
    marketplace: sha(genesis),
  });
});

// Records and statistics ----------------------------------------------------
const planned = (scenario = "restart", index = 1) => ({
  id: `${scenario}-${index}`,
  scenario,
  index,
  sequence: index,
});
const good = (scenario = "restart", change = {}) => ({
  completed: true,
  audit: audited(),
  falseConfirmations: 0,
  cleanLogs: true,
  exits: [{ process: "1", deliberate: true }],
  faults: Object.fromEntries(
    Object.entries(scenarios[scenario].faults).map(([k, n]) => [
      k,
      Array(n).fill(5),
    ]),
  ),
  metrics: { startup: [10, 20] },
  ...change,
});
const record = (change, more = {}) => ({
  ...conclude(planned(), {
    child: good("restart", change),
    exit: { code: 0 },
    ...more,
  }),
  durationMs: 500,
});
test("a run passes only when every check does", () => {
  assert.equal(record().outcome, "passed");
  for (const [run, reason] of [
    [conclude(planned(), { exit: { code: 1 } }), "crashed"],
    [conclude(planned(), { stopped: "timeout" }), "timeout"],
    [record({ completed: false }), "journey"],
    [record({ audit: { unavailable: {} } }), "unaudited"],
    [
      record({ audit: audited(undefined, undefined, { vaultsRead: 2 }) }),
      "unaudited",
    ],
    [
      record({ audit: audited(undefined, undefined, { strayRows: 1 }) }),
      "conflicting-evidence",
    ],
    [record({ falseConfirmations: 1 }), "false-confirmation"],
    // The store could not be read.
    [
      record({ audit: audited(undefined, undefined, { commands: null }) }),
      "unaudited",
    ],
    ...[{ problems: { signature: 1 } }, { verified: 15 }, { completedRides: 0 }]
      .map((change) => ({ ...audited().commands, ...change }))
      .map((commands) => [
        record({ audit: audited(undefined, undefined, { commands }) }),
        "unproven-command",
      ]),
    [record({ cleanLogs: false }), "private-data-in-log"],
    [
      record({ exits: [{ process: "1", deliberate: false }] }),
      "unexpected-exit",
    ],
    [record({ faults: {} }), "fault-not-exercised"],
    [record({}, { leftover: 1 }), "leftover-process"],
    [record({ audit: audited(party(2, { markers: 0 })) }), "lost-receipt"],
    [record({ audit: audited(party(2, { markers: 2 })) }), "duplicate-receipt"],
  ]) {
    assert.equal(run.outcome, "failed");
    assert.ok(run.failures.includes(reason), reason);
  }
});
test("percentiles are observed values with explicit counts", () => {
  assert.deepEqual(distribution([]), { n: 0 });
  assert.deepEqual(distribution([3, 1, 2]), {
    n: 3,
    p50: 2,
    p95: null,
    max: 3,
  });
  const twenty = Array.from({ length: 20 }, (_, i) => 20 - i);
  assert.deepEqual(distribution(twenty), { n: 20, p50: 10, p95: 19, max: 20 });
});
const pool = (runs, change = {}, plannedRuns = runs) => ({
  campaign: {
    id: "c",
    seed: "s",
    commit: "x",
    diagnostics: true,
    planned: plannedRuns,
    ...change,
  },
  runs,
});
test("failed, timed out and missing runs all stay in the report", () => {
  const runs = [
    record(),
    {
      ...conclude(planned("restart", 2), { stopped: "timeout" }),
      durationMs: 900,
    },
  ];
  const report = aggregate(
    [pool(runs, {}, [...runs, planned("restart", 3)])],
    5,
  );
  const c = report.configurations.find((c) => c.scenario === "restart");
  assert.deepEqual(
    [c.planned, c.executed, c.notRun, c.passed, c.failed, c.failureRate],
    [5, 2, 3, 1, 1, 0.5],
  );
  assert.equal(c.timings["whole run"].max, 900);
  assert.equal(c.timings["whole run"].failedRuns, 1);
  assert.deepEqual(
    report.runs.map((r) => r.outcome),
    ["passed", "failed", "not-run"],
  );
  assert.equal(
    report.configurations.length,
    names.length,
    "unstarted scenarios are listed",
  );
  assert.equal(exitCode(report), 1);
  assert.match(render(report), /restart-2 \| failed \| timeout/);
});
test("exit codes separate safety from other failures", () => {
  const verdict = (run) => {
    const report = aggregate([pool([run])]);
    return [report.verdict, exitCode(report)];
  };
  assert.deepEqual(verdict(record()), ["passed", 0]);
  assert.deepEqual(verdict(record({ completed: false })), ["failed", 1]);
  assert.deepEqual(
    verdict(record({ audit: audited(party(2, { markers: 0 })) })),
    ["safety-violation", 2],
  );
  const commands = { ...audited().commands, problems: { "missing-step": 1 } };
  assert.deepEqual(
    verdict(record({ audit: audited(undefined, undefined, { commands }) })),
    ["safety-violation", 2],
  );
  const short = aggregate([
    pool([record()], {}, [planned(), planned("restart", 2)]),
  ]);
  assert.deepEqual([short.verdict, exitCode(short)], ["incomplete", 1]);
});
test("refuses to pool different code or the same run twice", () => {
  const a = pool([record()]);
  assert.throws(() => aggregate([a, pool([], { commit: "y" })]), /commit/);
  assert.throws(() => aggregate([a, pool([], { preload: true })]), /preload/);
  assert.throws(() => aggregate([a, a]), /Two records/);
  // Runs from before signed commands were checked.
  assert.throws(
    () => aggregate([pool([{ ...record(), schema: "huber.rel01.run/2" }])]),
    /another format/,
  );
  assert.throws(() => aggregate([pool([], { control: "x" })]), /not evidence/);
  assert.throws(() => aggregate([pool([record()], {}, [])]), /never planned/);
});
test("recognises private shapes and known secrets", () => {
  for (const [text, kind] of [
    ["ab".repeat(32), "hex-secret-or-digest"],
    ["uhCAk" + "x".repeat(40), "holochain-hash"],
    ['{"lat":54.0488}', "coordinate"],
    ["lan-station", "test-marker"],
  ])
    assert.deepEqual(privacyFindings(text), [kind]);
  assert.deepEqual(privacyFindings("tiny", ["tiny"]), ["known-secret"]);
  assert.deepEqual(
    privacyFindings(JSON.stringify(record()) + "f".repeat(40)),
    [],
  );
});

// Runner --------------------------------------------------------------------
test("plans rounds with stable names, and shards join without a gap", () => {
  const whole = plan(["a", "b"], 4).map((p) => p.id);
  assert.deepEqual(whole.slice(0, 3), ["a-001", "b-001", "a-002"]);
  assert.deepEqual(
    [...plan(["a", "b"], 2), ...plan(["a", "b"], 2, 3)].map((p) => p.id),
    whole,
  );
});
// A stand-in for journey.mjs. The index chooses how it behaves.
const fake = `
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
const home = process.env.INT02_HOME, index = Number(process.argv[3]);
const orphan = () => spawn("sleep", ["60"], { detached: true, stdio: "ignore" }).unref();
const child = ${JSON.stringify(good())};
mkdirSync(home + "/1"); writeFileSync(home + "/1/session", "a-private-session");
if (process.env.INT02_DIAGNOSTICS)
  writeFileSync(home + "/diagnostics.jsonl", '{"event":"call-end","fn":"retain","result":"ok","ms":3}\\n');
// Not abort(), which can spend seconds writing a core dump and look like a hang.
if (index === 2) process.kill(process.pid, "SIGKILL");
if (index === 3) { orphan(); setInterval(() => {}, 1000); }
else {
  if (index === 4) orphan();
  if (index === 5) child.step = "a-private-session";
  writeFileSync(home + "/journey.json", JSON.stringify(child));
}
`;
async function rehearse(options = {}) {
  const dir = temp();
  writeFileSync(join(dir, "fake.mjs"), fake);
  const out = join(dir, "out");
  const settings = {
    out,
    planned: plan(["restart"], 5),
    seed: "s",
    diagnostics: true,
    timeoutMs: 3000,
    facts: { id: "c", commit: "x" },
    command: [process.execPath, join(dir, "fake.mjs")],
    log: () => {},
    ...options,
  };
  await campaign(settings);
  return { settings, out, report: writeReport([out], out) };
}
test("records a crash, a hang, an orphan and a leak, then carries on", async () => {
  const { settings, out, report } = await rehearse();
  assert.deepEqual(
    report.runs.map((r) => r.failures),
    [
      [],
      ["crashed", "unaudited"],
      ["timeout", "unaudited"],
      ["leftover-process"],
      ["private-data-in-results"],
    ],
  );
  assert.equal(exitCode(report), 2);
  assert.equal(report.configurations[0].timings["zome retain"].n, 4);
  assert.ok(!existsSync(join(out, "runs/restart-005/events.jsonl")));
  for (const f of readdirSync(out, { recursive: true })) {
    const path = join(out, f);
    if (statSync(path).isFile())
      assert.ok(!readFileSync(path, "utf8").includes("a-private-session"), f);
  }
  await assert.rejects(campaign(settings), /new results directory/);
});
test("diagnostics can be off, and an interruption leaves its mark", async () => {
  const stop = new AbortController();
  const { out, report } = await rehearse({
    planned: plan(["restart"], 3).filter((p) => p.index !== 2),
    diagnostics: false,
    timeoutMs: 60000,
    signal: stop.signal,
    log: () => setTimeout(() => stop.abort(), 400),
  });
  assert.deepEqual(
    report.runs.map((r) => r.failures[0]),
    [undefined, "interrupted"],
  );
  assert.equal(report.configurations[0].zomeCalls, null);
  assert.ok(!existsSync(join(out, "runs/restart-001/events.jsonl")));
});
