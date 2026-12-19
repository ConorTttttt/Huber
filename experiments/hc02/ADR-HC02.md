# ADR HC-02 · keep exclusivity in Market and trial encrypted local evidence

Proposed for experiments only. [Measurements](RESULTS.md) and [runtime issue](SQLITE.md) explain the evidence.

## Decision

Retain R02's independent review gate and R03's distinction between exclusive booking and agent-owned evidence. Use the Rust core behind an authenticated booking port in a future integration. Keep the current simulator unchanged. Its exclusive mutation and pending locks decide whether a receipt can exist. The DHT has neither the required ordering nor a measured convergence bound. Never treat an old signature or a participant's local journal as a fresh allocation.

Revise the assumption that each private agreement belongs on chain. Prefer a trial of signed, independently auditable local evidence for high-sensitivity records. Keep the private chain as a comparison path where header visibility is acceptable. SQLCipher reduces plaintext exposure at rest. Both options retain timing and relationship risks at the authority and network. Public policy references should remain independently versioned. HC-02 binds one fixture through its quote digest and does not prove marketplace governance.

Keep the R04 mobile lifecycle and resource gates. A cold start must recover encrypted state and credentials without a surviving Node host. Evaluate Android Keystore and iOS Keychain wrapping, backup exclusion, rotation and recovery with real devices before selecting storage. Do not sync raw SQLite files while open. A future export needs authenticated state reconciliation and revocation rules.

The passenger's confirmation is separate from a driver report. Unacknowledged or disputed reports cannot qualify for settlement. Market releases trip locks on its simulated completion transition even before passenger acknowledgment. Review abuse and dispute policy before changing that release point. No financial finality follows from eligibility.

## HC-03 risk register, highest priority first

1. **Authority rollback and identity.** A local operator can replace the checkpoint and key. Test crash boundaries, key custody, authenticated commands, durable idempotency and trusted epoch rotation. Require an independently checked current status for any fresh action. A hardcoded epoch and a single host cannot fence distributed writers.
2. **Unbounded replication and runtime contention.** Capture transaction durations and per-op publication, validation outcome and actual signed arcs in an instrumented upstream build. Repeat with isolated quotas, independent authors, controlled network partitions and randomized crash points. Serialize same-chain writes behind an idempotent queue and compare to the burst control. No silent retries on unknown outcomes.
3. **Evidence loss and equivocation.** Partition actor processes and credentials, retain a recoverable outbox, restore after losing a device and verify history against the authority. Recovery today uses a live hint and surviving actor memory. Exercise simultaneous contradictory responses. Decide how long each party may retain report-only evidence.
4. **Metadata and mobile costs.** Measure packet timing, diagnostic exports, key loss, device storage, background restrictions, cold startup, battery and thermal cost. Make backup, deletion and account recovery policy explicit.
5. **Transport.** Reuse the actor sender/send/receive interface with the same signed payloads. Compare MoQ, Iroh, authenticated WebSockets and an encrypted mailbox for peer authentication, reconnect, replay, ordering, acknowledgments, deadline behavior and power use. Bind session, marketplace and request, enforce bounded queues and reject stale envelopes before delivery. Keep any live location stream ephemeral and separate from durable agreements. No transport selection here.

Rollback removes experiments/hc02 and its documentation references. No product database migration. Lab data and fixture identities must never become production credentials.
