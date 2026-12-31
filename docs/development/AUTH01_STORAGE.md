# Market database format 2

[DDL](../../crates/int01/src/authority/schema.sql) · [Rust adapter](../../crates/int01/src/authority/storage.rs) · [Hold matrix](AUTH01_IMPLEMENTATION.md#state-and-transition-matrix)

## Starting and recovering a development Market

Only use fresh synthetic data. Format 2 is SQLite's `user_version`, independent of agreement version 2. A new zero-page store is initialized atomically. On reopen the service requires the version and the schema definitions it created, including indexes. Extra objects or edited table declarations can prevent startup. Missing metadata, inconsistent holds or a different identity binding also stop startup. An error never initiates a reset.

Stop every writer first. Preserve the original directory and any SQLite sidecars together for diagnosis. A legacy `head.state` database has no supported in-place upgrade. For a new INT-01 run choose a different path from the repository root.

```sh
INT01_DB="$(mktemp -d)/market.sqlite" cargo run --locked -p int01
```

For INT-02 or SEC-01 follow the corresponding fresh-install runbook with a new private INT02_HOME or SEC01_HOME and new synthetic participants. Keep the old roster, keys, vaults and authority store together. Never pair an empty replacement store with participants still relying on existing commitments. To revert code, use the matching pre-WP2 development directory in isolation. Restoring any older copy can revive conflicting history.

## Durable data

| Table | Key and invariants | Contents |
|---|---|---|
| authority | singleton 1 | Epoch, monotonic logical seconds, presence sequence allocator, original price sheet and roster/signer pin. Empty pin for unsigned INT-01. |
| participant | actor 1–5, unique non-null public keys | Exact slot-to-key binding in signed modes, shift deadline and core sequence high-water mark. No private keys or GPS samples. |
| ride | request ID, participant foreign keys | Passenger, driver, immutable quote and deadline, phase, core revision, sync debt, settlement, route labels, confirmation time, halfway/report flags and optional agreement evidence. External revision remains core revision plus the two flags. |
| hold | one row per held request, unique passenger, unique non-null driver | Passenger-only rows use NULL driver. Composite foreign keys bind both roles to the same ride, including the passenger when the driver is NULL. Released rides have no row. |
| outcomes | command ID | SHA-256 of the typed command serialization, exact serialized command and original JSON result including its historical response snapshot. Rejections can reference nonexistent rides, so no ride foreign key. |

SQLite STRICT tables hold scalar state. The sheet, quote, optional settlement, agreement and command/response documents retain their own JSON encodings. They are individual values. No global serialized Market or State is stored. The SHA-256 digest is for request matching only. It provides no authentication or freshness. The existing v2 domain, signing bytes and proof verification are unchanged.

## Transaction boundary

1. Open with foreign keys enabled and synchronous FULL. Acquire BEGIN IMMEDIATE before reading, including status and outcome queries that can advance the clock. Read the wall clock only after the lock is held, so a deadline that passes while waiting is honoured.
2. Read the durable rows and validate the pin, public slots and exact hold projection against Ride::holds. Restore core with empty presence. Attach the calling service's transient spatial cache, registry and suspension overlay. Driver eligibility also requires a current persisted shift.
3. Apply the existing clock tick, then stage a command on a clone. Discard staged mutations on domain rejection. An exact ID, digest and command match replays the original outcome even after the ride changes. Changed input returns Conflict. A rejected Retain remains retryable. Other domain rejections are durable. Infrastructure errors abort the transaction.
4. Persist the outcome and changed metadata, participant and ride rows under the same lock. Remove changed holds before acquiring replacements, including expiry and reuse in reverse request order. The core rule determines membership. SQLite UNIQUE constraints independently reject duplicate participants. A failed statement or commit rolls back the transaction.
5. Commit before exposing the result or publishing the staged spatial cache. A lost reply can be recovered by command ID. The HTTP and worker interfaces retain their existing failure paths.

A status-driven confirmation has no new client command ID. Its phase, revision and evidence commit together. Replaying an earlier acceptance returns the original pending snapshot. Query current status to learn whether confirmation committed.

## Operational boundary

Use a local filesystem with working SQLite locks and durable sync. Multiple processes sharing one intact file serialize their writes. Presence is local to each process and must be refreshed there. The caller supplies current authenticated suspension policy on each scoped call. Separate caches or inconsistent policy sources do not form a replicated service. Lock exhaustion fails the operation. Retry with the same ID and input after resolving contention.

Each operation still reads and checks all rides, and historical response snapshots grow with trip count. Storage is plaintext and outcomes remain unbounded. The tests cover process death and logical rollback. They do not simulate torn writes, power failure or arbitrary corruption. Neither a surviving journal nor foreign keys can distinguish an authentic older copy from the latest one.
