// Runs scenarios in Linux network namespaces: driver <-> relay <-> passenger, each in its own.
// Usage: sudo node run.mjs [--runs N] [--only name,...] [--transports a,b] [--jobs N] [--out file]
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { simulatedParticipant } from "./lib/link.mjs";
import { StubIssuer } from "./lib/rt01.mjs";
import { SCENARIOS, TRANSPORTS } from "./scenarios.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const RELAY_IP = "10.99.0.1";
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const sh = (...args) => execFileSync(args[0], args.slice(1), { stdio: ["ignore", "pipe", "pipe"] }).toString();

function network(id) {
  const [R, D, P] = ["r", "d", "p"].map((x) => `pk${id}${x}`);
  const exec = (ns, line) => sh("ip", "netns", "exec", ns, ...line.split(" "));
  for (const ns of [R, D, P]) {
    sh("ip", "netns", "add", ns);
    exec(ns, "ip link set lo up");
  }
  exec(R, `ip addr add ${RELAY_IP}/32 dev lo`);
  for (const [ns, dev, net] of [[D, "vd", 1], [P, "vp", 2]]) {
    exec(R, `ip link add ${dev} type veth peer name eth0 netns ${ns}`);
    exec(R, `ip addr add 10.99.${net}.1/24 dev ${dev}`);
    exec(R, `ip link set ${dev} up`);
    exec(ns, `ip addr add 10.99.${net}.2/24 dev eth0`);
    exec(ns, "ip link set eth0 up");
    exec(ns, `ip route add default via 10.99.${net}.1`);
  }
  exec(R, "sysctl -qw net.ipv4.ip_forward=1");
  const nsOf = { driver: [D, "vd", 1], passenger: [P, "vp", 2] };
  return {
    ns: { relay: R, driver: D, passenger: P },
    /** Dropped on arrival at both ends, so that no sender sees a local error. */
    drop(party, match = "") {
      const [ns, dev] = nsOf[party];
      const rule = match ? `${match} -j DROP` : "-j DROP";
      exec(R, `iptables -w -A INPUT -i ${dev} ${rule}`);
      exec(R, `iptables -w -A FORWARD -i ${dev} ${rule}`);
      exec(ns, `iptables -w -A INPUT -i eth0 ${rule}`);
    },
    heal() {
      for (const ns of [R, D, P]) exec(ns, "iptables -w -F");
    },
    move(party) {
      const [ns, , net] = nsOf[party];
      exec(ns, `ip addr del 10.99.${net}.2/24 dev eth0`);
      exec(ns, `ip addr add 10.99.${net}.3/24 dev eth0`);
      exec(ns, `ip route replace default via 10.99.${net}.1`);
    },
    /** Bytes on the wire at the relay host, per side. */
    bytes() {
      const text = exec(R, "cat /proc/net/dev");
      const of = (dev) => {
        const f = text.split("\n").find((l) => l.trim().startsWith(`${dev}:`)).split(":")[1].trim().split(/\s+/);
        return Number(f[0]) + Number(f[8]);
      };
      return { driver: of("vd"), passenger: of("vp") };
    },
    remove() {
      for (const ns of [R, D, P]) sh("ip", "netns", "del", ns);
    },
  };
}

function usage(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
    const rss = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]);
    return { rssMb: rss / 1024, cpuMs: (Number(stat[11]) + Number(stat[12])) * 10 };
  } catch {
    return undefined;
  }
}

