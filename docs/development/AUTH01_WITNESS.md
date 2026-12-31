# AUTH-01 WP4 with SEC-02 2c — signed commands at a separate witness

[Witness process](../../crates/int01/src/witness.rs) · [Transaction](../../crates/int01/src/authority/retained.rs) · [Front end](../../int02/sec01/market.mjs) · [Participant signing](../../int02/coordinator/src/lib.rs) · [Decision](../architecture/decisions/ADR-017-separate-witness.md)

A ride command now takes effect only if the participant's own Holochain agent signed those exact bytes. The witness checks this inside the transaction that commits the booking. Whoever runs the Market can delay or drop a command, but cannot make one.

This replaces the `--int02` and `--sec01` workers, which are removed. INT-01 and GEO-01 are unchanged: they have no participant keys, and stay unsigned local simulations of booking.

## Who holds what in SEC-01

| Container | Holds | Can |
|---|---|---|
| Participant | Agent key, TLS key, vault. Marketplace digest and epoch, pinned at setup | Author its own commands |
| Market | TLS key, participants' public certificates | Relay, delay, refuse, read routes |
| Witness | Booking store, clock, receipt key, head key, suspension policy | Decide and commit |

INT-02 runs the same witness as a child process of its single-host bridge.

## What the witness does with a command

1. Takes the write lock, reads its own clock, and verifies the latest head against the rows.
2. Loads participant keys, marketplace and suspensions **from its own committed rows**.
3. Verifies the signature, and that marketplace, participant, key version, role, command ID, epoch and command digest all match.
4. If the ID was already committed, returns the first outcome for the same bytes, or `Conflict`.
5. Refuses expired commands, an old expected head, and suspended participants.
6. Applies the verified command. Commits rows, outcome, signature and signed head together.

Refusals in steps 3 and 5 store nothing, so a forged copy cannot use up a genuine command's ID.

**Only these changes happen without a signature:** a reservation that both parties signed confirms; an offer or reservation expires or is cancelled because the driver's shift lapsed or someone was suspended; a status read extends a shift that its driver opened. None can complete a ride, or release one that was confirmed.

## Run it

[SEC-01](SEC01_IMPLEMENTATION.md) has the full commands. The new step is `fleet.sh found`, once, after all five approvals. It creates the store and refuses if one exists. A restart only opens a store, so a lost one stops the service instead of being replaced.

## Migration

**Start with fresh state. Nothing is converted, deleted or replaced.** Synthetic state is disposable, so no conversion exists.

| Opened with this version | Result |
|---|---|
| Older INT-02 directory | Refused before a conductor starts. Files unchanged |
| Older SEC-01 directory | `fleet.sh init` and `found` refuse it before Docker runs. The Market also refuses to start. Files unchanged |
| A format 2 or 3 database given as the witness store | Refused. File unchanged |
| A witness store given to INT-01 or GEO-01 | Refused. File unchanged |
| A missing or empty witness store | Refused. Only the founding step creates one |

Keep an older directory with the commit that wrote it if its evidence matters. Agreements are still format v2, so any copy a participant holds stays verifiable.

**This is not a migration path for real participants.** Moving a real device, or evidence it already holds, to a new store needs its own decision: who approves the new marketplace, how each participant pins it, and what happens to rides still open. None of that is designed, and B2 and B4 must close first.

## Formats

| Format | Change |
|---|---|
| Store | Format 4. Adds marketplace, key bindings, suspensions and one signature per outcome |
| `huber.outcome` | Version 2 adds `authorship`, a digest of the statement and signature. Version 1 was never written by a running mode |
| `huber.state` | Version 2 covers the new tables |
| `huber.head` version 1, ride agreement v2, DNA | **Unchanged.** The DNA hash is the same before and after |

## Evidence

Synthetic data only.

