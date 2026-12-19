import { createHash, verify, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
export const enc = JSON.stringify;
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const raw = (agent) =>
  Buffer.from(agent.key).subarray(3, 35).toString("hex");
export const price = JSON.parse(
  readFileSync(new URL("../../fixtures/lancaster.json", import.meta.url)),
);
export const quote = hash(enc(price));
export function terms(text) {
  const t = JSON.parse(text);
  const {
    domain,
    version,
    market,
    request,
    passenger,
    driver,
    quote: q,
    minor,
    expires,
    note,
  } = t;
  assert.equal(
    text,
    enc({
      domain,
      version,
      market,
      request,
      passenger,
      driver,
      quote: q,
      minor,
      expires,
      note,
    }),
  );
  assert.equal(domain, "hc02.terms");
  assert.equal(version, 1);
  assert.equal(market, 1);
  assert.equal(q, quote);
  assert.equal(minor, price.fare.total);
  assert.match(passenger, /^[a-f0-9]{64}$/);
  assert.match(driver, /^[a-f0-9]{64}$/);
  assert.notEqual(passenger, driver);
  assert.ok(
    Number.isSafeInteger(request) && request > 0 && request <= 4294967295,
  );
  assert.ok(Number.isSafeInteger(expires) && expires > 0);
  assert.ok(typeof note === "string" && /^[ -~]{0,512}$/.test(note));
  return t;
}
export function check(key, message, sig) {
  assert.match(sig, /^[a-f0-9]{128}$/);
  const pub = createPublicKey({
    format: "jwk",
    key: {
      kty: "OKP",
      crv: "Ed25519",
      x: Buffer.from(key, "hex").toString("base64url"),
    },
  });
  assert.ok(
    verify(null, Buffer.from(message), pub, Buffer.from(sig, "hex")),
    "signature",
  );
}
export const consent = (text, role) =>
  enc(["hc02.consent", 1, role, hash(text)]);
export const finish = (receipt, choice) =>
  enc(["hc02.completion", 1, choice, hash(receipt)]);
export function booking(intent, seal, authority) {
  const t = terms(intent.terms);
  for (const r of ["passenger", "driver"])
    check(t[r], consent(intent.terms, r), intent[r]);
  const expected = enc([
    "hc02.receipt",
    1,
    t.market,
    "1-7-" + t.request,
    t.request,
    t.passenger,
    t.driver,
    hash(intent.terms),
    quote,
    authority,
    7,
    5,
    t.expires,
    "Confirmed",
  ]);
  assert.equal(seal.receipt, expected);
  check(authority, expected, seal.signature);
  return t;
}
export function audit(e, authority) {
  const t = booking(e.intent, e.seal, authority);
  check(t.driver, finish(e.seal.receipt, "reported"), e.report);
  assert.ok(["confirmed", "disputed"].includes(e.decision));
  check(t.passenger, finish(e.seal.receipt, e.decision), e.response);
  return { eligible: e.decision === "confirmed", paid: false };
}