async function runOne(name, transport, id) {
  const s = { everyMs: 3000, seconds: 30, rides: 1, acts: [], grantMs: 300_000, ...SCENARIOS[name] };
  const t = TRANSPORTS[transport];
  const dir = mkdtempSync(`${tmpdir()}/rt01-`);
  const net = network(id);
  const procs = {};
  const events = [];
  const started = Date.now();
  const issuerKey = randomBytes(32).toString("hex");
  const issuer = new StubIssuer(Buffer.from(issuerKey, "hex"));
  const { AgentKeyPair } = await import("./lib/peerkit.mjs");
  const rides = [];
  for (let i = 0; i < s.rides; i++) {
    const [driver, passenger] = [simulatedParticipant(), simulatedParticipant()];
    const ride = randomBytes(8).toString("hex");
    const session = { ride, bookingRevision: 5, epoch: 1, driver: driver.key, passenger: passenger.key };
    const driverNodeKey = randomBytes(32).toString("hex");
    const pair = await AgentKeyPair.load_or_create({ loadKey: async () => Buffer.from(driverNodeKey, "hex") });
    const frameKey = randomBytes(32).toString("hex");
    // Issued a little later than the relay starts, as a real grant would be.
    const at = Date.now() + 2_500;
    const grants = {
      Publisher: issuer.issue(session, "Publisher", 300_000, at),
      Subscriber: issuer.issue(session, "Subscriber", s.grantMs, at),
    };
    rides.push({ session, driver, passenger, driverNodeKey, driverAgent: pair.agentId(), frameKey, grants });
  }
  const config = { ...s, ...t, acts: undefined, rides, issuerKey, host: RELAY_IP, relayFile: `${dir}/relay` };
  const samples = [];
  const sampler = setInterval(() => {
    const row = { t: Date.now() };
    for (const [role, p] of Object.entries(procs)) row[role] = usage(p.pid);
    samples.push(row);
  }, s.seconds > 300 ? 5000 : 500);

  const pcap = `${dir}/capture`;
  const capture = s.capture && spawn("ip", ["netns", "exec", net.ns.relay, "tcpdump", "-i", "any", "-s0", "-w", pcap], { stdio: "ignore" });
  if (capture) await sleep(1_000);
  const start = async (role, extra = {}) => {
    const file = `${dir}/${role}.json`;
    writeFileSync(file, JSON.stringify({ ...config, ...extra }), { mode: 0o600 });
    const args = ["netns", "exec", net.ns[role], process.execPath, `${here}proc.mjs`, file, role];
    const child = spawn("ip", args, { stdio: ["pipe", "pipe", openSync(`${dir}/${role}.err`, "a")] });
    child.stdin.on("error", () => {});
    procs[role] = child;
    child.on("exit", (code, signal) => events.push({ t: Date.now(), role, e: "exit", code, signal }));
    await new Promise((ready) => {
      createInterface({ input: child.stdout }).on("line", (l) => {
        if (!l.startsWith("{")) return; // A notice from PeerKit's logging library.
        const event = { role, ...JSON.parse(l) };
        events.push(event);
        if (event.e === "started") ready();
      });
      child.on("exit", ready);
    });
  };
  const tell = (role, cmd) => procs[role].stdin.write(`${JSON.stringify(cmd)}\n`);
  const act = {
    cut: (party) => net.drop(party),
    lose: (party, p) => net.drop(party, `-m statistic --mode random --probability ${p}`),
    blockUdp: (party) => net.drop(party, "-p udp"),
    heal: () => net.heal(),
    move: (party) => net.move(party),
    revoke: () => t.transport === "ws" ? tell("relay", { cmd: "revoke", ride: 0 }) : tell("driver", { cmd: "revoke", ride: 0 }),
    freeze: (role) => process.kill(procs[role].pid, "SIGSTOP"),
    thaw: (role) => process.kill(procs[role].pid, "SIGCONT"),
    kill: (role) => process.kill(procs[role].pid, "SIGKILL"),
    start: (role) => start(role, { restarted: true }),
  };
  try {
    await start("relay");
    for (const [party, kind] of s.before ?? []) act[kind](party);
    await start("driver");
    // Discovery finishes before time zero, so that start-up is measured apart from the rest.
    await sleep(Math.max(3_000, rides[0].grants.Subscriber.grant.issuedAtMs - Date.now()));
    const zero = Date.now();
    const cpu0 = Object.fromEntries(["relay", "driver"].map((r) => [r, usage(procs[r].pid)?.cpuMs ?? 0]));
    let wire0 = net.bytes();
    await sleep((s.joinAt ?? 0) * 1000);
    await start("passenger");
    for (const [at, kind, ...args] of s.acts) {
      await sleep(zero + at * 1000 - Date.now());
      await act[kind](...args);
    }
    await sleep(zero + s.seconds * 1000 - Date.now());
    const end = Date.now();
    const wire = net.bytes();
    const last = Object.fromEntries(Object.entries(procs).map(([r, p]) => [r, usage(p.pid)]));
    tell("passenger", { cmd: "report" });
    await sleep(300);
    if (capture) {
      capture.kill("SIGTERM");
      await sleep(500);
      return inspect({ name, transport, rides, events, bytes: readFileSync(pcap) });
    }
    return summarise({ name, transport, s, events, samples, zero, end, wire, wire0, last, cpu0, dir });
  } finally {
    clearInterval(sampler);
    capture?.kill?.("SIGKILL");
    for (const p of Object.values(procs)) p.kill("SIGKILL");
    await sleep(100);
    net.remove();
    if (process.env.KEEP) console.error(`${name} ${transport}: ${dir}`);
    writeFileSync(`${dir}/events.jsonl`, events.map((e) => JSON.stringify({ ...e, t: e.t - started })).join("\n"));
    if (!process.env.KEEP) rmSync(dir, { recursive: true });
  }
}

