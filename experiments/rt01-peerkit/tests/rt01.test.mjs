// Contract and hostile-input tests without a network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { admit, Pipe, present, Revocations, simulatedParticipant, Slot } from "../lib/link.mjs";
import * as rt from "../lib/rt01.mjs";

const key = Buffer.alloc(32, 7);
const [driver, passenger, stranger] = [1, 2, 3].map(() => simulatedParticipant().key);
const session = { ride: "ride-a", bookingRevision: 5, epoch: 1, driver, passenger };
const issuer = new rt.StubIssuer(Buffer.alloc(32, 9));
const at = (ms) => rt.encodeSample({ observedAtMs: ms, latE7: 394_699_000, lonE7: -3_763_000, accuracyM: 7 });
const code = (c) => ({ code: c });
const receiver = (s = session) => new rt.TrackReceiver(1, new rt.Sealer(key, s));
const sealer = new rt.Sealer(key, session);

test("a sample has the bytes that crates/huber-rt produces", () => {
  // Made with huber_rt::Sample::new(1_798_761_600_123, 394_699_000, -3_763_000, 7).encode()
  const vector = "0100000001a2ce8bd47b1786a0f8ffc694c80007" + "00".repeat(108);
  assert.equal(at(1_798_761_600_123).toString("hex"), vector);
  assert.equal(rt.FRAME_LEN, 180);
});

test("a duplicate, a reordered and a too old frame are refused", () => {
  const [now, r] = [Date.now(), receiver()];
  assert.equal(r.accept(sealer.seal(1, 5, at(now - 200)), now), 5);
  assert.throws(() => r.accept(sealer.seal(1, 5, at(now - 100)), now), code("OutOfOrder"));
  assert.throws(() => r.accept(sealer.seal(1, 4, at(now - 100)), now), code("OutOfOrder"));
  // A newer sequence with an older fix.
  assert.throws(() => r.accept(sealer.seal(1, 6, at(now - 300)), now), code("OutOfOrder"));
  const late = receiver();
  assert.throws(() => late.accept(sealer.seal(1, 1, at(now - 30_000)), now), code("TooOld"));
  assert.equal(late.view(now).ageMs, null);
});

test("a frame of another ride, epoch or key never opens, and uses up no sequence", () => {
  const [now, r] = [Date.now(), receiver()];
  const other = new rt.Sealer(key, { ...session, ride: "ride-b" });
  assert.throws(() => r.accept(other.seal(1, 900, at(now)), now), code("SealBroken"));
  assert.throws(() => r.accept(sealer.seal(2, 900, at(now)), now), code("WrongEpoch"));
  const altered = sealer.seal(1, 1, at(now));
  altered.writeBigUInt64BE(900n, 4);
  assert.throws(() => r.accept(altered, now), code("SealBroken"));
  assert.equal(r.accept(sealer.seal(1, 1, at(now)), now), 1);
});

test("nothing is shown after a revocation, and a position ages and disappears", () => {
  const [now, r] = [Date.now(), receiver()];
  r.accept(sealer.seal(1, 1, at(now)), now);
  assert.equal(r.view(now + 9_999).state, "Fresh");
  assert.equal(r.view(now + 10_000).state, "Stale");
  assert.equal(r.view(now + 30_000).ageMs, null);
  r.accept(sealer.seal(1, 2, at(now + 1)), now + 1);
  r.end("Revoked");
  assert.deepEqual(r.view(now + 2), { state: "TerminatedRevoked", ageMs: null });
  assert.throws(() => r.accept(sealer.seal(1, 3, at(now + 3)), now + 3), code("EndedRevoked"));
});

test("a grant is refused for another ride, role, participant or time", () => {
  const now = Date.now();
  const { grant } = issuer.issue(session, "Subscriber", 60_000, now);
  const check = (...a) => () => rt.checkGrant(grant, ...a);
  check(passenger, "ride-a", "Subscriber", now)();
  assert.throws(check(passenger, "ride-b", "Subscriber", now), code("WrongRide"));
  assert.throws(check(passenger, "ride-a", "Publisher", now), code("WrongRole"));
  assert.throws(check(stranger, "ride-a", "Subscriber", now), code("WrongParticipant"));
  assert.throws(check(passenger, "ride-a", "Subscriber", now + 60_000), code("GrantExpired"));
  assert.throws(check(passenger, "ride-a", "Subscriber", now - 5_001), code("GrantNotYetValid"));
  const altered = { ...issuer.issue(session, "Subscriber", 60_000, now) };
  altered.grant = { ...altered.grant, expiresAtMs: altered.grant.expiresAtMs + 1 };
  assert.throws(() => issuer.verify(altered), code("GrantRefused"));
});

test("a revocation lost in a restart does not revive a grant", () => {
  const { grant } = issuer.issue(session, "Subscriber", 60_000, 1_000);
  assert.throws(() => new Revocations(1_001).check(grant), code("GrantTooOld"));
});

test("a slot keeps one frame, and only a newer one", () => {
  const slot = new Slot();
  const frames = [1, 3, 2].map((n) => sealer.seal(1, n, at(Date.now())));
  assert.deepEqual(frames.map((f) => slot.put(f)), [true, true, false]);
  assert.equal(rt.frameSequence(slot.get()), 3);
});

test("no refusal carries a value", () => {
  const e = new rt.Refused("WrongRide");
  assert.equal(`${e}`, "Error: WrongRide");
});

test("a recorded handshake is refused on a new connection", async () => {
  const participant = simulatedParticipant();
  const mine = { ...session, passenger: participant.key };
  const presented = issuer.issue(mine, "Subscriber", 60_000);
  const revocations = new Revocations(0);
  let hello;
  const a = new Pipe((m) => queueMicrotask(() => b.deliver(m)), () => {});
  const b = new Pipe((m) => queueMicrotask(() => ((hello = m), a.deliver(m))), () => {});
  const admitted = admit(a, { issuer, revocations });
  await present(b, { presented, participant });
  assert.equal((await admitted).session.ride, "ride-a");

  const c = new Pipe((m) => m[0] === 0 && queueMicrotask(() => c.deliver(hello)), () => {});
  await assert.rejects(admit(c, { issuer, revocations }), code("WrongParticipant"));
});
