# Results

1 January 2027, one 4-core Linux VM, Node 22.24.0, PeerKit `42b2152`. Three runs per case, shown as lowest to highest. Raw rows: [matrix.json](results/matrix.json), [hour.json](results/hour.json), [freeze-17min.json](results/freeze-17min.json), [privacy.json](results/privacy.json), [probes.jsonl](results/probes.jsonl).

**What kind of evidence this is.** Real processes, real sockets and real packet filters between separate network namespaces, with synthetic positions. It is not a mobile network, not a phone, and not the Internet. This kernel has no `netem`, so no latency or jitter was added. The WebSocket baseline has no TLS. Memory and CPU are for Node.js and say nothing about a Rust relay or a phone.

Transports: **WS** is a paced WebSocket relay. **PK relay** is PeerKit through its circuit relay. **PK direct** is PeerKit over direct WebRTC. "Unpaced" sends without waiting for confirmation and shows what the transport's own buffers do. "Old" means more than 1 s old on arrival.

## Main numbers

| | WS | PK relay | PK direct |
|---|---|---|---|
| Position age on screen, one every 3 s: p50 / p95 / max | 1.5 / 2.9 / 3.0 s | 1.5 to 1.6 / 2.9 / 3.0 s | 1.5 to 1.6 / 2.9 / 3.0 s |
| Connect and authorise | 9 to 48 ms | 589 to 709 ms | 649 to 806 ms |
| Fresh again after the passenger's 30 s cut, one every 200 ms | 0.1 to 0.4 s | 0.3 to 1.5 s | 0.3 to 1.7 s |
| Fresh again after the driver's 30 s cut | 0.1 to 1.0 s | 1.4 to 2.5 s | 0.8 to 1.0 s |
| Fresh again after a relay restart | 1.0 s | **12.3 to 12.4 s** | No visible gap |
| Fresh again after the driver's app is killed and restarted | 0.1 s | **6.1 to 6.3 s** | 6.2 to 6.4 s |
| Passenger with UDP blocked | Unaffected | **Nothing received** | **Nothing received** |
| 20 rides on one relay | 20 of 20 | **15 of 20** | Not run |
| Bytes per minute in a 30 s run, with connection set-up: driver side / passenger side | 10 / 14 KB | 220 / 271 KB | 259 / 311 KB |
| Peak memory per process: relay / driver / passenger | 58 to 66 / 56 to 58 / 54 to 56 MB | 147 to 151 / 144 to 147 / 144 to 147 MB | 142 to 155 / 147 to 154 / 143 to 152 MB |
| Relay CPU per minute in the same run | 40 to 80 ms | 680 to 700 ms | 560 to 620 ms |

