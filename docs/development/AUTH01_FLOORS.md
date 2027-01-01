# AUTH-01 WP5 — participant history floors

[Rules](../../crates/huber-authority/src/floor.rs) · [Signed status](../../crates/huber-authority/src/status.rs) · [Floor program](../../crates/int01/src/bin/huber-floor.rs) · [Participant side](../../int02/floor.mjs) · [Decision](../architecture/decisions/ADR-019-history-floors.md)

Passengers and drivers now remember the latest booking history they verified, and refuse any answer that does not extend it. A witness restored from an older database is caught by anyone who kept a newer floor.

**In review, not on `main`.** B2 stays open in the [register](SECURITY_BLOCKERS.md) until this merges. Synthetic data only.

## How it works

```mermaid
sequenceDiagram
  participant P as Participant service
  participant F as Floor file
  participant M as Market (relay)
  participant W as Witness
  P->>F: read floor
  P->>M: request, new nonce, floor sequence
  M->>W: request and nonce
  W-->>M: answer signed over the nonce and current head
  M->>W: heads after the floor
  W-->>M: heads
  M-->>P: answer and heads
  P->>P: check signature, nonce and every link from the floor
  P->>F: store the new floor
  P->>P: only now use the answer
```

1. INT-02 and SEC-01 participants use this for every status, outcome and command. The Market passes evidence through and cannot alter it unnoticed.
2. A command's result is proved with the witness's `Evidence`: the outcome, the head that committed it, and every head since.
3. Before sending a command, the participant checks a fresh status. So a signed command is not handed to a witness already known to be restored.
4. `huber-floor` is a separate program in the participant's container. It holds no key and no booking rule.

## What each answer means

| Verdict | Meaning | Who can cause it |
|---|---|---|
| Accepted | Signed for this question, and extends the floor | |
| No reply | Unavailable or withheld. These look the same | Anyone on the path |
| `Invalid` | Not authentic, altered, or an answer to another question | Market |
| `Incomplete` | Heads between the floor and the answer are missing | Market |
| `Superseded` | Older than the floor, but asked before the floor got there. Ask again | Delay |
| **`Rollback`** | Asked after the floor was set, answered with less history | **Only the witness's key** |
| **`Fork`** | Another head at the floor's position | **Only the witness's key** |
| `Missing`, `Corrupt`, `Regressed`, `Storage` | This participant's own floor is lost, damaged, went backwards, or cannot be stored | Participant's device |

All but the first show nothing to the user, leave the floor unchanged and return 503. **None of them sends anything to the witness, so no hold is released.** The first conflict is kept beside the floor as `floor.json.conflict`, with both signed sides.

A refusal such as `Conflict` or `Stale` has no committed outcome to prove. The participant service passes it on with `unproven: true`.

## Formats

Canonical compact JSON, lowercase hexadecimal, Ed25519 with the witness's existing head key.

```text
status message  ["huber.status",1,marketplace,hash(head),actor,hash(view),nonce]
floor file      {"domain":"huber.floor","version":1,
                 "pin":{"marketplace","market","epoch","key_version","key"},
                 "head":null | {"head","message","signature"}}
```

- `message` is the exact line the witness signed: the status line above, or the existing `huber.head` outcome line. Its fourth field is the head's digest, so the floor can be checked alone. The sequence and digest come from `head`.
- `head` is null only between setup and the first verified answer.
- A floor for another marketplace, epoch or key is refused.

The file is written beside the old one, flushed, and renamed under a lock on its folder. INT-02 keeps it in each participant's folder. SEC-01 keeps it at `/state/floor.json`, outside the vault's folder, so a vault rotation or restore does not change it.

## Compatibility and migration

| Item | Change |
|---|---|
| Witness store | **None.** Still format 4. No table, column or migration |
| Agreement v2, signed commands, `huber.head` version 1, DNA, `Cargo.lock` | None |
| Witness `status` request | Accepts an optional `nonce`. With it, the reply is a signed status |
| Market to participant | Carries `ask` and returns evidence. Update both together: the new Market refuses requests without `ask` |
| Existing INT-02 or SEC-01 directory | **Refused: "Missing history floor".** A floor is never added silently to a participant that already has rides. Use fresh synthetic state |
| `int01` package | A second program, `huber-floor`. `cargo build -p int01` builds both, and `cargo run -p int01` still starts the Market |

**Rollback of this change:** revert it and use a new, empty state directory. Older code ignores the floor files and would stop checking.

### Lost floors

| Event | Behaviour |
|---|---|
| Restart | The floor is read from disk |
| File deleted or damaged | The participant stops. Nothing recreates it |
| Reinstall or lost device | A new floor starts empty and **trusts the first history it is shown**. Identity recovery is B4 |
| Whole device restored from a backup | The floor moves back with it, unnoticed unless someone else shows a newer one |

## Evidence

