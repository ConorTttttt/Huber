// Baseline: the paced latest-value WebSocket relay of PR #36, rewritten in JavaScript so that both
// transports run on the same runtime. No TLS: loopback or an isolated namespace only.
import { WebSocket, WebSocketServer } from "ws";
import { admit, consume, Pipe, present, Revocations, serve, Slot } from "./link.mjs";
import { FRAME_LEN } from "./rt01.mjs";

function pipeOf(ws) {
  const pipe = new Pipe(
    (b) => ws.readyState === WebSocket.OPEN && ws.send(b),
    // Drops what is not written yet, as the PR #36 relay does.
    () => setTimeout(() => ws.terminate(), 50),
  );
  ws.on("message", (d) => pipe.deliver(d));
  ws.on("close", () => pipe.onClose());
  ws.on("error", () => ws.terminate());
  return pipe;
}

export async function startWsRelay({ host, port = 0, issuer, paced = true }) {
  const revocations = new Revocations();
  const slots = new Map();
  const server = new WebSocketServer({ host, port, maxPayload: 8192, perMessageDeflate: false });
  server.on("connection", async (ws, request) => {
    request.socket.setNoDelay(true);
    const pipe = pipeOf(ws);
    try {
      const grant = await admit(pipe, { issuer, revocations });
      const id = `${grant.session.ride}/${grant.session.epoch}`;
      if (!slots.has(id)) slots.set(id, { slot: new Slot(), users: 0 });
      const channel = slots.get(id);
      channel.users++;
      const leave = () => {
        if (--channel.users === 0) slots.delete(id);
      };
      if (grant.role === "Subscriber")
        return serve(pipe, channel.slot, { paced, grant, revocations, onEnd: leave });
      const end = () => pipe.close();
      const expiry = setTimeout(end, grant.expiresAtMs - Date.now());
      const unwatch = revocations.watch(() => {
        try {
          revocations.check(grant);
        } catch {
          channel.slot.clear();
          end();
        }
      });
      pipe.onClose = () => (clearTimeout(expiry), unwatch(), leave());
      pipe.onMessage = (m) => {
        pipe.send(Buffer.from([4]));
        if (m[0] === 3 && m.length === 1 + FRAME_LEN) channel.slot.put(m.subarray(1));
      };
    } catch {
      // Refused, and already closed.
    }
  });
  await new Promise((r) => server.once("listening", r));
  return {
    address: { host, port: server.address().port },
    revoke: (ride, epoch) => revocations.revoke(ride, epoch),
    close: () => {
      for (const c of server.clients) c.terminate();
      server.close();
    },
  };
}

async function open({ host, port }, credentials) {
  const ws = new WebSocket(`ws://${host}:${port}`, { handshakeTimeout: 5_000, perMessageDeflate: false });
  const pipe = pipeOf(ws);
  // The challenge can arrive in the same read as the upgrade, so listen before it opens.
  const ready = present(pipe, credentials);
  ws.once("open", () => ws._socket.setNoDelay(true));
  await ready;
  return pipe;
}

/** One connection of the driver. Resolves when it ends. */
export async function wsPublish(getRelay, slot, credentials) {
  const pipe = await open(getRelay(), credentials);
  const { grant } = credentials.presented;
  // The relay is the far end that confirms.
  return new Promise((resolve) =>
    serve(pipe, slot, { grant, revocations: new Revocations(0), onEnd: resolve }),
  );
}
export async function wsSubscribe(getRelay, credentials, { onUp, onFrame }) {
  const pipe = await open(getRelay(), credentials);
  onUp("relay");
  return consume(pipe, onFrame);
}
