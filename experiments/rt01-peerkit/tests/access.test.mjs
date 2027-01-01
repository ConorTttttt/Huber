// Access cases over real loopback sockets, the same for both transports. PeerKit is unmodified.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { frameMessage, Revocations, simulatedParticipant, Slot } from "../lib/link.mjs";
import { PROTOCOL, peerkitPublish, peerkitSubscribe, startPeerkitNode, startPeerkitRelay } from "../lib/peerkit.mjs";
import { encodeSample, Sealer, StubIssuer, TrackReceiver } from "../lib/rt01.mjs";
import { startWsRelay, wsPublish, wsSubscribe } from "../lib/ws.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [driver, passenger, stranger] = [1, 2, 3].map(simulatedParticipant);
const issuer = new StubIssuer(Buffer.alloc(32, 9));
const session = { ride: "ride-a", bookingRevision: 5, epoch: 1, driver: driver.key, passenger: passenger.key };
const frameKey = Buffer.alloc(32, 7);

async function websocket() {
  const relay = await startWsRelay({ host: "127.0.0.1", issuer });
  await sleep(5);
  return {
    revoke: relay.revoke,
    publish: (slot) => {
      const credentials = { presented: issuer.issue(session, "Publisher", 60_000), participant: driver };
      void wsPublish(() => relay.address, slot, credentials);
    },
    subscribe: (credentials, on) => wsSubscribe(() => relay.address, credentials, on),
    close: relay.close,
  };
}

async function peerkit() {
  const relay = await startPeerkitRelay({ listen: "127.0.0.1:0" });
  const nodes = [await startPeerkitNode({ relay: relay.address }), await startPeerkitNode({ relay: relay.address })];
  const agent = nodes[0].ownAgentId;
  for (let i = 0; i < 100 && !nodes[1].agentStore.get(agent)?.addresses.length; i++) await sleep(50);
  const revocations = new Revocations(0);
  return {
    revoke: (ride, epoch) => revocations.revoke(ride, epoch),
    publish: (slot) => peerkitPublish(nodes[0], slot, { issuer, revocations, ride: "ride-a", paced: true }),
    subscribe: (credentials, on) => peerkitSubscribe(nodes[1], agent, credentials, on),
    close: async () => {
      for (const n of nodes) await n.shutDown();
      await relay.close();
    },
  };
}

for (const [name, make] of Object.entries({ websocket, peerkit })) {
  describe(name, () => {
    const slot = new Slot();
    let [transport, timer, sequence] = [undefined, undefined, 0];
    before(async () => {
      transport = await make();
      const sealer = new Sealer(frameKey, session);
      const sample = () => encodeSample({ observedAtMs: Date.now(), latE7: 394_699_000, lonE7: -3_763_000, accuracyM: 7 });
      timer = setInterval(() => slot.put(sealer.seal(1, ++sequence, sample())), 100);
      transport.publish(slot);
      await sleep(300);
    });
    after(async () => {
      clearInterval(timer);
      await transport.close();
    });

    /** Resolves to { got, why } after the connection ends or `ms` pass. */
    async function attempt(presented, participant, ms = 800) {
      const out = { got: 0, why: "open" };
      const on = { onUp: () => {}, onFrame: () => out.got++ };
      const link = transport.subscribe({ presented, participant }, on).then(
        (why) => (out.why = why),
        (e) => (out.why = e.code ?? e.name),
      );
      await Promise.race([link, sleep(ms)]);
      return out;
    }
    const grant = (s = session, role = "Subscriber", ttl = 60_000, at = Date.now()) => issuer.issue(s, role, ttl, at);

    test("the right passenger receives frames", async () => {
      const { got, why } = await attempt(grant(), passenger);
      assert.ok(got >= 3, `${got} ${why}`);
    });
    test("an expired grant", async () =>
      assert.deepEqual(await attempt(grant(session, "Subscriber", 1_000, Date.now() - 2_000), passenger), { got: 0, why: "GrantExpired" }));
    test("a grant changed after it was issued", async () => {
      const g = grant();
      g.grant = { ...g.grant, expiresAtMs: g.grant.expiresAtMs + 1 };
      assert.deepEqual(await attempt(g, passenger), { got: 0, why: "GrantRefused" });
    });
    test("a captured grant without the participant's key", async () =>
      assert.deepEqual(await attempt(grant(), stranger), { got: 0, why: "WrongParticipant" }));
    test("another ride's passenger gets none of this ride's frames", async () => {
      const other = { ...session, ride: "ride-b", passenger: stranger.key };
      assert.equal((await attempt(grant(other), stranger)).got, 0);
    });
    test("the driver's own grant does not read", async () =>
      assert.equal((await attempt(grant(session, "Publisher"), driver)).got, 0));
    test("a revocation ends the open connection, and the same grant cannot return", async () => {
      const g = grant();
      const receiver = new TrackReceiver(1, new Sealer(frameKey, session));
      let revokedAt;
      const late = [];
      const on = {
        onUp: () => {},
        onFrame: (f) => {
          if (revokedAt) late.push(Date.now() - revokedAt);
          receiver.accept(f);
        },
      };
      const link = transport.subscribe({ presented: g, participant: passenger }, on);
      await sleep(400);
      assert.ok(receiver.lastSequence > 0);
      revokedAt = Date.now();
      transport.revoke("ride-a", 1);
      assert.equal(await link, "Revoked");
      receiver.end("Revoked");
      assert.ok(late.every((ms) => ms < 20), `${late}`);
      assert.deepEqual(await attempt(g, passenger), { got: 0, why: "Revoked" });
    });
  });
}

test("a hostile PeerKit driver cannot show duplicated, reordered or foreign frames", async () => {
  const relay = await startPeerkitRelay({ listen: "127.0.0.1:0" });
  const nodes = [await startPeerkitNode({ relay: relay.address }), await startPeerkitNode({ relay: relay.address })];
  const agent = nodes[0].ownAgentId;
  for (let i = 0; i < 100 && !nodes[1].agentStore.get(agent)?.addresses.length; i++) await sleep(50);
  const [good, foreign] = [new Sealer(frameKey, session), new Sealer(Buffer.alloc(32, 8), session)];
  const at = (ms) => encodeSample({ observedAtMs: ms, latE7: 1, lonE7: 1, accuracyM: 1 });
  const now = Date.now();
  const f = (n) => good.seal(1, n, at(now - 1_000 + n));
  const frames = [f(1), f(3), f(3), f(2), foreign.seal(1, 9, at(now)), f(4)];
  nodes[0].registerStreamHandler(PROTOCOL, (_agent, stream) => {
    for (const x of frames) stream.send(frameMessage(x));
  });
  await nodes[1].transport.connect(nodes[1].agentStore.get(agent).addresses);
  const stream = await nodes[1].createStream(agent, PROTOCOL);
  const receiver = new TrackReceiver(1, new Sealer(frameKey, session));
  const seen = [];
  stream.addEventListener("message", (m) => {
    try {
      seen.push(receiver.accept(Buffer.from(m).subarray(1)));
    } catch (e) {
      seen.push(e.code);
    }
  });
  await sleep(1_000);
  assert.deepEqual(seen, [1, 3, "OutOfOrder", "OutOfOrder", "SealBroken", 4]);
  for (const n of nodes) await n.shutDown();
  await relay.close();
});
after(() => setTimeout(() => process.exit(), 500).unref());
