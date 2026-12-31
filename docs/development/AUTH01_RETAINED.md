# AUTH-01 WP3 — retained authority and signed history

[Contract crate](../../crates/huber-authority/src/lib.rs) · [In-process implementation](../../crates/int01/src/authority/retained.rs) · [Extra tables](../../crates/int01/src/authority/retained.sql) · [Decision](../architecture/decisions/ADR-013-signed-authority-head.md)

> **Superseded in part by [WP4](AUTH01_WITNESS.md).** The store is now format 4, `submit` also needs the participant's signature, and INT-02 and SEC-01 use it. This page records WP3 as it was reviewed.

## What this does and does not prove

| Claim | Status |
|---|---|
| A signed-head format exists and is verified against independent vectors | Done in WP3 |
| Booking rows, outcome and head commit together or not at all | Done and tested in WP3 |
| A client holding its own floor detects older or forked history | **Not implemented.** WP5. One test compares heads by hand to show the difference |
| Restoring an old store is refused | **Not provided.** Needs a separately retained witness, WP4 onwards |

The heads sit in the same file as the bookings. Restoring that file restores a shorter history that is valid, signed and able to fork. `restored_store_still_forks_with_valid_signatures` demonstrates it.

No running mode uses this code. INT-01, GEO-01, INT-02 and SEC-01 still open format 2 through the existing service.

## Interface

| Operation | Input | Success | Commits |
|---|---|---|---|
| `head` | nonce | `FreshHead` | Never |
| `submit` | command ID, command digest, expected head, canonical command | `Receipt`: outcome and the head that committed it | One head for a new command, none for a retry |
| `outcome` | command ID, nonce | `Evidence`: the receipt, every later head, and a signature over the nonce | Never |

A nonce is 32 caller-chosen random bytes in lowercase hexadecimal. The command is the exact compact JSON that the Rust `Command` type writes, and its digest is SHA-256 of those bytes. The expected head is a sequence and head digest.

| Refusal | Meaning | What the caller does |
|---|---|---|
| `Malformed` | Bad nonce, ID, digest or non-canonical command | Fix the request |
| `Conflict` | The ID already committed different content | Use a new ID |
| `Stale` | Another revision is current. Nothing journalled | Fetch a head, then resubmit the same command |
| `Unknown` | This store has no such outcome. Not proof that it never existed | Retry the same submission |
| `Rejected` | A retryable domain rejection, today only `Retain` | Retry later with the same ID |
| `Unavailable` | Storage failed or is inconsistent | Retry the same submission. The write may have committed |

Refusals are unsigned. `submit` looks for an earlier outcome before it checks the expected head, because a retry after a lost reply always names an old revision. A durable domain rejection such as `Busy` is a committed outcome with a head. Its result carries the error.

`submit` is replayable by design, so its receipt is not evidence of freshness. Use `head` or `outcome` with a new nonce for that.

The implementation also has `advance`, which is not part of the contract. It lets time confirm, expire or cancel rides, and can refresh a driver's presence. The authority uses its own clock and never the caller's.

## Signed bytes

All text is UTF-8 compact JSON with this field order and no whitespace. Hashes are lowercase hexadecimal SHA-256. Signatures are Ed25519, 128 lowercase hexadecimal digits, checked with strict verification.

```text
head      {"domain":"huber.head","version":1,"market":1,"epoch":7,"sequence":3,
           "previous":"<hash>","state":"<hash>","outcome":"<hash>"|null,"key_version":1}
outcome   {"domain":"huber.outcome","version":1,"id":"…","command":"<hash>","result":"<hash>"}
state     ["huber.state",1,[["authority",[[…]]],["participant",…],["ride",…],["hold",…],["key_version",…]]]

committed ["huber.head",1,"committed",hash(head)]
fresh     ["huber.head",1,"fresh",hash(head),nonce]
evidence  ["huber.head",1,"outcome",hash(current head),hash(outcome),nonce]
```

Only the last three messages are signed. The state array holds each table's rows in key order, with columns in schema order. A state digest can be recomputed only by someone holding the rows.

A verifier must already trust the market, epoch, key version and public key. It then checks, in order:

1. The head is the canonical encoding, with the right domain and version, integers no larger than 2^53 − 1 and well-formed hashes. Sequence 0 has an all-zero predecessor and no outcome, and no other sequence does.
2. Market, epoch and key version match.
3. The nonce equals the one sent, where there is one, and the signature is valid for that purpose.
4. For a receipt, the ID and command digest are the ones the caller sent and the head commits that outcome.
5. For evidence, each later head has the next sequence and the digest of the one before it, ending at the head signed with the nonce.

The v2 ride agreement, its key and its signed bytes are unchanged. Use a separate key for heads. Domain separation keeps the two apart even if one key were reused.

## Storage and transactions

Format 3 is the format 2 schema followed by two tables. `history` holds one row per head, with its signature and optional command ID. `key_version` holds the single signing key's public half.

1. `create` refuses any existing path. `open` refuses a missing, empty, format 2, altered or differently keyed store. Neither resets or converts anything. Format 2 code also refuses format 3.
2. A write takes the SQLite write lock first and only then reads the clock, so a deadline that passes while it waits is honoured. It verifies the latest head's signature and recomputes the state digest from the rows before building on them.
3. It answers an exact retry, or refuses a conflict or stale revision, without writing.
4. Otherwise it applies the existing clock tick and booking transition. It then writes the outcome, rows, holds and new head, and commits once.
5. Only after the commit does it return the receipt or publish live presence.