/** What the relay host could read on the wire, and what PeerKit's own log lines hold. */
function inspect({ name, transport, rides, events, bytes }) {
  const [{ session, driverAgent }] = rides;
  const has = (...needles) => needles.some((n) => bytes.includes(n));
  const raw = (hex) => Buffer.from(hex, "hex");
  const positions = Array.from({ length: 1000 }, (_, i) => {
    const b = Buffer.alloc(8);
    b.writeInt32BE(394_699_000 + i, 0);
    b.writeInt32BE(-3_763_000, 4);
    return b;
  });
  const logs = (role) => {
    const lines = events.filter((e) => e.role === role && e.e === "log").map((e) => e.text);
    const count = (re) => lines.filter((l) => re.test(l)).length;
    return { lines: lines.length, withIpAddress: count(/10\.99\.[12]\.2/), withAgentId: count(new RegExp(driverAgent)), withRide: count(new RegExp(session.ride)), withPosition: count(/39469|39\.469/) };
  };
  return {
    scenario: name,
    transport,
    capturedBytes: bytes.length,
    framesReceived: events.filter((e) => e.e === "got").length,
    onTheWire: {
      // Proves that the search works: true wherever a relay hop carries frames without TLS.
      frameHeader: has(Buffer.from("00000001000000000000000a", "hex"), Buffer.from("000000010000000000000014", "hex")),
      position: has(...positions, "39.469", "394699"),
      rideId: has(session.ride, raw(session.ride)),
      participantKeys: has(session.driver, session.passenger, raw(session.driver), raw(session.passenger)),
      peerkitAgentId: has(driverAgent, raw(driverAgent)),
    },
    logs: { relay: logs("relay"), driver: logs("driver"), passenger: logs("passenger") },
  };
}

