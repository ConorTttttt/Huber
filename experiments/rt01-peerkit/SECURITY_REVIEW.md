# Security, privacy and licence review

PeerKit [`42b2152`](https://github.com/holochain/peerkit/tree/42b21524a3c261a1cd50415e5dcdde4106bf8da6), read and run on 1 January 2027. This is a review for one use, private driver tracking. It is not an audit of PeerKit.

> **Grants and identities here are stand-ins.** A grant carries a shared-key MAC, so whoever can check one can forge one. Participants are throwaway Ed25519 keys. Both phones are handed the frame key. Nothing here proves that the Market authorised anything.

## What PeerKit protects, and what it does not

| Layer | Provided by | Protects | Does not protect |
|---|---|---|---|
| Connection encryption | libp2p Noise, end to end through the relay | Bytes from the relay and the network | Anything from the other end, or from a wrong peer you dialled |
| Node identity | libp2p peer ID, proven by Noise | "The same node as a moment ago" | Who the person is. The ID is new at every start |
| Agent identity | PeerKit's Ed25519 AgentId | Signed address records | Ride authorisation. Do not use it to decide who sent something |
| Network access bytes | One shared value per network | Casual strangers | Rides, roles, expiry, revocation |
| Ride authorisation | **Nothing in PeerKit.** `lib/link.mjs` and `lib/rt01.mjs` here | Ride, role, participant, expiry, revocation | |
| Position encryption | **Huber** (`huber-rt`'s sealer) | Position from every adapter, relay and log | |

**Treat network access as no security at all.** Tests on local nodes showed that PeerKit's access check cannot carry an authorisation decision, neither at a node nor at a relay. The details appear to be unreported upstream, so they are withheld here and were given to the maintainer. No result in this experiment depends on that check.

Noise does not replace Huber's own sealing. An adapter still must never see a plain position, because adapters change, and because WebSocket has no end-to-end encryption of its own.

## Binding a PeerKit node to a Huber participant

Three keys must not be confused: the libp2p node key, PeerKit's AgentId and the participant key in the grant.

What the experiment does on every stream:

1. The driver sends a random 32-byte challenge.
2. The passenger signs the challenge, the grant and **both libp2p peer IDs** with the participant key.
3. The driver checks the grant, then the signature against the participant named in the grant, then ride, role, expiry and revocation.

| Attack | Outcome | Evidence |
|---|---|---|
| Captured grant, no participant key | Refused | `tests/access.test.mjs` |
| Recorded handshake replayed | Refused, the challenge differs | `tests/rt01.test.mjs` |
| Handshake relayed from another node | Refused, because the signature names both peer IDs | By design, no live attack was run |
| Grant for another ride, wrong role, changed or expired | Refused | `tests/access.test.mjs` |
| Driver replaced by another node | It cannot make frames that open | `tests/access.test.mjs`, hostile driver |
| Frame duplicated, reordered or from another ride | Refused by the receiver | Same |

Do not hand the Holochain agent key to PeerKit. Its key store wants the raw 32 bytes in application memory, and hardware key stores do not release them. Use a separate key and bind it by signature, as above.

**Gap to close before any real use:** the passenger finds the driver's node through an address record signed by the driver's AgentId, and the test harness simply hands that AgentId over. In production it must arrive in a Market-signed message. Otherwise a wrong node can receive the passenger's grant and hold the connection open, although it can show no position and cannot use the grant without the passenger's key.

## Grants, expiry, renewal and revocation

| Topic | WebSocket relay | PeerKit |
|---|---|---|
| Who enforces | Relay, operated by Huber | **The driver's phone.** PeerKit's relay cannot read or check a grant |
| Market-signed grant | Relay needs the Market's public key | Driver's app needs it, and its clock must be right |
| Expiry | Relay ends the connection | Driver ends the stream |
| Renewal | New connection with a new grant | Same. PeerKit's own access bytes cannot be renewed: a node that was refused once stays refused until it restarts (`refusalIsSticky` in [probes](results/probes.jsonl)) |
| Revocation | One message to the relay | Must reach the driver's phone. If that phone is offline, nothing is sent either |
| Revoked while the passenger is cut off | One frame already in the socket can still arrive | None arrived in three runs. The driver resets the stream |
| Market outage | Grants last at most 5 minutes, then tracking stops | Same |

The application must add both ends' rule: stop showing positions as soon as a revocation is known locally. Neither transport can take back a frame that has already arrived.

## Relay and metadata

| Who | WebSocket relay | PeerKit relay | PeerKit direct |
|---|---|---|---|
| Relay sees position | No, sealed | No | No |
| Relay sees ride and participant keys | **Yes**, in the grant | No | No |
| Relay sees both IP addresses, timing and who talks to whom | Yes | Yes | Yes, during set-up |
| Other rider or driver sees your IP address | No | No | **Yes** |
| STUN server sees your IP address | No | Possible | **Yes.** PeerKit's defaults are Cloudflare and Mozilla. The experiment switched them off |
| Strangers on the network learn you are online | No | **Yes** | **Yes** |

PeerKit gives every admitted node the signed record of every other node: AgentId, addresses and a 15-minute lifetime. In the probe a newcomer learned all three strangers at once. On a shared driver network that is a live list of who is working. Huber would need one network per ride, or a relay that does not spread records. PeerKit offers neither ready made.

What was searched for in raw captures at the relay host: position, ride id, participant keys and AgentId. None was found for any transport. The search was checked against a frame header it must find on the WebSocket path ([privacy.json](results/privacy.json)). The WebSocket baseline has no TLS, and its client frames are only masked, so this says nothing against an active reader.

PeerKit's own `info` logs contained AgentIds on all three parties, and its code can log whole address lists. They contained no position, ride or phone IP address. A Huber build would have to keep that logger off.

**Malicious relay operator.** It cannot read or change PeerKit traffic. It can refuse, delay, count and time it, give out false addresses (the signature check then fails) and keep connection records. It can do the same with WebSocket, and also link them to ride ids. Using short-lived aliases in the grant instead of ride and participant keys would close that gap for WebSocket without PeerKit.

## Denial of service

| Risk | State |
|---|---|
| Relay limits, upstream [issue 23](https://github.com/holochain/peerkit/issues/23) | **Open, not fixed in this commit.** [`relay.ts`](https://github.com/holochain/peerkit/blob/42b21524a3c261a1cd50415e5dcdde4106bf8da6/packages/transport-libp2p-nodejs/src/relay.ts#L197-L202) removes libp2p's limits of 128 KiB and 2 minutes per connection and sets none. 20 MiB went through in the probe |
| Reservations | libp2p's default of 15 still applies, so a 16th driver is not reachable, and 15 strangers can fill a relay |
| Unbounded sender memory | `send()` queues without a limit if the caller does not wait. A custom stream hides libp2p's "stop sending" answer. Application pacing is needed, see [RESULTS](RESULTS.md#where-old-positions-can-wait) |
| Large messages | The decoder accepts up to [64 MiB](https://github.com/holochain/peerkit/blob/42b21524a3c261a1cd50415e5dcdde4106bf8da6/packages/transport-libp2p-core/src/frame.ts#L4) |
| CVE-2026-77384 in `circuit-relay-v2`, fixed in 4.2.9 | The inspected lockfile has 4.2.19, which is fixed. The range published with alpha.16 also allows older versions, so a user must keep a lockfile |

`npm audit --omit=dev` on the inspected lockfile reported 0 vulnerabilities. The full tree reported 4, all in development tools.

## Licence

**This is a list of questions for a lawyer, not legal advice.** Huber has no licence yet, and choosing one is the maintainer's decision.

All PeerKit packages use [CAL-1.0](https://github.com/holochain/peerkit/blob/42b21524a3c261a1cd50415e5dcdde4106bf8da6/LICENSE), without the "Combined Work Exception". The experiment fetches PeerKit at a pinned commit and copies none of it.

| Question | Why it matters |
|---|---|
| Does linking PeerKit make the Huber app or relay a "Modified Work"? | CAL's definition includes elaborations and implementations, and the exception that would limit it is absent. If yes, 4.1.2 requires Huber's changes to be offered under CAL or a compatible open-source licence |
| Who is a "Recipient"? | CAL includes people who reach the software over a network, so a hosted relay may trigger source provision (4.1) |
| What must users be able to take with them? | CAL 4.2 requires access to User Data, at no charge, with no technical or legal measures that limit it. Location history and driver records need checking against privacy duties too |
| Are keys covered? | The definition of Source Code mentions cryptographic keys |
| App stores | Whether store terms and signing fit CAL 4.2 |
| Notices and termination | 4.3, and what happens to shipped apps after a breach |

Runtime dependencies in the lockfile are otherwise mostly permissive: MIT, Apache-2.0, BSD, ISC and 0BSD. Ten are MPL-2.0 (`node-datachannel` and its prebuilt binaries), which is file-level copyleft and applies to a Node relay. The React Native path adds its own native dependencies, which were not reviewed.

holochain-moq declares MIT OR Apache-2.0 in its manifest, but the inspected commit has no licence file. A WebSocket relay needs only permissively licensed libraries.