- Over an hour PeerKit used about 12 times the bytes of WebSocket, see [below](#one-hour). Short runs look worse because they include set-up.
- Age on screen at a 3-second rate is set by the rate. No transport improves it.
- The connection time includes a fixed 500 ms retry in this adapter, which waits for PeerKit to spread the driver's address.
- In this lab the relay host also routes the direct path, so "direct" bytes are bytes on the phone's link, not relay load.
- After a relay restart PeerKit only recovered because the harness told both parties the relay's new address. PeerKit does not ([issue 67](https://github.com/holochain/peerkit/issues/67)).

## The 22 cases

N = fault made in the network or to a real process. T = checked by a test with synthetic input.

| # | Case | Kind | WS | PeerKit | Invariant kept? |
|---|---|---|---|---|---|
| 1 | One update every 3 s | N | Max age 3.0 s | Max age 3.0 s | Yes |
| 2 | Passenger's app frozen 10 s | N | 1 frame of 9.9 to 10.0 s, fresh 2 to 6 ms later | 0 old, reconnects in 0.6 s | Yes when paced. Unpaced WS delivered 45 to 46 old frames |
| 3 | Disconnected 30 s | N | 0 old at 200 ms | 0 old at 200 ms | Yes, shown as disconnected meanwhile |
| 4 | Late subscriber | N | After 35 s nothing. After 10 s one frame, marked stale | Same | Yes |
| 5 | Short interruption, 6 s | N | 1 old, fresh in 0.7 to 0.8 s | 1 old, fresh in 0.3 to 0.5 s | Yes when paced. Unpaced: 28 to 29 old on WS, 27 on PeerKit |
| 6 | Driver reconnects | N | 0.1 to 1.0 s | 0.8 to 2.5 s | Yes |
| 7 | Passenger reconnects | N | 0.1 to 0.4 s | 0.3 to 1.7 s | Yes |
| 8 | Relay restart | N | 1.0 s | 12.3 s relayed, no gap direct | Yes |
| 9 | Driver crash | N | 0.1 s after restart | 6.1 to 6.4 s after restart | Yes |
| 10 | Expired grant | N, T | 0 frames and 0 reconnects afterwards | Same | Yes |
| 11 | Revoked grant | N, T | 0 afterwards | Same | Yes |
| 12 | Revoked while the passenger is cut off | N | **0 to 1 frame arrived** | 0 | The passenger did not know yet. Not preventable by a relay |
| 13 | Reconnect with captured credentials | T | Refused | Refused | Yes |
| 14 | Duplicate updates | T | Refused by the receiver | Same | Yes |
| 15 | Reordered updates | T | Refused by the receiver | Same | Yes |
| 16 | Wrong ride | T | Refused | Refused | Yes |
| 17 | Wrong participant or role | T | Refused | Refused | Yes |
| 18 | High rate, every 10 ms | N | Max age 20 ms | Max age 29 ms | Yes |
| 19 | 10 and 20 rides at once | N | All | All 10, then **15 of 20** | Isolation yes, capacity no |
| 20 | Flood at a frozen passenger: 5,000 frames a second for 20 s | N | Relay peak 58 to 66 MB, 1 old | Relay peak 143 to 150 MB, 0 to 1 old | Yes when paced. See below |
| 21 | UDP blocked | N | Unaffected | **Nothing** | Fails closed: no position shown |
| 22 | Address change | N, simulated | 9.9 s | 10.0 s | Yes, age shown meanwhile |

Also run: 10% packet loss with an update every 200 ms. p95 age was 0.4 to 0.5 s on WS, 0.5 to 0.8 s on PK relay and 0.8 to 1.4 s on PK direct. Both transports retransmit in order, so neither drops a late frame by itself.

Grant renewal every 15 s left a gap of 0.6 to 0.9 s on every transport, because this experiment reconnects to renew.

**Lost and duplicated frames.** No transport duplicated a frame within a connection. A new connection repeats the newest frame, and the receiver refuses the repeat. None was lost on an open connection without pacing. With pacing, older frames are skipped on purpose.

**Invariants in every run.** No frame of 30 s or older was shown. Nothing was shown after the passenger knew of a revocation. No frame crossed rides. The experiment holds no booking code, so no update can change a booking. Adapters only ever received sealed frames, and no log line held a position.

## Where old positions can wait

| Layer | WebSocket | PeerKit | What bounds it |
|---|---|---|---|
| Application, sender | One-frame slot | Same | Huber's code |
| Transport's sender queue | `ws` queue, no limit | `send()` queue without a limit. A custom stream gives no sign that it is full | **Pacing** |
| Stream multiplexer | None | yamux: no limit on writes, 4 MiB on reads | Pacing |
| Relay | One-frame slot, in Huber's own relay | Bytes in transit. The relay cannot drop an old frame, because it cannot read them | Pacing |
| Socket | TCP buffers | UDP, plus WebRTC's 2 MiB data channel buffer | Pacing |
| Receiver | At most one frame | Same | Huber's code |
| After a reconnect | New connection, newest frame only | Same | Huber's code |

**Pacing** means that the next frame leaves only after the other end confirmed the last one. Without it, neither transport is a latest-value channel. With it, both are. It costs one confirmation per frame.

In the flood, unpaced PeerKit's relay used 185 to 192 MB and carried up to 164 MB a minute. PeerKit then dropped the frozen passenger, so few old frames came out. Unpaced WS delivered 354 frames that were 20 s old.

### Application code needed beyond PeerKit

| Need | Where |
|---|---|
| Ride, role, participant, expiry and revocation checks | `admit` and `Revocations` in [`lib/link.mjs`](lib/link.mjs) |
| Latest value only, with pacing | `Slot` and `serve` in `lib/link.mjs` |
| Noticing a dead connection | `serve` and `consume` in `lib/link.mjs`, 10 s of silence |
| Reconnecting to a relay, and finding its new address | `keepRelay` in [`lib/peerkit.mjs`](lib/peerkit.mjs) |
| Finding the driver again after PeerKit forgot its address | `dropRelayIfLost` in `lib/peerkit.mjs` |
| Freshness limit, order, duplicates, encryption | `huber-rt`, repeated in [`lib/rt01.mjs`](lib/rt01.mjs) |

## One hour

One run per case, one position every 3 s, grants of 5 minutes renewed 11 times.

| | WS | PK relay | PK direct |
|---|---|---|---|
| Positions shown | 1,200 | 1,200 | 1,200 |
| Age on screen: p50 / p95 / max | 1.7 / 2.9 / 3.0 s | 1.3 / 2.6 / 3.3 s | 1.5 / 2.7 / 3.5 s |
| Longest gap | 3.5 s | 3.5 s | 3.6 s |
| Bytes per minute, each side | 11 KB | 137 KB | 145 KB |
| Relay memory: after 1 minute / at the end / peak | 57 / 59 / 59 MB | 107 / 123 / 146 MB | 105 / 122 / 145 MB |
| Relay CPU per minute | 15 ms | 278 ms | 209 ms |

PeerKit's three processes each grew by 10 to 21 MB between the first minute and the end, and stayed below their start-up peak. One hour cannot tell slow growth from late garbage collection. WebSocket grew by 2 to 3 MB.

**Passenger's app frozen for 58 of the 60 minutes.** Memory stayed bounded: relay peak 58 MB on WS and 149 MB on PeerKit.

| | WS | PK relay and PK direct |
|---|---|---|
| Old positions delivered after waking | One, 58 minutes old, **refused by the receiver** | None |
| Fresh again | After 1.9 s | **Not within the last 60 s of the run** |

PeerKit forgets the driver's address record after 15 minutes, its relay repeats records only to a new connection, and the dead relay connection still counted as connected. The adapter therefore waited for an address that never came.

**A workaround was added afterwards** (`dropRelayIfLost` in [`lib/peerkit.mjs`](lib/peerkit.mjs)) and tested with a 17-minute freeze, one run each. PeerKit then recovered: fresh after 5.1 s relayed and 8.1 s direct, against 2.6 s on WS. Of that, 3 s is the workaround's own wait, and up to 3 s is waiting for the next position. This is one more thing Huber would have to maintain. The matrix and the one-hour runs were made before it was added.

## Compared with PR #36

Keep the two sets apart. PR #36 is a Rust harness, and its MoQ path is direct while its WebSocket path uses a relay.

| | Reported by PR #36 | PR #36's harness, run again here | This experiment |
|---|---|---|---|
| Steady, every 3 s, oldest on screen | MoQ 3.0 s, WS 3.0 s | Same | WS 3.0 s, PeerKit 3.0 s |
| 6 s cut, every 200 ms | MoQ 0 old, 0.2 s. WS 1 old, 0.9 to 1.0 s | MoQ 0 old, 0.2 s. WS 1 old, 0.9 s | WS 1 old, 0.7 to 0.8 s. PeerKit 1 old, 0.3 to 0.5 s |
| Address change | MoQ 4.0 s. WS 10.0 to 10.5 s | Same | WS 9.9 s. PeerKit 10.0 s |
| UDP blocked | MoQ nothing. WS unaffected | Same | PeerKit nothing. WS unaffected |
| After the grant expired | MoQ 31 more frames. WS 0 | Same | PeerKit 0. WS 0, both through Huber's own checks |
| Joining 35 s after the only position | MoQ shows it. WS nothing | Same | PeerKit nothing. WS nothing |
| Revoked during a cut | MoQ 0. WS 1 | Same | PeerKit 0. WS 0 to 1 |
| Reader stalled at the start | MoQ 45 old. WS 1 | MoQ 45 to 46 old. WS 1 | Not repeated |

Its full output from this machine is in [pr36-rerun.md](results/pr36-rerun.md). The two WebSocket baselines agree, which suggests that this JavaScript port is a fair stand-in.

## PeerKit's own tests

`npm test` at the pinned commit: 47 files, 312 tests, all passed here. Upstream's React Native tests run against mocks in Node, not on a device.

## Not measured

Phones, battery, background modes, real NAT and mobile carriers, latency and jitter, TLS cost, relay load beyond 20 rides, direct Holochain signals, and the size of React Native.
