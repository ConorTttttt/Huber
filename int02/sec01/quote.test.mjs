// A Market that shows one fare and names another must get nothing signed.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../authority.mjs";
import { quoteDigest } from "../command.mjs";
import quote from "../../fixtures/lancaster.json" with { type: "json" };
process.env.INT02_HOME = mkdtempSync(join(tmpdir(), "sec01-quote-"));
process.env.SEC01_SLOT = "2";
process.env.SEC01_PUBLIC = "01".repeat(32);
const { request } = await import("../participant.mjs");

// crates/int01/src/tests.rs pins the same digest from Rust.
const digest = "87b95f41385be8804cf86ba8ff309d852e116f69bbfa385b12fbf5c5c8550dfa";
const id = "00000000-0000-4000-8000-000000000001";
// The Market sends keys alphabetically, not in the order that was hashed.
const sorted = (v) =>
  v && typeof v === "object"
    ? Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sorted(v[k])]),
      )
    : v;
const cheap = { ...quote, fare: { ...quote.fare, total: 495 } };

function status(change = () => {}) {
  const agreement = JSON.stringify({ request: 7, quote: digest });
  const s = {
    market: 1,
    epoch: 3,
    quote: sorted(quote),
    quote_digest: digest,
    trips: [
      {
        terms: { request: 7, quote: sorted(quote) },
        quote_digest: digest,
        phase: "ReservationPending",
        revision: 2,
        agreement_digest: sha256(agreement),
        agreement: { terms: agreement },
      },
    ],
  };
  change(s, s.trips[0]);
  return s;
}
function setup(reply) {
  const calls = [];
  const agent = {
    online: true,
    seen: new Map(),
    trust: { epoch: 3, marketplace: "m" },
    call: async (name) => {
      calls.push(name);
      return name === "consent" ? "signature" : {};
    },
  };
  const market = async (path) =>
    path.startsWith("status/") ? structuredClone(reply) : { event: "Outcome" };
  const sign = JSON.stringify({
    id,
    actor: 2,
    market: 1,
    epoch: 3,
    action: "Sign",
    request: 7,
    revision: 2,
    digest: reply.trips[0].agreement_digest,
  });
  return {
    calls,
    show: () => request(agent, 2, "status/2", "", market),
    sign: () => request(agent, 2, "command", sign, market),
  };
}

test("the digest matches Rust whatever order the keys arrive in", () => {
  assert.equal(quoteDigest(quote), digest);
  assert.equal(quoteDigest(sorted(quote)), digest);
});
test("matching terms are shown and signed", async () => {
  const p = setup(status());
  assert.equal((await p.show()).trips[0].terms.quote.fare.total, 1295);
  assert.equal((await p.sign()).error, undefined);
  assert.deepEqual(p.calls, ["consent", "author"]);
});
const agreed = (t, terms) => {
  t.agreement.terms = JSON.stringify(terms);
  t.agreement_digest = sha256(t.agreement.terms);
};
for (const [name, change] of Object.entries({
  "a cheaper new fare": (s) => (s.quote = cheap),
  "a cheaper trip fare": (s, t) => (t.terms.quote = cheap),
  "a cheaper trip fare with its own digest": (s, t) => {
    t.terms.quote = cheap;
    t.quote_digest = quoteDigest(cheap);
  },
  "an agreement for another fare": (s, t) =>
    agreed(t, { request: 7, quote: quoteDigest(cheap) }),
  "an agreement for another ride": (s, t) =>
    agreed(t, { request: 8, quote: digest }),
  "an agreement under another digest": (s, t) =>
    (t.agreement_digest = "0".repeat(64)),
}))
  test(name + " is neither shown nor signed", async () => {
    const p = setup(status(change));
    await assert.rejects(p.show(), /differ/);
    await assert.rejects(p.sign(), /differ/);
    assert.deepEqual(p.calls, []);
  });
