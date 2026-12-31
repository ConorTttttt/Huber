# RT-01 package 2 · Encryption handoff

Status: **questions and proposals for a reviewer. Nothing here is approved or implemented.** It starts from [package 1](RT01_TRANSPORT.md).

**Write no key exchange, signature or encryption code until someone other than its author has reviewed the design.** Package 2 has two parts:

1. **Design:** threat model, exact bytes and answers to the questions below. Can start now.
2. **Code:** only after that review is recorded in the repository.

## What to replace

| Seam in `huber-rt` | Today | Package 2 supplies |
|---|---|---|
| `FrameSealer` | `PlaintextSealer` | Authenticated encryption from a reviewed library |
| `GrantVerifier` | `StubVerifier` | Strict check of the issuer's signature over exact bytes |
| `Caller::authenticated` | Any key a test names | Called only after the connection proved possession of that key |
| `PresentedGrant::proof` | Fixed marker | Signature, with a size limit checked before parsing |
| `SEALED_LEN` | 168, room for a 24-byte nonce and 16-byte tag | The size of the chosen scheme |

`TrackSender`, `TrackReceiver`, the port, `Sample` version 1 and all existing tests should not need changes. If they do, record why. Put the code in a separate crate, so that a relay can link the grant check without being able to open a frame.

## Properties the design must have

1. **Only the two phones can open a frame.** The relay, the Market and the network cannot.
2. **A frame opens only in its own place.** Changing the ride, authority epoch, booking revision, tracking epoch, either party, direction, sequence or version makes `open` fail with `SealBroken`.
3. **No nonce is ever used twice with one key,** including after a crash, a restored backup or two copies of the app.
4. **Keys are fresh for each tracking epoch** and separate for each direction. Agent signing keys only sign.
5. **Both ends confirm that they hold the same key** before the first position is sent.
6. **Old rides stay closed.** A key stolen later opens no earlier ride.
7. **Failure is closed.** There is no unencrypted mode, no fallback and no detail in the error.

## Questions the reviewer must see answered

| # | Question | Starting proposal |
|---|---|---|
| 1 | Who vouches for each party's agent key? Today the Market supplies both and could swap one | Block real use on SEC-02 package 2b. Synthetic work can pin test keys |
| 2 | How does a relay know that the holder of a grant is its subject? | The holder signs a fresh relay challenge together with the grant and the TLS connection |
| 3 | What does the relay learn? A grant with ride and agent keys links two people | Give the relay a separate, smaller admission: random channel, role, tracking epoch, times, and a **fresh key for this session only**. The full grant stays between the Market and the phones |
| 4 | What survives a relay restart? | Refuse admissions issued before the restart, as package 1 does. State the clock error allowed: a relay that restarts with a slow clock could accept a grant that was revoked just before |
| 5 | Which exact bytes are signed? | See below |
| 6 | How are nonces chosen? | 24 random bytes per frame with an extended-nonce cipher. This does not depend on a counter surviving a crash. R05B's epoch and sequence in the nonce would |
| 7 | How do the phones exchange session keys, and what if the Market drops or delays them? | Signed messages through the participant services. A missing one means no tracking and never affects the ride |
| 8 | Who signs with the agent key? The current zome functions sign only their own fixed forms | A new coordinator function with its own domain. It must not change the DNA hash or the v2 agreement bytes |
| 9 | Are keys and positions wiped from memory? | Keys yes, on drop. Decide for the last position |
| 10 | May tracking continue after pickup or during a dispute? | Maintainer's decision. The specification recommends stopping on dispute |

## Proposed bytes, for review only

**Binding context.** Every value has a fixed length, so nothing can shift between fields. Integers are big-endian.

| Field | Bytes | Source |
|---|---|---|
| Domain, `huber.rt01.v1` padded with zeros | 16 | Constant |
| Market, authority epoch, request | 8 + 8 + 8 | `RideId` |
| Agreement digest | 32 | v2 terms digest. **Not in `TrackingSession` yet.** Adding it ties tracking to the exact agreement both signed |
| Booking revision | 8 | `TrackingSession` |
| Tracking epoch | 4 | `TrackingEpoch` |
| Driver key, passenger key | 32 + 32 | `TrackingSession::party` |

That is 148 bytes. The driver's and passenger's one-time public keys follow, 32 bytes each, once both are known.

- **Key exchange signature:** each party signs a role-specific domain and the context, with its own one-time key. After both are known, each confirms the full transcript.
- **Key derivation:** binds the full transcript and the direction.
- **Frame:** authenticates the direction and sequence. The key already binds the rest.
- **Grant signature:** its own domain, the context, role, issue time and expiry.
- **Relay admission signature:** another domain, and only the fields in question 3.

Use a published protocol if one fits, rather than this outline. A two-party handshake from the [Noise framework](https://noiseprotocol.org/noise.html) and [HPKE](https://www.rfc-editor.org/rfc/rfc9180) are the first to compare. Check current versions, audits and licences of any library then. R05B's version list was not verified.

The [lab harness](https://github.com/ConorTttttt/Huber/pull/36) has a working frame and possession check. It hands keys to both ends directly and is benchmark code. Do not copy it as a design.

## Tests the code must pass

All existing `huber-rt` tests, run with the real sealer and verifier, plus:

- [ ] Fixed vectors for every signed or derived value, reproduced by a second implementation
- [ ] Each context field changed alone: `open` fails
- [ ] Every byte of a frame, grant and admission flipped: refused
- [ ] One-time keys swapped by a relay or the Market: refused before any position is sent
- [ ] A frame reflected to its sender: refused
- [ ] A copied grant or admission without its key, or with a replayed challenge: refused
- [ ] A grant used as an admission, or an agreement signature used as either: refused
- [ ] Two senders started from the same saved state never share a key and nonce
- [ ] A low-order or invalid public key: refused
- [ ] Captured relay traffic contains no position, ride identifier or agent key
- [ ] Errors for a wrong key and a damaged frame are the same

## Who else is needed

| Need | From |
|---|---|
| Trustworthy counterparty keys | SEC-02 package 2b |
| Real grants and revocation from committed ride events. Those events are unsigned today | AUTH-01 package 4 and SEC-02 package 2c |
| Signing on a phone whose conductor runs elsewhere | MOBILE-01 |
| Limits, dispute rule, and choice of reviewer | Maintainer |

Numbering: R05B calls the encryption code package 2, and the [specification](specs/RT-01.md) puts it in package 3 after a threat model. This page covers both, in that order.
