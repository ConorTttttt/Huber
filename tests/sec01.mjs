// Synthetic browser/operator harness only. Run from int02 with a fresh running fleet.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
const root = process.env.SEC01_HOME;
const prior = process.argv.includes("--repeat") ? 1 : 0;
const completed = (p) =>
  p.getByText("Completed · Unpaid", { exact: true }).nth(prior).waitFor();
async function inspect(i) {
  const reports = () =>
    docker("logs", "sec01-" + i)
      .split("\n")
      .filter((line) => line.startsWith("inspection "));
  const count = reports().length;
  docker("kill", "-s", "HUP", "sec01-" + i);
  for (let n = 0; n < 40; n++) {
    await sleep(500);
    const next = reports()[count];
    if (next) return JSON.parse(next.slice(11));
  }
  throw Error("No local privacy report");
}
const fleet = (...args) => execFileSync("./sec01/fleet.sh", args.map(String));
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8" });
const code = (i) => readFileSync(root + "/" + i + "/pair", "utf8");
const pub = (i) => JSON.parse(readFileSync(root + "/" + i + "/public"));
const origin = "http://127.0.0.1:3000";
async function api(i, path, token, data) {
  return fetch("http://127.0.0.1:432" + i + "/v1/" + path, {
    method: "POST",
    headers: { origin, authorization: "Bearer " + token },
    body: JSON.stringify(data),
  });
}
async function reissue(i) {
  const file = root + "/" + i + "/pair",
    old = existsSync(file) ? code(i) : null;
  fleet("revoke", i);
  for (let n = 0; n < 60; n++) {
    if (existsSync(file) && code(i) !== old) return code(i);
    await sleep(100);
  }
  throw Error("No pairing credential");
}
const see = (p, text) => p.getByText(text, { exact: true }).first().waitFor();
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const pages = new Map();
async function connect(i) {
  let p = pages.get(i);
  if (!p) {
    p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    pages.set(i, p);
    p.setDefaultTimeout(35000);
    await p.route("https://**", (r) => r.abort());
  }
  await p.goto(origin + "/?sec01=" + i);
  await p.getByLabel("Session code").fill(await reissue(i));
  await click(p, "Connect agent");
  await see(p, "Holochain agent connected");
  return p;
}
try {
  const ids = [1, 2, 3, 4, 5];
  assert.equal(new Set(ids.map((i) => pub(i).agent)).size, 5);
  for (const i of [...ids, "market", "witness"]) {
    const mounts = JSON.parse(
      docker("inspect", "-f", "{{json .Mounts}}", "sec01-" + i),
    );
    assert.deepEqual(
      mounts.filter((m) => m.RW && m.Type === "bind").map((m) => m.Source),
      [root + "/" + i],
    );
  }
  const one = await reissue(3);
  const login = (actor, market) =>
    api(3, "login", null, { actor, market, code: one });
  assert.equal((await login(2, 1)).status, 403);
  assert.equal((await login(3, 2)).status, 403);
  const token = (await (await login(3, 1)).json()).token;
  assert.ok(token);
  assert.equal((await login(3, 1)).status, 403);
  assert.equal((await api(3, "status/2", token)).status, 403);
  assert.equal(
    (await api(3, "command", token, { actor: 3, market: 2, action: "Sign" }))
      .status,
    403,
  );
  assert.equal((await api(3, "logout", token)).status, 200);
  assert.equal((await api(3, "status/3", token)).status, 403);
  console.log("PASS mounts, roles, single use, logout");
  const renew = await reissue(3);
  const live = (
    await (
      await api(3, "login", null, { code: renew, actor: 3, market: 1 })
    ).json()
  ).token;
  assert.ok(live);
  execFileSync("python3", ["sec01/policy.py", "suspend", "3"]);
  assert.equal((await api(3, "status/3", live)).status, 403);
  execFileSync("python3", ["sec01/policy.py", "resume", "3"]);
  assert.equal((await api(3, "status/3", live)).status, 403);
  const p = await connect(2),
    d = await connect(4);
  for (const driver of [d, await connect(1), await connect(5)])
    await driver.getByRole("switch", { name: "Go Online" }).click();
  await p.getByLabel("Pickup", { exact: true }).selectOption("lan-station");
  await p.getByLabel("Destination", { exact: true }).selectOption("lan-uni");
  await p.getByRole("radio", { name: /Driver 5 ·/ }).waitFor();
  assert.equal(await p.getByRole("radio").count(), 3);
  assert.ok(await p.getByRole("radio", { name: /Driver 4 ·/ }).isChecked());
  await click(p, "Request ride");
  await click(d, "Accept");
  await click(p, "Sign agreement");
  await see(p, "Awaiting driver signature");
  await p.context().setOffline(true);
  await click(d, "Sign agreement");
  await see(d, "Recovery pending");
  assert.equal((await inspect(4)).records, prior + 1);
  assert.equal((await inspect(2)).records, prior);
  await p.context().setOffline(false);
  for (const page of [p, d]) await see(page, "Agreement established");
  console.log("PASS ranked bilateral consent and partial recovery");
  // Losing the witness stops everything. The Market has nothing to fall back to.
  fleet("stop", "witness");
  for (const page of [p, d])
    await see(page, "Agent or Market unavailable · Recovery pending");
  fleet("witness");
  for (const page of [p, d]) await see(page, "Agreement established");
  console.log("PASS witness loss keeps the ride and stops the Market");
  await click(d, "Drive to pickup");
  await click(d, "Mark arrived");
  await click(p, "Verify synthetic pickup");
  await click(d, "Start journey");
  for (const page of [p, d]) await see(page, "On the way");
  execFileSync("python3", ["sec01/policy.py", "suspend", "2"]);
  await see(d, "Recovery required · Holds retained");
  await see(p, "Session expired or revoked");
  assert.equal(
    await d.getByText("Reach halfway point", { exact: true }).count(),
    0,
  );
  execFileSync("python3", ["sec01/policy.py", "resume", "2"]);
  await connect(2);
  await see(p, "Agreement established");
  await click(d, "Reach halfway point");
  await click(d, "Report completion");
  await see(p, "Acknowledge completion");
  // The Market administrator, inside its container and with its own credentials, asks the
  // witness to finish the ride, to lift or impose a suspension, and to answer another host.
  const attempt = `
    const { front } = await import("./authority.mjs");
    const { canonical } = await import("./command.mjs");
    const { witness } = await import("./sec01/link.mjs");
    const { readFileSync, readdirSync } = await import("node:fs");
    const market = front(witness);
    const trust = JSON.parse(readFileSync("/state/witness"));
    const rides = async () => (await market("status/2")).trips;
    // Rides are ordered by request number, which is random, so name the open one.
    const before = (await rides()).find((t) => t.phase !== "Completed");
    const ride = async () =>
      (await rides()).find((t) => t.terms.request === before.terms.request);
    const command = canonical({ id: "2-" + crypto.randomUUID(), actor: 2,
      request: before.terms.request, revision: before.revision, action: "Acknowledge",
      epoch: trust.epoch, market: 1, expiry: Math.floor(Date.now() / 1000) + 60 });
    const reply = await market("command", { command, statement: "", signature: "" });
    const standing = await witness({ op: "standing", suspended: [2] }).catch((e) => e.message);
    console.log(JSON.stringify({ error: reply.error, standing, files: readdirSync("/state"),
      same: JSON.stringify(before) === JSON.stringify(await ride()), phase: before.phase }));
  `;
  const tried = JSON.parse(
    docker("exec", "sec01-market", "node", "--input-type=module", "-e", attempt),
  );
  assert.equal(tried.phase, "Reported");
  assert.ok(tried.error && tried.same);
  assert.equal(tried.standing, "Witness 403");
  assert.ok(
    !tried.files.some((f) => /sqlite|signer|founding|suspended/.test(f)),
  );
  // A participant's certificate is not the Market's.
  const stranger = `
    const { witness } = await import("./sec01/link.mjs");
    console.log(await witness({ op: "status", actor: 4 }).then(() => "served", () => "refused"));
  `;
  assert.equal(
    docker("exec", "sec01-3", "node", "--input-type=module", "-e", stranger).trim(),
    "refused",
  );
  console.log("PASS Market administrator cannot complete a ride");
  await click(p, "Acknowledge completion");
  for (const page of [p, d]) await completed(page);
  console.log("PASS authenticated suspension and unpaid completion");
  await reissue(4);
  await see(d, "Session expired or revoked");
  await connect(4);
  await completed(d);
  await click(d, "Log out");
  await d.getByLabel("Session code").waitFor();
  for (const i of ids) {
    const report = await inspect(i);
    console.log(i, report);
    assert.ok(
      report.safe &&
        report.ops > 0 &&
        report.records === ([2, 4].includes(i) ? prior + 1 : 0),
    );
  }
  const before = pub(2);
  fleet("stop", 2);
  fleet("replace", 2);
  assert.notEqual(before.cert, pub(2).cert);
  fleet("agent", 2);
  for (let n = 0; n < 120; n++) {
    if (docker("logs", "sec01-2").includes("ready")) break;
    await sleep(1000);
  }
  assert.equal(pub(2).agent, before.agent);
  const rejected = await api(2, "login", null, {
    code: await reissue(2),
    actor: 2,
    market: 1,
  });
  assert.ok([403, 503].includes(rejected.status));
  fleet("stop", "market");
  fleet("approve", 2);
  fleet("market");
  await sleep(1800);
  await connect(2);
  await completed(p);
  await p.getByText("Development diagnostics").click();
  await p
    .getByText("Signatures · Verified locally", { exact: true })
    .nth(prior)
    .waitFor();
  console.log(
    "PASS participant restart, device replacement, historical verification",
  );
} finally {
  await browser.close();
}
