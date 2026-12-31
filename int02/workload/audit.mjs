// Runs inside the journey process while its conductors are still up.
import { spawnSync } from "node:child_process";
import { createPublicKey, createPrivateKey } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { agents, market, startMarket, stopMarket } from "../bridge.mjs";
import { authoritySeed, root } from "../runtime.mjs";
import { checkCommands, founded, readCommands } from "./commands.mjs";
import { check, inventory, marker } from "./evidence.mjs";

const authority = createPublicKey(
  createPrivateKey({
    key: Buffer.from("302e020100300506032b657004220420" + authoritySeed, "hex"),
    type: "pkcs8",
    format: "der",
  }),
)
  .export({ type: "spki", format: "der" })
  .subarray(-32)
  .toString("hex");

function vault(agent, expected) {
  const r = spawnSync("python3", ["workload/vault_audit.py", agent.vaultPath], {
    input: JSON.stringify({
      key: agent.vaultKey,
      expected: Object.fromEntries(expected),
    }),
    encoding: "utf8",
    timeout: 10000,
  });
  if (r.status !== 0) throw Error("vault audit");
  return JSON.parse(r.stdout);
}
const contains = (value, needle) =>
  typeof value === "string" || value instanceof Uint8Array
    ? Buffer.from(value).includes(needle)
    : Array.isArray(value) && value.every(Number.isInteger)
      ? Buffer.from(value).includes(needle)
      : !!value &&
        typeof value === "object" &&
        Object.values(value).some((v) => contains(v, needle));

const author = (header) => Buffer.from(header.author).toString("hex");
async function chain(agent) {
  const dump = await agent.dump();
  const markers = dump.source_chain_dump.records.filter(
    (r) => r.action.data.entry_type?.App,
  );
  // Integrated operations about any participant's marker, as "author/sequence".
  const seen = new Set();
  for (const { ChainOp } of dump.integration_dump.integrated) {
    if (!ChainOp?.CreateRecord) continue;
    const { header, data } = ChainOp.CreateRecord[0].data;
    if (data.entry_type?.App)
      seen.add(author(header) + "/" + header.action_seq);
  }
  return {
    markers,
    seen,
    written: markers.map(({ action: { header } }) => ({
      id: author(header) + "/" + header.action_seq,
      at: header.timestamp / 1000,
    })),
  };
}

// Empty except in control.mjs, which damages the store after the witness has checked it.
export const beforeCommands = [];
async function commands(agreements) {
  try {
    for (const hook of beforeCommands) await hook();
    return checkCommands(
      readCommands(root),
      {
        ...founded(root),
        agents: new Map([...agents].map(([id, a]) => [id, a.raw])),
      },
      agreements
        .filter((a) => a.phase === "Completed")
        .map(({ request, parties: [passenger, driver] }) => ({
          request,
          passenger,
          driver,
        })),
    );
  } catch {
    // The receipts can still be judged. A run without this check fails.
    return null;
  }
}

