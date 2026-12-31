# SEC-02 package 2a — signed participant statements

[Crate](../../crates/huber-statements/src/lib.rs) · [Vector generator](../../crates/huber-statements/vectors/vectors.mjs) · Design: [SEC-02 package 1, PR #28](https://github.com/ConorTttttt/Huber/pull/28), read at `0eb9f66` · Heads: [AUTH-01 package 3, PR #27](https://github.com/ConorTttttt/Huber/pull/27), read at `f2ff4b3`

Status: command authorship is enforced by the [witness](AUTH01_WITNESS.md). No running mode uses the enrolment, device or suspension statements yet. This page records package 2a as it was reviewed.

A successful check means: the key bound to this participant signed these exact bytes, for this marketplace, role and key version. It does not mean the ride changed, that the message is new, or that the key is kept on an independent device.

## What is implemented

| Statement | Status | Checked signatures |
|---|---|---|
| Ride command authorship | Policy-independent | Agent |
| Enrolment, joining | [ADR-015](https://github.com/ConorTttttt/Huber/blob/0eb9f66/docs/architecture/decisions/ADR-015-enrolment-rules.md) rules 1 and 2 | Agent, device, and recovery if named |
| Succession **request** (enrolment with purpose `succeed`) | Policy-independent. Grants nothing | Same as joining |
| Founding genesis, roster and approval policy | Policy-independent. Only the rule "one approver admits" is accepted | None. Compared by digest |
| Admission | ADR-015 rule 1 | One approver with the `enrol` duty, if the policy has that rule |
| Certificate renewal | ADR-015 rule 3 | Agent, old device, new device |
| Certificate replacement | Proposed in the design (D20). Refused unless the policy has a rule for it | Agent, new device, one approver with the `enrol` duty |
| Suspension | Proposed in the design | Agent, recovery key or any approver |
| Succession **approval**, adjudication | **Provisional**, behind the `provisional` feature, off by default | Lists genuine approvers. Never says they are enough |
| Market endpoint, testimony, vault archive | **Provisional**, format only | None |

Absent on purpose: reinstatement (D5), `EndedSafely` (D3), roster replacement, approval thresholds above one (D2, D5) and any release of a hold.

## Differences from the design

The design is a proposal until this package freezes it. All 13 of its example statements, both signatures and the comparison code are reproduced exactly from commit `0eb9f66`. That commit already includes points 1 and 5 and the founding policy below. The other points were unspecified or are limits set here:

1. **`huber.command` has two more fields, `role` and `id`,** after `agent_version`. The brief for this package requires role and command ID to be bound. Both were only implied through the digest and the authority's records. The six-field form is refused.
2. **Command IDs must name their owner:** `<actor>-<uuid>`, or `retain-<actor>-<agreement digest>`. Only [market.mjs](../../int02/sec01/market.mjs) checks this today, and the authority does not. Outcomes share one ID space, so without the check a participant could commit the other's retention ID first. The real acknowledgement would then get `Conflict` permanently and both people would stay held.
3. **The Market operator cannot sign a suspension.** The design proposes a roster member whose only duty is `suspend`, and that is an open decision (D19). A roster using that duty is refused until it is decided.
4. **Suspension reasons** are `reported-lost`, `reported-stolen` and `unexplained-activity`. The design has one example and no list.
5. **A replacement must have `overlap_until` 0,** so an exposed device key gets no grace period.
6. **Limits:** 4,096 bytes per statement or command, 8,192 per envelope, 16 roster members, duties in the order enrol, resolve, succeed, roster.
7. **Device certificates must hold an Ed25519 key,** as SEC-01 creates them. The key is read from the certificate, so the fingerprint and key cannot be swapped separately.

### Founding approval policy

An external review found that a first roster could name any approval policy, because the genesis covered only its members. That was correct. Now:

- `huber.genesis` has a `policy` field after `members`, so the marketplace digest covers both.
- `huber.policy` lists rules: action, extra evidence, approvals and organisations. `Marketplace::pinned` takes its text and requires the digest to match the roster, and for the first roster also the genesis.
- An action without a rule is refused. A rule asking for more than one approval is also refused, because these envelopes carry one.
- Ordinary builds know only `admit` and `replace-device`. They refuse a policy naming any undecided action.

## How verification works

The caller supplies what it already trusts: pinned genesis, roster and policy, the participant's current binding, issued challenge, expected sequence, epoch and time. None of these is taken from the message.

- **One encoding.** Text is parsed strictly, encoded again and compared. Whitespace, reordered, duplicate or unknown fields, uppercase hex, `2.0` and escaped characters are all refused, even when correctly signed.
- **Strict Ed25519.** Unreduced scalars, small-order points and second spellings of a key are refused.
- **Separate lines.** Participants sign `["huber.proof",1,signer,D]` and approvers `["huber.approve",1,domain,D]`. Neither matches v2 agreement, AUTH-01 head or session messages. A device key signs only as `device`, and no function accepts that for a command.
- **One actor per key.** A command needs the bound agent key, the bound role, a matching `actor` and an action that role may take.
- **Admission checks both expiries,** its own and the enrolment's, because an enrolment may be verified long before it is admitted.
- **`Expired` is reported last,** only when everything else is genuine. That lets the authority answer an exact retry with its stored outcome.

The caller must still do these:

| Check | Why the library cannot |
|---|---|
| A challenge, sequence or command ID takes effect once | It has no storage |
| Revision, phase, holds and the 90-second upper limit on expiry | Booking rules |
| Participant is not suspended, binding and roster are current | Retained state |
| Agent and device keys were never bound before. Pass every participant key as `barred` | Retained state |
| The old certificate is still valid at renewal, and the overlap is within policy | Clock and policy |

## Integration handoff

### AUTH-01 package 4: where signatures must be enforced

**Inside the witness process, in the transaction that commits**, before anything is written. Not in `market.mjs`, `agent.mjs` or the bridge. A check there can be skipped by whoever runs the Market. TLS identity, the suspension list passed in by the Market and the `actor` field are not evidence of consent.

Extend `Submission` with the `statement` and `signature` text of `SignedCommand`. Its `command`, `id` and `digest` stay as they are. Then, under the write lock:

1. Verify the latest head and load bindings, roster, policy and standing from **retained** rows.
2. Call `SignedCommand::verify` with the binding for the statement's participant.
3. Any error except `Expired`: return `Rejected` and store nothing. If refusals were stored, a forged copy could use up a genuine command's ID.
4. Look up the command ID. Same digest: return the original outcome, even if step 2 said `Expired`. Different digest: `Conflict`.
5. If step 2 said `Expired`, refuse now. Then check the expected head and standing.
6. Apply the **returned** `RideCommand`, never a second copy of its fields.
7. Commit rows, outcome, head, statement and signature together. Bind the signature into the head's history, so it can be audited later.

The retained digest must also cover bindings by key version, standing, roster, policy and used challenges. The current `pin` over five fixed keys has to be replaced, as PR #28 notes.

### SEC-02 package 2c: signing on the participant's side

- Add one coordinator function that takes the command text and statement text, parses both with this crate, checks the action was requested by the local user, and signs only `CommandAuthorship::proof(Agent)`. Never expose a function that signs arbitrary text, and do not reuse `session`: its message names no marketplace.
- Sign in the participant's own service after its session check. For queued offline steps, sign each with the revision it was queued at.
- Replace `Command` in `crates/int01` with `RideCommand`, so there is one definition.
- Cover `Available` and `Away` too, or record why the session is enough. Status reads currently extend a driver's availability without a signature.
- `Accept` does not commit to a fare or route. The client already sends `quote_digest`, but the Market ignores it for `Accept`. Compare it with the ride's quote. The later v2 consent covers the quote but not the route.
- Post-confirmation steps have no enforced expiry today, because they may arrive late from an offline queue. Only the revision limits them. Decide whether that stays.
- Tests to turn on: CM-01 to CM-05, TH-02 and TH-04. CM-01 must send each of the 14 actions other than `Sign` and `Retain` unsigned, straight to the authority.

Merge 2c together with AUTH-01 package 4. Enforcing signatures in today's Market process would leave the operator able to edit the store directly.

**Joining the root workspace:** delete the `[workspace]` table and `Cargo.lock` in the crate, add the member to the root manifest, and move the CI steps. Kept apart now because PR #27 also changes the root manifest and lock. The dependency on `ed25519-dalek` is pinned to the same 2.2.0.

### What stays possible after both

The operator can still delay, reorder within the rules, withhold or refuse messages, and see routes. A stolen unlocked device still signs genuinely. A restored witness is not detected before AUTH-01 package 5.

## R05B compatibility: live tracking

Research input: R05B sections 8 and 14, on branch [`research/r05-r05b-reports-20261231`](https://github.com/ConorTttttt/Huber/tree/research/r05-r05b-reports-20261231). Proposal only. No tracking type or encryption is in this package.

A tracking grant needs to name a participant without knowing how booking works. Use this reference, taken from a verified `Binding`:

```text
subject = marketplace, participant, agent_version, role, agent
```

**Three separate proofs.** R05B's `RideLocationGrant` should not carry all of them.

| Question | Evidence | Signed by |
|---|---|---|
| May this ride be tracked now? | Grant: ride, tracking epoch, short expiry | Market or witness |
| Is this the same party who agreed to the ride? | A new statement, for example `huber.track`, over the one-ride encryption key | Participant's agent key, as `["huber.proof",1,"agent",D]` |
| May this connection use the channel? | Proof of a one-ride channel key named in the grant | That channel key |

Suggested `huber.track` fields: marketplace, participant, agent_version, role, agreement (v2 terms digest), channel, tracking_epoch, ephemeral X25519 key, challenge, expiry.

Points in R05B to change before RT-01 uses them:

| R05B proposal | Problem | Use instead |
|---|---|---|
| Transcript joined as `"huber-rt01-eph-v1" \|\| market_id \|\| ride_id …` | Joined variable-length text is ambiguous | A canonical statement and its digest |
| `market_id` such as `uk-lancaster-beta` | Not unique, like market number 1 | Marketplace digest |
| Grant contains both agent keys and the ride ID, and the relay verifies it | The relay can link a person across rides, which defeats the random channel ID | Give the relay only the channel, epoch, expiry, direction and channel key |
| Relay accepts whoever presents a grant | A copied grant works until it expires or is revoked | Challenge the channel key on connection |
| Grant bound to one `booking_revision` | Every ride step changes the revision | A tracking epoch that changes only on device change or revocation |
| Peer key taken from the grant | A dishonest Market could name its own key | The key in the **v2 agreement** both parties signed |

**Session.** A driver shift can be opened by a statement naming marketplace, participant, agent version, device fingerprint, shift number and a one-use challenge, signed by the agent key. Later presence updates can rely on that session. Neither a session, a presence update nor a tracking grant is ever consent to a ride step.

**After succession,** the v2 agreement names the old key, so a successor cannot join that ride's tracking. This matches the design's proposal (D10) that a successor may only read and give statements.

RT-01 can depend on this crate for `Hash`, `Key`, `Role`, `Binding` and signature lines. It does not need `huber-core` or `int01`.

## Evidence

Run on 2026-12-31, on one Linux machine with synthetic keys.

| Check | Result |
|---|---|
| Vectors built and signed by Node, checked in Rust | 34 accepted, 158 refused, each for its stated reason |
| Rust builds the same command and signature as Node | Identical bytes |
| Published design examples, made in Python | All 13 statements, 2 signatures and the comparison code match |
| Real `int01` binary journals the same command bytes and digest | 17 commands. `Retain` is not journalled when refused, so its bytes were only parsed |
| Changed command and statement bytes, every signature bit | All refused |
| Replay against a small in-test ledger | One effect. A forged copy does not use up the ID |
| Formatting, Clippy with warnings denied, build without provisional formats, WebAssembly build | Pass |

```sh
node crates/huber-statements/vectors/vectors.mjs
(cd crates/huber-statements && cargo test --locked --all-features && cargo test --locked)
cargo test --locked -p int01 --bin int01 verified_commands_keep_their_exact_bytes
```

| Requirement | Where |
|---|---|
| Wrong ride, role, market, key, expiry, replay, cross-domain | `vectors/v1.json`, named cases |
| EN-02 to EN-06, EN-08 to EN-10, EN-13, EN-14 at message level | `enrol` and `admit` cases, `statement:` cases |
| EN-15, EN-16 (founding policy) | `pin` cases, `policy` cases under `admit` and `device` |
| EN-17 (enrolment expires before admission) | `an_admission_cannot_outlive_its_enrolment` |
| CM-02 to CM-05 at message level | `command` cases |

**Not shown:** conductors, containers, separate hosts or devices were not used. The WebAssembly build was not run inside a zome. No outside cryptographer has reviewed the crate. EN-01, EN-07, EN-11, EN-12 and CM-01 need the authority or participant software.

## Rollback

Delete the crate, its workflow and this page. Nothing depends on them.
