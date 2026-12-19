import { Agent, network, sync, cleanup } from "../hc01/lab.mjs";
import { converge } from "./observe.mjs";
import { writeFileSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
const count = Number(process.argv[2] || 2),
  n = Number(process.argv[3] || 1);
const agents = Array.from({ length: count }, (_, i) => new Agent("peer" + i));
const [owner, peer] = agents;
const rows = [];
import { subscribe, unsubscribe } from "node:diagnostics_channel";
let relay;
function capture(event) {
  relay = event.process;
}
async function measure(name, start) {
  rows.push(await converge(agents, name, start, 20000));
  writeFileSync(process.argv[4], JSON.stringify(rows));
}
async function write() {
  await owner.call("publish_policy", 1);
}
try {
  subscribe("child_process", capture);
  await network();
  unsubscribe("child_process", capture);
  owner.key = undefined;
  await owner.start();
  owner.key = await owner.admin.generateAgentPubKey();
  await owner.install(owner.key);
  await write();
  for (const x of agents.slice(1)) {
    await x.start();
    await x.install(owner.key);
    await x.call("history");
  }
  await sync(agents);
  await measure("late join", performance.now());
  let start = performance.now();
  const writes = await Promise.allSettled(Array.from({ length: n }, write));
  if (writes.some((w) => w.status === "rejected"))
    console.error(
      "Rejected write categories",
      writes
        .filter((w) => w.status === "rejected")
        .map((w) =>
          String(w.reason).includes("HeadMoved") ? "HeadMoved" : w.reason.name,
        ),
    );
  console.log(
    "concurrent writes",
    n,
    "rejections",
    writes.filter((w) => w.status === "rejected").length,
  );
  await measure("burst", start);
  if (peer && process.env.RELAY) {
    if (
      relay.spawnfile !== "kitsune2-bootstrap-srv-iroh-relay" ||
      !relay.kill("SIGSTOP")
    )
      throw Error("relay unavailable");
    try {
      await write();
      await delay(6000);
    } finally {
      relay.kill("SIGCONT");
    }
    await measure("relay resumed", performance.now());
  }
  if (peer && process.env.FAULTS) {
    peer.proc.kill("SIGSTOP");
    try {
      await write();
      await delay(2000);
    } finally {
      peer.proc.kill("SIGCONT");
    }
    await measure("resume", performance.now());
    for (const mode of ["clean", "abrupt"]) {
      if (mode === "clean") await peer.close();
      else {
        const stopped = once(peer.proc, "exit");
        peer.proc.kill("SIGKILL");
        await stopped;
      }
      await write();
      start = performance.now();
      await peer.start();
      await peer.connect();
      await sync(agents);
      await measure(mode, start);
    }
  }
} finally {
  await cleanup();
}
