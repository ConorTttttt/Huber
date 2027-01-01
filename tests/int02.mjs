// Run from int02/ with a fresh, private INT02_HOME, Vite and real release binaries.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { copyFileSync, readFileSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  agents,
  boot,
  shutdown,
  market,
  restart,
  stopMarket,
  startMarket,
  vault,
} from "../int02/bridge.mjs";
import { canonical } from "../int02/command.mjs";
import {
  sync,
  metrics,
  measure,
  canaries,
  cleanLogs,
  until,
  root,
} from "../int02/runtime.mjs";

let browser;
const pages = new Map();
const see = (page, text) =>
  page.getByText(text, { exact: true }).first().waitFor();
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).click();
const base = "http://127.0.0.1:4318/v1/";
const auth = (id) => ({ authorization: "Bearer " + agents.get(id).token });
async function page(id) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  pages.set(id, p);
  p.setDefaultTimeout(25000);
  await p.route("https://**", (r) => r.abort());
  await p.goto("http://127.0.0.1:3000/?int02=" + id);
  await p.getByLabel("Session code").fill(agents.get(id).token);
  await click(p, "Connect agent");
  await see(p, "Holochain agent connected");
  return p;
}
async function lost(page) {
  let dropped = false;
  await page.route(
    "**/v1/command",
    async (r) => {
      const response = await r.fetch();
      assert.ok(response.ok());
      dropped = true;
      await r.abort();
    },
    { times: 1 },
  );
  return () => assert.ok(dropped);
}
function contains(value, needle) {
  if (typeof value === "string" || value instanceof Uint8Array)
    return Buffer.from(value).includes(needle);
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value) && value.every(Number.isInteger))
    return Buffer.from(value).includes(needle);
  return Object.entries(value).some(
    ([k, v]) => k.includes(needle) || contains(v, needle),
  );
}

