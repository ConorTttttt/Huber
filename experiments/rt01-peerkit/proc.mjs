// One party in its own process: relay, driver or passenger. run.mjs starts it, sends control lines
// on stdin and reads JSON lines from stdout. Control never uses the network under test.
// No line may hold a position, a ride or a participant.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Revocations, Slot } from "./lib/link.mjs";
import { encodeSample, decodeSample, frameSequence, Sealer, StubIssuer, TrackReceiver } from "./lib/rt01.mjs";

const c = JSON.parse(readFileSync(process.argv[2]));
const role = process.argv[3];
const say = (o) => process.stdout.write(`${JSON.stringify({ t: Date.now(), ...o })}\n`);
const commands = {};
createInterface({ input: process.stdin }).on("line", (l) => {
  const { cmd, ...rest } = JSON.parse(l);
  commands[cmd]?.(rest);
}).on("close", () => process.exit());
const isPeerkit = c.transport.startsWith("peerkit");
const direct = c.transport === "peerkit-direct";
const issuer = new StubIssuer(Buffer.from(c.issuerKey, "hex"));
const getRelay = () => {
  try {
    return JSON.parse(readFileSync(c.relayFile));
  } catch {
    return undefined;
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("unhandledRejection", (e) => say({ e: "unhandled", why: e?.name }));

/** A fixed grant, or with `renew` a fresh one when the old one is about to lapse. */
function credentialsFor(ride, grantRole) {
  let presented = ride.grants[grantRole];
  const participant = grantRole === "Publisher" ? ride.driver : ride.passenger;
  return (refusal) => {
    // A relay that restarted refuses older grants, so honest parties fetch a new one.
    const lapsing = c.renew && presented.grant.expiresAtMs - Date.now() < 5_000;
    if (lapsing || refusal === "GrantTooOld")
      presented = issuer.issue(ride.session, grantRole, c.grantMs);
    return { presented, participant };
  };
}
const keyStore = (hex) => ({ loadKey: async () => Buffer.from(hex, "hex"), storeKey: async () => {} });

async function relay() {
  const publish = (address) => {
    writeFileSync(`${c.relayFile}.tmp`, JSON.stringify(address));
    renameSync(`${c.relayFile}.tmp`, c.relayFile);
    say({ e: "ready" });
  };
  if (isPeerkit) {
    const { startPeerkitRelay } = await import("./lib/peerkit.mjs");
    publish((await startPeerkitRelay({ listen: `${c.host}:9000` })).address);
    return;
  }
  const { startWsRelay } = await import("./lib/ws.mjs");
  const r = await startWsRelay({ host: c.host, port: 9000, issuer, paced: c.paced });
  commands.revoke = ({ ride }) => r.revoke(c.rides[ride].session.ride, c.rides[ride].session.epoch);
  publish(r.address);
}

async function driver() {
  const revocations = new Revocations(0);
  commands.revoke = ({ ride }) =>
    isPeerkit && revocations.revoke(c.rides[ride].session.ride, c.rides[ride].session.epoch);
  for (const [i, ride] of c.rides.entries()) {
    const slot = new Slot();
    const sealer = new Sealer(Buffer.from(ride.frameKey, "hex"), ride.session);
    // A real driver that lost its counter needs a new epoch. Here a restart continues from the
    // clock, so that the network's recovery can be measured without a second grant exchange.
    let sequence = c.restarted ? Date.now() : 0;
    const publish = () => {
      sequence++;
      const [latE7, lonE7] = [394_699_000 + (sequence % 1000), -3_763_000];
      const sample = encodeSample({ observedAtMs: Date.now(), latE7, lonE7, accuracyM: 7 });
      for (let n = 0; n < (c.burst ?? 1); n++)
        slot.put(sealer.seal(ride.session.epoch, n ? ++sequence : sequence, sample));
      if (c.everyMs >= 100) say({ e: "pub", ride: i, seq: sequence });
    };
    if (isPeerkit) {
      const { keepRelay, peerkitPublish, startPeerkitNode } = await import("./lib/peerkit.mjs");
      const node = await startPeerkitNode({ relay: getRelay(), direct, keyStore: keyStore(ride.driverNodeKey) });
      keepRelay(node, getRelay, (e) => say({ e }));
      const onPeer = (path) => say({ e: "peer", ride: i, path });
      peerkitPublish(node, slot, { issuer, revocations, ride: ride.session.ride, paced: c.paced, onPeer });
    } else {
      const { wsPublish } = await import("./lib/ws.mjs");
      const credentials = credentialsFor(ride, "Publisher");
      (async () => {
        for (let why; ; ) {
          why = await wsPublish(getRelay, slot, credentials(why)).catch((e) => e.code);
          say({ e: "down", ride: i, why });
          await sleep(500);
        }
      })();
    }
    let published = 0;
    const timer = setInterval(() => {
      publish();
      if (++published >= (c.samples ?? Infinity)) clearInterval(timer);
    }, c.everyMs);
    publish();
  }
}

async function passenger() {
  const results = c.rides.map(() => ({ ages: [], got: 0, shown: 0 }));
  const quiet = c.everyMs < 100 || c.seconds > 300;
  for (const [i, ride] of c.rides.entries()) {
    const sealer = new Sealer(Buffer.from(ride.frameKey, "hex"), ride.session);
    const receiver = new TrackReceiver(ride.session.epoch, sealer);
    const r = results[i];
    const onUp = (path) => {
      receiver.link = "Connected";
      say({ e: "up", ride: i, path });
    };
    const onFrame = (frame) => {
      const now = Date.now();
      const age = now - decodeSample(sealer.open(frame)).observedAtMs;
      let refused;
      try {
        receiver.accept(frame, now);
        r.shown++;
      } catch (e) {
        refused = e.code;
      }
      const previous = r.lastGotAt ?? 0;
      r.lastGotAt = now;
      r.got++;
      r.oldestGot = Math.max(r.oldestGot ?? 0, age);
      r.late = (r.late ?? 0) + (age > 1000);
      if (!refused) {
        r.oldestShown = Math.max(r.oldestShown ?? 0, age);
        r.longestGap = Math.max(r.longestGap ?? 0, r.lastShownAt ? now - r.lastShownAt : 0);
        r.lastShownAt = now;
      }
      // Long and fast runs log only what matters for recovery.
      if (!quiet || age > 1000 || now - previous > 1000) say({ e: "got", ride: i, seq: frameSequence(frame), age, refused });
    };
    setInterval(() => {
      const view = receiver.view();
      if (view.ageMs !== null) r.ages.push(view.ageMs);
      if (view.state !== r.state) say({ e: "view", ride: i, state: (r.state = view.state) });
    }, c.seconds > 300 ? 1000 : 100);
    const credentials = credentialsFor(ride, "Subscriber");
    let connect;
    if (isPeerkit) {
      const { keepRelay, peerkitSubscribe, startPeerkitNode } = await import("./lib/peerkit.mjs");
      const node = await startPeerkitNode({ relay: getRelay(), direct });
      keepRelay(node, getRelay, (e) => say({ e }));
      connect = (why) => peerkitSubscribe(node, ride.driverAgent, credentials(why), { onUp, onFrame, direct });
    } else {
      const { wsSubscribe } = await import("./lib/ws.mjs");
      connect = (why) => wsSubscribe(getRelay, credentials(why), { onUp, onFrame });
    }
    (async () => {
      for (let why; ; ) {
        why = await connect(why).catch((e) => e.code ?? e.name);
        receiver.link = "Disconnected";
        if (why === "Revoked" || (why === "Expired" && !c.renew)) receiver.end(why);
        say({ e: "down", ride: i, why });
        await sleep(500);
      }
    })();
  }
  commands.report = () =>
    say({
      e: "report",
      rides: results.map(({ ages, ...r }) => {
        ages.sort((a, b) => a - b);
        const at = (p) => ages[Math.max(0, Math.ceil((ages.length * p) / 100) - 1)];
        return { ...r, p50: at(50), p95: at(95), max: at(100) };
      }),
    });
}

if (c.logs) {
  // What PeerKit itself writes at the level its relay package uses by default.
  const { PEERKIT_DIR } = await import("./lib/peerkit.mjs");
  const { configure } = await import(`${PEERKIT_DIR}/node_modules/@logtape/logtape/dist/mod.js`);
  await configure({
    sinks: { out: (r) => say({ e: "log", text: JSON.stringify([r.category, r.message, r.properties]) }) },
    loggers: [{ category: "peerkit", lowestLevel: "info", sinks: ["out"] }],
  });
}
await { relay, driver, passenger }[role]();
say({ e: "started" });
