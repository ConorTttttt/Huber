// Simulated log lines and calls. No conductor runs here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  classify,
  classifyCallError,
  createDiagnostics,
  nearStopMs,
  summarize,
} from "./diagnostics.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const home = () => mkdtempSync(join(tmpdir(), "rel01-"));
const read = (path) =>
  readFileSync(path, "utf8").trim().split("\n").map(JSON.parse);
const line = (target, source, text) =>
  `2026-12-31T01:14:01.496273Z ERROR ${target}: ${source}: ${text}`;
const consumer = [
  "holochain::core::queue_consumer",
  "crates/holochain/src/core/queue_consumer.rs:855",
];
const transport = [
  "kitsune2_transport_iroh::connection_context",
  "/root/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/kitsune2_transport_iroh-0.5.4/src/connection_context.rs:470",
];
const closing = (detail) =>
  line(
    ...transport,
    `Connection closed by remote err=Other { src: ${detail} }`,
  );
const application = (code) =>
  closing(
    `ApplicationClosed(ApplicationClose { error_code: ${code}, reason: b"" })`,
  );
const locked = 'workflow_name="publish" err=Database(database is locked)';

test("classifies a line captured from Holochain 0.7.2, colours included", () => {
  const e = "\u001b";
  assert.deepEqual(
    classify(
      `${e}[2m2026-12-31T01:14:01.496273Z${e}[0m ${e}[31mERROR${e}[0m ${e}[2mholochain_websocket${e}[0m${e}[2m:${e}[0m ${e}[2mcrates/holochain_websocket/src/lib.rs${e}[0m${e}[2m:${e}[0m${e}[2m906:${e}[0m Failed to bind IPv6 listener: Os { code: 97, kind: Uncategorized, message: "Address family not supported by protocol" }`,
    ),
    {
      class: "ipv6-unavailable",
      at: Date.parse("2026-12-31T01:14:01.496Z"),
      level: "ERROR",
      target: "holochain_websocket",
      source: "crates/holochain_websocket/src/lib.rs:906",
    },
  );
});

test("separates lock and connection messages by cause", () => {
  for (const [text, expected] of [
    [line(...consumer, locked), "sqlite-lock-workflow"],
    [line(...consumer, "err=Other"), "workflow-error"],
    [
      line("holochain::conductor", "crates/holochain/src/a.rs:1", locked),
      "sqlite-lock-unknown",
    ],
    ["Context: database is locked", "sqlite-lock-unknown"],
    [
      line(
        "holochain::core::workflow::sys_validation_workflow",
        "crates/holochain/src/core/workflow/sys_validation_workflow.rs:529",
        "Error fetching missing dependency err=Other",
      ),
      "dependency-fetch-failed",
    ],
    [application(0), "connection-dropped"],
    [
      closing(
        'ApplicationClosed(ApplicationClose { error_code: 0, reason: b"timed out" })',
      ),
      "connection-unspecified",
    ],
    [application(1), "connection-graceful"],
    [application(2), "connection-superseded"],
    [application(20), "connection-unknown"],
    [closing("TimedOut"), "connection-timeout"],
    [
      closing('"timed out waiting for preflight"'),
      "connection-preflight-timeout",
    ],
    [closing("Reset"), "connection-unknown"],
    [line("new::module", "src/lib.rs:7", "surprise"), "unclassified"],
  ])
    assert.equal(classify(text)?.class, expected, text);
});

test("ignores banners and strips build paths", () => {
  for (const banner of ["", "Conductor ready.", "###HOLOCHAIN_SETUP###"])
    assert.equal(classify(banner), undefined);
  assert.equal(
    classify(application(0)).source,
    "kitsune2_transport_iroh-0.5.4/src/connection_context.rs:470",
  );
  assert.equal(
    classify(line("a::b", "/home/someone/b.rs:1", "x")).source,
    "unknown",
  );
});

test("reads the target after a span that has fields", () => {
  const found = classify(
    `2026-12-31T01:14:01.496273Z ERROR run{scope="a b: c"}:inner{n=1}: ${consumer.join(": ")}: ${locked}`,
  );
  assert.equal(found.class, "sqlite-lock-workflow");
  assert.equal(found.source, consumer[1]);
});

