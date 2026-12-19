# SEC-01 threat model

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
- A suspended participant cannot use stale evidence to start another journey. Suspensions are administrative assertions. Blocking progress protects unresolved holds but can also deny service. No safe adjudication key is deployed.
- A combined loss of the Market store and all independent history can defeat exclusivity across restores. See the [proposed retained-head interface](AGENT_KEY_CUSTODY.md). A local file or signed old snapshot alone cannot establish freshness.
- Protect a future authority database, journals and replicas using a supported encrypted SQLite build or equivalent encrypted transactional store. Separate its data key, TLS key and receipt signer. Wrap versioned data keys using independently administered KMS access with service identity, audited recovery, rotation and backup restore drills. Bind policy state to the same retained authority history. Validate compatibility and fail closed on key or witness loss before migration.
- Test remote participant operation, authenticated device enrollment, mobile key protection, credential compromise, recovery authorization and jurisdiction-specific retention before handling personal data or enabling settlement.
