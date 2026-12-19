import assert from "node:assert/strict";
import { until } from "./lab.mjs";

// One ephemeral stream per direction in this synthetic ride. Only the expected
// sender and terms belong to this session. A sequence gap is allowed for hints.
export class Inbox {
  latest = 0;
  accepted = [];
  constructor(agent, terms, ack) {
    this.agent = agent;
    this.terms = terms;
    this.ack = ack;
  }
  drain() {
    for (const packet of this.agent.signals.splice(0)) {
      assert.deepEqual(packet.terms, this.terms);
      assert.equal(packet.ack, this.ack);
      if (packet.seq <= this.latest) continue;
      this.latest = packet.seq;
      this.accepted.push(packet.seq);
    }
  }
  async deliver(sender, seq, expires) {
    await until(
      async () => {
        if (this.agent.signals.some((s) => s.seq === seq)) return true;
        await sender.call("dispatch", {
          terms: this.terms,
          seq,
          expires,
          ack: this.ack,
        });
      },
      "signal timeout",
      15000,
    );
    this.drain();
  }
}

export async function checkSignals(p, d, packet) {
  const inbox = new Inbox(d, packet.terms, false);
  const replies = new Inbox(p, packet.terms, true);
  inbox.drain();
  assert.equal(inbox.latest, 1);
  await replies.deliver(d, 1, packet.expires);
  assert.equal(replies.latest, 1);
  await inbox.deliver(p, 3, packet.expires);
  await inbox.deliver(p, 3, packet.expires);
  await inbox.deliver(p, 2, packet.expires);
  await p.call("dispatch", { ...packet, seq: 4, expires: Date.now() - 10000 });
  await inbox.deliver(p, 5, packet.expires);
  assert.deepEqual(inbox.accepted, [1, 3, 5]);
  await assert.rejects(d.call("dispatch", packet), /wrong sender/);
  console.log(
    "signed acknowledgement, duplicate and delayed signal checks passed",
  );
}
