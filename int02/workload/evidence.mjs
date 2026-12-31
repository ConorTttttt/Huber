// Checks agreement evidence without the Rust or zome code that produced it, so a fault
// shared by both still shows. Returns the names of failed checks, never the content.
import { createHash, createPublicKey, verify } from "node:crypto";

const sha = (text) => createHash("sha256").update(text).digest("hex");
// Buffer.from stops quietly at the first character that is not hexadecimal, so the text
// must be exactly what the protocol writes before anything decodes it.
const hex = (text, bytes) =>
  typeof text === "string" &&
  text.length === 2 * bytes &&
  /^[0-9a-f]+$/.test(text);
export const signed = (key, text, signature) => {
  if (!hex(key, 32) || !hex(signature, 64)) return false;
  try {
    return verify(
      null,
      Buffer.from(text),
      createPublicKey({
        key: Buffer.from("302a300506032b6570032100" + key, "hex"),
        type: "spki",
        format: "der",
      }),
      Buffer.from(signature, "hex"),
    );
  } catch {
    return false;
  }
};
export const digest = (terms) => sha(terms);
// Must match `digest(&Evidence)` in the coordinator, including field order.
export const marker = ({ terms, passenger, driver, seal }) =>
  sha(JSON.stringify({ terms, passenger, driver, seal }));

export function check(evidence, expected) {
  // The protocol denies unknown fields, so an extra one is not evidence either.
  if (
    Object.keys(evidence).sort().join() !== "driver,passenger,seal,terms" ||
    typeof evidence.terms !== "string"
  )
    return ["schema"];
  let t;
  try {
    t = JSON.parse(evidence.terms);
  } catch {
    return ["schema"];
  }
  if (!t || typeof t !== "object") return ["schema"];
  const canonical = JSON.stringify({
    domain: "huber.ride",
    version: 2,
    market: 1,
    epoch: expected.epoch,
    request: expected.request,
    reservation: `1-${expected.epoch}-${expected.request}`,
    passenger: expected.passenger,
    driver: expected.driver,
    quote: t.quote,
    authority: expected.authority,
    revision: 5,
    expiry: t.expiry,
    outcome: "Confirmed",
  });
  const problems = [];
  if (
    canonical !== evidence.terms ||
    !hex(t.quote, 32) ||
    !Number.isSafeInteger(t.expiry)
  )
    problems.push("canonical-bytes");
  const hash = digest(evidence.terms);
  if (hash !== expected.digest) problems.push("digest");
  for (const role of ["passenger", "driver"])
    if (
      !signed(
        expected[role],
        JSON.stringify(["huber.consent", 2, role, hash]),
        evidence[role],
      )
    )
      problems.push(role + "-signature");
  if (
    !signed(
      expected.authority,
      JSON.stringify(["huber.commit", 2, hash, 5, "Confirmed"]),
      evidence.seal,
    )
  )
    problems.push("market-seal");
  return problems;
}

// What every participant should hold, including those who should hold nothing. The audit
// opens each vault and chain against this list, so nobody is skipped.
export function inventory(slots, agreements) {
  const expected = new Map(slots.map((slot) => [slot, new Map()]));
  for (const { reservation, evidence, parties } of agreements)
    for (const slot of parties) expected.get(slot).set(reservation, evidence);
  return expected;
}

// A receipt is one participant's durable proof of a committed agreement: the encrypted
// vault row, the private source chain marker and the acknowledgement the Market holds.
//
// lost         the Market or a completed journey says it is held, and a copy is missing
// duplicate    more than one marker or vault row for one agreement
// conflicting  copies differ, fail the protocol check, or sit with someone else
// unsettled    the journey stopped first and nobody claimed the receipt was held
export function judge(audit, completed) {
  const r = {
    expected: 0,
    held: 0,
    lost: 0,
    duplicate: 0,
    conflicting: 0,
    unsettled: 0,
    problems: [],
  };
  const conflict = (why) => {
    r.conflicting++;
    r.problems.push(why);
  };
  for (const a of audit.agreements) {
    a.problems.forEach(conflict);
    for (const p of a.participants) {
      r.expected++;
      const rows = p.vault.matching;
      const markers = p.markers;
      if (markers > 1 || p.vault.rows > 1) r.duplicate++;
      if (p.vault.rows > rows) conflict("vault-differs");
      if (p.ack && rows && markers) r.held++;
      else if (p.ack || completed) r.lost++;
      else r.unsettled++;
    }
  }
  for (let i = 0; i < audit.strayMarkers; i++) conflict("stray-marker");
  for (let i = 0; i < audit.strayRows; i++) conflict("stray-vault-row");
  // Every scenario books exactly one ride, so a complete journey has two receipts.
  if (completed && audit.agreements.length !== 1) {
    r.lost += Math.max(0, 2 - r.expected);
    if (audit.agreements.length > 1) conflict("extra-agreement");
  }
  return r;
}
