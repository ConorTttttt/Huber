// The INT-02 journey through the same loopback bridge the browser uses, with faults at
// named points. It drives no browser, so it can stop a process at an exact step.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { request as http } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import {
  agents,
  boot,
  market,
  restart,
  startMarket,
  stopMarket,
} from "../bridge.mjs";
import { measure, sync, until } from "../runtime.mjs";
import { publication } from "./audit.mjs";

// Same seed, scenario and index, same choices. Keys and network seeds stay random,
// because reusing them would mean the runs are not independent.
export function choices(seed, scenario, index) {
  const draw = (label) =>
    createHash("sha256")
      .update([seed, scenario, index, label].join("/"))
      .digest();
  const pick = (label, list) => list[draw(label).readUInt32BE() % list.length];
  return {
    passenger: pick("passenger", [2, 3]),
    driver: pick("driver", [1, 4, 5]),
    firstSigner: pick("firstSigner", ["passenger", "driver"]),
    pauseMs: draw("pause").readUInt32BE() % 1500,
    id(n) {
      const h = draw("command-" + n).toString("hex");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    },
  };
}

export async function protocol(scenario, plan, state) {
  const step = (name) => (state.step = name);
  const faults = state.faults;
  const recovered = (kind, start) =>
    (faults[kind] ??= []).push(Math.round(performance.now() - start));
  let commands = 0;
  const { passenger, driver } = plan;
  const roles = { passenger, driver };

  // `lose` waits until the bridge has answered, then discards the reply unread.
  function send(actor, path, body, lose = false) {
    return new Promise((resolve, reject) => {
      const req = http(
        {
          host: "127.0.0.1",
          port: 4318,
          path: "/v1/" + path,
          method: "POST",
          agent: false,
          headers: { authorization: "Bearer " + agents.get(actor).token },
        },
        (res) => {
          if (lose) {
            res.destroy();
            return resolve({ status: res.statusCode });
          }
          let text = "";
          res.on("data", (d) => (text += d));
          res.on("error", reject);
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              body: text ? JSON.parse(text) : undefined,
            }),
          );
        },
      );
      req.setTimeout(60000, () => req.destroy(Error("bridge timeout")));
      req.on("error", reject);
      req.end(body);
    });
  }
  const confirmed = new Set([
    "Confirmed",
    "DriverEnRoute",
    "DriverArrived",
    "PickupVerified",
    "InProgress",
    "Halfway",
    "Reported",
    "Completed",
  ]);
  async function status(actor) {
    const r = await send(actor, "status/" + actor);
    state.polls.total++;
    if (r.status !== 200) {
      state.polls.unavailable++;
      return;
    }
    const trip = r.body.trips.at(-1);
    // A confirmation the participant could not have verified is a safety failure.
    if (
      trip &&
      confirmed.has(trip.phase) &&
      !(trip.agreement?.verified && trip.agreement?.established)
    )
      state.falseConfirmations++;
    return { ...r.body, trip };
  }
  const both = async (fn, reason, ms = 60000) =>
    until(
      async () => {
        const views = [await status(passenger), await status(driver)];
        return views.every((v) => v && fn(v)) && views;
      },
      reason,
      ms,
    );
  async function command(actor, action, extra = {}, { lose } = {}) {
    const s = await until(() => status(actor), "status unavailable");
    const body = JSON.stringify({
      id: plan.id(++commands),
      actor,
      action,
      market: s.market,
      epoch: s.epoch,
      expiry: s.expiry,
      request: s.trip?.terms.request ?? 0,
      revision: s.trip?.revision ?? 0,
      quote_digest: s.quote_digest,
      ...extra,
    });
    if (lose) {
      const start = performance.now();
      const first = await send(actor, "command", body, true);
      assert.equal(first.status, 200);
      const again = await send(actor, "command", body);
      assert.equal(again.status, 200);
      assert.equal(again.body.error, null, "exact retry rejected");
      const found = await send(actor, "outcome/" + JSON.parse(body).id);
      assert.deepEqual(found.body, again.body, "outcome changed");
      state.commandRetries++;
      recovered("lost-response", start);
      return;
    }
    const r = await send(actor, "command", body);
    assert.equal(r.status, 200);
    assert.equal(r.body.error, null, "command rejected");
  }

  step("boot");
  await boot();
  const lose = scenario === "lost-response";
  step("request");
  for (const d of [1, 4, 5]) await command(d, "Available");
  await command(
    passenger,
    "Request",
    // Clock-free and unique, since every run starts from an empty Market.
    { request: 1, driver, route: ["lan-station", "lan-uni"] },
    { lose },
  );
  await command(driver, "Accept");

  step("first-signature");
  const first = roles[plan.firstSigner];
  const second = first === passenger ? driver : passenger;
  const sign = async (actor, options) => {
    const { trip } = await until(() => status(actor), "status unavailable");
    await command(actor, "Sign", { digest: trip.agreement_digest }, options);
  };
  await sign(first, { lose });
  await delay(plan.pauseMs);
  if (scenario === "restart") {
    step("restart-first-signer");
    const start = performance.now();
    await agents.get(first).close();
    assert.equal((await send(first, "status/" + first)).status, 503);
    await restart(first);
    // Only a driver heartbeat keeps the unconfirmed offer open.
    await status(driver);
    recovered("conductor-restart", start);
  }

  step("second-signature");
  const signedAt = performance.now();
  await sign(second);
  if (scenario === "conductor-kill") {
    step("kill-second-signer");
    await agents.get(second).crash();
    const start = performance.now();
    assert.equal((await send(second, "status/" + second)).status, 503);
    // The other signer keeps its copy, but nobody may be told the ride is confirmed.
    await until(
      async () => (await status(first))?.trip.agreement?.verified,
      "survivor has no copy",
      60000,
    );
    const survivor = await status(first);
    assert.equal(survivor.trip.phase, "Recording");
    assert.equal(survivor.trip.agreement.established, false);
    await restart(second);
    await both((v) => v.trip.agreement.established, "not recovered");
    recovered("conductor-kill", start);
  }
  step("agreement");
  await both(
    (v) => v.trip.agreement.established && v.trip.agreement.verified,
    "agreement not established",
  );
  // The Market holds every ride for five seconds, which is part of this number.
  measure("secondSignatureToEstablished", signedAt);

  if (lose) {
    step("exact-retention-retry");
    const view = await market("status/" + driver);
    const { evidence } = view.trips.at(-1).agreement;
    const start = performance.now();
    const agent = agents.get(driver);
    assert.equal(
      await agent.call("retain", evidence),
      await agent.call("retain", evidence),
      "retention signature changed",
    );
    recovered("lost-response", start);
  }
  step("publication");
  state.publication = await publication();

  step("trip");
  await command(driver, "Approach");
  if (scenario === "clean-restart") {
    step("fleet-restart");
    const start = performance.now();
    const all = [...agents.keys()];
    await Promise.all(all.map((id) => agents.get(id).close()));
    await stopMarket();
    for (const id of all) await restart(id);
    await sync([...agents.values()]);
    await startMarket();
    await both(
      (v) => v.trip.phase === "DriverEnRoute" && v.trip.agreement.verified,
      "ride not reopened",
    );
    recovered("fleet-restart", start);
    step("trip-after-restart");
  }
  await command(driver, "Arrive");
  await command(passenger, "Verify");
  for (const action of ["Start", "Progress", "Report"])
    await command(driver, action);
  await command(passenger, "Acknowledge");
  await both((v) => v.trip.phase === "Completed", "not completed");
}
