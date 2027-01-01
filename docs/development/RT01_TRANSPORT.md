# RT-01 package 1 · Private live-location transport

Status: **draft for review**. A new crate, [`huber-rt`](../../crates/huber-rt), defines how one car's live position could travel between the two parties of a confirmed ride. It uses synthetic data only. Nothing in the application calls it.

**It has no encryption, no signature check and no network.** The [package 2 handoff](RT01_CRYPTO_HANDOFF.md) says what must be reviewed before any is written.

It follows the [RT-01 specification](specs/RT-01.md), [ADR-003](../architecture/decisions/ADR-003-location-privacy.md) and [ADR-006](../architecture/decisions/ADR-006-realtime-transport.md). R05B sections 8, 9, 14 and 17 and its review are in [#33](https://github.com/ConorTttttt/Huber/pull/33).

## Layers

| Layer | Types | Sees a position |
|---|---|---|
| Phones | `Sample`, `TrackSender`, `TrackReceiver`, `TrackingState` | Yes |
| Protection | `FrameSealer` | Yes. It must hide it from everything below |
| Transport | `RealtimeTransport`, `LocationPublisher`, `LocationSubscriber`, `Frame` | No. An epoch, a sequence and 168 opaque bytes |
| Permission | `TrackingGrant`, `GrantVerifier`, `Caller` | No |
| Booking side | `SessionControl::revoke` | No |

The port has five operations: open a publisher, open a subscriber, publish, read the newest frame, close. Revocation is a separate object that a participant never receives. No operation or error mentions a booking phase.

Calls return at once and need no async runtime. A network adapter works in the background from one slot in each direction.

## Rules

1. **A grant names one ride, booking revision, tracking epoch, pair of participants, role and expiry.** Both parties' grants must agree on all but the role and times.
2. **A copied grant is not enough.** The connection must prove who the caller is, and that must match the grant.
3. **A revision is the one committed in the ride agreement.** The Market's own counter also rises during travel, which would otherwise end tracking at each step.
4. **One frame per ride.** A newer one replaces it. A frame is erased after 30 seconds, when its publisher closes, and on revocation or a newer epoch.
5. **Sequences only rise within an epoch,** including across reconnects and renewals.
6. **Revocation is immediate** and is remembered until every earlier grant has expired. If a relay restarts or has no room to remember, it refuses all grants issued before that moment, and honest parties fetch new ones.
7. **The passenger's end repeats the checks,** because a relay may be faulty or hostile. A frame that does not open cannot use up a sequence.
8. **Age counts from the GPS fix.** Delay in transit makes a position older, never younger. The receiver erases it at 30 seconds.
9. **Open and new connections share one expiry rule:** the grant's own expiry on a wall clock that never goes back. Setting the clock back revives nothing. If it jumps ahead, open connections end and new ones are refused at the same grant time. This fails closed: after a wrong jump, tracking stops until real time catches up or the process restarts.

| State | Meaning for the map |
|---|---|
| `Waiting` | No position yet |
| `Fresh` | Under 10 seconds old |
| `Stale` | 10 to 30 seconds old. Show the age and never guess movement |
| `Unavailable` | Older. Erased |
| `Disconnected` | No connection. The last position ages as above |
| `Terminated` | Expired, revoked or replaced. Nothing is shown. Only a renewed grant can continue, and never after a revocation |

The 10 and 30 second limits come from the specification, and the 5 minute grant from R05B. The 5 second clock allowance and 10,000 ride cap are guesses. **None is approved.**

## Test stand-ins

They exist only with the `synthetic` feature, which is off by default. An application must never enable it.

| Stand-in | What it does not do |
|---|---|
| `StubVerifier` | Looks a grant up among the last 64 it issued. Checks no signature |
| `PlaintextSealer` | Leaves the position readable, marked `SYNTHETIC-NOT-ENCRYPTED!`. Its label catches mix-ups, not attackers |
| `SyntheticTransport` | One process's memory. Provides no network encryption and holds no identity keys |
| `ManualClock`, `SyntheticTrack` | Time and a straight-line drive in Valencia, both invented |

## Differences from R05B section 14

| R05B | Here | Why |
|---|---|---|
| Async traits with `next_latest` | Calls that return at once with `latest` | Waiting for the next frame invites a queue. The caller decides when to look |
| Grant shown to the relay with ride, agents and channel | Terms only, with no wire format | That grant lets the relay link both people to the ride. Package 2 must split it |
| Signature field inside the grant | Opaque proof beside it, read only by the verifier | No signature scheme is chosen yet |
| JSON with base64, 128-byte padding | Fixed 128-byte binary sample | The JSON example was about 186 bytes and did not fit |
| Road ETA and road-matched flag in the sample | Left out | They depend on GEO-02 |
| `TransportError::DecryptionFailed` from the transport | `SealBroken` from the receiver | A transport cannot decrypt |
| In-memory revocation list | The same, plus rule 6 | A restart would have revived revoked grants |

The existing `RealtimePort` in `huber-core` serves driver discovery and is unchanged. `huber-presence` in [#34](https://github.com/ConorTttttt/Huber/pull/34) has its own observation type for the same reason: it is sent to the Market, and a `Sample` never is.

## Privacy review

| Question | Answer | Evidence |
|---|---|---|
| Can a third person read a position? | Not through the port. The stub does not resist forgery | Wrong ride, role, participant and changed grant tests |
| Is there a history? | No. At most one frame in the transport and one position in the receiver | One-frame, late and stalled subscriber tests |
| Does a quiet ride's last position stay in memory? | Until the next call on that transport. **The host must call `sweep` on a timer** | Erasure test |
| Is memory overwritten on erasure? | **No.** It is released. Package 2 must decide about keys and positions | Not covered |
| Disk, network or logs? | The source uses none | A word search over the source. A sampling check, not proof |
| Can an error or debug line show a position, ride or participant? | No. Errors carry no data | Test in decimal, hex and byte form. `position_e7` hands real values to the caller, who must protect them |
| Can it change a booking? | No. The crate has no dependency, so it cannot name one | Lockfile test. Nothing is integrated, so no booking journey was run |
| What would a relay learn? | Nothing is relayed yet. A real one sees addresses, timing, and which two connections share a channel | [Handoff](RT01_CRYPTO_HANDOFF.md) |
| Can the passenger keep what they see? | Yes. No design prevents this | None |

Frames have one size, so length shows nothing. The epoch and sequence are visible to a relay and show how long a ride has been tracked.

## Comparing transports

[`bench.rs`](../../crates/huber-rt/src/bench.rs) is the one measurement for all adapters. An adapter implements `Harness`, and `run` gives it the same samples, reading rhythm, outage, stalled reader and revocation. With the in-memory adapter the result repeats exactly. **Those numbers describe the model, not a network.**

| Every adapter must | Measured as |
|---|---|
| Hold one frame in each place it buffers, the operating system's send buffer included | `first_shown_stale`, `catch_up_ms` |
| Never show anything after revocation | `shown_after_revoke` is 0 |
| Deliver in order, or drop | `receiver_refused` is 0 |
| Reconnect by itself while its grant is valid | `recovery_ms` |
| Report age and gaps | `p50_age_ms`, `p95_age_ms`, `max_age_ms`, `longest_gap_ms` |

An adapter must also pass the cases in [`tests/transport.rs`](../../crates/huber-rt/tests/transport.rs), and report what this harness cannot see: bytes sent, process memory over one hour, UDP blocked, address change, and battery on a real phone. Name the environment with every result.

### WebSocket relay, first

The maintainer accepted this order on 2026-12-31.

- Both phones connect outward over TLS on port 443. The relay keeps one frame per channel.
- `publish` overwrites one outgoing slot. A background task sends it, and reads continuously into one incoming slot.
- **Send the next frame only after the reader confirms the last one.** Without this, [#36](https://github.com/ConorTttttt/Huber/pull/36) measured 29 to 45 old positions arriving after a cut or a stall, because the send buffer became a queue.
- Check expiry and revocation again at the moment of sending. The same test saw one old sample arrive after a revocation during a cut.
- The relay never links this crate's `Sample` or a sealer.

### holochain-moq, deferred

Its [`Publication::send(Bytes)`](https://github.com/ConorTttttt/holochain-moq/blob/15d9fd39838fb8bc427a2483577719189d71fac6/crates/realtime/src/transport.rs#L61) can carry a frame unchanged. An adapter would need to:

- write epoch, sequence and sealed bytes as one object, with no media wrapper or codec crate
- read continuously into one slot, since the [audit](https://claude.ai/artifact/Kpm88ThTGFCeMoT7iLiV3d) saw 45 old positions reach an app that started reading late
- drop a frame older than 30 seconds, since a late rider received one 35 seconds old
- check grants, expiry and revocation itself, since an expired rider was let back in
- never use its Holochain discovery, which publishes who is streaming
- have a relay server and a path for blocked UDP, neither of which exists

It belongs in its own crate, so `huber-rt` never depends on it. **Reopen the choice only if phone tests show that WebSocket reconnects leave positions stale too often.**

## Checks

```sh
cd crates/huber-rt
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo test --locked --all-features
```

37 tests pass on Linux with Rust 1.100.1. The memory test counts every allocation in the process:

- 200,000 samples, over 160 hours at one every 3 seconds, to a reader that never reads. Publishing allocated nothing.
- 12,000 rides in turn, each with grants, both connections, both phones' state and a revocation. After the first 2,000, the other 10,000 left memory exactly where it was. At most 5 ended rides were remembered.

Unit tests of a model in one process. **Not tested:** a network, a relay, a phone, real GPS, concurrent load, or a real ride.

## Limits and next steps

- Every open, publish and read scans all rides to erase old frames. Fine for tests. A relay needs a timer or an ordered queue.
- A phone whose wall clock is over 30 seconds fast sees every position as too old. That is safe but shows nothing, so a real app must detect it.
- If both parties let their grants lapse for over 5 minutes, the transport forgets the sequence. The issuer must then raise the epoch.
- The crate has its own workspace, lockfile and workflow on purpose. Joining the root would silently stop its tests. See [ADR-018](../architecture/decisions/ADR-018-separate-cargo-workspaces.md).
- **Rollback:** delete the crate, its workflow and these two pages. Nothing depends on them.
- **Next:** independent review of the [encryption design](RT01_CRYPTO_HANDOFF.md).
