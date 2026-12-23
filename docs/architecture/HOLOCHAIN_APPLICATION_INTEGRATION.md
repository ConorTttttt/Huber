# INT-02 · Local Holochain application integration

**Proposed development decision.** Keep GEO-01 discovery and the SQLite-backed Rust Market. Use independent local Holochain conductors for identity, consent, verification and a minimal private retention marker. Use a separate encrypted vault per participant for signed evidence. The research inputs are R01–R04 and the HC experiments. R05 remains unavailable and is unnecessary for this slice.

```mermaid
flowchart LR
  P[Passenger React session] --> B[Loopback AgreementPort bridge]
  D[Driver React session] --> B
  B -->|private pipes| M[Rust Market worker]
  M --> S[(SQLite head and outcomes)]
  M --> G[Volatile H3 index]
  B -->|app WebSocket| A[Passenger conductor and Lair]
  B -->|app WebSocket| C[Driver conductor and Lair]
  A --> PA[Private salted marker]
  C --> PC[Private salted marker]
  B --> V[(Separate SQLCipher vaults)]
  A -. header gossip .-> N[Local Holochain network]
  C -. header gossip .-> N
```

## Boundaries and identity

Three modes share the same presentation. The ordinary URL uses the existing simulation. INT-01 and GEO-01 use the unsigned local service on 4317. INT-02 uses a [separate session-bound port](../../src/services/booking.ts) on 4318. It never retries against the unsigned service. The optional bridge runs the same Rust binary with private standard streams instead of an HTTP listener. The SQLite binding pins the five ordered public keys and authority key. Opening that database with a different binding, including unsigned mode, fails.

[Runtime](../../int02/runtime.mjs) installs one cell per actor with a shared network seed and authority public key in DNA properties. Each independent process has its own data root, embedded Lair, password, authenticated app connection and agent key. On restart it locates the installed app, waits for its matching cell and authorizes a fresh app credential. A fresh random challenge signed by the cell and checked against its raw public key establishes possession. App signing grants and admin access remain under local operator control.

A random per-actor bearer code binds a browser tab to that conductor. The URL chooses the view. The bridge checks the code, rejects actor mismatches, scopes outcome IDs by actor and refuses browser-provided signatures and internal retention commands. Only an explicit Sign action with the current digest, epoch, request and revision asks the corresponding coordinator for consent. Market checks the assigned roles again. Authentication here means local possession of a session code and access to a conductor key. No KYC, driver qualification, background check or legal identity follows.

The bridge is a trusted development custodian with access to every admin socket, code, vault key and the Market seed. A malicious local operator can impersonate participants. These are separate cryptographic identities under a shared operator. The session code persists on disk and in the tab's sessionStorage until cleared. A stolen code or injected script can act as that user. No agent signing key enters browser storage. Require independent device custody, protected short-lived sessions, revocation, admin isolation and transport security before extending this model.

## Privacy and persistence

| Surface | Contents and limitations |
| --- | --- |
| Public DHT and signals | No public application entry, link or ride signal. Holochain activity, agent keys, timing, grants and action or entry hashes can still be observable and linkable. No convergence deadline is used. |
| Participant source chain | Only a randomly salted private digest marker for a retained evidence object. Private entries are immutable. Deleting the vault cannot erase these actions or peer metadata. |
| Participant SQLCipher file | Verified terms, both signatures, Market seal and the participant's synthetic route IDs. The test additionally injects synthetic canaries. No other participants' trips. No payment, tracking log or separate dispute payload. |
| Authority | Trusted plaintext SQLite stores the Market checkpoint, agreement evidence, acknowledgements, dispute phase and immutable command outcomes. Route IDs can identify synthetic places. Live presence remains in memory. |
| Local browser | Session code and provisional outbox in sessionStorage. No cached INT-02 snapshot across refresh. Diagnostics show only public key, agreement digest, revisions and verification state. Map provider requests can disclose a viewport. |
| Local secrets | Random password, SQLCipher key, session code and authority seed are separate owner-only files under the private data root. Co-located keys do not defend against host compromise or theft of the whole directory. |

The marker avoids retaining full agreements indefinitely on chain. The private vault uses a raw random key over a child process pipe, checks SQLCipher availability, commits an immutable row with synchronous FULL and compares duplicates. It does not implement mobile key wrapping, backup rotation or secure erasure. Keep all records synthetic. No reputation, GPS, public trip commitments, realtime signals, settlement or Unyt changes are included.

## Provenance

The original stack is pinned at [HC-04 da83db1](https://github.com/ConorTttttt/Huber/tree/da83db1329d4464a9108e32259ea0be9259330aa/experiments). No lab checkout is required at runtime.

- HC-01 c7aa363 supplied the digest-checked Linux bootstrap, Node client lock and process and WebSocket lifecycle. Persistence and session binding replace its disposable controller.
- HC-02 ad1797c supplied the private integrity type, manifests, WASM build configuration and dependency lock basis. Adapted typed JSON, role signing, verification, salted retention and SQLCipher journal semantics. Removed unrestricted signal grants, fixture authority, static epoch and completion signing endpoints.
- HC-03 9a5b863 informed immutable outcomes, actor-scoped IDs, separate acknowledgements and exact retry. No Python booking authority or experimental credentials were imported.
- HC-04 da83db1 motivates retaining holds during uncertainty. No independent witness, quorum or rollback protection runs here. Unlike a quorum-backed design this trusts one intact local history.

Holochain, HDK, HDI and the JS client carry CAL-1.0 terms. Review redistribution, notices, user access and all transitive licences before distribution. The Huber licence is unchanged. See the [protocol](RIDE_AGREEMENT_PROTOCOL.md), [failure matrix](AGREEMENT_RECOVERY.md) and [runbook](../development/INT02_IMPLEMENTATION.md).
