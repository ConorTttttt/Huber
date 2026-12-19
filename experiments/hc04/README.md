# HC-04 · Can a restored writer fork a booking?

**A surviving witness prevented a fork in this lab.** Restoring every trust root still reproduced one. See [measurements](RESULTS.md) and [decision, threat model and next steps](ADR-HC04.md).

Based on HC-03 9a5b8637cfa7e0cbeaf8e625f666792294964e40. This is a synthetic Linux experiment. All services share a host, user and administrator. Run only on a private disposable machine with no other local users. The etcd test opens unauthenticated loopback ports 32379–32384 and writes disposable private key material there. Never point it at an existing service. Use Python 3.12 with assertions enabled, cryptography 50.0.0, Rust 1.100.1, OpenSSL 3.5 and etcd, etcdctl and etcdutl from the [3.6.7 distribution](https://github.com/etcd-io/etcd/releases/tag/v3.6.7) in PATH.

```sh
# from repository root, in a fresh Python environment
set -eu
umask 077
python -m pip install cryptography==50.0.0
cargo test --locked
cd experiments/hc03
cargo build --locked
cargo test --locked
python crash.py
python model.py
cd ../hc04
python campaign.py
python coordination.py
python review.py
python network.py
NO_PROXY=127.0.0.1 python cluster.py
```

## What commits

The booking authority forwards signed HC-03 commands. Only the trusted witness runs the existing HC-03 adapter and Rust Market against a private reconstruction. It accepts no user-supplied clock, database, key rotation or proposed head over RPC. Time starts at synthetic second 100. Trust the clock, software and store administrator. Treat administrative bootstrap as a one-time ceremony. A missing store stops normal execution. Never initialize on recovery.

1. Read the latest witness record. Materialize both SQLite images into an empty private directory. HC-03 checks the ledger prefix, key, schema and sequence. Check the market, original identity (genesis public key), current pin, sequence and tip against the record. Discard local authority caches. Failure here has no booking effect.
2. Verify the participant signature. An exact old command retrieves its original signed bytes, including after rotation. Otherwise HC-03 checks the current pin, nonce, role, binding and expiry. Rust checks terms, quote, consent, request reuse, revision and holds. HC-03 durably prepares its **private** ledger and guard. Its existing signer runs inside this trusted staging area before publication. Losing candidates must never be observable. A crash during any of these steps leaves only disposable scratch. Discard scratch and retry the original command.
3. Publish the entire record once by compare-and-set on the read revision. SQLite serializes the comparison and append under BEGIN IMMEDIATE with FULL synchronization. etcd uses a linearizable range followed by a MOD equality transaction on one regional key. This successful write **is** witness acceptance and authoritative commitment. No independent local transaction follows. Every outcome advances the logical sequence and links the previous and current HC-03 digests. Rotation changes the pin and appends its sequence boundary in the same record, advancing storage revision without inventing a booking command. CAS losers re-read and revalidate, up to eight attempts.
4. Only a winner can return its staged signature. An ambiguous write, crash before delivery or missing acknowledgement calls for exact replay. Read the new pin and rotation log after uncertain administrative changes. Never blindly increment again. Exact retries verify the request and return committed history without reapplying it. A historical receipt says nothing about current availability. Refresh the pin independently and challenge status with a fresh nonce before acting. Only Rust can admit a new transition. Offline progress is limited to already authorized travel steps with the hold retained until authoritative reconciliation.

The two backends are alternatives. Never fail over from one to the other automatically. Both store full images and receipts, including secret material, and rely on trusted storage integrity. The history cache is not independently authenticated on restore. The lab trades space and speed for simple replay. SQLite retains every version, with at least quadratic cumulative growth. etcd transactions will hit request size limits. Never use these formats as a deployment plan.

## Network scope

network.py uses TLS 1.3 with separately generated and pinned certificates per endpoint, distinct actor keys and separate SQLite inboxes and outboxes. Passenger requests driver consent, then sends reserve and confirm through the authority to the witness. A supervisor restarts one-shot recipients after durable writes. Senders replay the same bytes on EOF. The harness pre-pairs identities and controls listener lifetimes. It tests receiver recovery and bounded synchronous redelivery. It lacks a background sender restart scanner, revocation, encrypted queues and general routing. HC-03 encrypted actor vaults and their separate recovery suite remain unchanged.
