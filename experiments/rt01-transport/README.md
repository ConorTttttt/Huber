# RT-01 transport comparison

Test tooling for one question: how do [holochain-moq](https://github.com/ConorTttttt/holochain-moq/tree/15d9fd39838fb8bc427a2483577719189d71fac6) and a small WebSocket relay behave when both carry the same encrypted position samples through the same network faults?

**This is not part of Huber.** It is its own Cargo workspace, no Huber crate depends on it, and CI does not build it. All positions, keys and grants are synthetic and made at run time.

**Do not deploy the relay.** It has no TLS, no per-address limits, and never removes old revocation records. Keep it on loopback or in the network namespaces that `run.sh` makes.

## Run

```sh
cargo test --locked                                   # access control and encryption
sudo env "PATH=$PATH" RUNS=3 ./run.sh > results.md    # every scenario, three times, about a minute
sudo env "PATH=$PATH" ./run.sh udp-blocked-3s         # one scenario
```

Needs Linux, root, `ip` and `iptables`. Each scenario runs in its own pair of namespaces, with all three transports in one process under the same fault.

| Transport | Path | Pacing |
|---|---|---|
| MoQ | Driver is the QUIC server, rider dials it. No relay, because holochain-moq has none | Library behaviour, unmodified |
| WebSocket | Driver to relay to rider | Next sample leaves after the rider confirms the last one |
| WebSocket, unpaced | Driver to relay to rider | Relay writes whenever it has a sample |

## Results

31 December 2026, holochain-moq `15d9fd39`, Rust 1.100.1, one Linux VM, three runs. "Old" means more than 1 second old when the app received it. Differences of a second or two at the 3-second rate depend on where a sample falls relative to the fault.

| Scenario | MoQ | WebSocket | WebSocket, unpaced |
|---|---|---|---|
| Steady, every 3 s | Oldest on screen 3.0 s | 3.0 s | 3.0 s |
| 10% packet loss, every 200 ms | Oldest on screen 0.2 to 0.3 s | 0.7 to 1.0 s | 0.4 to 1.0 s |
| 6 s cut, every 200 ms | 0 old, fresh in 0.2 s | 1 old, fresh in 0.9 to 1.0 s | 29 to 30 old, fresh in 0.9 to 1.0 s |
| 25 s cut, every 3 s | Fresh 1.0 s after the cut | 1.0 s | 1.0 s |
| Rider's address changes | No disconnect, fresh in 4.0 s | Reconnects, fresh in 10.0 to 10.5 s | Same |
| UDP blocked | **Nothing received** | Unaffected | Unaffected |
| Revoked | Cut within 1 ms, return refused | Same | Same |
| Revoked during a cut | 0 received afterwards | **1 old sample received afterwards** | Same |
| Access expires after 5 s | **Rider let back in, 31 more samples** | 0 more | 0 more |
| App not reading for its first 10 s | **45 old samples, up to 10.0 s** | 1 | 45 |
| App stops reading for 10 s later | 0 old | 1 old (9.8 s) | 44 to 45 old |
| Rider joins 35 s after the only sample | **Receives the 35 s old sample** | Receives nothing | Receives nothing |

`cargo test`: 5 of 5 passed.

## What this does not show

- **Phones are pending.** No handset, mobile operating system, background mode or battery was measured. A cross-compile for `aarch64-linux-android` links, but nothing ran.
- **Holochain signals are pending.** They were not run.
- No added latency or jitter: this kernel has no `netem`. Loss and cuts use `iptables`.
- No real carrier NAT. The address change is simulated, and only on the rider's side.
- MoQ takes a direct path and WebSocket takes a relay without TLS, so steady-state speed is not a fair contest.
- Nobody has run the one-hour stalled reader that RT-01 asks for.
