import assert from "node:assert/strict";

export async function negative(p, d, a, agreement, digest) {
  const { terms, receipt, passenger } = agreement;
  const reject = (agent, fn, payload, reason) =>
    assert.rejects(agent.call(fn, payload), reason);
  await reject(p, "publish_policy", 1, /invalid policy author or version/);
  await reject(a, "publish_policy", 2, /invalid policy author or version/);
  await reject(a, "try_policy_update", terms.policy, /immutable/);
  await reject(
    d,
    "try_policy_update",
    terms.policy,
    /immutable|mandatory record is missing/,
  );
  const redacted = { ...terms, private_note: "" };
  await reject(a, "consent", redacted, /participant required/);
  await reject(d, "issue", [digest, 2, receipt.expires], /authority required/);
  await reject(
    a,
    "retain",
    { ...agreement, terms: redacted },
    /participant required/,
  );
  await reject(d, "consent", { ...terms, version: 2 }, /invalid schema/);
  await reject(p, "consent", { ...terms, driver: p.key }, /invalid roles/);
  await reject(p, "retain", { ...agreement, driver: null }, /missing consent/);
  await reject(
    p,
    "retain",
    { ...agreement, passenger: null },
    /missing consent/,
  );
  await reject(
    p,
    "retain",
    { ...agreement, driver: passenger },
    /invalid consent/,
  );
  await reject(
    d,
    "retain",
    { ...agreement, terms: { ...terms, fare_minor: 1296 } },
    /invalid consent/,
  );
  await reject(
    p,
    "retain",
    { ...agreement, receipt: { ...receipt, epoch: 2 } },
    /invalid receipt/,
  );
  const expired = await a.call("issue", [digest, 1, Date.now() - 5000]);
  await reject(
    p,
    "retain",
    { ...agreement, receipt: expired },
    /reservation expired/,
  );
  await reject(d, "finish", terms.request, /agreement required/);
  for (const x of [p, d, a]) assert.deepEqual(await x.call("history"), []);
  console.log("16 negative checks passed");
}
