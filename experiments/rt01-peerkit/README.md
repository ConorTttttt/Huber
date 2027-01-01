# RT-01: is PeerKit suitable for live driver tracking?

> **Experiment only. Not part of Huber.** Synthetic positions, stand-in grants and throwaway identities. No Huber crate, app or CI job uses this folder. Do not deploy the relay.

## Decision

**Option 4: reject PeerKit for Huber's current requirements. Keep WebSocket first.** [ADR-006](../../docs/architecture/decisions/ADR-006-realtime-transport.md) and the RT-01 decision are unchanged.

PeerKit did carry Huber's encrypted positions correctly, through its relay and directly. It is rejected for these reasons:

1. **No fallback when UDP is blocked.** PeerKit received nothing in 3 of 3 runs. WebSocket was unaffected. PeerKit removed its own WebSocket transport.
2. **No route into native Kotlin or Swift apps.** The only mobile package is for React Native, and its README says foreground only. Driver tracking is mostly background work.
3. **The relay is not ready to operate.** Its safety limits are switched off ([issue 23](https://github.com/holochain/peerkit/issues/23) is open), one relay served 15 of 20 drivers, and its identity changes at every restart. Recovery from a restart took about 12 s, against 1 s for WebSocket, and needed help that PeerKit does not provide.
4. **It removes none of Huber's own work.** Grants, ride binding, revocation, pacing, freshness and encryption were all written outside PeerKit.
5. **Cost.** About 12 times the bytes over an hour and 2.5 times the peak memory at one position every 3 s, plus an open licence question.

PeerKit was better in three ways: the relay never sees ride or participant keys, a revocation during a disconnection let no frame through, and a direct connection survived a relay restart.

**What would reopen this:** all of the following.

- A relay reachable over TCP or TLS on port 443.
- Relay limits, a configurable number of reservations and a lasting relay identity.
- Access control that can expire and that Huber can rely on ([security review](SECURITY_REVIEW.md)).
- A native client, or the React Native one shown working in the background on real phones.
- A legal answer on CAL-1.0.
- A problem that phone tests find in WebSocket and that PeerKit would solve.

Why not option 3, "revisit after mobile improves"? Better mobile support alone would fix only the second reason. Why not option 2, "optional adapter"? An adapter that no Huber app can run would add upkeep and teach nothing more than this folder.

## Comparison

W = measured here in network namespaces. S = from source or documentation. 36 = from [PR #36](https://github.com/ConorTttttt/Huber/pull/36), which was also run again on this machine.

| | WebSocket relay | PeerKit | holochain-moq |
|---|---|---|---|
| Privacy | Position sealed. Relay sees ride, both keys and IP addresses (W, S) | Position sealed. Relay sees IP addresses, not rides. Online drivers visible to all nodes. Direct mode shows each party's IP address to the other (W, S) | Position sealed. Direct, so IP addresses are shown (36, S) |
| Correctness | One old frame after a freeze, none shown past 30 s (W) | Same rules hold, with pacing added by Huber (W) | Backlog of up to 10 s at start, and a position of any age to a late joiner (36) |
| Security | Relay checks the grant. Needs TLS (S) | Driver's phone checks the grant. PeerKit's own check is not enough (W, S) | Lets a viewer back in after expiry (36) |
| Mobile | Native libraries on both systems (S) | React Native only (S) | Rust, builds for Android, never run on a phone (36) |
| Background | Possible with the location modes, untested (S) | "Foreground only", untested (S) | Untested |
| NAT and firewalls | Outgoing TCP, works with UDP blocked (W) | UDP only, nothing if blocked (W) | UDP only, nothing if blocked. Driver must accept incoming UDP (36) |
| Reconnect after 30 s cut | 0.1 to 2 s (W) | 0.3 to 2.5 s (W) | 1.0 s after 25 s (36) |
| Address change | About 10 s (W) | About 10 s (W) | 4 s (36) |
| Revocation | At the relay, at once. One frame in flight can arrive (W) | At the driver's phone, at once (W) | At once (36) |
| Memory, Node.js | About 57 MB per party (W) | About 146 MB per party (W) | Not comparable, Rust |
| Complexity | One small relay | WebRTC, circuit relay, discovery, plus reconnection code | QUIC, certificates, no relay exists |
| Upkeep | Low, stable protocol | High, alpha with breaking changes | High, Huber would maintain it |
| Servers to run | Relay behind TLS | Relay on UDP, address delivery, STUN, perhaps TURN | None offered, so reachability is unsolved |
| Fit with Huber | Fits `huber-rt`'s port | Fits the port, but needs address records and a new place to enforce revocation | Fits the port, tested in PR #36 |

Full numbers, with each of the 22 cases, are in [RESULTS.md](RESULTS.md).

## How it was built

Each party is its own Node.js process in its own network namespace. The Huber-side code is the same for every transport, so a difference comes from the transport.

| File | Contents |
|---|---|
| [`lib/rt01.mjs`](lib/rt01.mjs) | `huber-rt`'s existing sample, frame, grant and receiver rules in JavaScript, checked against bytes from the Rust crate. It defines no new format |
| [`lib/link.mjs`](lib/link.mjs) | Handshake, revocation, the one-frame slot and pacing |
| [`lib/peerkit.mjs`](lib/peerkit.mjs) | Adapter over unmodified PeerKit |
| [`lib/ws.mjs`](lib/ws.mjs) | The paced relay of PR #36 in JavaScript, without TLS |
| [`run.mjs`](run.mjs), [`scenarios.mjs`](scenarios.mjs), [`proc.mjs`](proc.mjs) | Network faults and measurement |
| [`probes.mjs`](probes.mjs) | Questions about PeerKit alone |

### Which PeerKit interface

| Option | Assessment |
|---|---|
| A. Direct messages | Usable, but all messages share one stream, `send()` queues without limit, and the sender's identity is PeerKit's, not the ride's |
| **B. Custom stream** | **Used.** One stream per ride, closed to revoke. It reports nothing when the far end is slow, so Huber must confirm each frame |
| C. WebRTC data channel | PeerKit does not expose it, nor an unreliable mode |
| D. Relay only | Works, and hides phone addresses from the other party. The safer default |
| E. Combination | **Best if PeerKit is ever used:** B through the relay, with a direct path only by choice |

PeerKit's data synchronisation was not used. It stores and repeats history, which is the opposite of latest value.

## Is the RT-01 interface enough?

**Yes. No shared interface has to change.** `RealtimeTransport` holds one latest frame and is polled, which matches one paced stream. This is argued from the source and the JavaScript mirror. No adapter was compiled against the Rust crate.

Two things would have to be specified around it, for any peer-to-peer transport:

- How the passenger learns the driver's address and node identity. A Market-signed message would carry it. It is not part of the grant today.
- That the driver's phone enforces revocation, because the relay cannot.

## Missing before PeerKit could be used

Market signature checks in place of the stand-in, agreed frame keys, signed delivery of addresses, relay limits, a lasting relay identity, a fallback for blocked UDP, one network per ride or a private directory, a native mobile client, battery and background evidence, and legal clearance.

## Cost

| Work | WebSocket | PeerKit |
|---|---|---|
| Needed by both | Market grants, key agreement, pacing, reconnection, phone background modes | Same |
| Extra client work | None beyond a library | Native client or React Native embedding, WebRTC on both systems |
| Extra server work | TLS and rate limits | Relay limits and identity, STUN, a TCP fallback which would be a WebSocket relay anyway |
| Extra security work | Aliases in grants, so the relay does not see ride ids | Address privacy, access control, legal review |
| Code here, without shared parts | 90 lines | 110 lines, plus PeerKit and its roughly 250 runtime packages |

## Suggested work, in order

1. **Build the WebSocket adapter that RT-01 already plans**, with a confirmation per frame and short-lived aliases in place of ride and participant keys.
2. **Test it on real phones** with the [list here](MOBILE_FEASIBILITY.md#device-tests-needed-before-reopening), and set the limit for "too slow" first.
3. **React to network changes.** Every transport lost about 10 s waiting for silence after an address change.
4. Look at PeerKit again only if the conditions above are met. The harness can be run against a newer commit.

## Handoff

| | |
|---|---|
| Huber base | `b0909f4aecef06cece8e92fb3e84a8ed27a31c73` |
| PeerKit | `42b21524a3c261a1cd50415e5dcdde4106bf8da6` |
| Changed files | Only `experiments/rt01-peerkit/` |
| Overlap with Agents A and B | None. Compared on 1 January 2027 with all open pull requests: #2 to #5, #36, #44, #45 and #46 |
| Required changes to shared interfaces | None |
| Merge? | **No.** Keep this branch as a lab, like the [other experiments](../README.md) |
| Missing evidence | Everything on phones, real mobile networks and NAT, latency and jitter, Market-signed grants, legal review |

More: [results](RESULTS.md) · [security, privacy and licence](SECURITY_REVIEW.md) · [mobile](MOBILE_FEASIBILITY.md) · [how to repeat this](REPRODUCE.md)
