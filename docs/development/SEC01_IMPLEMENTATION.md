# SEC-01 · Independent participant services

Local development record, 2026-12-19. Base INT-02 fdc8a0a4a2c3f3e60e38e866d32c5d3e1131bfaf. SEC-01 implementation 6b264d5bef853c9b08af77172c2c4fefee413ea8. HC-03 and HC-04 reviewed from the experiment tree da83db1329d4464a9108e32259ea0be9259330aa. No dependency upgrade or migration of existing rides.

Read [ADR-009](../architecture/decisions/ADR-009-participant-custody.md), [identity lifecycle](../architecture/IDENTITY_AND_CREDENTIALS.md), [isolation and witness boundary](../architecture/AGENT_KEY_CUSTODY.md), [revocation](../architecture/CREDENTIAL_REVOCATION.md), [offline recovery](../architecture/DEVICE_RECOVERY.md), [agreement recovery matrix](../architecture/AGREEMENT_RECOVERY.md) and [threat model](../architecture/THREAT_MODEL.md).

## Reproduce on a disposable local account

The fleet script targets Debian x86-64 with merged usr, rootless Docker, Node and Python installations visible to the daemon at their host paths, OpenSSL and a separate Python venv. It imports an empty local image, mounts installed tools and application files read-only, and uses a dedicated bridge network and fixed container names. Only use a trusted daemon and isolated checkout. Keep private state and the venv outside the repository and system runtime trees. No credentials in command arguments. Use synthetic data exclusively.

Build the worker and serve the client from the repository root. A server already running on the same origin can be reused.

```sh
bun install --frozen-lockfile
cargo build --locked -p int01
bunx vite --host 127.0.0.1 --port 3000 --strictPort
```

In another terminal from the repository root, prepare the same pinned hApp as INT-02. Allow time for sequential installation. Preserve the exact state directory path locally if reopening.

```sh
cd int02
./bootstrap-linux.sh
./build.sh
envdir=$(mktemp -d)
python3 -m venv "$envdir/venv"
. "$envdir/venv/bin/activate"
python -m pip install -r requirements.txt
export SEC01_HOME="$(mktemp -d)"
export CHROMIUM=/usr/bin/chromium
./sec01/fleet.sh init
for i in 1 2 3 4 5; do
  ./sec01/fleet.sh agent "$i"
  until docker logs "sec01-$i" | grep -q ready; do
    docker inspect "sec01-$i" >/dev/null || break
    sleep 2
  done
done
```

Review public slot, key and certificate data in each numbered public file against its intended participant. The following approves all five **fresh synthetic** actors, creates the booking store once, and starts the [witness](AUTH01_WITNESS.md) and Market. Allow each to report ready.

```sh
for i in 1 2 3 4 5; do ./sec01/fleet.sh approve "$i"; done
./sec01/fleet.sh found
./sec01/fleet.sh witness
docker logs sec01-witness
./sec01/fleet.sh market
docker logs sec01-market
node ../tests/sec01.mjs
```

The live harness acts as a privileged test operator. It revokes sessions, suspends and restores synthetic participants, stops the passenger, replaces its TLS credential, restarts Market and verifies historical evidence. Run only on disposable state. To repeat after exactly one completed ride, stop all containers, optionally rotate the stopped passenger vault, restart all participants, the witness and Market on those same directories, wait for ready, then run `node ../tests/sec01.mjs --repeat`. Leave at least 30 seconds between the two runs. Driver shifts are leases that survive a quick restart, and the harness expects drivers to start offline. The repeat expects two recorded rides. Stop the fleet when done.

```sh
docker stop sec01-1 sec01-2 sec01-3 sec01-4 sec01-5 sec01-market sec01-witness
```

For a manual run use fresh state instead of running the harness. Open http://127.0.0.1:3000/?sec01=2 and substitute each slot in separate browser contexts. Run `./sec01/fleet.sh revoke 2` for a fresh one-use code and privately enter the contents of `$SEC01_HOME/2/pair` in that tab. Repeat for each driver. Put 1, 4 and 5 online, select Lancaster Railway Station and Lancaster University, request the top candidate (4) and accept as driver. Sign independently in both tabs. Wait for both receipts before approaching pickup. Mark arrival, verify pickup, start, progress, report and acknowledge. Confirm **Completed · Unpaid**. Use Log out to end a session. Recovery review and approval of changed credentials require human intervention outside the ride UI.

## Regression commands

From the repository root with Vite available, use the same shell environment and the external venv above. Run the conductor scenarios sequentially on modest machines. Fresh runs leave sensitive local development state on disk.

```sh
bun run test
bun run lint
bun run build
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked
node tests/int01.mjs
node tests/int01.mjs --geo
cd int02
export PATH="$PWD/target/bin:$PATH"
cargo fmt --all --check
cargo clippy --locked --release --target wasm32-unknown-unknown --all-targets -- -D warnings
cargo test --locked -p int02_protocol
python vault_test.py
PYTHONPATH=. python sec01/recovery_test.py
node --test sec01/*.test.mjs
INT02_SAVE_LOGS=1 INT02_HOME="$(mktemp -d)" node ../tests/int02.mjs
INT02_SAVE_LOGS=1 INT02_HOME="$(mktemp -d)" node ../tests/int02.mjs --delayed
```

## Versions and evidence

Debian 13, two CPU quota, 8 GiB, rootless Docker 29.9.2, OpenSSL 3.5.7, rustc and Cargo 1.100.1, Node 24.22.3, npm 11.19.1, Bun 1.5.0, Vite 8.4.2, Chromium 156.0.8078.79, Playwright 1.66.1, Python 3.12.14, sqlcipher3-binary 0.6.0 and SQLCipher 4.12.0 community. Reused hc and Holochain 0.7.2 (257e49d5c5cb9b413f76dba2fe657e39e6c60449), HDK 0.7.2, HDI 0.8.2, embedded Lair requirement 0.9.0, relay 0.5.4 and @holochain/client 0.21.2. Locks and bootstrap checksums are unchanged. The runtime version is distinct from the compiler used to build the upstream binary.