assert.ok(!existsSync(root + "/founding"), "Use fresh state");
try {
  canaries.push("PLACE-test-903", "GPS-test-552", "NOTE-test-73");
  const delayed = process.argv.includes("--delayed");
  await boot(delayed);
  const keys = [...agents.values()].map((a) => a.raw);
  assert.equal(new Set(keys).size, 5);
  console.log(
    "resident KiB",
    [...agents.values()].map((a) =>
      Number(
        readFileSync("/proc/" + a.proc.pid + "/status", "utf8").match(
          /VmRSS:\s+(\d+)/,
        )[1],
      ),
    ),
  );
  for (const [path, headers, body] of [
    ["status/2", {}, ""],
    ["status/4", auth(2), ""],
    [
      "command",
      auth(2),
      JSON.stringify({ actor: 4, action: "Available", id: randomUUID() }),
    ],
  ]) {
    assert.equal(
      (await fetch(base + path, { headers, method: "POST", body })).status,
      403,
    );
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const p = await page(2);
  const other = await page(3);
  const d = await page(4);
  for (const driver of [d, await page(1), await page(5)])
    await driver.getByRole("switch", { name: "Go Online" }).click();
  for (const passenger of [p, other]) {
    await passenger
      .getByLabel("Pickup", { exact: true })
      .selectOption("lan-station");
    await passenger
      .getByLabel("Destination", { exact: true })
      .selectOption("lan-uni");
    await passenger.getByRole("radio", { name: /Driver 5 ·/ }).waitFor();
    assert.equal(await passenger.getByRole("radio").count(), 3);
    assert.ok(
      await passenger.getByRole("radio", { name: /Driver 4 ·/ }).isChecked(),
    );
  }
  const offer = await lost(p);
  await click(p, "Request ride");
  await see(p, "Waiting for driver");
  offer();
  await click(other, "Request ride");
  await see(other, "Waiting for driver");
  const section = (id) =>
    d
      .locator("section")
      .filter({ hasText: "Passenger " + id + " · Driver 4" })
      .last();
  await click(section(2), "Accept");
  await see(p, "Reservation pending");
  await click(section(3), "Accept");
  await see(d, "Accept rejected · Busy");
  await click(other, "Cancel");
  await see(other, "Cancelled");
  console.log("PASS auth, discovery, dropped request, competing passenger");
  const trip = async () => (await market("status/2")).trips[0];
  const initial = await trip();
  const terms = initial.agreement.terms;
  await assert.rejects(agents.get(1).call("consent", terms));
  await assert.rejects(
    agents.get(2).call("consent", terms.replace('"market":1', '"market":2')),
  );
  const signature = await lost(p);
  await click(p, "Sign agreement");
  await see(p, "Awaiting driver signature");
  signature();
  await p.context().setOffline(true);
  const before = performance.now();
  await click(d, "Sign agreement");
  const committed = await until(async () => {
    const t = await trip();
    return t.agreement.evidence && t;
  }, "Missing confirmation");
  measure("commitFromSecondClick", before);
  await until(
    async () => agents.get(4).seen.has(committed.agreement_digest),
    "Missing driver copy",
  );
  assert.equal((await trip()).phase, "Recording");
  assert.equal(
    await d.getByText("Booking confirmed", { exact: true }).count(),
    0,
  );
  const e = committed.agreement.evidence;
  assert.equal(e.terms, terms);
  await assert.rejects(
    agents.get(4).call("verify", { ...e, passenger: e.driver }),
  );
  await assert.rejects(
    agents.get(2).call("verify", {
      ...e,
      terms: terms.replace('"revision":5', '"revision":6'),
    }),
  );
  assert.equal(
    await agents.get(4).call("retain", e),
    await agents.get(4).call("retain", e),
  );
  console.log("PASS live rejection, partial storage, duplicate marker");
  await stopMarket();
  copyFileSync(root + "/witness.sqlite", root + "/older.sqlite");
  await see(d, "Agent or Market unavailable · Recovery pending");
  const recovery = performance.now();
  await startMarket();
  let dropped = false;
  await p.route("**/v1/status/2/**", async (r) => {
    const reply = await r.fetch();
    if (!dropped && (await reply.json()).trips[0]?.phase === "Confirmed") {
      dropped = true;
      await r.abort();
    } else await r.fulfill({ response: reply });
  });
  await p.context().setOffline(false);
  for (const current of [p, d]) {
    await see(current, "Booking confirmed");
    await see(current, "Agreement established");
  }
  assert.ok(dropped);
  await p.unroute("**/v1/status/2/**");
  measure("partialRecovery", recovery);
  console.log(
    "PASS recovered both copies after Market restart and dropped confirmation",
  );
  if (delayed) {
    const all = [...agents.values()];
    const counts = await Promise.all(
      all.map(
        async (a) => (await a.admin.agentInfo({ dna_hashes: null })).length,
      ),
    );
    console.log("Peers before late sync", counts);
    assert.ok(counts.every((n) => n <= 1));
    await sync(all);
  }
  for (const [id, current] of [
    [2, p],
    [4, d],
  ]) {
    const a = agents.get(id);
    await a.close();
    await see(current, "Agent or Market unavailable · Recovery pending");
    await restart(id);
    await current.reload();
    await see(current, "Agreement established");
    assert.equal(a.raw, keys[id - 1]);
    assert.equal(await a.call("verify", e), committed.agreement_digest);
    console.log("Recovered", id, "SQLCipher", vault(a, committed));
    await current.getByText("Development diagnostics").click();
    await see(current, "Signatures · Verified locally");
  }
  await click(d, "Drive to pickup");
  await click(d, "Mark arrived");
  await click(p, "Verify synthetic pickup");
  await click(d, "Start journey");
  await click(d, "Reach halfway point");
  await click(d, "Report completion");
  await see(p, "Acknowledge completion");
  // The Market host tries to finish the ride for the passenger, with everything it has: no
  // signature, and another genuine agent willing to sign in the passenger's name.
  const reported = await trip();
  const { epoch, marketplace } = agents.get(2).trust;
  const forged = canonical({
    id: "2-" + randomUUID(),
    actor: 2,
    request: reported.terms.request,
    revision: reported.revision,
    action: "Acknowledge",
    epoch,
    market: 1,
    expiry: Math.floor(Date.now() / 1000) + 60,
  });
  const draft = {
    marketplace,
    participant: 2,
    agent_version: 1,
    role: "passenger",
    command: forged,
  };
  const wrong = await agents.get(4).call("author", draft);
  assert.equal(
    (await market("command", { command: forged, ...wrong })).error,
    "Signature",
  );
  assert.ok(
    (await market("command", { command: forged, statement: "", signature: "" }))
      .error,
  );
  assert.deepEqual(await trip(), { ...reported });
  // The agent signs commands that it reads, never a line it is handed.
  for (const change of [
    { participant: 4 },
    { role: "driver" },
    { command: " " + forged },
    { command: JSON.stringify(["huber.commit", 2, "0".repeat(64), 5, "Confirmed"]) },
  ])
    await assert.rejects(agents.get(2).call("author", { ...draft, ...change }));
  console.log("PASS forged completion refused by the witness and the agent");
  await click(p, "Acknowledge completion");
  for (const current of [d, p]) await see(current, "Completed · Unpaid");
  const counts = [];
  for (const [id, a] of agents) {
    const { source_chain_dump: chain, integration_dump: ops } = await a.dump();
    const records = chain.records.filter((r) => r.action.data.entry_type?.App);
    assert.equal(records.length, [2, 4].includes(id) ? 1 : 0);
    assert.ok(ops.integrated.length > 0);
    counts.push(ops.integrated.length);
    assert.equal(a.signals.length, 0);
    assert.ok(!contains(ops, "CreateLink"));
    for (const marker of [
      ...canaries,
      terms,
      e.seal,
      "lan-station",
      "lan-uni",
    ]) {
      assert.ok(!contains(ops, marker) && !contains(chain, marker));
      assert.ok(
        !contains(await pages.get(id).locator("body").innerText(), marker),
      );
      if (records.length)
        assert.ok(!readFileSync(a.dir + "/private.db").includes(marker));
    }
  }
  // The witness's host restores a copy from before the agreement was established. Its
  // signatures are all genuine. Both people keep a floor, so neither is shown that history.
  await stopMarket();
  copyFileSync(root + "/witness.sqlite", root + "/newest.sqlite");
  copyFileSync(root + "/older.sqlite", root + "/witness.sqlite");
  await startMarket();
  assert.notEqual((await trip()).phase, "Completed");
  for (const [id, current] of [
    [2, p],
    [4, d],
  ]) {
    await see(current, "Agent or Market unavailable · Recovery pending");
    await until(
      async () => existsSync(agents.get(id).dir + "/floor.json.conflict"),
      "Rollback not detected",
    );
  }
  await stopMarket();
  copyFileSync(root + "/newest.sqlite", root + "/witness.sqlite");
  await startMarket();
  for (const current of [d, p]) await see(current, "Completed · Unpaid");
  console.log("PASS restored witness refused by both participants' floors");
  assert.ok(cleanLogs());
  console.log(
    "PASS unpaid, restart, privacy snapshots",
    counts,
    JSON.stringify(metrics),
  );
} finally {
  await browser?.close();
  await shutdown();
}