| Required by the [blocker register](SECURITY_BLOCKERS.md) | Test |
|---|---|
| 1. No signature, the other party's, a stranger's: refused, ride and holds unchanged | `sec02_unsigned.mjs`, nine forgeries of each of the 16 actions, then the genuine one succeeds |
| 2. A signature moved to another ride, revision, role, ID or Market | `sec02_unsigned.mjs`, `completion_needs_the_passengers_own_signature_over_these_exact_bytes` |
| 3. Exact retry and conflict | Both of the above, `an_expired_command_is_refused_but_its_committed_retry_is_answered` |
| 4. Signed before a suspension, delivered after | `suspension_is_committed_survives_restart_and_keeps_confirmed_holds` |
| 5. Suspension comes from committed state | Same test, and `sec02_unsigned.mjs` |
| 6. What time alone can do | `sec02_unsigned.mjs`: a reported ride survives a restart and waiting |
| 6, at every stage after confirmation | `nothing_unsigned_moves_or_releases_a_confirmed_ride`: long delays, lapsed shifts, polling as anyone, every suspension and a restart |
| Older directories are refused untouched | `int02/sec01/fresh.test.mjs`, `stores_are_never_reset_replaced_or_converted` |
| 7. Through participant services and real conductors | Passed on GitHub runners: [INT-02, normal and delayed discovery](https://github.com/ConorTttttt/Huber/actions/runs/53018533284), and [SEC-01 in seven containers, two rides](https://github.com/ConorTttttt/Huber/actions/runs/53019305047). In both, a forged `Acknowledge` left the ride at `Reported`. In SEC-01 it was sent from inside the Market container with its own credentials |

Opening a store re-checks every signature. In one sample, 1,000 commands opened in 0.3 s and each commit took about 5 ms at both 100 and 1,000 commands. The dev profile optimises two cryptography libraries, because without that the same store took 17 s to open.

## What this does not do

- **Rollback is still undetected (B2).** A restored witness store is valid and can fork. Package 5 adds floors that participants keep.
- **One host administrator still controls every container (B3).** The witness's own operator holds the head key and could rewrite ride rows directly. They could not add a command to the history without the participant's key.
- **The Market can misreport.** A participant service recomputes the digest of every fare it is sent, and refuses the whole status if the fare, the agreement and the digest to be signed differ (`int02/sec01/quote.test.mjs`). So nobody is shown one fare and signs another. The rest of a status is still unverified: route, phase, counterparty and the city that picks the £ or € sign. A false one could mislead someone into signing. The signature still names one ride and revision.
- **The Market can keep a driver visible** by polling status after they opened a shift. It cannot accept anything for them.
- **Accepting commits to the fare but not the route.** `Accept` must now name the ride's quote. The route needs GEO-02's later agreement version.
- **Steps after confirmation do not expire,** because they may arrive late from an offline queue. The exact revision limits them. So the Market can hold a signed `Acknowledge`, report a failure, and still deliver it after the passenger signs a `Dispute` at the same revision. Whichever arrives first counts. Replies are not verified by the participant until package 5.
- **No enrolment.** The marketplace names one placeholder approver whose private key is never kept. Suspension stays a file on the witness's host, as it was on the Market's. Who may suspend, and who approves a replacement device, are undecided (D19, D20) and nothing here settles them.
- A participant key cannot be rotated. The store checks for exactly one key each.
- `outcome` proofs are sent 256 heads at a time, but the witness still builds the whole proof first.

## Next

Package 5: participants keep the highest head they verified, and check status against it. REL-01's workload uses the bridge, whose commands must now be signed: use `canonical` from `command.mjs` and the zome's `author`.

## Rollback

1. Stop the witness, the Market and all five participants.
2. Keep the state directory. Do not reuse it.
3. Revert the merge, rebuild, and choose a **new, empty** `INT02_HOME` or `SEC01_HOME`.

**Older code does not protect a newer directory.** It refuses the witness store itself. But it looks for its own `market.sqlite`, does not find one, and creates an empty Market next to the same participants. That Market knows none of their rides or holds. This was reproduced with `main` at `77f4c1b`. No change here can fix code that already exists, so step 3 is required.
