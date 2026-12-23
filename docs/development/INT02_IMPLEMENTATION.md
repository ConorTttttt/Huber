# INT-02 · Signed ride agreements

Local development evidence, 2026-12-19. [Architecture and provenance](../architecture/HOLOCHAIN_APPLICATION_INTEGRATION.md) · [Signed bytes and state machine](../architecture/RIDE_AGREEMENT_PROTOCOL.md) · [Recovery matrix](../architecture/AGREEMENT_RECOVERY.md)

Application base d2831cb52f9ae76cecb7121aead5f89705526394 includes BASE-01 1975a29f94b3006103e5de5e53a767a0c486db9a. Implementation 6cfc2f8f35b39900152cc744d8bd4fc5af5aafa1. Historical lab checks used da83db1329d4464a9108e32259ea0be9259330aa in a separate tree. No lab runtime is needed to start this branch.

## Reproduce

Use a trusted disposable Linux account with Rust and rustup, Node, Bun, Python with venv, curl and Chromium. Allow local TCP and UDP. From the root, build the shared worker and leave the web server running.

```sh
bun install --frozen-lockfile
cargo build --locked -p int01
bunx vite --host 127.0.0.1 --port 3000 --strictPort
```

In another shell from the root, install the pinned binaries, WASM and vault binding. Check the three release digests in bootstrap-linux.sh before running downloaded tools.

```sh
cd int02
./bootstrap-linux.sh
./build.sh
python3 -m venv target/venv
. target/venv/bin/activate
python -m pip install -r requirements.txt
export PATH="$PWD/target/bin:$PATH"
export INT02_HOME="$(mktemp -d)"
node run.mjs
```

Keep the dedicated external directory owner-only and reuse its exact path to reopen. Never share it or serve it over HTTP. Wait for the ready message on 4318. In five separate browser contexts use http://127.0.0.1:3000/?int02=2 and replace 2 with each slot. Enter the matching local session code from `$INT02_HOME/<slot>/session` privately. Only the operator should handle these files. The tab stores the code. Stop the launcher with Ctrl-C before reopening or running tests. Disposable test directories remain on disk.

1. Bring drivers 1, 4 and 5 online. In passenger tabs 2 and 3 choose Lancaster station and the university. Check that driver 4 ranks first and request both rides before accepting either.
2. Accept passenger 2, then attempt 3 on driver 4. Expect Busy. Cancel 3. Sign separately in tabs 2 and 4 before expiry. Check the digest and verified status in Development diagnostics.
3. Wait for both receipts. Drive to pickup, mark arrival, verify pickup as passenger, start, reach halfway, report and acknowledge completion. Expect **Completed · Unpaid**. Reopen with unchanged state to inspect the records. Use fresh state for a new test.

## Checks

From the root with Vite running, use the installed system Chromium.

```sh
bun run test
bun run lint
bun run build
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked
export CHROMIUM=/usr/bin/chromium
node tests/int01.mjs
node tests/int01.mjs --geo
cd int02
. target/venv/bin/activate
export PATH="$PWD/target/bin:$PATH"
cargo fmt --all --check
cargo clippy --locked --release --target wasm32-unknown-unknown --all-targets -- -D warnings
cargo test --locked -p int02_protocol
python vault_test.py
INT02_HOME="$(mktemp -d)" node ../tests/int02.mjs
INT02_HOME="$(mktemp -d)" node ../tests/int02.mjs --delayed
```

- 20 web tests, TypeScript no-emit and production build passed. Vite warned about native config loading and chunk size. INT-01 and GEO-01 browser regressions passed including lost replies, offline outbox and reassignment. External HTTPS was blocked in browser automation. Map tile rendering was outside the check.
- Both Rust formatting and Clippy checks passed. Root tests passed for core (9), authority (12), spatial (5) and canonical protocol (1, also run separately). Native negatives use disposable software keys for altered terms, wrong roles, replay, expiry and duplicate handling. These tests require no conductors. The separate SQLCipher test passed including reopen, duplicate, conflict and expected wrong-key HMAC errors.
- In the historical experiments tree HC-01 cargo test --locked --lib compiled both crates with zero native tests defined. Its build.sh and node test.mjs passed with three real conductors, 16 negative checks, driver restart and fresh signal delivery. Logs matched six SQLite locks, one stale signal and one closed connection. HC-02 cargo test --locked -p hc02_authority passed four tests, node --test *.test.mjs passed three, and wal.py and an ephemeral SQLCipher insert, replay, conflict and plaintext scan passed. HC-03 cargo test --locked passed one test. After cargo build --locked, crash.py passed 13 schedules with 80 reserve messages and recovery.py passed five actor kills. **Whole-store rollback accepted incompatible history** in its negative control. No HC-04 quorum campaign was repeated.

## Live evidence

Five real Holochain processes, five distinct agent keys, five isolated Chromium contexts and one Rust worker ran on one host. No mock signer or simulated conductor was enabled. The browser harness injected network loss and browser offline mode. Two overlapping requests targeted H3's first candidate, driver 4. The second acceptance was rejected Busy. This exercises overlapping holds with serialized commands, without testing simultaneous writers on different hosts.