function summarise({ name, transport, s, events, samples, zero, end, wire, wire0, last, cpu0 }) {
  const report = events.find((e) => e.e === "report")?.rides ?? [];
  const first = report[0] ?? {};
  const at = (kind) => {
    const a = s.acts.filter(([, k]) => kind.includes(k)).at(-1);
    return a && zero + a[0] * 1000;
  };
  const got = events.filter((e) => e.e === "got" && e.ride === 0);
  const shown = got.filter((e) => !e.refused);
  const r1 = (x) => x === undefined || Number.isNaN(x) ? null : Math.round(x * 10) / 10;
  const out = {
    scenario: name,
    transport,
    paths: [...new Set(events.filter((e) => e.e === "up").map((e) => e.path))],
    firstUpMs: (events.find((e) => e.e === "up")?.t ?? NaN) - (events.find((e) => e.role === "passenger")?.t ?? NaN) || null,
    received: first.got ?? 0,
    shown: first.shown ?? 0,
    lateOver1s: first.late ?? 0,
    oldestReceivedMs: first.oldestGot ?? null,
    oldestShownMs: first.oldestShown ?? null,
    p50AgeMs: first.p50 ?? null,
    p95AgeMs: first.p95 ?? null,
    maxAgeMs: first.max ?? null,
    longestGapMs: first.longestGap ?? null,
    ridesWithData: report.filter((r) => r.got > 0).length,
    downs: events.filter((e) => e.role === "passenger" && e.e === "down").reduce((m, e) => ({ ...m, [e.why]: (m[e.why] ?? 0) + 1 }), {}),
    finalView: events.filter((e) => e.e === "view" && e.ride === 0).at(-1)?.state,
    refusedFrames: got.filter((e) => e.refused).length,
  };
  const recoverFrom = at(["heal", "move", "thaw", "start"]);
  if (recoverFrom) {
    const fresh = shown.find((e) => e.t > recoverFrom && e.age <= 1000);
    out.recoveryMs = fresh ? fresh.t - recoverFrom : null;
    const batch = got.filter((e) => e.t > recoverFrom && (!fresh || e.t < fresh.t) && e.age > 1000);
    out.oldAfterFault = batch.length;
  }
  const revoked = at(["revoke"]);
  if (revoked) {
    out.receivedAfterRevoke = got.filter((e) => e.t > revoked + 20).length;
    out.shownAfterRevoke = shown.filter((e) => e.t > revoked + 20).length;
  }
  if (s.grantMs < 300_000) {
    const upAt = events.find((e) => e.e === "up")?.t;
    const expiry = zero + s.grantMs;
    out.receivedAfterExpiry = got.filter((e) => e.t > expiry + 500).length;
    out.reconnectsAfterExpiry = events.filter((e) => e.e === "up" && e.t > expiry + 500).length;
    if (!upAt) out.note = "never connected";
  }
  const seconds = (end - zero) / 1000;
  out.seconds = Math.round(seconds);
  out.resources = {};
  for (const role of ["relay", "driver", "passenger"]) {
    const rss = samples.map((x) => x[role]?.rssMb).filter(Boolean);
    const after = (ms) => samples.find((x) => x.t >= zero + ms)?.[role]?.rssMb;
    out.resources[role] = {
      peakRssMb: r1(rss.reduce((a, b) => Math.max(a, b), 0)),
      rssAfter1MinMb: seconds > 60 ? r1(after(60_000)) : undefined,
      endRssMb: r1(last[role]?.rssMb),
      cpuMsPerMin: last[role] ? r1((last[role].cpuMs - (cpu0[role] ?? 0)) / (seconds / 60)) : null,
    };
  }
  const perMin = (k) => Math.round((wire[k] - wire0[k]) / (seconds / 60));
  out.wireBytesPerMin = { driver: perMin("driver"), passenger: perMin("passenger") };
  return out;
}

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
if (process.getuid() !== 0) throw new Error("needs root to make network namespaces");
const names = opt("only", Object.keys(SCENARIOS).filter((n) => !SCENARIOS[n].long).join(",")).split(",");
const wanted = opt("transports")?.split(",");
const queue = [];
for (let run = 1; run <= Number(opt("runs", 1)); run++)
  for (const name of names)
    for (const transport of wanted ?? SCENARIOS[name].transports ?? Object.keys(TRANSPORTS)) queue.push([name, transport]);
const results = [];
let next = 0;
const tag = process.pid % 10000;
await Promise.all(
  Array.from({ length: Number(opt("jobs", 4)) }, async () => {
    while (next < queue.length) {
      const i = next++;
      try {
        const r = await runOne(...queue[i], `${tag}x${i}`);
        results.push(r);
        const { resources, wireBytesPerMin, ...short } = r;
        console.log(JSON.stringify(short));
      } catch (e) {
        console.error(`${queue[i]}: ${e.stack}`);
        process.exitCode = 1;
      }
    }
  }),
);
const out = opt("out");
if (out) {
  mkdirSync(`${here}results`, { recursive: true });
  const order = (r) => names.indexOf(r.scenario) * 100 + Object.keys(TRANSPORTS).indexOf(r.transport);
  results.sort((a, b) => order(a) - order(b));
  writeFileSync(out, `[\n${results.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
}
