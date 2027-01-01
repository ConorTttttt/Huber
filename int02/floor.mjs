// What one participant will believe. The Market relays, and everything it relays is checked here
// against the witness key pinned at setup and the history floor on this participant's own disk.
// The rules and the file belong to crates/int01/src/bin/huber-floor.rs.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { sha256 } from "./authority.mjs";
const binary = resolve(import.meta.dirname, "../target/debug/huber-floor");

/// Conflicts carry the witness's own signatures. The other verdicts accuse nobody.
export class Unproven extends Error {
  constructor(verdict, detail = "") {
    super(`${verdict} ${detail}`.trim());
    this.verdict = verdict;
    this.conflict = verdict === "Rollback" || verdict === "Fork";
  }
}

export class Floor {
  constructor(path, trust) {
    const { marketplace, epoch, key_version, witness: key } = trust;
    this.base = {
      path,
      pin: { marketplace, market: 1, epoch, key_version, key },
    };
  }
  run(request) {
    const done = spawnSync(binary, {
      input: JSON.stringify({ ...this.base, ...request }),
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 2 ** 24,
    });
    if (done.status !== 0) throw new Unproven("Storage", "floor check failed");
    const reply = JSON.parse(done.stdout);
    if (!("ok" in reply)) throw new Unproven(reply.refused, reply.detail);
    return reply.ok;
  }
  /// Once, at setup. A floor that later goes missing is an error, never a fresh start.
  create() {
    this.run({ op: "create" });
  }
  get exists() {
    return existsSync(this.base.path);
  }
  show() {
    return this.run({ op: "show" });
  }
}

/// Wraps a relay so that it returns only what the witness signed for this question.
/// A refusal has no outcome to prove, so it is passed on marked `unproven`.
export function proven(floor, actor, relay) {
  return async function market(path, signed) {
    const [kind, name, pickup] = path.split("/");
    // Look before acting. A command sent to a restored witness could commit in its false history.
    if (kind === "command") await market("status/" + actor);
    const issued = floor.show()?.sequence ?? null;
    const asked = { nonce: randomBytes(32).toString("hex"), issued };
    const ask = { nonce: asked.nonce, after: issued };
    const reply = await relay(path, signed, ask);
    if (!reply || typeof reply !== "object")
      throw new Unproven("Invalid", "empty reply");
    const { proof, evidence, links, refusal } = reply;
    if (kind === "status") {
      const text = floor.run({ op: "status", asked, actor, proof, links });
      const view = JSON.parse(text);
      // Genuine, but for a place nobody here asked about.
      if (view.pickup !== (pickup || undefined))
        throw new Unproven("Invalid", "another pickup");
      return view;
    }
    const id = kind === "command" ? JSON.parse(signed.command).id : name;
    if (typeof refusal === "string") {
      const event = refusal === "Unknown" ? "Unknown" : "Outcome";
      const error = event === "Unknown" ? undefined : refusal;
      return { version: 1, event, id, error, unproven: true };
    }
    const command = kind === "command" ? sha256(signed.command) : null;
    return JSON.parse(
      floor.run({ op: "outcome", asked, id, command, evidence, links }),
    );
  };
}
