import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { sha256 } from "./authority.mjs";
import { canonical, quoteDigest } from "./command.mjs";
import { canaries, measure } from "./runtime.mjs";

export function vault(agent, trip) {
  const e = trip.agreement.evidence;
  const result = spawnSync(
    "python3",
    ["vault.py", agent.vaultPath ?? resolve(agent.dir, "private.db")],
    {
      input: JSON.stringify({
        key: agent.vaultKey,
        id: JSON.parse(e.terms).reservation,
        body: { evidence: e, route: trip.route, synthetic: canaries },
      }),
      encoding: "utf8",
      timeout: 5000,
    },
  );
  if (result.status !== 0) throw Error("Vault unavailable");
  return result.stdout.trim();
}

/// The Market carries both the fare and the digest that gets signed. Refuse a status where they
/// differ, so nobody can be shown one fare and sign another.
function matched(s) {
  const agree = (a, b) => {
    if (a !== b) throw Error("Displayed terms differ from signed terms");
  };
  agree(quoteDigest(s.quote), s.quote_digest);
  for (const t of s.trips) {
    agree(quoteDigest(t.terms.quote), t.quote_digest);
    if (!t.agreement) continue;
    agree(sha256(t.agreement.terms), t.agreement_digest);
    const signed = JSON.parse(t.agreement.terms);
    agree(signed.quote, t.quote_digest);
    agree(signed.request, t.terms.request);
  }
  return s;
}

/// This participant's own agent signs the exact command. The Market can only carry the result.
async function author(agent, actor, c) {
  const command = canonical(c);
  const proof = await agent.call("author", {
    marketplace: agent.trust.marketplace,
    participant: actor,
    agent_version: 1,
    role: [1, 4, 5].includes(actor) ? "driver" : "passenger",
    command,
  });
  return { command, ...proof };
}

async function reconcile(agent, actor, s, t, market) {
  const a = t.agreement;
  if (!a) return;
  const e = a.evidence;
  const bytes = JSON.stringify(e);
  // Never cache a pending acknowledgement as delivered during suspension.
  const deferred = t.recovery_required && !a.retained;
  if (e && !deferred && agent.seen.get(t.agreement_digest) !== bytes) {
    try {
      const start = performance.now();
      const digest = await agent.call("verify", e);
      if (digest !== t.agreement_digest) throw Error("Digest mismatch");
      measure("verify", start);
      const recording = performance.now();
      vault(agent, t);
      const signature = await agent.call("retain", e);
      if (!a.retained) {
        const command = await author(agent, actor, {
          actor,
          action: "Retain",
          id: "retain-" + actor + "-" + digest,
          signature,
          market: s.market,
          epoch: agent.trust.epoch,
          request: t.terms.request,
          revision: 5,
          expiry: t.terms.deadline,
        });
        const result = await market("command", command);
        if (result.error) throw Error("Archive rejected");
      }
      agent.seen.set(digest, bytes);
      measure("record", recording);
    } catch (err) {
      t.phase = "Recording";
      t.steps = [];
      t.offline = false;
      a.established = false;
      a.failure =
        String(err).includes("signature") || String(err).includes("mismatch")
          ? "Verification failed"
          : "Recovery pending";
    }
  }
  a.verified = !!e && agent.seen.get(t.agreement_digest) === bytes;
  delete a.terms;
  delete a.evidence;
}

const uuid = /^[0-9a-f-]{36}$/;
const reject = () => {
  throw Object.assign(Error("Rejected"), { status: 403 });
};
function summary(result, id) {
  // Nobody signs a refusal. The witness may hold this command, or be given it later.
  const { event, error, unproven } = result;
  return { version: 1, event, id, error, unproven };
}
export async function request(
  agent,
  actor,
  path,
  body,
  market,
  authorize = () => {},
) {
  if (!agent.online) throw Error("Agent unavailable");
  if (path.startsWith("status/")) {
    const [, id, place, ...extra] = path.split("/");
    if (
      id !== String(actor) ||
      extra.length ||
      (place && !/^lan-[a-z-]+$/.test(place))
    )
      reject();
    const s = matched(await market(path));
    for (const t of s.trips) await reconcile(agent, actor, s, t, market);
    return { ...s, agent: agent.raw };
  }
  if (path.startsWith("outcome/")) {
    const id = path.slice(8);
    if (!uuid.test(id)) reject();
    return summary(await market("outcome/" + actor + "-" + id), id);
  }
  if (path !== "command") reject();
  const c = JSON.parse(body);
  if (
    c.actor !== actor ||
    c.market !== 1 ||
    !uuid.test(c.id) ||
    "signature" in c ||
    c.action === "Retain"
  )
    reject();
  const id = c.id;
  c.id = actor + "-" + id;
  // The epoch was pinned at setup, so a Market cannot have a command signed for another one.
  if (c.epoch !== agent.trust.epoch)
    return summary({ event: "Outcome", error: "Stale" }, id);
  if (c.action === "Sign") {
    const s = matched(await market("status/" + actor));
    const t = s.trips.find((t) => t.terms.request === c.request);
    if (
      !t?.agreement ||
      t.phase !== "ReservationPending" ||
      c.digest !== t.agreement_digest ||
      c.revision !== t.revision ||
      c.epoch !== s.epoch ||
      c.market !== s.market
    ) {
      return summary({ event: "Outcome", error: "Stale" }, id);
    }
    authorize();
    const start = performance.now();
    c.signature = await agent.call("consent", t.agreement.terms);
    measure("consent", start);
  }
  const start = performance.now();
  authorize();
  const signed = await author(agent, actor, c);
  measure("author", start);
  const result = await market("command", signed);
  if (c.action === "Accept" && !result.error) measure("prepare", start);
  return summary(result, id);
}
