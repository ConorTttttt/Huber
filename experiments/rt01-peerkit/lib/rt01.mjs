// The RT-01 data contract from crates/huber-rt, repeated in JavaScript so that PeerKit can carry
// it: Sample v1, Frame, TrackingGrant rules and TrackReceiver. Nothing new is defined here.
// tests/rt01.test.mjs checks the bytes against a vector made by the Rust crate.
//
// SYNTHETIC ONLY. Grants carry a shared-key MAC in place of a Market signature, and both ends are
// handed the frame key. Neither is a design for production.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";

export const SAMPLE_LEN = 128;
export const SEALED_LEN = 24 + SAMPLE_LEN + 16;
/** epoch(4) sequence(8) sealed(168) */
export const FRAME_LEN = 12 + SEALED_LEN;
/** TrackingLimits::provisional(), not approved values. */
export const LIMITS = { staleMs: 10_000, hideMs: 30_000, maxGrantMs: 300_000, maxAheadMs: 5_000 };

export class Refused extends Error {
  constructor(code) {
    super(code); // Never holds a position, ride or participant.
    this.code = code;
  }
}
const ensure = (ok, code) => {
  if (!ok) throw new Refused(code);
};

export function encodeSample({ observedAtMs, latE7, lonE7, accuracyM }) {
  const b = Buffer.alloc(SAMPLE_LEN);
  b[0] = 1;
  b.writeBigUInt64BE(BigInt(observedAtMs), 2);
  b.writeInt32BE(latE7, 10);
  b.writeInt32BE(lonE7, 14);
  b.writeUInt16BE(accuracyM, 18);
  return b;
}

export function decodeSample(b) {
  ensure(b.length === SAMPLE_LEN && b[0] === 1, "MalformedSample");
  const s = {
    observedAtMs: Number(b.readBigUInt64BE(2)),
    latE7: b.readInt32BE(10),
    lonE7: b.readInt32BE(14),
    accuracyM: b.readUInt16BE(18),
  };
  const inRange = Math.abs(s.latE7) <= 900_000_000 && Math.abs(s.lonE7) <= 1_800_000_000;
  ensure(inRange, "InvalidCoordinates");
  ensure(s.accuracyM > 0 && encodeSample(s).equals(b), "MalformedSample");
  return s;
}

/** Test sealer with a key given to both ends. Binds ride, epoch and sequence. */
export class Sealer {
  constructor(key, session) {
    this.key = key;
    this.context = Buffer.from(JSON.stringify(sessionFields(session)));
  }
  #cipher(nonce, head) {
    return xchacha20poly1305(this.key, nonce, Buffer.concat([this.context, head]));
  }
  seal(epoch, sequence, sample) {
    const head = Buffer.alloc(12);
    head.writeUInt32BE(epoch, 0);
    head.writeBigUInt64BE(BigInt(sequence), 4);
    const nonce = randomBytes(24);
    return Buffer.concat([head, nonce, this.#cipher(nonce, head).encrypt(sample)]);
  }
  open(frame) {
    try {
      const head = frame.subarray(0, 12);
      return Buffer.from(this.#cipher(frame.subarray(12, 36), head).decrypt(frame.subarray(36)));
    } catch {
      throw new Refused("SealBroken");
    }
  }
}

export const frameEpoch = (f) => f.readUInt32BE(0);
export const frameSequence = (f) => Number(f.readBigUInt64BE(4));

const sessionFields = ({ ride, bookingRevision, epoch, driver, passenger }) => ({
  ride,
  bookingRevision,
  epoch,
  driver,
  passenger,
});
const grantBytes = (g) =>
  JSON.stringify([sessionFields(g.session), g.role, g.issuedAtMs, g.expiresAtMs]);

/** STUB for the Market's signature: whoever can check a grant can also forge one. */
export class StubIssuer {
  constructor(key) {
    this.key = key;
  }
  #mac(grant) {
    return createHmac("sha256", this.key).update(grantBytes(grant)).digest();
  }
  issue(session, role, ttlMs, issuedAtMs = Date.now()) {
    const grant = { session, role, issuedAtMs, expiresAtMs: issuedAtMs + ttlMs };
    return { grant, proof: this.#mac(grant).toString("hex") };
  }
  verify(presented) {
    const proof = Buffer.from(String(presented?.proof), "hex");
    ensure(presented?.grant?.session && proof.length === 32, "GrantRefused");
    ensure(timingSafeEqual(proof, this.#mac(presented.grant)), "GrantRefused");
    return presented.grant;
  }
}

/** TrackingGrant::check, in the same order. `callerKey` was proven by the connection. */
export function checkGrant(grant, callerKey, ride, role, now = Date.now()) {
  const { session } = grant;
  ensure(session.ride === ride, "WrongRide");
  ensure(grant.role === role, "WrongRole");
  const party = role === "Publisher" ? session.driver : session.passenger;
  ensure(party === callerKey, "WrongParticipant");
  const life = grant.expiresAtMs - grant.issuedAtMs;
  ensure(life > 0 && life <= LIMITS.maxGrantMs, "GrantLifetime");
  ensure(now < grant.expiresAtMs, "GrantExpired");
  ensure(grant.issuedAtMs <= now + LIMITS.maxAheadMs, "GrantNotYetValid");
}

/** TrackReceiver: the passenger's end. Holds at most one position. */
export class TrackReceiver {
  constructor(epoch, sealer) {
    this.epoch = epoch;
    this.sealer = sealer;
    this.link = "Connecting";
    this.ended = null;
    this.lastSequence = 0;
    this.lastObserved = 0;
    this.shown = null;
  }
  end(reason) {
    if (this.ended !== "Revoked") this.ended = reason;
    this.shown = null;
  }
  /** Returns the sequence it will show, or throws why the frame is refused. */
  accept(frame, now = Date.now()) {
    if (this.ended) throw new Refused(`Ended${this.ended}`);
    ensure(frame.length === FRAME_LEN, "MalformedSample");
    ensure(frameEpoch(frame) === this.epoch, "WrongEpoch");
    const sequence = frameSequence(frame);
    ensure(sequence > this.lastSequence, "OutOfOrder");
    const sample = decodeSample(this.sealer.open(frame));
    this.lastSequence = sequence;
    ensure(sample.observedAtMs <= now + LIMITS.maxAheadMs, "ClockAhead");
    ensure(sample.observedAtMs > this.lastObserved, "OutOfOrder");
    this.lastObserved = sample.observedAtMs;
    // `accept` refuses what the Rust receiver would erase at its next `view`.
    ensure(now - sample.observedAtMs < LIMITS.hideMs, "TooOld");
    this.shown = { sequence, sample };
    return sequence;
  }
  view(now = Date.now()) {
    const age = this.shown && Math.max(0, now - this.shown.sample.observedAtMs);
    if (this.shown && age >= LIMITS.hideMs) this.shown = null;
    if (this.ended) return { state: `Terminated${this.ended}`, ageMs: null };
    if (!this.shown) return { state: this.lastSequence ? "Unavailable" : "Waiting", ageMs: null };
    const state = this.link === "Disconnected" ? this.link : age < LIMITS.staleMs ? "Fresh" : "Stale";
    return { state, ageMs: age, sequence: this.shown.sequence };
  }
}