test("classifies call failures by layer", () => {
  const error = (name, message = "") => Object.assign(Error(message), { name });
  for (const [failure, expected] of [
    [error("Error", "Request timed out in 30000 ms: call_zome"), "timeout"],
    [error("WebsocketClosedError"), "disconnected"],
    [error("ClientClosedWithPendingRequests"), "disconnected"],
    [error("Error", "Response canceled by responder"), "disconnected"],
    [error("internal_error", "database is locked"), "sqlite-lock"],
    [error("internal_error"), "conductor-error"],
    [
      error(
        "internal_error",
        "Wasm runtime error while working with Ribosome: x",
      ),
      "zome-error",
    ],
    [error("ribosome_error"), "zome-error"],
    [error("zome_call_unauthorized"), "unauthorized"],
    [TypeError("x"), "client-error"],
    [undefined, "client-error"],
  ])
    assert.equal(classifyCallError(failure), expected);
});

test("identifies calls and retries and passes results through", async () => {
  const path = join(home(), "events");
  const d = createDiagnostics(path);
  const failure = Object.assign(Error("SECRET-message"), {
    name: "WebsocketClosedError",
  });
  const payload = { place: "SECRET-payload" };
  const fail = () => Promise.reject(failure);
  await assert.rejects(
    d.call("2", "retain", payload, fail),
    (e) => e === failure,
  );
  await assert.rejects(
    d.call("2", "retain", payload, fail),
    (e) => e === failure,
  );
  assert.equal(
    await d.call("2", "retain", payload, async () => "SECRET-result"),
    "SECRET-result",
  );
  await d.call("2", "retain", payload, async () => 1);
  await d.call("4", "retain", payload, async () => 1);
  // A closed agent has no app connection, which throws before any promise exists.
  assert.throws(
    () =>
      d.call("2", "verify", null, () => {
        throw failure;
      }),
    (e) => e === failure,
  );
  const events = read(path);
  const starts = events.filter((e) => e.event === "call-start");
  assert.equal(new Set(starts.map((e) => e.id)).size, 6);
  assert.deepEqual(
    starts.map((e) => e.attempt),
    [1, 2, 3, 1, 1, 1],
  );
  assert.equal(starts[2].retryOf, starts[1].id);
  assert.equal(starts[3].retryOf, undefined);
  for (const { id } of starts)
    assert.equal(
      events.filter((e) => e.event === "call-end" && e.id === id).length,
      1,
    );
  assert.ok(!readFileSync(path, "utf8").includes("SECRET"));
  assert.equal(statSync(path).mode & 0o777, 0o600);
});

test("joins split chunks and records no log text", () => {
  const path = join(home(), "events");
  const d = createDiagnostics(path);
  const out = new EventEmitter();
  d.log("1", out);
  const text = Buffer.from(
    line(...consumer, locked + " SECRET-é") +
      "\n" +
      line("a::b", "src/x.rs:1", "SECRET-unknown"),
  );
  for (const byte of text) out.emit("data", Buffer.from([byte]));
  assert.equal(read(path).length, 1);
  out.emit("close");
  assert.deepEqual(
    read(path).map((e) => e.class),
    ["sqlite-lock-workflow", "unclassified"],
  );
  assert.ok(!readFileSync(path, "utf8").includes("SECRET"));
  assert.equal(d.summary(["SECRET"]).markers, 0);
  assert.equal(d.summary(["queue_consumer"]).markers, 1);
});

test("an unwritable file never fails a call", async () => {
  const d = createDiagnostics(home());
  assert.equal(await d.call("1", "verify", null, async () => "ok"), "ok");
  assert.ok(d.summary().dropped > 0);
});

