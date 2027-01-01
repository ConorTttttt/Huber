// Times in seconds from the moment the relay and driver are ready. Cases are those of the brief.
export const TRANSPORTS = {
  ws: { transport: "ws", paced: true },
  "ws-unpaced": { transport: "ws", paced: false },
  "peerkit-relay": { transport: "peerkit-relay", paced: true },
  "peerkit-relay-unpaced": { transport: "peerkit-relay", paced: false },
  "peerkit-direct": { transport: "peerkit-direct", paced: true },
};
const P = "passenger";
const D = "driver";
const fast = { everyMs: 200 };
export const SCENARIOS = {
  // 1
  "steady-3s": { seconds: 30 },
  "steady-200ms": { ...fast, seconds: 20 },
  "loss-10%": { ...fast, seconds: 40, acts: [[2, "lose", P, "0.10"]] },
  // 2. The whole passenger process stops, as when a phone suspends an app.
  "passenger-frozen-10s": { ...fast, seconds: 30, acts: [[6, "freeze", P], [16, "thaw", P]] },
  // 3, 5, 7
  "cut-6s-200ms": { ...fast, seconds: 40, acts: [[7, "cut", P], [13, "heal"]] },
  "cut-30s-200ms": { ...fast, seconds: 75, acts: [[7, "cut", P], [37, "heal"]] },
  "cut-30s-3s": { seconds: 80, acts: [[7, "cut", P], [37, "heal"]] },
  // 4. One sample, then silence.
  "late-join-35s": { samples: 1, joinAt: 35, seconds: 42 },
  "late-join-10s": { samples: 1, joinAt: 10, seconds: 17 },
  // 6
  "driver-cut-30s-200ms": { ...fast, seconds: 75, acts: [[7, "cut", D], [37, "heal"]] },
  // 8
  "relay-restart": { ...fast, seconds: 50, acts: [[7, "kill", "relay"], [9, "start", "relay"]] },
  // 9
  "driver-crash": { ...fast, seconds: 60, acts: [[7, "kill", D], [10, "start", D]] },
  // 10
  "grant-expiry-8s": { ...fast, grantMs: 8_000, seconds: 25 },
  // 11, 12
  revoke: { ...fast, seconds: 15, acts: [[6, "revoke"]] },
  "revoke-while-cut": { ...fast, seconds: 45, acts: [[6, "cut", P], [9, "revoke"], [12, "heal"]] },
  // 18
  // Three renewals, and the same path as the one-hour runs.
  "grant-renewal": { ...fast, grantMs: 15_000, renew: true, seconds: 55 },
  "every-10ms": { everyMs: 10, seconds: 20 },
  // 19
  "rides-10": { rides: 10, seconds: 40, transports: ["ws", "peerkit-relay"] },
  "rides-20": { rides: 20, seconds: 50, transports: ["ws", "peerkit-relay"] },
  // 20. 5,000 frames a second to a frozen passenger.
  "flood-frozen-reader": { everyMs: 10, burst: 50, seconds: 40, acts: [[6, "freeze", P], [26, "thaw", P]] },
  // 21
  "udp-blocked": { seconds: 40, before: [[P, "blockUdp"]] },
  // 22
  "address-change": { seconds: 50, acts: [[8, "move", P]] },
  // Reads a capture from the relay host and PeerKit's own log. Run with --only.
  privacy: { long: true, ...fast, seconds: 12, capture: true, logs: true, transports: ["ws", "peerkit-relay", "peerkit-direct"] },
  // One hour. Grants last five minutes and are renewed. Run with --only.
  "hour-3s": { long: true, seconds: 3600, renew: true },
  // Longer than the 15 minutes that PeerKit keeps an address record.
  "passenger-frozen-17min": { long: true, seconds: 1090, renew: true, acts: [[10, "freeze", P], [1030, "thaw", P]] },
  "hour-frozen-reader": { long: true, seconds: 3600, renew: true, acts: [[60, "freeze", P], [3540, "thaw", P]] },
};
