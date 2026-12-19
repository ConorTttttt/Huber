# HC-02 · reliability and private ride evidence

Isolated Linux experiment based on [HC-01](../hc01/README.md) at c7aa3632bcbad6b170f69f5ef78aba18703ccf8d. Read the [measurements](RESULTS.md), [proposed decision and risks](ADR-HC02.md) and [unsubmitted runtime issue](SQLITE.md). No application, simulator or HC-01 changes.

## Reproduce

Use a trusted disposable Linux x86_64 workspace with two CPU cores, 8 GiB memory, loopback TCP/UDP, Bash, coreutils, curl, rustup, Node 24, npm and Python 3.12 with venv. From the repository root, with the HC-01 Rust toolchain already installed or install it as below.

```sh
export RUSTUP_TOOLCHAIN=1.100.1
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --component rustfmt,clippy
cd experiments/hc01
./bootstrap-linux.sh
export PATH="$PWD/target/bin:$PATH"
./build.sh
cd ../hc02
umask 077
python3 -m venv target/venv
source target/venv/bin/activate
python3 -m pip install -r requirements.txt
./build.sh
cargo fmt --check
cargo test --locked -p hc02_authority
cargo clippy --locked -p hc02_authority -p hc02_protocol --all-targets -- -D warnings
cargo clippy --locked --target wasm32-unknown-unknown -p hc02_integrity -p hc02_coordinator -- -D warnings
node --test *.test.mjs
python3 wal.py
python3 analyze.py evidence/*.json

lab=$PWD
mkdir -p target/results
cd target/results
python3 "$lab/series.py" live > live.jsonl
python3 "$lab/series.py" baseline > base.jsonl
python3 "$lab/series.py" profiles > profiles.jsonl
python3 "$lab/series.py" relay > relay.jsonl
python3 "$lab/analyze.py" c?w?.json live.json relay.json
```

The unchanged HC-01 launcher expects hc01.happ in the working bundle directory. build.sh aliases the HC-02 hApp there within HC-02 only. For direct output run `timeout 250 node test.mjs` from hc02. The series wrapper sets HC01_VERBOSE, captures process output, counts diagnostics and prints selected lines. Run locally with synthetic inputs only. The shared launcher sets RUST_LOG=error, so lower severity diagnostics are outside these counts. Do not publish raw logs, state, database files, backups or ignored run-* directories left by forced termination. The wrapper writes a synthetic public test vector in the results directory. No key export is needed. Every session uses fresh random keys and network seed, deterministic phase order and request IDs. Never reuse the lab authority or admin interfaces.

## What runs

- actors.mjs implements separate passenger and driver tasks with their own conductor connections and journals. The only peer interface is sender, send(kind, payload) and receive(kind) for one request. A remote signal carries a JSON array of request ID, kind and payload. The receiver checks Holochain provenance and stage, then verifies signatures. A transport send alone gives no delivery guarantee. Expected replies have a 20 second wait. The receiver discards unrelated or out-of-order signals. The unrestricted inbox is size bounded but lacks spam protection.
- Passenger proposes and signs. Driver verifies and countersigns. The Rust command adapter verifies both and reserves through huber-core Market. The passenger deliberately loses the confirmation response, retrieves it in another process and commits locally. For ride one only a recovery hint crosses the signal channel. The driver obtains the receipt from the authority using the retained intent. Ride two sends it directly. Each side verifies in Node and WASM. Driver reports, passenger responds and both save evidence. The harness starts processes and compares outputs. It remains a trusted shared Node host with both app credentials and vault keys. No independent OS security boundary or automatic offline delivery is implied.
- authority/src/main.rs owns a private single-writer command pipe with file locking and fsync before reply. A competing process may get a lock error. Retry with the same intent or query Lookup. Failed mutations are discarded on process exit. Info initializes a fresh authority. The temporary mode-0600 checkpoint contains the signing seed, key mapping, redacted binding, receipts and simulator state. Do not expose this unauthenticated pipe as an API. Presence and intermediate journey transitions are synthetic. No settlement call is made.
- observe.mjs measures a small, quiescent cohort after each workload phase. series.py reports process success separately from coverage. analyze.py checks per-target evidence and prints unresolved counts. Only use these single-page dumps on tiny networks. HC-01 profiles invoke its original public policy function, never its on-demand signer for HC-02 rides.
- vault.py opens a new process and database connection per operation. SQLCipher raw keys come from the lab via stdin. The deliberately plaintext file named plain is a positive control. A conflicting stage is rejected. Backup is a closed-file copy after commit.

## Signed protocol v1

[v1.json](v1.json) holds a historical synthetic live vector, including both public participant keys, the pinned lab authority public key, signatures and exact statement strings. No private keys. Rust and JS verify it offline. Each live test generates new signatures with Holochain Lair, verifies the same bytes in JS and Rust and pins the new authority in DNA properties.

Ed25519 signs UTF-8 bytes, without a trailing newline. Digests are lowercase SHA-256 hex over exact compact JSON. Public keys use raw 32 bytes, signatures 64 bytes, both hex. Terms use fixed object order domain, version, market, request, passenger, driver, quote, minor, expires, note. Domain is hc02.terms. Version and market are 1. Request is positive u32. Price is 1295 minor units and quote binds compact serialization of fixtures/lancaster.json. Expiry is positive safe integer Unix seconds, up to 600 seconds ahead at reservation. Note is up to 512 printable ASCII bytes. Parse and re-encode must match exactly. Unknown, reordered, duplicate, fractional or exponential fields fail on signed terms. Unsigned transport envelopes are outside this canonicalization rule.

- Consent signs the array [hc02.consent, 1, role, terms digest].
- The authority signs [hc02.receipt, 1, market, booking ID, request, passenger, driver, terms digest, quote digest, authority key, epoch, revision, expiry, Confirmed]. Booking ID joins market, epoch 7 and request with hyphens. Pending revision 4 must transition to confirmed revision 5. These constants belong to this simulator flow.
- Completion signs [hc02.completion, 1, state, receipt digest]. Driver signs reported. Passenger verifies that report before signing confirmed or disputed. The unacknowledged journal stage has no passenger verdict. Historical audit checks evidence after expiry. Fresh acceptance requires an unexpired receipt. A receipt proves a past allocation and cannot establish current status or authorize another booking. The authority rejects conflicting passenger decisions even though a participant can sign both.

Use [HC-01 dependency and license notes](../hc01/RESULTS.md) for the pinned runtime. Additional dependencies include ed25519-dalek 2.2.0 (BSD-3-Clause), sha2 and hex (MIT OR Apache-2.0), Python sqlcipher3-binary 0.6.0 (MIT wrapper), SQLite (public domain) and SQLCipher Community (BSD-style). Review wheel contents, crypto dependencies, CAL obligations, source access and notices before any distribution. No license changes or third-party application code imports.
