// The Huber-side code that any byte pipe needs to become a latest-value channel. Both transports
// use it unchanged, so a difference between them comes from the transport.
//
// A pipe is { send(bytes), close(), onMessage, onClose }. Messages: type(1) then the body.
import { createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { checkGrant, FRAME_LEN, frameSequence, LIMITS, Refused } from "./rt01.mjs";

export const T = { CHALLENGE: 0, HELLO: 1, ACCEPT: 2, FRAME: 3, ACK: 4, PING: 5, PONG: 6, END: 7 };
/** Same values as the relay in PR #36. */
export const PING_MS = 4_000;
export const DEAD_MS = 10_000;
export const HANDSHAKE_MS = 5_000;

const msg = (type, body = Buffer.alloc(0)) => Buffer.concat([Buffer.from([type]), body]);
const CONTEXT = "huber/rt01-peerkit-experiment/proof/v1";

/** A frame can arrive in the same read as the end of the handshake, before its reader exists. */
export class Pipe {
  #handler = null;
  #early = [];
  constructor(send, close) {
    Object.assign(this, { send, close, onClose: () => {} });
  }
  set onMessage(f) {
    this.#handler = f;
    while (this.#handler && this.#early.length) this.deliver(this.#early.shift());
  }
  deliver(m) {
    if (this.#handler) this.#handler(m);
    else if (this.#early.length < 4) this.#early.push(m);
    else this.close();
  }
}

/** SIMULATED participant. A real one is a Holochain agent key. */
export function simulatedParticipant() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const key = publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  return { key, privatePem: privateKey.export({ format: "pem", type: "pkcs8" }) };
}
const spki = (hex) =>
  createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(hex, "hex")]),
    format: "der",
    type: "spki",
  });
// `binding` names both ends of the encrypted connection when the transport can prove them.
const transcript = (challenge, binding, presented) =>
  Buffer.from([CONTEXT, challenge.toString("hex"), binding, JSON.stringify(presented)].join("\n"));

