# Threat model

Written for SEC-01 and reviewed for MAIN-01. INT-01 and GEO-01 trust every local caller. INT-02 trusts one operator with all participant credentials. The rest of this page describes SEC-01, the strongest mode.

Protected interests are consent, exclusivity, passenger safety, private evidence and continued ability to review a disputed allocation. The browser host, rootless Docker daemon, installed code, deployment operator, Market and local clocks remain trusted. The synthetic pilot assumes one honest writer with intact state. Separate processes reduce accidental cross-access and credential concentration. They cannot prevent a privileged host or a malicious update from controlling every participant.

| Surface | Retained or observable data | Controls and residual exposure |
| --- | --- | --- |
| Passenger and driver browsers | Their projection, synthetic itinerary, candidate positions, provisional commands and live token | One-time pairing, memory-only short session, explicit consent. XSS, injected UI, browser extensions and host observation remain risks. |
| Each participant service | Own TLS key, password, grants, agent, SQLCipher key and own signed receipts | Separate root and namespace, loopback conductor, no remote admin port. Local compromise permits signing and reading that device. |
| Booking authority | Public roster, signer, synthetic routes, quote, authoritative checkpoint, consent, holds, outcomes and policy | Mutual TLS, pinned roster, role checks and serialized Rust transitions. SQLite is plaintext. A dishonest writer can censor or fork its own history. |
| Source chain | Private salted evidence marker, cell history, app grants | Only signing parties retain a marker. Immutable actions can remain after local deletion. |
| Public DHT | Agent keys, activity, hashes and timing | No public route, journey entry, ride signal or link is required. Sampled inspections cannot rule out correlation or future replication. |
| Network intermediaries | Endpoint, traffic timing and size. Browser loopback traffic includes credentials. Map requests may disclose viewports | Internal TLS for participant to Market. No remote browser transport. Tests blocked external HTTPS. |
| Diagnostics | Local process errors, peer addresses, timestamps, operational counts and memory use | Keep raw files owner-only and outside source control. Inspect locally before disclosure. No guarantee against an unexpected error echoing a secret. |
| Recovery storage | Encrypted snapshot size, date, activity and separate high-entropy recovery material | Separate credential custody and trusted digest required. Stolen archive plus credential reveals historical content. |

## Threats and release gates

- A caller substituting another slot, region, receipt or signature encounters independent session, TLS, roster and Rust checks. A stolen browser bearer remains usable within its short lifetime until invalidated. Application request IDs prevent repeat allocation. A compromised participant process can request signatures for its own agent.
- [AUTH-01 WP1](../development/AUTH01_IMPLEMENTATION.md) checks both participants before acquiring disputed holds. A late dispute cannot displace a new reservation within one history.
- A suspended participant cannot use stale evidence to start another journey. Suspensions are administrative assertions. Blocking progress protects unresolved holds but can also deny service. No safe adjudication key is deployed.
- A combined loss of the Market store and all independent history can defeat exclusivity across restores. See the [proposed retained-head interface](AGENT_KEY_CUSTODY.md). A local file or signed old snapshot alone cannot establish freshness.
- Protect a future authority database, journals and replicas using a supported encrypted SQLite build or equivalent encrypted transactional store. Separate its data key, TLS key and receipt signer. Wrap versioned data keys using independently administered KMS access with service identity, audited recovery, rotation and backup restore drills. Bind policy state to the same retained authority history. Validate compatibility and fail closed on key or witness loss before migration.
- Test remote participant operation, authenticated device enrollment, mobile key protection, credential compromise, recovery authorization and jurisdiction-specific retention before handling personal data or enabling settlement.

## MAIN-01 review additions

| Threat | Today | Milestone |
|---|---|---|
| Administrator of the shared host reads or impersonates any participant | Not prevented | SEC-02 |
| Old Market store restored, reviving incompatible history | Not detected. Reproduced in HC-03, HC-04, the WP2 closed-store rollback test and the WP3 signed-store control, where the fork carries valid signatures | AUTH-01 |
| Market operator acts for a passenger or driver | Prevented in INT-02 and SEC-01 by [signed commands](../development/AUTH01_WITNESS.md). The Market can still withhold or misreport | AUTH-01 WP5 for misreporting |
| Lost signing identity | No recovery. A new key cannot adopt old obligations | SEC-02 |
| Participant never returns | Both holds remain with no authorised release | SEC-02 |
| Market database copied | Plaintext routes, signatures and command history exposed | AUTH-01 |
| Passenger harvests driver positions through search | Exact candidate coordinates returned. Synthetic places only | GEO-03 |
| Uninvited peer joins with the network seed | No membership proof. Metadata visible, payloads private | SEC-02 |
| Certificates expire after seven days | Participant services stop. No Market renewal command | SEC-02 |
| Destination disputed | Route is not in the signed terms | GEO-02 |
| Suspension races an acknowledgement | Fixed in MAIN-01, with a regression test | — |

Consolidation did not remove any limitation in this document.

## SEC-02 proposal

The [independent custody threat model](INDEPENDENT_CUSTODY_THREAT_MODEL.md) covers participants run by other people. It adds one weakness that exists today: apart from consent and retention, ride commands carry no participant signature, so the Market host can submit them for anyone.