If only the clock moved, nothing is written, so no row ever changes without a head. Opening a store verifies every signature, link and outcome.

## Evidence

Synthetic data only. Run `cargo test --locked -p huber-authority` and `cargo test --locked -p int01 --bin int01 tests::retained`.

| Requirement | Test |
|---|---|
| Independent bytes and signatures | `independent_vector`, produced with `node:crypto` |
| Invalid signature, market, epoch, key version | `signature_market_epoch_and_key_are_all_checked` |
| Wrong domain, purpose or structure | `signatures_do_not_cross_domains_or_purposes`, `only_canonical_well_formed_heads_parse` |
| Wrong predecessor | `successors_must_link_directly`, `receipt_and_evidence_bind_the_requested_outcome` |
| Nonce binding and replay | `a_response_answers_one_nonce_only`, `head_is_bound_to_its_nonce` |
| Stale heads, two writers at one revision | `stale_or_foreign_expected_heads_are_refused_and_retryable`, `conflicting_writers_at_one_revision_commit_once` |
| Lost reply, reused ID | `lost_reply_retry_returns_the_original_bytes` |
| Killed before and after commit | `killed_writer_leaves_both_head_and_outcome_or_neither` |
| Failed statement or commit | `failed_statement_or_commit_publishes_no_head` |
| Restart, active holds, disputes, expiry | `confirmed_and_disputed_holds_survive_restart`, `expired_reservation_is_never_confirmed` |
| Deadline passes while waiting for the lock | `deadline_passing_while_a_writer_waits_is_honoured` |
| Edited rows, no silent reset | `store_changed_without_the_key_is_refused`, `stores_are_never_reset_replaced_or_converted` |
| v2 receipt unchanged, retryable rejection | `unjournalled_retention_rejection_commits_nothing_and_v2_evidence_is_unchanged` |

As a one-off check, a separate Node script also read a real six-head store. It recomputed every link, outcome digest and signature, the latest state digest and one evidence signature. That script is not in the repository.

Local results: formatting and Clippy with warnings denied passed. The locked workspace went from 69 to **92 Rust tests**, all passing (7 contract and 15 authority tests are new, plus one for the same clock fix in the running service). The existing tests are unchanged. TypeScript checks, web tests, the production build, the v2 exact-byte vector and the INT-01 and GEO-01 Chromium journeys passed. INT-02 and SEC-01 were not run for WP3, because this session did not start conductors or containers.

## Known limitations

- Rollback of the whole store is undetected, as above.
- Anyone holding the signing key can rewrite the store and sign a new history.
- Every commit invalidates all other expected heads, including for unrelated rides.
- Outcome evidence contains every later head, with no paging. In one debug sample, 206 links took about 74 KB. Opening a store is also linear in its history.
- Heads contain unsalted digests of outcomes and rows. Someone who can guess an outcome can confirm it. Do not publish heads to the DHT or to other participants without review.
- Suspension policy and live presence come from the caller or memory and are not bound to the head.
- Callers are not authenticated. Any caller that knows a command ID can read its outcome.
- The store is plaintext, unbounded and supports one signing key.

## WP4 handoff — an independent witness

WP4 should move this writer, its store, clock and signing key into a separate process. The Market becomes a client of `RetainedAuthority`.

**Required**

1. Separate container, volume and key. The Market must have no path to the witness file or signing key. Do not fall back to a local store.
2. Authenticate the front end, and carry the actor's own evidence with each command. Today `actor` is only asserted.
3. Send exact bytes. Bound request sizes, IDs and evidence length, and page `outcome` links.
4. Give the witness its own scheduler for `advance`. Without it, pending rides confirm or expire only when the next command arrives.
5. Add an authenticated way to read current rides and discovery. The three operations return heads and outcomes only.
6. Decide who supplies suspension policy and presence, and bind policy to the history.
7. Provision the epoch, key version and public key to clients separately from the witness's replies.
8. Move the implementation from the `int01` binary into a library, and remove the `expect(dead_code)` marker.
9. Start with fresh synthetic state. Creating a store must be a deliberate operator step, never a restart path.

**Failure modes to test**

| Failure | Required result |
|---|---|
| Witness unreachable | No new bookings. Existing holds stay. No automatic release |
| Reply lost | Resubmit the same command and receive the original bytes |
| Killed before or after commit | Neither or both of outcome and head |
| Two front ends at one revision | One commit, one `Stale` |
| Market store restored | The Market catches up from the witness and cannot decide alone |
| **Witness store restored** | The witness cannot tell. Only client floors (WP5) or a second copy can |
| Witness store lost | Stop. Never create an empty replacement for participants with commitments |
| Signing key lost or stolen | Lost: stop. Stolen: signatures prove nothing until an authorised rotation |
| Clock jumps | A jump forward can expire offers early. Time never moves back past stored time |
| Every trust root restored together | The fork still reproduces, and the documents must say so |

A sequence comparison is not enough for WP5 floors. A fork can reach the same or a greater sequence, so a client needs the links from its floor to the current head. The contract has no operation for that yet.
