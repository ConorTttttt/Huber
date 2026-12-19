import { checkSignals } from "./signals.mjs";
import { inspect } from "./inspect.mjs";
import { negative } from "./checks.mjs";
import { Agent, network, cleanup, until, sync } from "./lab.mjs";
import assert from "node:assert/strict";
const p = new Agent("passenger"),
  d = new Agent("driver"),
  a = new Agent("authority");
const agents = [a, p, d];
try {
  await network();
  await Promise.all(agents.map((x) => x.start()));
  console.log("Three independent admin WebSockets connected");
  a.key = await a.admin.generateAgentPubKey();
  for (const x of agents) await x.install(a.key);
  console.log("Three hApps enabled with authenticated app WebSockets");
  await sync(agents);
  const policy = await a.call("publish_policy", 1);
  console.log("policy created");
  for (const x of [p, d])
    await until(() => x.call("read_public", policy), "policy missing");
  console.log("policy retrieved");
  assert.equal(new Set(agents.map((x) => x.key.toString())).size, 3);
  for (const x of agents) assert.deepEqual(x.cell[0], a.cell[0]);
  const canaries = [
    "RIDER-984",
    "DRIVER-295",
    "PICKUP-14-Test-St",
    "DEST-23-Lab-Rd",
    "GPS-12.33211,45.56788",
    "PAY-TEST-552",
    "CHAT-canary-36",
  ];
  const terms = {
    version: 1,
    policy,
    request: 42,
    passenger: p.key,
    driver: d.key,
    fare_minor: 1295,
    private_note: canaries.join("|"),
  };
  const expiry = Date.now() + 180000;
  const packet = { terms, seq: 1, expires: expiry, ack: false };
  const digest = await p.call("digest", terms);
  const passenger = await p.call("consent", terms);
  await until(
    async () => {
      if (d.signals.length) return true;
      await p.call("dispatch", packet);
    },
    "proposal signal missing",
    10000,
  );
  const received = d.signals[0].terms;
  assert.deepEqual(received, terms);
  assert.deepEqual(await d.call("digest", received), digest);
  console.log("proposal received");
  await checkSignals(p, d, packet);
  const reordered = Object.fromEntries(Object.entries(terms).reverse());
  assert.deepEqual(await d.call("digest", reordered), digest);
  const driver = await d.call("consent", received);
  const receipt = await a.call("issue", [digest, 1, expiry]);
  const agreement = { terms, driver, passenger, receipt };
  await negative(p, d, a, agreement, digest);

  for (const x of [p, d]) {
    const hash = await x.call("retain", agreement);

    assert.deepEqual(await x.call("retain", agreement), hash);
  }
  console.log("retained");
  const sig = await d.call("finish", 42);
  const replacement = await a.call("issue", [digest, 2, expiry]);
  await assert.rejects(
    p.call("retain", { ...agreement, receipt: replacement }),
    /conflicting request/,
  );
  await assert.rejects(p.call("finish", 42), /driver required/);
  for (const x of [p, d]) {
    const completed = await x.call("record_completion", [42, sig]);
    assert.deepEqual(await x.call("record_completion", [42, sig]), completed);
    await assert.rejects(
      x.call("record_completion", [42, passenger]),
      /invalid completion/,
    );
  }
  await inspect(agents, canaries);
  const before = await d.call("history");
  assert.ok(before.some(([, e]) => e.completion));
  assert.equal(before.length, 2);
  await d.close();
  await p.call("dispatch", { ...packet, seq: 8, expires: Date.now() + 1000 });
  await d.start();
  await d.connect();
  await sync(agents);
  assert.deepEqual(await d.call("history"), before);
  const original = before.find(([, e]) => !e.completion);
  assert.deepEqual(await d.call("retain", agreement), original[0]);
  console.log("driver restarted, identical history and replay result");
  await until(async () => {
    if (d.signals.some((s) => s.seq === 9)) return true;
    await p.call("dispatch", { ...packet, seq: 9 });
  }, "reconnect failed");
  assert.ok(!d.signals.some((s) => [4, 8].includes(s.seq)));
  assert.equal((await d.call("history")).length, 2);
  console.log("PASS: private evidence recovered and fresh signal delivered");
} finally {
  await cleanup();
}
