# HC-01 · Local Huber agreement experiment

This is an isolated, synthetic three-conductor test. No frontend, dispatch, payments, device location or live network configuration is required. See [results and privacy inventory](RESULTS.md) and [proposed decision](ADR-HC01.md).

## Reproduce on Linux x86_64

Use a trusted isolated development machine with Bash, curl, sha256sum, Node 24 with npm, rustup and Rust 1.100.1. Run from the Huber checkout.

```sh
cd experiments/hc01
export RUSTUP_TOOLCHAIN=1.100.1
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --component rustfmt,clippy
./bootstrap-linux.sh
./run.sh
cargo fmt --check
cargo clippy --locked --target wasm32-unknown-unknown --all-targets -- -D warnings
```

If Rust is already installed as stable at this version, use that installation. Bootstrap downloads three official release assets, verifies pinned SHA-256 digests, adds the wasm target and installs locked Node dependencies without install scripts. Cargo fetches its locked dependencies on first build. No global Holochain install is needed. With cached dependencies, run `./run.sh` again for a fresh network. To inspect packaging independently use `PATH="$PWD/target/bin:$PATH" ./build.sh`. Bundles under bundle/ are ignored. The test sets the authority property during installation, so a standalone install without modifiers will not work.

The Node runner starts a local bootstrap/iroh relay and three real Holochain processes. It uses fresh network seed, generated passphrases over stdin, separate data roots, embedded Lair and ephemeral loopback ports. It exchanges agent info explicitly over the admin interfaces for local discovery. A driver process is stopped and restarted using its existing directory. The controller keeps its app signing credentials in memory. Never run with production data or attach a production keystore. Admin access controls the entire test and is not a user-facing interface.

On success the final line begins with PASS. Failed assertions or timeouts exit nonzero. The runner stops its children and removes its own temporary run directory in a finally block. A forced kill can leave ignored run-* directories with private keys and records. Keep diagnostics local. HC01_VERBOSE=1 enables raw process logs which can contain encoded inputs. Use only synthetic inputs. If the operator cannot bind loopback sockets, or the local test network blocks UDP, resolve that before interpreting a missing signal. This is not an air-gap guarantee.

## Files to review

- integrity/src/lib.rs defines the policy, terms and private evidence schema, trusted key and app validation.
- coordinator/src/lib.rs handles typed digests, signing, verification, source-chain queries, the synthetic receipt fixture, signals and the negative policy-update probe.
- lab.mjs owns process lifecycle and WebSockets. test.mjs runs the journey. checks.mjs exercises rejection paths. signals.mjs tests an ephemeral session. inspect.mjs compares local records to peer reads and samples DHT operations.
- Cargo.lock and package-lock.json are separate from the application locks. No changes are needed to the root workspace. Revert this directory to remove HC-01.
