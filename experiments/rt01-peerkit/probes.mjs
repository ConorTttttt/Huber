// Questions about unmodified PeerKit itself, answered on loopback. Prints one JSON line each.
import { pathToFileURL } from "node:url";
import { PEERKIT_DIR, startPeerkitNode, startPeerkitRelay } from "./lib/peerkit.mjs";

const core = await import(pathToFileURL(`${PEERKIT_DIR}/packages/transport-libp2p-nodejs/dist/index.js`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await f()) return true;
  return false;
};
const say = (probe, result) => console.log(JSON.stringify({ probe, ...result }));
const circuit = (node) => node.getListenAddresses().some((a) => a.includes("/p2p-circuit"));

/** A transport node with its own rule for who may connect. */
const transportNode = (networkAccessHandler, extra = {}) =>
  core.createNode({
    addrs: ["/p2p-circuit"],
    iceServerUrls: [],
    networkAccessHandler,
    peerConnectedCallback: async () => {},
    agentsReceivedCallback: async () => {},
    messageHandler: async () => {},
    ...extra,
  });
const relayOf = (options = {}) =>
  core.createRelay({
    addrs: ["127.0.0.1:0"],
    networkAccessHandler: async () => true,
    peerConnectedCallback: async () => {},
    agentsReceivedCallback: async () => {},
    ...options,
  });

const probes = {
  /** How many drivers can one relay serve? */
  async reservations() {
    const relay = await relayOf();
    const nodes = [];
    for (let i = 0; i < 20; i++) {
      const node = await transportNode(async () => true, { bootstrapRelays: [relay.getListenAddresses()[0]] });
      nodes.push(node);
      await until(() => circuit(node), 1_500);
    }
    say("reservations", { nodes: nodes.length, reachable: nodes.filter(circuit).length });
    await Promise.all([...nodes, relay].map((n) => n.shutDown()));
  },

  /** Does a relay cap one connection? libp2p's default is 128 KiB and 2 minutes. */
  async relayDataLimit() {
    const relay = await relayOf();
    const address = relay.getListenAddresses()[0];
    let received = 0;
    const messageHandler = async (_from, m) => void (received += m.byteLength);
    const a = await transportNode(async () => true, { bootstrapRelays: [address], messageHandler });
    const b = await transportNode(async () => true, { bootstrapRelays: [address] });
    await until(() => circuit(a));
    await b.connect(a.getListenAddresses().filter((x) => x.includes("/p2p-circuit")));
    const chunk = new Uint8Array(64 * 1024);
    for (let i = 0; i < 320; i++) await b.send(a.getNodeId(), chunk);
    await until(() => received >= 320 * chunk.length);
    say("relayDataLimit", { relayed: !b.isDirectConnection(a.getNodeId()), receivedMiB: received / 2 ** 20 });
    await Promise.all([a, b, relay].map((n) => n.shutDown()));
  },

  /** A node was refused once. Is valid access accepted from it later? */
  async refusalIsSticky() {
    const relay = await relayOf({
      networkAccessHandler: async (_id, bytes) => (calls++, bytes[0] === 1),
    });
    let calls = 0;
    const libp2p = (bytes) => transportNode(async () => true, { networkAccessBytes: bytes });
    const bytes = new Uint8Array([0]);
    const node = await libp2p(bytes);
    const first = await node.connect([relay.getListenAddresses()[0]]).then(() => "accepted", () => "refused");
    bytes[0] = 1; // A renewed credential, from the same running app.
    const second = await node.connect([relay.getListenAddresses()[0]]).then(() => "accepted", () => "refused");
    const fresh = await libp2p(new Uint8Array([1]));
    const third = await fresh.connect([relay.getListenAddresses()[0]]).then(() => "accepted", () => "refused");
    say("refusalIsSticky", { first, sameNodeWithValidBytes: second, newNodeWithValidBytes: third, handlerCalls: calls });
    await Promise.all([node, fresh, relay].map((n) => n.shutDown()));
  },

  /** What does any admitted node learn about the others? */
  async discovery() {
    const relay = await startPeerkitRelay({ listen: "127.0.0.1:0" });
    const nodes = [];
    for (let i = 0; i < 4; i++) nodes.push(await startPeerkitNode({ relay: relay.address }));
    const newcomer = nodes[3];
    await until(() => newcomer.agentStore.getAll().length === 4);
    const known = newcomer.agentStore.getAll().filter((a) => a.agentId !== newcomer.ownAgentId);
    say("discovery", {
      strangersLearned: known.length,
      withAddresses: known.filter((a) => a.addresses.length).length,
      lifetimeMinutes: Math.round((known[0].expiresAt - Date.now()) / 60_000),
    });
    for (const n of nodes) await n.shutDown();
    await relay.close();
  },

  /** Does the relay keep its identity, which every address contains, over a restart? */
  async relayIdentity() {
    const certificate = await core.generateRelayCertificate();
    const ids = [];
    const hashes = [];
    for (let i = 0; i < 2; i++) {
      const relay = await relayOf({ certificate });
      ids.push(relay.getNodeId());
      hashes.push(/certhash\/([^/]+)/.exec(relay.getListenAddresses()[0])[1]);
      await relay.shutDown();
    }
    say("relayIdentity", { certificateKept: hashes[0] === hashes[1], peerIdKept: ids[0] === ids[1] });
  },

  /** Which transports can reach a relay? */
  async relayAddresses() {
    const relay = await relayOf();
    const kinds = relay.getListenAddresses().map((a) => a.replace(/^.*\/(udp|tcp)\/\d+\//, "$1 ").split("/")[0]);
    say("relayAddresses", { kinds: [...new Set(kinds)] });
    await relay.shutDown();
  },
};
const names = process.argv.slice(2);
for (const name of names.length ? names : Object.keys(probes)) await probes[name]();
process.exit();
