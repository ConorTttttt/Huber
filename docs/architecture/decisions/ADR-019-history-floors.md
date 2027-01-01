# ADR-019 — Participants keep a floor of verified history

Status: Proposed for AUTH-01 WP5 review
Date: 2027-01-01

## Context

The [witness](ADR-017-separate-witness.md) signs every commit, but a store restored from an older copy signs just as validly. The participant services never saw that evidence: the Market reduced it to a plain result, and a ride's status was not signed at all.

## Decision

- Each participant service keeps one floor: the highest head it has verified, with the line the witness signed over it and the key pinned at setup.
- Every answer must be signed for the participant's own nonce and must link, head by head, from the floor to the head it names. The floor is stored before the answer is used.
- A status is signed by the witness as `huber.status` version 1, over the exact view and its head. This is a **new signed format and needs the maintainer's approval**.
- A floor is created once, at setup. A missing or damaged one stops the participant.
- Only answers backed by the witness's signature count as conflicts. What a relay can cause is named differently.
- The witness's store stays at format 4.

## Alternatives

- **Compare sequence numbers.** A restored store outgrows the floor within a few commits and then looks newer.
- **Keep the floor in the SQLCipher vault.** Its backup and restore commands would bring back an older floor, and the rules would be split between Python and Rust.
- **Check in JavaScript.** It would be a second implementation of the signed formats.
- **Stop for good after one conflict.** Nobody is authorised to clear such a stop (B4). Each false answer is refused, the evidence is kept, and a witness that returns to the true history is believed again.
- **Have the witness sign refusals.** It would not help. A relay can deliver the same command after a signed refusal.

## Consequences

Each verified status took about 10 ms longer in a local sample. A participant with no floor still accepts a coherent older history. Two participants shown different histories find out only if they compare.

## Gate

Approval of `huber.status` version 1 and the floor file before merge. Resuming after a rollback is a separate decision.