export async function audit() {
  // The witness reopens from disk, so its answer is what it stored, not what it remembers.
  await stopMarket();
  await startMarket();
  const views = new Map();
  for (const id of agents.keys()) views.set(id, await market("status/" + id));
  const chains = new Map();
  for (const [id, agent] of agents) chains.set(id, await chain(agent));
  const agreements = [];
  for (const [id, view] of views)
    for (const trip of view.trips) {
      const evidence = trip.agreement?.evidence;
      if (!evidence || trip.terms.passenger !== id) continue;
      const driver = trip.terms.driver;
      const other = views
        .get(driver)
        .trips.find((t) => t.terms.request === trip.terms.request);
      const problems = check(evidence, {
        epoch: view.epoch,
        request: trip.terms.request,
        passenger: agents.get(id).raw,
        driver: agents.get(driver).raw,
        authority,
        digest: trip.agreement_digest,
      });
      if (
        JSON.stringify(other?.agreement?.evidence) !== JSON.stringify(evidence)
      )
        problems.push("copies-differ");
      agreements.push({
        phase: trip.phase,
        request: trip.terms.request,
        established: !!trip.agreement.established,
        problems,
        evidence,
        reservation: `1-${view.epoch}-${trip.terms.request}`,
        parties: [id, driver],
        acks: [trip, other].map((t) => !!t?.agreement?.retained),
      });
    }
  const vaults = new Map();
  let strayRows = 0;
  let strayMarkers = 0;
  for (const [id, expected] of inventory([...agents.keys()], agreements)) {
    const found = vault(agents.get(id), expected);
    strayRows += found.other;
    const markers = Object.fromEntries(
      [...expected].map(([reservation, evidence]) => [
        reservation,
        chains
          .get(id)
          .markers.filter((r) => contains(r.entry, marker(evidence))).length,
      ]),
    );
    strayMarkers +=
      chains.get(id).markers.length -
      Object.values(markers).reduce((a, b) => a + b, 0);
    vaults.set(id, { held: found.held, markers });
  }
  const wanted = [...chains.values()].flatMap((c) => c.written);
  return {
    // Counts only. The evidence itself stays in this process.
    agreements: agreements.map((a) => ({
      phase: a.phase,
      established: a.established,
      problems: a.problems,
      participants: a.parties.map((slot, i) => ({
        slot,
        ack: a.acks[i],
        vault: vaults.get(slot).held[a.reservation],
        markers: vaults.get(slot).markers[a.reservation],
      })),
    })),
    commands: await commands(agreements),
    vaultsRead: vaults.size,
    chainsRead: chains.size,
    strayMarkers,
    strayRows,
    // Every conductor is configured to hold every operation.
    publication: {
      expected: wanted.length * chains.size,
      arrived: [...chains.values()]
        .map((c) => wanted.filter((w) => c.seen.has(w.id)).length)
        .reduce((a, b) => a + b, 0),
    },
  };
}

// From the author writing a marker to another conductor integrating its operation. Same
// host, same clock. Polling makes each value up to one interval too long.
export async function publication(limit = 180000, interval = 500) {
  const writers = [];
  for (const [id, agent] of agents)
    for (const w of (await chain(agent)).written)
      writers.push({ from: id, ...w });
  const open = writers.flatMap((w) =>
    [...agents.keys()]
      .filter((to) => to !== w.from)
      .map((to) => ({ ...w, to })),
  );
  const ms = [];
  const end = Date.now() + limit;
  const expected = open.length;
  while (open.length && Date.now() < end) {
    for (const to of new Set(open.map((o) => o.to))) {
      const { seen } = await chain(agents.get(to));
      for (const o of open.filter((o) => o.to === to && seen.has(o.id))) {
        ms.push(Math.round(Date.now() - o.at));
        open.splice(open.indexOf(o), 1);
      }
    }
    if (open.length) await delay(interval);
  }
  return { expected, ms, limitMs: limit };
}

const size = (dir) => {
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    // The compiled zome cache shrinks by megabytes and would hide growth in the rest.
    if (e.name.startsWith("wasm.db")) continue;
    const path = join(dir, e.name);
    // SQLite removes its side files while this runs.
    try {
      total += e.isDirectory() ? size(path) : statSync(path).size;
    } catch {}
  }
  return total;
};
// First, highest and last reading for each conductor. Linux counters only.
export function sampler(interval = 5000) {
  const seen = {};
  const read = () => {
    for (const [id, a] of agents) {
      if (!a.online) continue;
      try {
        const now = {
          rssKiB: Number(
            readFileSync(`/proc/${a.proc.pid}/status`, "utf8").match(
              /VmRSS:\s+(\d+)/,
            )[1],
          ),
          openFiles: readdirSync(`/proc/${a.proc.pid}/fd`).length,
          databaseBytes: size(join(a.dir, "databases")),
        };
        const s = (seen[id] ??= { samples: 0 });
        s.samples++;
        for (const [k, v] of Object.entries(now)) {
          s[k] ??= { first: v, max: v };
          s[k].max = Math.max(s[k].max, v);
          s[k].last = v;
        }
      } catch {}
    }
  };
  const timer = setInterval(read, interval);
  timer.unref();
  return {
    read,
    finish() {
      clearInterval(timer);
      return seen;
    },
  };
}