test("summary relates messages to calls and deliberate stops", () => {
  const log = (at, name, process = "2") => ({
    event: "log",
    at,
    process,
    class: name,
    source: "a.rs:1",
  });
  const result = summarize([
    { event: "call-start", at: 10, process: "2", id: "a" },
    log(15, "sqlite-lock-workflow"),
    log(15, "sqlite-lock-workflow", "4"),
    { event: "call-end", at: 20, id: "a", result: "ok" },
    { event: "call-start", at: 30, process: "2", id: "b", retryOf: "x" },
    log(35, "sqlite-lock-unknown"),
    { event: "call-end", at: 40, id: "b", result: "timeout" },
    log(45, "connection-unspecified"),
    { event: "stop", at: 50, process: "4" },
    { event: "exit", at: 55, process: "4", deliberate: true },
    log(60, "connection-unspecified"),
    { event: "exit", at: 70, process: "1", deliberate: false },
    log(80, "unclassified"),
    { event: "call-start", at: 90, process: "2", id: "c" },
  ]);
  assert.deepEqual(result.calls, {
    total: 3,
    retries: 1,
    unfinished: 1,
    results: { ok: 1, timeout: 1 },
  });
  const { handling, ...workflow } = result.logs["sqlite-lock-workflow"];
  assert.ok(handling);
  assert.deepEqual(workflow, {
    count: 2,
    duringCall: 1,
    duringFailedCall: 0,
    nearStop: 0,
    whilePeerJoins: 0,
    after: { nothing: 2 },
  });
  assert.equal(result.logs["sqlite-lock-unknown"].duringFailedCall, 1);
  assert.equal(result.logs["connection-unspecified"].count, 2);
  assert.equal(result.logs["connection-unspecified"].nearStop, 1);
  assert.deepEqual(result.logs["connection-unspecified"].after, {
    nothing: 1,
    exit: 1,
  });
  assert.deepEqual(result.named, { known: 4, relevant: 5 });
  assert.deepEqual(result.untraced, {
    "sqlite-lock-unknown a.rs:1": 1,
    "unclassified a.rs:1": 1,
  });
  assert.equal(result.unexpectedExits, 1);
});

// The real runtime module with a stand-in for the conductor connection.
function runtime(flag) {
  const dir = home();
  const env = { ...process.env, INT02_HOME: dir };
  delete env.INT02_DIAGNOSTICS;
  delete env.SEC01_SLOT;
  if (flag !== undefined) env.INT02_DIAGNOSTICS = flag;
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { Agent, cleanup } from "./runtime.mjs";
       const agent = new Agent("2");
       agent.app = { callZome: async (request) => request.payload };
       if (await agent.call("verify", "SECRET") !== "SECRET") process.exit(2);
       await cleanup();`,
    ],
    { cwd: here, env, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  return { path: join(dir, "diagnostics.jsonl"), out: result.stdout };
}
test("relates a message to another conductor joining, not to its own start", () => {
  const log = (process, at) => ({
    event: "log",
    process,
    at,
    class: "connection-dropped",
  });
  const { logs } = summarize([
    { event: "launch", process: "relay-1", at: 0 },
    { event: "launch", process: "1", at: 10000 },
    log("1", 11000),
    log("2", 11000),
    { event: "call-end", process: "1", fn: "session", at: 12000 },
    log("2", 12000 + nearStopMs),
    log("2", 12001 + nearStopMs),
  ]);
  assert.equal(logs["connection-dropped"].count, 4);
  assert.equal(logs["connection-dropped"].whilePeerJoins, 2);
});
test("diagnostics are off unless INT02_DIAGNOSTICS is exactly 1", () => {
  for (const flag of [undefined, "", "0", "true"]) {
    const { path, out } = runtime(flag);
    assert.ok(!existsSync(path));
    assert.ok(!out.includes("Runtime diagnostics summary"));
  }
});
test("the runtime records every zome call when enabled", () => {
  const { path, out } = runtime("1");
  assert.deepEqual(
    read(path).map((e) => [e.event, e.process, e.fn]),
    [
      ["call-start", "2", "verify"],
      ["call-end", "2", "verify"],
    ],
  );
  assert.ok(out.includes("Runtime diagnostics summary"));
  assert.ok(!(out + readFileSync(path, "utf8")).includes("SECRET"));
});
test("Agent.call is the only path to a zome", () => {
  const files = [
    ...readdirSync(here).map((f) => join(here, f)),
    ...["sec01", "workload"].flatMap((dir) =>
      readdirSync(join(here, dir)).map((f) => join(here, dir, f)),
    ),
    ...["int02.mjs", "sec01.mjs"].map((f) => join(here, "../tests", f)),
  ].filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));
  assert.deepEqual(
    files.filter((f) => readFileSync(f, "utf8").includes("callZome")),
    [join(here, "runtime.mjs")],
  );
});
