import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  audit,
  booking,
  check,
  consent,
  enc,
  finish,
  hash,
  price,
  quote,
  raw,
  terms,
} from "./wire.mjs";

// Application endpoint. Only dispatch needs the routable public key.
export function remote(agent, peer, id) {
  const sender = Buffer.from(peer).subarray(3, 35).toString("hex");
  return {
    sender,
    send: (kind, data) => agent.call("dispatch", [peer, enc([id, kind, data])]),
    async receive(kind) {
      const end = Date.now() + 20000;
      while (Date.now() < end) {
        for (const [from, body] of agent.signals.splice(0)) {
          if (from !== sender) continue;
          let msg;
          try {
            msg = JSON.parse(body);
          } catch {
            continue;
          }
          if (Array.isArray(msg) && msg[0] === id && msg[1] === kind)
            return msg[2];
        }
        await delay(100);
      }
      throw Error("missing " + kind);
    },
  };
}
async function retain(ctx, intent, seal) {
  const { me, authority, id, journal } = ctx;
  const t = booking(intent, seal, authority);
  assert.equal(t.request, id);
  assert.equal(await me.call("accept", [intent, seal]), hash(intent.terms));
  journal("booking", { intent, seal });
}
async function complete({ me, authority, journal }, e) {
  const verdict = audit(e, authority);
  assert.equal(await me.call("audit", e), verdict.eligible);
  journal("final", e);
  return e;
}
export async function passenger(ctx, decision, note) {
  const { me, io, id, market, journal } = ctx;
  const text = enc({
    domain: "hc02.terms",
    version: 1,
    market: 1,
    request: id,
    passenger: raw(me),
    driver: io.sender,
    quote,
    minor: price.fare.total,
    expires: Math.floor(Date.now() / 1000) + 300,
    note,
  });
  const proposal = { terms: text, passenger: await me.call("consent", text) };
  await io.send("offer", proposal);
  const driver = await io.receive("consent");
  check(io.sender, consent(text, "driver"), driver);
  const intent = { ...proposal, driver };
  const revision = market({ op: "Reserve", intent });
  assert.equal(revision, 4);
  assert.equal(market({ op: "Reserve", intent }), revision);
  market({ op: "Confirm", id, revision }); // deliberately discard reply
  const seal = market({ op: "Lookup", id });
  assert.throws(() => market({ op: "Confirm", id, revision }));
  await retain(ctx, intent, seal);
  // First ride loses the receipt delivery after one local commit.
  if (id === 1) await io.send("recover", hash(text));
  else await io.send("receipt", seal);
  const report = await io.receive("report");
  check(io.sender, finish(seal.receipt, "reported"), report);
  journal("unacknowledged", { report });
  const response = await me.call("respond", [intent, seal, report, decision]);
  assert.deepEqual(
    market({ op: "Decide", id, state: decision, signature: response }),
    { eligible: decision === "confirmed", paid: false },
  );
  const e = await complete(ctx, { intent, seal, report, decision, response });
  await io.send("decision", { decision, response });
  return e;
}
export async function driver(ctx) {
  const { me, io, id, market, journal } = ctx;
  const proposal = await io.receive("offer");
  const t = terms(proposal.terms);
  assert.equal(t.passenger, io.sender);
  assert.equal(t.driver, raw(me));
  assert.equal(t.request, id);
  check(t.passenger, consent(proposal.terms, "passenger"), proposal.passenger);
  const intent = {
    ...proposal,
    driver: await me.call("consent", proposal.terms),
  };
  journal("intent", intent);
  await io.send("consent", intent.driver);
  let seal;
  if (id === 1) {
    assert.equal(await io.receive("recover"), hash(intent.terms));
    seal = market({ op: "Lookup", id });
  } else seal = await io.receive("receipt");
  await retain(ctx, intent, seal);
  const report = await me.call("finish", [intent, seal]);
  assert.deepEqual(market({ op: "Report", id, signature: report }), {
    reported: true,
    paid: false,
  });
  journal("reported", { report });
  await io.send("report", report);
  const { decision, response } = await io.receive("decision");
  return complete(ctx, { intent, seal, report, decision, response });
}
