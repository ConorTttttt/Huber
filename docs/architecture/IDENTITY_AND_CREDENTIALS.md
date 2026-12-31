# SEC-01 identity and credentials

## Baseline observed before implementation

At fdc8a0a4a2c3f3e60e38e866d32c5d3e1131bfaf the INT-02 runtime creates one persistent network seed and authority signer, plus a password, SQLCipher key and random session bearer file for each numbered directory. One bridge loads all of them and controls five embedded Lair installations via admin sockets. App grants and a signed challenge prove control of a cell on startup. The browser stores the reusable bearer in sessionStorage. It survives bridge restart and has no expiry or logout. The bridge requests consent, records verified evidence and sends retention acknowledgements. Market pins an ordered agent roster and authority key in plaintext SQLite. It trusts the bridge for actor binding. Neither a vault copy nor local persistence can detect whole-store rollback. The operator can impersonate any actor.

Preserve this mode only for existing synthetic tests. SEC-01 uses separate fresh roots. No import of old bearers, databases or identities.

## SEC-01 binding

| Identity | Scope and proof | Change |
| --- | --- | --- |
| Agent | Raw Ed25519 key of one installed Holochain cell. On boot the service verifies a fresh signed challenge and compares its public enrollment. | Keep cell and Lair together. A new key means a new chain and an explicit succession decision. |
| Participant | Synthetic slot 1, 4 or 5 (driver), 2 or 3 (passenger) in marketplace 1 | Market pins the ordered agent roster and enforces roles and exclusive allocation. |
| Device | Seven-day self-signed TLS client certificate and corresponding private key local to the service | Deliberate enrollment or replacement by a trusted local administrator. |
| Browser | One-use pairing secret followed by one short-lived in-memory session at that service | Re-pair on reload, logout, revocation, service restart or expiry. |
| Authority | Pinned TLS server certificate and separate Market receipt signer baked into the DNA properties as a public key | No signer rollover under an existing database binding. |
| Real person | No legal identity evidence, licensing, KYC or background checks | Out of scope. |

### Enrollment and current authority

The Market initializer generates a network seed, TLS credential and receipt signer. Each participant receives only the public bundle, creates a separate client certificate and local cell and exports a candidate binding. The human commissioning the test must compare each slot, public agent key and certificate fingerprint with the intended participant over a trusted channel. The local approve operation records that mapping. The test operator knows which empty directories it created and automates this step. There is no remote enrollment ceremony or proof of agent possession evaluated by Market at registration. SEC-02 [proposes one](PARTICIPANT_ENROLMENT.md).

TLS 1.3 proves device key possession to Market. Each service trusts the supplied server certificate for the DNS name market. Market checks the peer fingerprint against its startup roster and current approval, checks marketplace and actor on every request and scopes outcome IDs. The Rust adapter verifies role-specific consent and retention signatures. Market trusts a commissioned service to authenticate its browser. A browser supplies neither a signing key nor a certificate.

A local pairing code is a random 32-byte secret valid for 120 seconds. Successful exchange consumes it. A failed online check can also consume it. The service accepts one 300-second bearer session using monotonic time. A trusted local operator can invalidate it and issue a new code. The browser keeps the bearer in React memory. Loopback HTTP and origin filtering require a trusted browser and host. These browser requests lack hardware proof of possession. XSS or a stolen active token can exercise this session. Keep the local browser endpoint off remote networks.

### Holochain capabilities reviewed

The pinned @holochain/client 0.21.2 admin API offers issueAppAuthenticationToken, listCapabilityGrants, revokeZomeCallCapability and revokeAgentKey. The client describes the latter as returning per-cell deletion errors, but the Holochain 0.7.2 admin interface source has no such request, so do not rely on it. A grant revocation concerns a delegated caller. Agent revocation can affect installed cells and cannot move an existing chain to a new key. SEC-01 uses embedded Lair via Holochain 0.7.2 and app signing grants. It does not manipulate Lair databases, test destructive agent revocation, export agent keys or implement transparent rekeying. Fresh app grants can accumulate on restart. Isolate admin access and review grant cleanup before broader use.

See [custody](AGENT_KEY_CUSTODY.md), [revocation](CREDENTIAL_REVOCATION.md) and [recovery](DEVICE_RECOVERY.md).