| Case | Test |
|---|---|
| **B2 before and after** | `b2_a_restored_witness_passes_every_earlier_check_and_fails_the_floor`, against the real store. The older checks accept a cancellation of a ride both people saw confirmed. The floor refuses it |
| B2 between processes | `tests/auth01_floors.mjs`: without a floor the older ride is believed. With one it is `Rollback`, then `Fork` once the false history is longer |
| Advancement, witness, Market and participant restarts, exact retry, lost reply | `floors_follow_a_ride_and_a_refusal_keeps_its_holds`, `tests/auth01_floors.mjs` |
| Same-revision conflict | `rollback_fork_delay_and_a_lowered_floor_are_told_apart` |
| Forged head, wrong key, marketplace, epoch, participant, nonce | `forged_misdirected_and_replayed_answers_are_invalid` |
| Incomplete proof, missing intermediate outcome, invalid proof | `an_incomplete_or_altered_proof_never_moves_the_floor`, `an_outcome_is_proved_on_either_side_of_the_floor` |
| Delayed, reordered, unavailable, false status | `tests/auth01_floors.mjs` |
| Missing or corrupt floor, interrupted write, two checks at once | `a_missing_or_damaged_floor_is_never_recreated`, `an_answer_is_withheld_unless_its_floor_is_stored`, `simultaneous_checks_cannot_lower_the_floor` |
| Two participants, conflicting histories | `two_participants_learn_of_a_split_only_by_comparing` |
| Holds kept | The ride test above, and a competing request after the true store returns is still `Busy` |
| **Negative control** | `without_a_floor_or_with_every_floor_restored_too_the_fork_is_accepted` |
| Exact status bytes | `independent_status_vector`, signed with `node:crypto` |

### Results

| What ran | Where | Result |
|---|---|---|
| Rust format, Clippy with warnings denied, locked workspace tests | Local, `680cf22` | Passed, 128 tests (114 before) |
| `tests/sec02_unsigned.mjs`, `tests/auth01_floors.mjs` | Local, `680cf22` | Passed |
| Session, fare, migration, diagnostics and workload tests | Local, `680cf22` | Passed, 53 tests (52 before) |
| INT-02 normal and delayed, SEC-01 two rides, real conductors | [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/53062787094), `680cf22` | Passed |
| CI, including the web build and the INT-01 and GEO-01 browser journeys | [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/53063005012), `fa28bba` | Passed |
| Repeated Holochain workload, four runs of each of six configurations | [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/53064379893), `fa28bba` | Passed, 24 of 24 |
| Physical phones, two separately administered hosts | | Not run |

The INT-02 journey now also restores an older witness store after the ride completes, and expects both participants to refuse it. SEC-01 uses floors in its separate containers, but its journey does not restore an old store.

## What this does not do

- **No floor, no detection.** First contact, a reinstall, or restoring every floor together with the witness all accept a coherent older history.
- **Two participants shown different histories do not find out alone.** `compare` proves it from their two floors, but nothing exchanges floors yet.
- **A Market can still withhold everything,** and can deliver a signed command after reporting that it was refused. Steps after confirmation do not expire.
- **A signed status is the witness's word.** Its operator can sign a false view. The participant does not recompute it from the rows.
- **Recovery is not designed.** Floors stop a false history being believed. They do not say who may restart booking, or with what evidence.
- Key rotation is not supported. A new witness key or epoch makes every floor invalid.
- A long absence needs every head since the floor, in one reply. 2,000 heads took 149 ms in a local sample. There is no upper limit yet.
- Heads and the kept conflict hold unsalted digests, and the conflict file holds a full view. Keep both on the participant's device.
- **All tests ran on one machine per run.** This does not close B3, B4, B5 or B6, and does not show that one administrator cannot restore everything.

## For the integration owner

**Depends on Stage 4 and the maintainer:**

1. The maintainer approves `huber.status` version 1 and the floor file format.
2. Stage 4 keeps witness format 4 unchanged, and leaves `crates/int01`, `crates/huber-authority` and `int02` as they are on `main`.
3. Recovery after a rollback (a new epoch, importing open holds) stays out of this change.

**Shared files this branch does not touch. Please apply:**

| File | Change |
|---|---|
| `.github/workflows/ci.yml`, `rust` job | Add `node tests/auth01_floors.mjs` after `node tests/sec02_unsigned.mjs`. Until then it runs by hand |
| ADR index | Row for ADR-019 |
| `ACTIVE_WORK.md`, `ROADMAP.md` | AUTH-01 WP5 in review |
| `SECURITY_BLOCKERS.md`, **after merge only** | B2: detected for participants who keep a floor, in INT-02 and SEC-01. Name the limits above |
| `AUTH01_WITNESS.md`, `AUTH-01.md` | Link here |

**Worth a close look:** a proven conflict does not lock the participant for good (reasons in the ADR), and first contact is trusted.

### Checklist against the final Stage 4 commit

- [ ] Merge `main` into this branch. Expect no conflict in `crates/`. Resolve `int02/` by hand if it changed
- [ ] `retained.sql`, `int02/protocol`, `int02/integrity` and `Cargo.lock` have no diff against `main`
- [ ] `cargo fmt --all --check`, Clippy with warnings denied, `cargo test --locked --workspace`
- [ ] `cargo build --locked -p int01 && node tests/sec02_unsigned.mjs && node tests/auth01_floors.mjs`
- [ ] In `int02`: `node --test sec01/*.test.mjs diagnostics.test.mjs workload/*.test.mjs`
- [ ] Holochain workflow, suite `all`, then suite `workload` with 4 runs
- [ ] INT-01 and GEO-01 browser journeys
- [ ] The maintainer has approved both formats
