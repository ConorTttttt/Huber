import test from "node:test";
import assert from "node:assert/strict";
import { Sessions } from "./session.mjs";

test("single-use pairing, expiry, slot and region restrictions", () => {
  let time = 0;
  const p = new Sessions(2, () => time);
  const code = p.reset();
  assert.throws(() => p.login(code, 4, 1));
  assert.throws(() => p.login(code, 2, 2));
  time = 120000;
  assert.throws(() => p.login(code, 2, 1));
  const fresh = p.reset();
  const token = p.login(fresh, 2, 1);
  assert.throws(() => p.login(fresh, 2, 1));
  time += 299999;
  p.check("Bearer " + token);
  time++;
  assert.throws(() => p.check("Bearer " + token));
});
test("revocation and restart invalidate pending operations and session credentials", () => {
  const p = new Sessions(4);
  const token = p.login(p.reset(), 4, 1);
  const header = "Bearer " + token;
  p.check(header);
  const other = new Sessions(2);
  other.login(other.reset(), 2, 1);
  assert.throws(() => other.check(header));
  assert.throws(() => new Sessions(4).check(header));
  p.reset();
  assert.throws(() => p.check(header));
});
