// RT-01 over unmodified PeerKit: one custom stream from passenger to driver, either through the
// circuit relay or over a direct WebRTC connection that the relay helps to set up.
import { fileURLToPath, pathToFileURL } from "node:url";
import { admit, consume, Pipe, present, serve } from "./link.mjs";

export const PEERKIT_DIR =
  process.env.PEERKIT_DIR ?? fileURLToPath(new URL("../upstream", import.meta.url));
const load = (p) => import(pathToFileURL(`${PEERKIT_DIR}/packages/${p}/dist/index.js`));
const { PeerkitNodeBuilder, PeerkitRelayBuilder } = await load("peerkit");

export const PROTOCOL = "/huber/rt01-experiment/1";
/** STUB. One secret for the whole network: PeerKit's access bytes say nothing about a ride. */
const NETWORK = Buffer.from("SYNTHETIC-NETWORK");
const allowed = async (_id, bytes) => NETWORK.equals(bytes);

export async function startPeerkitRelay({ listen }) {
  // `allowed` sees a node's AgentId in front, because a relay does not strip it.
  const relay = await new PeerkitRelayBuilder(async (_id, b) => allowed(_id, b.subarray(32)))
    .withAddresses([listen])
    // A node strips 32 bytes before its handler sees the relay's reply.
    .withNetworkAccessBytes(Buffer.concat([Buffer.alloc(32), NETWORK]))
    .build();
  return { relay, address: relay.transport.getListenAddresses()[0], close: () => relay.shutDown() };
}

export async function startPeerkitNode({ relay, direct = false, listen, keyStore }) {
  return new PeerkitNodeBuilder({
    agentKeyStore: keyStore ?? { loadKey: async () => undefined, storeKey: async () => {} },
    networkAccessHandler: allowed,
    messageHandler: async () => {},
  })
    .withNetworkAccessBytes(NETWORK)
    .withAddresses(listen ?? (direct ? ["/p2p-circuit", "/webrtc"] : ["/p2p-circuit"]))
    .withIceServerUrls([]) // No public STUN server.
    .withBootstrapRelays(relay ? [relay] : [])
    .build();
}

function pipeOf(stream) {
  const pipe = new Pipe(
    // PeerKit's send() returns nothing and drops libp2p's "stop sending" answer.
    (b) => {
      try {
        if (stream.isOpen()) stream.send(b);
      } catch {
        /* closing */
      }
    },
    () => void stream.close().catch(() => {}),
  );
  stream.addEventListener("message", (m) => pipe.deliver(Buffer.from(m)));
  stream.addEventListener("close", () => pipe.onClose());
  stream.addEventListener("remoteClose", () => pipe.onClose());
  return pipe;
}

const peerIdOf = (address) => address.split("/p2p/").at(-1);

/** PeerKit never reconnects to a relay by itself. `getRelay` is read again on every attempt. */
export function keepRelay(node, getRelay, log = () => {}) {
  let busy = false;
  const timer = setInterval(async () => {
    const address = getRelay();
    if (busy || !address || node.transport.isConnected(peerIdOf(address))) return;
    busy = true;
    log("relay-dial");
    // Not in ITransport. Only this call makes PeerKit publish its address to a new relay.
    await node.transport.connectToRelays([address]);
    busy = false;
  }, 500);
  return () => clearInterval(timer);
}

/** The driver's end. It checks the passenger's grant itself, since the relay cannot. */
export function peerkitPublish(node, slot, { issuer, revocations, ride, paced, onPeer = () => {} }) {
  const self = node.transport.getNodeId();
  node.transport.registerStreamHandler(PROTOCOL, async (peer, stream) => {
    const pipe = pipeOf(stream);
    try {
      const grant = await admit(pipe, {
        issuer,
        revocations,
        ride,
        role: "Subscriber",
        binding: `${peer}>${self}`, // Both proven by libp2p's Noise handshake.
      });
      onPeer(node.transport.isDirectConnection(peer) ? "direct" : "relayed");
      serve(pipe, slot, { paced, grant, revocations });
    } catch (e) {
      onPeer(`refused-${e.code}`);
    }
  });
}

// PeerKit forgets an address record after 15 minutes, and a relay repeats its records only to a new
// connection. After a long freeze the old relay connection still counts as connected, so without
// this step the passenger would never find the driver again.
const missingSince = new WeakMap();
async function dropRelayIfLost(node) {
  const since = missingSince.get(node) ?? Date.now();
  missingSince.set(node, since);
  if (Date.now() - since < 3_000) return;
  missingSince.delete(node);
  for (const p of node.transport.getConnectedPeers()) await node.transport.disconnect(p).catch(() => {});
}

/** One connection of the passenger. Resolves when it ends. */
export async function peerkitSubscribe(node, driverAgent, credentials, { onUp, onFrame, direct }) {
  const info = node.agentStore.get(driverAgent);
  const addresses = (info?.addresses ?? []).filter((a) => direct || !a.includes("/webrtc/p2p/"));
  if (!addresses.length) {
    await dropRelayIfLost(node);
    throw Object.assign(new Error(), { code: "NoAddress" });
  }
  missingSince.delete(node);
  const peer = peerIdOf(addresses[0]);
  // A dead connection still counts as connected, so always start from a new one.
  if (node.transport.isConnected(peer)) await node.transport.disconnect(peer).catch(() => {});
  await node.transport.connect(addresses);
  const pipe = pipeOf(await node.transport.createStream(peer, PROTOCOL));
  await present(pipe, { ...credentials, binding: `${node.transport.getNodeId()}>${peer}` });
  onUp(node.transport.isDirectConnection(peer) ? "direct" : "relayed");
  return consume(pipe, onFrame);
}
export const { AgentKeyPair } = await load("peerkit");
