# R05B — live GPS, driver presence and private tracking

Source: [Huber R05B Live GPS and Tracking.md](../reports/Huber%20R05B%20Live%20GPS%20and%20Tracking.md), supplied 2026-12-31, SHA-256 `2c570871853e1b9fb563163fe5e5f8a7f7a733a97b3b3921da7358c4c9834978`. The original is unchanged. Its author could not open the source of either repository (section 2.2), so its interfaces are proposals.

**Verdict.** The direction is sound: positions stay in memory, the Market alone decides bookings, and a simple encrypted relay comes before MoQ. The encryption and grant design has gaps that must be fixed before any code. **Only deferring MoQ has been approved.** Its changes to ADR-003 and ADR-006 stay proposed.

## Checked against the code

| R05B says | Found | Result |
|---|---|---|
| Valhalla 3.8.3 | Newest release tag is 3.9.3, which #31 pins | Outdated. Use 3.9.3 |
| Huber uses Holochain 0.7.2 | Holochain and HDK 0.7.2, HDI 0.8.2, client 0.21.2 | Correct. 0.7.3 exists. Upgrading is a REL-01 decision |
| holochain-moq uses Holochain 0.7.0 | 0.7.3 at the revision R05B names. It marked this unverified | Outdated |
| Presence expires 30 s after the sample | True in `crates/int01`. But R05B's **example code counts from arrival** | Contradicts itself. Keep sample time |
| `crates/huber-presence`, `huber-rt`, relay and `/v1/driver`, `/v1/discovery` endpoints | None exist | Proposals |
| PRs #14 and #16 still open | Merged | Outdated |
| A phone can hold keys while a remote conductor runs elsewhere | #29 found Holochain 0.7.2 can only use a keystore on its own machine. No signing bridge exists | **Not available today** |
| Secure Enclave and StrongBox have no Ed25519 | #29 agrees, from platform documents | Consistent. No phone tested |
| `ed25519-dalek` 3.0.0 | Exists. Huber uses 2.2.0 | Do not change signed-agreement code for this |

## holochain-moq

Read at [`15d9fd3`](https://github.com/ConorTttttt/holochain-moq/tree/15d9fd39838fb8bc427a2483577719189d71fac6), its newest commit on 2026-12-31. This review only read the source. A separate [source audit](https://claude.ai/artifact/Kpm88ThTGFCeMoT7iLiV3d) went further, with a lab harness in [#36](https://github.com/ConorTttttt/Huber/pull/36). **The maintainer agreed on 2026-12-31 to defer MoQ.** RT-01 starts with a WebSocket relay. See [ADR-006](../../architecture/decisions/ADR-006-realtime-transport.md#maintainer-decision-2026-12-31-moq-deferred).

- **Useful:** newest-value publishing, certificate pinning, limited admission time, and removal of a viewer who is already connected. R05B could not verify these.
- **Missing:** a relay server and connections through home or mobile routers. The publisher acts as the server, so a driver's phone would have to accept incoming UDP. The audit reports that nothing is delivered when UDP is blocked.
- **Access is not a ride grant.** It is a list of allowed agents. The audit reports that a listed agent is let back in after its admission expires.
- **Wrapper:** payloads go through a media wrapper that Huber does not need.
- **Never use its Holochain discovery.** It publishes stream owner, name and address to the DHT. That would expose who is riding. R05B is right about this.
- **Licence:** the manifest declares MIT or Apache-2.0 but there is no licence file. Add one before Huber copies anything.
- **Version:** the project locks 0.7.3 against Huber's 0.7.2, but its transport crate does not depend on Holochain. The difference does not block RT-01.

## Security gaps in the proposed tracking design

| # | R05B claims or proposes | Problem |
|---|---|---|
| 1 | Checking agent keys in the agreement stops a compromised Market from swapping keys | **False today.** The Market supplies the list of agent keys. It needs SEC-02's independent enrolment first |
| 2 | The relay admits anyone showing a valid Market-signed grant | A copied grant works for whoever holds it. The relay never asks for proof of the named key |
| 3 | Random channel IDs are unlinkable, and the relay is "zero-knowledge" | The grant carries the ride ID, both agent keys and the channel together, so the relay can link them. It hides positions, not who is travelling with whom |
| 4 | Revoked grants are always refused | The revocation list is only in memory. After a relay restart, a revoked grant works again until it expires, up to five minutes |
| 5 | Samples are padded to 128 bytes | The example sample is about 186 bytes as JSON, so it does not fit. A fixed binary form would. The data-use estimate is also too low |
| 6 | Nonce use is guaranteed safe | The example nonce decodes to 29 bytes, not 24. Uniqueness depends on epoch and sequence never repeating after a crash |
| 7 | The signed key exchange binds the ride | It leaves out the other party, the booking revision and length framing, and nothing confirms both sides derived the same key |
| 8 | Hiding counts below three protects drivers | A time estimate based on one driver still hints at where that driver is |
| 9 | The Market opens and revokes channels on ride events | Those events are unsigned today. See [B1](../../development/SECURITY_BLOCKERS.md#b1-unsigned-ride-commands) |
| 10 | A replaced phone gets a new epoch | Depends on device replacement that SEC-02 has only designed |

Signing the key exchange also needs a new coordinator function with its own domain, separate from ride agreements. That keeps the DNA hash.

## Not tested by anyone

GPS accuracy, time to first fix, battery drain, background survival, delay, reconnect time, data use, blocked UDP rates and road snapping. Every threshold in section 13.3 is a proposal for the maintainer to approve before a test.

Section 12 covers **UK law only**. It does not apply to Valencia. See the [open questions](../../development/VALENCIA_GEOGRAPHY.md#regulation-and-privacy-questions-not-answers).

## What can be used now

| Use | Where |
|---|---|
| Versioned observation, session and update types with redacted printing | [GEO-03](../../development/specs/GEO-03.md), steps 1 and 2 |
| Newest-value port with a synthetic track | [RT-01](../../development/specs/RT-01.md), package 1 |
| WebSocket relay first | [RT-01](../../development/specs/RT-01.md). Decided. The encryption gaps above still apply |

## Decisions R05B leaves to the maintainer

Six are open: tracking after pickup, what the map shows before booking, device test limits, driver login before SEC-02, Android attestation, and when a privacy assessment is required. The seventh, extracting a crate from holochain-moq, waits with MoQ. None blocks synthetic work.
