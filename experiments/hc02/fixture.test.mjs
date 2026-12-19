import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { audit, terms, consent, finish, hash } from "./wire.mjs";
const {
  authority,
  evidence: e,
  statements,
} = JSON.parse(readFileSync("v1.json"));
const s = e.intent.terms;
assert.deepEqual(audit(e, authority), { eligible: true, paid: false });
assert.deepEqual(statements, [
  hash(s),
  consent(s, "passenger"),
  consent(s, "driver"),
  finish(e.seal.receipt, "reported"),
  finish(e.seal.receipt, "confirmed"),
]);
for (const value of [
  "1.0",
  "1e0",
  '1,"market":1',
  '1,"extra":1',
  "-1",
  "2",
  "null",
]) {
  assert.throws(() => terms(s.replace('"market":1', '"market":' + value)));
}
assert.throws(() => audit({ ...e, report: e.intent.driver }, authority));
assert.throws(() => audit({ ...e, decision: "disputed" }, authority));
assert.throws(() =>
  audit(
    {
      ...e,
      seal: { ...e.seal, receipt: e.seal.receipt.replace(",7,5,", ",8,5,") },
    },
    authority,
  ),
);
