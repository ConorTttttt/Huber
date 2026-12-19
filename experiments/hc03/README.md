# HC-03 · durable single-writer experiment

[Results](RESULTS.md) · [Authority decision and HC-04 priorities](ADR-HC03.md) · [Runtime measurements](RUNTIME.md)

Based on HC-02 ad1797c2016e74640589b7dff3041d40d16f4836. Synthetic Linux lab only. The Python process owns transactions and credentials. The private Rust worker calls huber-core Market for booking rules. HC-02 contributes the Lancaster quote, terms and both consent verifiers. No existing code or database needs migration.

## Run the authority and actor campaigns

Use rustup with Rust 1.100.1 and Python 3.12 on Linux x86_64. Use a private disposable directory on a local filesystem. Tests use assertions, so leave Python optimization disabled.

```sh
cd experiments/hc03
umask 077
cargo build --locked
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
python3 -m venv target/venv
source target/venv/bin/activate
python3 -m pip install -r requirements.txt
python3 crash.py
python3 recovery.py
python3 model.py
```

Tests create temporary state, use fixed logical seconds starting at 100, inject SIGKILL and require exact return codes. Fresh Ed25519 keys and nonces come from the OS. Never use production data, expose the CLI as a service or commit generated files. Lab administration controls the store path, executable, clock and fault environment. The command sender controls only a bounded stdin envelope. The trusted operator runs init once, submit for each request, and rotate for a fresh key and incremented epoch. Init requires a nonexistent store, submit opens existing files only. The output of init or rotate must be pinned over a trusted channel. Rotation is deliberately outside the participant interface.

## Protocol and recovery

wire.py uses compact ASCII JSON, SHA-256 and Ed25519 from cryptography. Each envelope is [exact JSON string, hex signature over its UTF-8 bytes]. The signed array for a command contains hc03.command, version 1, marketplace 1, epoch, pinned authority key, actor public key, random 128-bit command ID, operation, request ID, expected Market revision, expiry in Unix seconds, terms digest and optional intent. Maximum 8192 bytes including wrapper. The first five values must match the current pin. New requests expire at the stated second with a maximum 600-second admission window. The reserve intent contains the [HC-02](../hc02/README.md) canonical terms and two role-specific signatures. The note must be empty. Those consent bytes remain market-bound and are not epoch-specific. The separate authority command is epoch-bound. Authorship proves key control only.

The reply signs [hc03.outcome, 1, market, epoch, authority, command digest, commit clock, sequence, result]. Store the original command with its response. The digest includes the command ID. A successful result binds request, revision, phase, parties, terms and quote digests, expiry, report, decision, eligibility and paid=false. Only successful confirm at revision 5 establishes a historical confirmation. Errors can be durable signed rejections. They never establish reservations. Passenger reserves, confirms, cancels a pending request, acknowledges pickup/start and decides completion. Driver reports after start. Either party may request status with the matching terms digest. No location data leaves the synthetic Market presence adapter.

On uncertain delivery, recover the exact command from the vault and resubmit it. The pair of actor and ID maps to one immutable result, including a rejection. Reusing an ID for a different body fails. Same-epoch exact duplicates can retrieve history after expiry. A new status challenge requires a new unpredictable command ID. Check the pinned key and epoch, response binding, phase, revision and expiry before relying on a status observation. A cached status can go stale immediately. The Rust transition is the final admission check. After rotation obtain a new trusted pin and issue a new status query. Historical receipts require the original public key. There is no automated trust distribution.

recovery.py starts a fresh process per actor step. actor.py builds signed messages and commits inbox, protocol stages and outbox before handing bytes to the test spool. The scheduler can delay, duplicate or discard files and forwards command bytes to the authority. It never loads signing keys. Pairing files and the initial pin are trusted. A separate fault client in crash.py owns synthetic fixture keys. The spool is local plaintext, single ride, and has no transport confidentiality. Holochain runtime tests are separate. This is not a test of durable network delivery.

vault.py uses SQLCipher and AES key wrap under a file-based device provider. An offline closed-file backup uses AES-GCM with a separate recovery credential and includes the vault key. Restore authenticates before creating a new staged vault, rotates the wrapping and database keys, verifies reopening and renames into a fresh location. Existing directories are never overwritten. An old backup and its credential can still recover the original signing identity. Store a recovery credential separately in a real deployment. Device loss without recovery fails closed. Filesystem permissions do not isolate the processes from a shared OS user.

## Reproduce R03 safety checks

Use OpenJDK 21. From hc03 run the following in a scratch directory. The script extracts the escaped HuberFencedBookingV2 module directly from the supplied R03 Markdown and runs all four configurations.

```sh
lab=$PWD
mkdir -p target/tlc
cd target/tlc
curl -fLsS https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar -o tla.jar
echo 'b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7  tla.jar' | sha256sum -c -
python3 "$lab/reproduce.py" "$PWD/tla.jar"
grep 'distinct states found, 0 states left' tlc*.log
```

Dependency boundary follows HC-02 plus Python cryptography 50.0.0 and the optional external TLC tool. No vendored tool, changed license, device keystore, public deployment, consensus or payment execution.
