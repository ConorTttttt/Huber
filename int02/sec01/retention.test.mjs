// Exercise the adapter with an unavailable test zome, without a live conductor.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256 } from "../authority.mjs";
import { quoteDigest } from "../command.mjs";
import quote from "../../fixtures/lancaster.json" with { type: "json" };
process.env.INT02_HOME = mkdtempSync(join(tmpdir(), "sec01-contract-"));
process.env.SEC01_SLOT = "2";
process.env.SEC01_PUBLIC = "01".repeat(32);
const { request } = await import("../participant.mjs");
test("suspension defers pending retention and resume retries verification", async () => {
  let attempts = 0,
    suspended = true;
  const agent = {
    online: true,
    seen: new Map(),
    call: async () => {
      attempts++;
      throw Error("offline");
    },
  };
  const quote_digest = quoteDigest(quote);
  const terms = JSON.stringify({ request: 1, quote: quote_digest });
  const status = async () => ({
    quote,
    quote_digest,
    trips: [
      {
        terms: { request: 1, quote },
        quote_digest,
        recovery_required: suspended,
        agreement_digest: sha256(terms),
        agreement: { terms, evidence: {}, retained: false },
      },
    ],
  });
  await request(agent, 2, "status/2", "", status);
  assert.equal(attempts, 0);
  suspended = false;
  const result = await request(agent, 2, "status/2", "", status);
  assert.equal(attempts, 1);
  assert.equal(result.trips[0].phase, "Recording");
  assert.equal(agent.seen.size, 0);
});