/** Keeps revocations until every grant they cover has expired. In memory, like huber-rt. */
export class Revocations {
  #through = new Map();
  #watch = new Set();
  // A revocation lost in a restart must not revive a grant, so older grants are refused.
  constructor(now = Date.now()) {
    this.startedAt = now;
  }
  revoke(ride, epoch) {
    this.#through.set(ride, Math.max(epoch, this.#through.get(ride) ?? 0));
    for (const f of [...this.#watch]) f();
  }
  check({ session, issuedAtMs }) {
    if (issuedAtMs < this.startedAt) throw new Refused("GrantTooOld");
    if (session.epoch <= (this.#through.get(session.ride) ?? 0)) throw new Refused("Revoked");
  }
  watch(f) {
    this.#watch.add(f);
    return () => this.#watch.delete(f);
  }
}

/** Runs the handshake on the side that checks grants. Resolves to the admitted grant. */
export function admit(pipe, { issuer, revocations, role, ride, binding = "" }) {
  return new Promise((resolve, reject) => {
    const challenge = randomBytes(32);
    const fail = (code) => {
      clearTimeout(timer);
      pipe.send(msg(T.END, Buffer.from(code)));
      pipe.close();
      reject(new Refused(code));
    };
    const timer = setTimeout(() => fail("HandshakeTimeout"), HANDSHAKE_MS);
    pipe.onClose = () => (clearTimeout(timer), reject(new Refused("Closed")));
    pipe.onMessage = (m) => {
      try {
        if (m[0] !== T.HELLO || m.length > 4096) throw new Refused("BadHello");
        const { presented, signature } = JSON.parse(m.subarray(1));
        const grant = issuer.verify(presented);
        const wanted = role ?? grant.role;
        const holder = wanted === "Publisher" ? grant.session.driver : grant.session.passenger;
        const signed = transcript(challenge, binding, presented);
        if (!verify(null, signed, spki(holder), Buffer.from(signature, "hex")))
          throw new Refused("WrongParticipant");
        checkGrant(grant, holder, ride ?? grant.session.ride, wanted);
        revocations.check(grant);
        clearTimeout(timer);
        pipe.onMessage = null;
        pipe.send(msg(T.ACCEPT));
        resolve(grant);
      } catch (e) {
        fail(e.code ?? "BadHello");
      }
    };
    pipe.send(msg(T.CHALLENGE, challenge));
  });
}

/** The other side: proves possession of the participant key for this connection. */
export function present(pipe, { presented, participant, binding = "" }) {
  return new Promise((resolve, reject) => {
    const fail = (code) => (clearTimeout(timer), pipe.close(), reject(new Refused(code)));
    const timer = setTimeout(() => fail("HandshakeTimeout"), HANDSHAKE_MS);
    pipe.onClose = () => fail("Closed");
    pipe.onMessage = (m) => {
      if (m[0] === T.CHALLENGE) {
        const signed = transcript(m.subarray(1), binding, presented);
        const signature = sign(null, signed, participant.privatePem).toString("hex");
        pipe.send(msg(T.HELLO, Buffer.from(JSON.stringify({ presented, signature }))));
      } else if (m[0] === T.ACCEPT) {
        clearTimeout(timer);
        pipe.onMessage = null;
        resolve();
      } else fail(m[0] === T.END ? m.subarray(1).toString() : "BadReply");
    };
  });
}

/** One frame, replaced by a newer one and dropped when too old. */
export class Slot {
  frame = null;
  #watch = new Set();
  put(frame, takenAt = Date.now()) {
    if (this.frame && frameSequence(frame) <= frameSequence(this.frame)) return false;
    [this.frame, this.takenAt] = [Buffer.from(frame), takenAt];
    for (const f of [...this.#watch]) f();
    return true;
  }
  get() {
    if (this.frame && Date.now() - this.takenAt >= LIMITS.hideMs) this.frame = null;
    return this.frame;
  }
  clear() {
    this.frame = null;
  }
  watch(f) {
    this.#watch.add(f);
    return () => this.#watch.delete(f);
  }
}

/**
 * Sends the newest frame of `slot`. When paced, a frame leaves only after the far end confirmed
 * the one before, so no buffer below can hold more than one. Unpaced shows what happens without.
 */
export function serve(pipe, slot, { paced = true, grant, revocations, onEnd = () => {} }) {
  let [sent, waiting, lastHeard, done] = [0, 0, Date.now(), false];
  const finish = (reason, tell) => {
    if (done) return;
    done = true;
    [ping, expiry].forEach(clearTimeout);
    unwatch.forEach((f) => f());
    if (tell) pipe.send(msg(T.END, Buffer.from(reason)));
    pipe.close();
    onEnd(reason);
  };
  // Checked again at the moment of sending.
  const allowed = () => {
    if (Date.now() >= grant.expiresAtMs) return finish("Expired", true);
    try {
      revocations.check(grant);
      return true;
    } catch (e) {
      finish(e.code, true);
    }
  };
  const push = () => {
    if (done || (paced && waiting) || !allowed()) return;
    const frame = slot.get();
    if (!frame || frameSequence(frame) <= sent) return;
    sent = frameSequence(frame);
    waiting = Date.now();
    pipe.send(msg(T.FRAME, frame));
  };
  pipe.onClose = () => finish("Closed");
  pipe.onMessage = (m) => {
    lastHeard = Date.now();
    if (m[0] === T.ACK) {
      waiting = 0;
      push();
    }
  };
  const ping = setInterval(() => {
    const unconfirmed = paced && waiting && Date.now() - waiting > DEAD_MS;
    if (unconfirmed || Date.now() - lastHeard > DEAD_MS) finish("Silent");
    else pipe.send(msg(T.PING));
  }, PING_MS);
  const expiry = setTimeout(allowed, Math.max(0, grant.expiresAtMs - Date.now()));
  const unwatch = [slot.watch(push), revocations.watch(allowed)];
  push();
}

/** Reads continuously and confirms every frame. Resolves with why the link ended. */
export function consume(pipe, onFrame) {
  return new Promise((resolve) => {
    let lastHeard = Date.now();
    const finish = (reason) => (clearInterval(timer), pipe.close(), resolve(reason));
    const timer = setInterval(() => Date.now() - lastHeard > DEAD_MS && finish("Silent"), 500);
    pipe.onClose = () => finish("Closed");
    pipe.onMessage = (m) => {
      lastHeard = Date.now();
      if (m[0] === T.FRAME && m.length === 1 + FRAME_LEN) {
        pipe.send(msg(T.ACK));
        onFrame(m.subarray(1));
      } else if (m[0] === T.PING) pipe.send(msg(T.PONG));
      else if (m[0] === T.END) finish(m.subarray(1).toString());
    };
  });
}
export const frameMessage = (frame) => msg(T.FRAME, frame);