- Web 20 passed. Type checking and build passed with existing Vite native loader and chunk-size warnings. Both formatting and Clippy runs passed. Root Rust passed 9 core, 13 authority, 5 spatial and 1 protocol test. The nested protocol check repeats that last test.
- INT-01 and GEO-01 browser tests passed, including refresh, offline queue, lost replies, reassignment and restart. External HTTPS was blocked. Map tiles and physical devices were outside the demonstration.
- Three Node contracts passed with an injected clock or unavailable test zome. These prove software session expiry, revocation and deferred acknowledgement retry behavior. Native Rust tests used disposable signing keys and a controlled clock to cover expiration, two signatures before suspension, unrecorded commitment, travel, reported completion and competing holds.
- Both SQLCipher tests passed with expected errors during wrong-key controls. Verified missing credentials, damaged archive, refused overwrite, duplicate and conflicting records and interruption immediately before publishing a rotated generation. Also exported, restored and rotated the stopped passenger's actual sealed evidence from the first successful run. Three distinct database keys yielded exactly one identical signed row each.

## Live service evidence

Five distinct genuine Holochain cells and one Market ran in six rootless containers. The test checked the sole writable host bind per container. Four isolated Chromium sessions put three drivers online and used the station pickup to select driver 4 for passenger 2. Slot 3 exercised the session API. Wrong actor, wrong marketplace, reused pairing and logged-out requests were rejected. Driver and passenger separately clicked Sign. With the passenger browser offline, the driver recorded first. Market kept the ride in Recording until the passenger recovered.

Both browsers observed travel before an administrator suspended the passenger. The driver saw the recovery notice with no progression action. The passenger lost access. The operator restored eligibility and the passenger paired again. Both views reached **Completed · Unpaid**. Local revocation invalidated the driver's session. On passenger service restart a newly generated TLS credential failed before approval. After re-enrollment and Market restart the original agent verified the historical receipt.

The first successful run preceded the final deferred-ack guard and automatic local session invalidation on Market denial. The repeat ran at the recorded implementation revision, on the same identities with the passenger vault rotated. It additionally confirmed that lifting suspension did not restore an observed revoked session, checked the driver-only marker count before reconnection, and verified both rides after another replacement. No physical device, independent host operator, external certificate authority or real safety adjudicator participated.

### Privacy and runtime

The per-slot inspections sampled 12, 15, 12, 15 and 12 integrated operations on the first run and 15, 24, 15, 21 and 15 on repeat. Only slots 2 and 4 had private application records, one each then two each. All five local agent-info counts were one. No synthetic place canary or route ID matches appeared in decoded chain or operation samples, vault ciphertext or saved per-container runtime logs. No ride signals were observed. INT-02 additionally checked links, terms, seal and visible diagnostics. Sampling cannot exclude all encodings, metadata or future observations. No logs or state directories belong in Git.

The first container run's post-ride VmRSS samples ranged from 261388 to 317324 KiB per conductor. Warm samples were 104492 to 105940 KiB. The first admin connections took 3.80–13.05 seconds and app initialization 18.12–50.53 seconds with overlapping work. On repeat the two consent calls took 38.43 and 30.95 ms. These are local wall-clock observations under variable CPU load. No production performance or isolation claims follow.

| INT-02 live control | Normal | Delayed discovery |
| --- | ---: | ---: |
| Prior closed-connection log matches | 3 | 156 |
| Current closed-connection log matches | 5 | 86 |
| Current SQLite lock matches | 23 | 3 |
| Current stale signal matches | 0 | 0 |
| Passenger / driver restart ms | 5343 / 6951 | 7251 / 8214 |
| Partial recovery ms | 2464 | 1927 |

Both INT-02 controls passed competing bookings, lost responses, partial retention, independent restarts, privacy sampling and unpaid completion. Each isolated conductor knew exactly one agent before explicit late peer exchange. The original 156 figure came from a counter without per-connection IDs. For this rerun the runtime retained raw child stdout and stderr locally at the existing error filter. All 91 current closure messages came from kitsune2_transport_iroh 0.5.4 connection_context while accepting a unidirectional stream. They reported ApplicationClosed, code zero and an empty reason. The 86 delayed matches spanned 30.22 seconds during late networking, restart and shutdown. No unique retry counts, per-connection causality or proof of a fix follow. Concurrent SEC-01 work is a confounder. The isolated SEC-01 logs had no matching closures and did not exercise shared discovery. Investigate tagged lifecycle events, retry counts and SQLite contention separately.

## Failed attempts and limits

- Initial rootless mounting assumed a different UID mapping and could not load the participant module. The launcher now inspects ownership for the specific bind. The first OpenSSL invocation treated a dash as a filename. Issuance now uses a private temporary filesystem. A duplicate Vite process hit the project lock and the existing loopback server was reused.
- The first integrated test suspended the passenger immediately after clicking Start. Rust rejected the still-queued Start and the halfway action never appeared. The corrected test waits for both authoritative travel views. A separate review caught a potentially cached acknowledgement during suspension. The adapter now defers it and has a retry contract test.
- Keep credentials, local diagnostics and archive keys private. The host can impersonate any participant. Market storage remains plaintext, rollback protection needs an independent witness and permanent loss may require indefinite holds. A separately reviewed recovery authority, independently administered devices and protected enrollment remain prerequisites to broadening use.