The test discarded a request response and a passenger signature response. The passenger disconnected before the driver signed. The driver verified and retained a copy. Market had committed but the UI stayed at Recording with no confirmed ride. After killing and reopening Market, reconnecting the passenger and discarding the first confirmed status response, both tabs recovered. Independent passenger and driver outages blocked the affected UI. On restart each reopened the same key, verified the same agreement and replayed its vault without a second chain marker. Both refreshed views progressed to **Completed · Unpaid**. Invalid sessions, actor substitution, foreign marketplace, wrong signer, altered revision and substituted signature were rejected.

The normal run sampled 64, 64, 64, 66 and 60 integrated operations respectively. Exactly one application record existed on each signing chain and none on the others. No ride signals, CreateLink matches or literal canary, terms, seal or synthetic route ID matches appeared in inspected operations. Checks also covered local chain dumps, rendered diagnostics and vault file bytes. Place, GPS and note canaries were inserted in the private vault payload. The harness checked captured runtime log chunks for those markers. Diagnostic counts were 21 SQLite lock, zero stale signal and three closed connection matches. Counts may include retries. This sampling cannot exclude encoded leaks, split log tokens, metadata correlation or later observations.

### Delayed discovery

The ordinary run preceded the addition of the isolated bootstrap option and the owner-only directory precondition. The delayed run used the exact implementation above. Each conductor had a separate local bootstrap and relay endpoint with the same DNA seed. Before explicit peer exchange, after both confirmed views recovered, each admin API returned exactly one agent info record. Only then did the harness exchange peer information and restart the passenger and driver. The same journey and privacy assertions passed. Integrated operation counts were 12, 29, 12, 18 and 38. This tests unavailable peer discovery and an offline browser while preserving access to one Market. It does not simulate two independent authority partitions.

Diagnostics matched four SQLite locks, zero stale signals and 156 closed connections. Repeated connection messages merit investigation. The test observed no missed receipt. Consent took 31 and 18 ms, second click to commit 633 ms and partial recovery 2501 ms. Restarts took 21.7 and 15.2 seconds with concurrent native compilation. Resource contention makes that comparison inconclusive.

## Measurements

One normal fresh run on Debian 13 x86-64, Linux 6.18.64, Xeon Platinum 8573C, two CPU quota and 8 GiB. Sequential conductor startup, local relay, debug Rust Market, release WASM, Vite dev and headless Chromium. Node monotonic wall time in ms, including IPC. Startup and initialization report median and maximum across five actors. Other rows show all observations. These samples cannot estimate a reliable tail percentile or mobile performance.

| Interval | Observed ms |
| --- | --- |
| Configuration through admin connection | median 4552, max 5338 |
| App lookup, installation, enable, credentials and session proof | median 9545, max 10777 |
| Successful acceptance including preparation and storage | 17.67 |
| Consent zome calls | 45.23, 25.22 |
| Second click to observing committed evidence, including remaining reservation wait and polling | 1770 |
| Verify zome calls, initial then replay | 40.14, 26.32, 45.85, 29.45 |
| Vault process plus marker and acknowledgement where needed, initial then replay | 683.80, 469.89, 125.32, 177.88 |
| Market restart through both confirmed views after partial persistence | 2477 |
| Passenger and driver conductor restart through session proof | 7632, 6690 |

Single post-boot Linux VmRSS readings in slot order were 312476, 368348, 336536, 371100 and 326420 KiB. These exclude the browser, worker, bridge and relay and may double count shared pages.

## Toolchain and failed attempts

Used rustc and Cargo 1.100.1, Node 24.22.3, npm 11.19.1, Bun 1.5.0, Chromium 156.0.8078.79, Playwright 1.66.1, Python 3.12.14, sqlcipher3-binary 0.6.0 and SQLCipher 4.12.0 community. Holochain and hc 0.7.2, relay 0.5.4, embedded Lair (reported compatibility 0.9.0), HDK 0.7.2, HDI 0.8.2, holochain_serialized_bytes 0.0.57, @holochain/client 0.21.2 and ed25519-dalek 2.2.0. The conductor release reports 257e49d5c5cb9b413f76dba2fe657e39e6c60449 built with rustc 1.96.1. See both Cargo locks, bun.lock and int02/package-lock.json for full resolution.

An initial warm launch tried to authorize credentials before the matching cell appeared. Waiting for the installed cell fixed the five-agent reopen. The first browser run failed its dropped-confirmation assertion because the route matcher missed the pickup suffix. The corrected run verified the drop. An isolated HC-02 test needed its fixtures restored at the expected relative path. An offline metadata query lacked a non-host Android artifact. Locked Linux and WASM builds succeeded.

The next milestone should separate device credentials from the shared operator, exercise revocation and test restoration against an independently retained authority head. Until then a compromised operator, lost key, rolled-back authority or indefinitely missing second receipt can defeat recovery or availability. Keep real users, location tracking and payment disabled.
