// Opt-in runtime diagnostics for local conductors (REL-01). No side effects on import.
// Events never contain a payload, an error message or raw log text.
import { createHmac, randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";

// First match wins. `group` is what the rule is about. A rule with `named: false`
// recognises the group but not the cause, so its lines stay on the untraced list.
// `handling` cites Holochain 0.7.2 and kitsune2 0.5.4 source, see ADR-012.
const closeCode = (n) =>
  new RegExp(
    `Connection closed by remote.*ApplicationClose[^}]*error_code: ${n}\\b`,
  );
const rules = [
  {
    class: "sqlite-lock-workflow",
    group: "lock",
    target: /^holochain::core::queue_consumer$/,
    text: /database (table )?is locked/,
    handling: "Holochain retries the workflow after one second",
  },
  {
    class: "sqlite-lock-unknown",
    group: "lock",
    text: /database (table )?is locked/,
    named: false,
  },
  {
    class: "connection-superseded",
    group: "connection",
    text: closeCode(2),
    handling: "Duplicate connection replaced by the preferred one",
  },
  {
    class: "connection-graceful",
    group: "connection",
    text: closeCode(1),
    handling: "Peer closed intentionally",
  },
  {
    class: "connection-dropped",
    group: "connection",
    text: /Connection closed by remote.*error_code: 0, reason: b"" /,
    handling: "Peer endpoint closed or dropped the connection without a reason",
  },
  {
    class: "connection-unspecified",
    group: "connection",
    text: closeCode(0),
    handling: "Peer closed after its own failure, with a reason in the raw log",
  },
  {
    class: "connection-preflight-timeout",
    group: "connection",
    text: /Connection closed by remote.*timed out waiting for preflight/,
    handling: "Connection dropped before the handshake finished",
  },
  {
    class: "connection-timeout",
    group: "connection",
    text: /Connection closed by remote.*(TimedOut|timed out)/,
    handling: "No traffic before the idle limit",
  },
  {
    class: "connection-unknown",
    group: "connection",
    text: /Connection closed by remote/,
    named: false,
  },
  { class: "stream-closed", text: /Stream closed by remote/ },
  { class: "stale-signal", text: /stale signal/ },
  { class: "ipv6-unavailable", text: /Failed to bind IPv6 listener/ },
  { class: "conductor-crash", text: /had a problem and crashed/ },
  {
    class: "zome-error",
    target: /^holochain::core::ribosome::real_ribosome$/,
    text: /runtime_error/,
    handling: "Returned to the caller as a failed zome call",
  },
  {
    class: "dependency-fetch-failed",
    target: /^holochain::core::workflow::sys_validation_workflow$/,
    text: /Error fetching missing dependency/,
    handling: "Validation of that operation waits and the fetch is repeated",
  },
  { class: "workflow-error", target: /^holochain::core::queue_consumer$/ },
  { class: "transport-error", target: /^kitsune2_transport_iroh(::|$)/ },
  { class: "gossip-error", target: /^kitsune2_gossip(::|$)/ },
];

const header =
  /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s(?:.*?\s)?([a-z_]\w*(?:::\w+)*): (\S+\.rs):(\d+): ?(.*)$/;
const ansi = /\u001b\[[\d;]*m/g;

// Keep only the crate-relative path, never the build machine's directories.
function location(file, line) {
  const path = file.replace(/^.*\/registry\/src\/[^/]+\//, "");
  return /^[\w.+-]+(\/[\w.+-]+)*$/.test(path) ? path + ":" + line : "unknown";
}

// Returns undefined for output that reports no error, such as startup banners.
export function classify(raw) {
  const line = raw.replace(ansi, "");
  const h = line.match(header);
  const [, at, level, target, file, number] = h ?? [];
  const text = h ? h[6] : line;
  const rule = rules.find(
    (r) =>
      (!r.target || r.target.test(target ?? "")) &&
      (!r.text || r.text.test(text)),
  );
  if (!rule && level !== "ERROR") return;
  return {
    class: rule?.class ?? "unclassified",
    ...(h && {
      at: Date.parse(at),
      level,
      target,
      source: location(file, number),
    }),
  };
}

// Which part of the system refused a zome call. Never returns the message.
export function classifyCallError(error) {
  const name = String(error?.name);
  const message = String(error?.message);
  if (/database (table )?is locked/.test(message)) return "sqlite-lock";
  if (/^Request timed out in \d+ ms/.test(message)) return "timeout";
  if (
    [
      "ConnectionError",
      "WebsocketClosedError",
      "ClientClosedWithPendingRequests",
      "InvalidTokenError",
    ].includes(name) ||
    message === "Response canceled by responder"
  )
    return "disconnected";
  if (
    ["zome_call_unauthorized", "zome_call_authentication_failed"].includes(name)
  )
    return "unauthorized";
  // Holochain wraps a zome's own rejection in internal_error.
  if (
    name === "ribosome_error" ||
    message.includes("Wasm runtime error while working with Ribosome")
  )
    return "zome-error";
  if (name === "internal_error" || name === "deserialization")
    return "conductor-error";
  return "client-error";
}

const limit = 65536;
export function createDiagnostics(path, now = Date.now) {
  const run = randomBytes(4).toString("hex");
  // Recognises a repeated call without storing its input. The key is never written.
  const key = randomBytes(32);
  const failures = new Map();
  let calls = 0;
  let dropped = 0;
  // Losing a diagnostic must never fail a ride.
  function write(event) {
    try {
      appendFileSync(path, JSON.stringify({ run, ...event }) + "\n", {
        mode: 0o600,
      });
    } catch {
      dropped++;
    }
  }
  return {
    note(event, process, detail) {
      write({ at: now(), event, process, ...detail });
    },
    call(process, fn, payload, send) {
      const id = run + "-" + ++calls;
      const input = createHmac("sha256", key)
        .update(JSON.stringify([process, fn, payload]) ?? "")
        .digest("hex");
      const previous = failures.get(input);
      const attempt = (previous?.attempt ?? 0) + 1;
      const base = { process, id, fn };
      write({
        at: now(),
        event: "call-start",
        ...base,
        attempt,
        ...(previous && { retryOf: previous.id }),
      });
      const start = performance.now();
      const end = (result) => {
        if (result === "ok") failures.delete(input);
        else failures.set(input, { id, attempt });
        write({
          at: now(),
          event: "call-end",
          ...base,
          result,
          ms: Math.round((performance.now() - start) * 100) / 100,
        });
      };
      const failed = (error) => {
        end(classifyCallError(error));
        throw error;
      };
      let sent;
      try {
        sent = send();
      } catch (error) {
        failed(error);
      }
      return sent.then((value) => {
        end("ok");
        return value;
      }, failed);
    },
    // One splitter per output stream, since chunks do not respect lines.
    log(process, stream) {
      const decoder = new StringDecoder("utf8");
      let rest = "";
      const record = (line) => {
        const found = classify(line);
        if (found) write({ at: now(), event: "log", process, ...found });
      };
      stream.on("data", (chunk) => {
        const lines = (rest + decoder.write(chunk)).split("\n");
        rest = lines.pop();
        if (rest.length > limit) {
          record(rest);
          rest = "";
        }
        lines.forEach(record);
      });
      stream.once("close", () => {
        if (rest) record(rest);
        rest = "";
      });
    },
    summary(markers = []) {
      let text = "";
      try {
        text = readFileSync(path, "utf8");
      } catch {
        dropped++;
      }
      const events = text
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((event) => event.run === run);
      return {
        ...summarize(events),
        dropped,
        markers: markers.filter((m) => text.includes(m)).length,
      };
    },
  };
}

// Overlap in time is a lead for investigation, not proof of cause.
export const nearStopMs = 5000;
export function summarize(events) {
  const starts = events.filter((e) => e.event === "call-start");
  const ends = new Map(
    events.filter((e) => e.event === "call-end").map((e) => [e.id, e]),
  );
  const lifecycle = events.filter((e) =>
    ["launch", "ready", "stop", "exit", "peer-exchange"].includes(e.event),
  );
  const stops = events.filter((e) => e.event === "stop");
  // A conductor joins from its launch until it has proved its key, plus a few seconds.
  const joins = lifecycle
    .filter((e) => e.event === "launch" && !e.process.startsWith("relay-"))
    .map(({ at, process }) => {
      const proof = events.find(
        (e) =>
          e.event === "call-end" &&
          e.process === process &&
          e.fn === "session" &&
          e.at >= at,
      );
      return { at, process, end: (proof?.at ?? Infinity) + nearStopMs };
    });
  const calls = {
    total: starts.length,
    retries: starts.filter((e) => e.retryOf).length,
    unfinished: starts.filter((e) => !ends.has(e.id)).length,
    results: {},
  };
  for (const { result } of ends.values())
    calls.results[result] = (calls.results[result] ?? 0) + 1;
  const logs = {};
  const untraced = {};
  let known = 0;
  let relevant = 0;
  for (const log of events.filter((e) => e.event === "log")) {
    const rule = rules.find((r) => r.class === log.class);
    const entry = (logs[log.class] ??= {
      count: 0,
      ...(rule?.handling && { handling: rule.handling }),
      duringCall: 0,
      duringFailedCall: 0,
      nearStop: 0,
      whilePeerJoins: 0,
      after: {},
    });
    entry.count++;
    // Latest lifecycle event of any process before this message.
    const phase = lifecycle.findLast((e) => e.at <= log.at)?.event ?? "nothing";
    entry.after[phase] = (entry.after[phase] ?? 0) + 1;
    const overlapping = starts.filter(
      (s) =>
        s.process === log.process &&
        s.at <= log.at &&
        (ends.get(s.id)?.at ?? Infinity) >= log.at,
    );
    if (overlapping.length) entry.duringCall++;
    if (overlapping.some((s) => (ends.get(s.id)?.result ?? "lost") !== "ok"))
      entry.duringFailedCall++;
    if (stops.some((s) => log.at >= s.at && log.at - s.at <= nearStopMs))
      entry.nearStop++;
    if (
      joins.some(
        (j) => j.process !== log.process && log.at >= j.at && log.at <= j.end,
      )
    )
      entry.whilePeerJoins++;
    const named = rule && rule.named !== false;
    if (rule?.group) {
      relevant++;
      if (named) known++;
    }
    if (!named) {
      const where = log.class + " " + (log.source ?? "no location");
      untraced[where] = (untraced[where] ?? 0) + 1;
    }
  }
  return {
    calls,
    logs,
    // Share of lock and connection messages with a named class.
    named: { known, relevant },
    untraced,
    unexpectedExits: events.filter((e) => e.event === "exit" && !e.deliberate)
      .length,
  };
}
