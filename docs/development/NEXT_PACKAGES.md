# The next two packages: history floors, then road quotes

2027-01-01. **Plan only.** It orders AUTH-01 package 5 (WP5) and GEO-02 package 4b (WP4b), which both touch the [witness](AUTH01_WITNESS.md). Designs: [AUTH-01](specs/AUTH-01.md) and the [WP4b plan](GEO02_WP04B_PLAN.md).

**WP5 goes first and should not change the witness's store.** Reading the code shows that it does not need to, which corrects stage 3's note that both packages need a new store format. WP4b then makes the one change, to format 5.

```mermaid
flowchart LR
  A["WP5a: verified replies and floors. No store change"] --> B["WP5b: stop and recover. Needs approval"]
  A --> C["WP4b B and C: route rules, quote service. No store change"]
  C --> D["WP4b D: store format 5. City, accepted quotes"]
  A --> D
  B -.->|"if approved by then, same format"| D
```

## AUTH-01 package 5

### What is missing today

The witness already signs a head for each commit, answers `head`, `outcome` and `links`, and can prove that one head follows another. Participants never see it: `front()` in `int02/authority.mjs` keeps only the plain result, and `status` is not signed at all.

### Design

| Need | Plan | Store change |
|---|---|---|
| Keep the highest verified head | Each participant service stores marketplace, epoch, key version, sequence, digest and the signed head, on its own storage. It writes to a new file and renames it, and only ever moves forward | None at the witness |
| Detect an older store | Every reply carries the current head, signed over the participant's own nonce. Lower than the floor: refuse. Higher: fetch `links` and verify each step from floor to head. Equal sequence with another digest: fork | None. `history` and `links` exist |
| Verify an outcome | Pass the witness's receipt or `Evidence` through unchanged, and check it in the participant service against the command it signed | None |
| Verify current status | A new signed document, for example `huber.status` version 1: marketplace, actor, nonce, head, and a digest of the exact view sent. The witness signs it with its head key | None. It is computed from existing rows |
| Help others detect it | A floor is a head that the witness itself signed. Any participant can show it to the witness or to another participant, with no new signature. A witness shown a later head than its own, under its own key, must stop | None. Running after a restart needs the evidence shown again, or WP5b |
| Two participants shown different histories | Each compares its floor with the other's. The first point where the digests differ is the proof. Without an exchange, neither can tell | None |

`huber.head` version 1, signed commands, agreement v2 and the DNA stay as they are. `huber.status` is a new signed format, so **the maintainer must approve it before it is merged**.

### Replies a participant must tell apart

| Reply | Meaning | Action |
|---|---|---|
| Valid, at or after the floor, linked | Current for this nonce | Advance the floor, then show the result |
| No reply, or the relay refuses | Unavailable or withheld. **These cannot be told apart** | No new booking. Keep the floor and the last verified view, marked old. Only today's offline steps |
| Valid signature, older than the floor | Restored store, or a replayed reply if the nonce is wrong | Stop. Keep the evidence |
| Same sequence, other digest, or links that do not reach the floor | Fork | Stop. Keep both heads |
| Bad signature, key, epoch or marketplace | Not this witness | Refuse |

**No failure releases a hold or ends a ride.** Verification decides what a participant believes, not what is booked.

### Lost floors

| Case | Behaviour |
|---|---|
| Restart | The floor is on disk. A missing or damaged file is an error, not a first start |
| Reinstall, or device replaced | The floor is gone. An operator step must say so. Seed it from an encrypted backup, another device, or the other party of a signed ride. With none of these, the first head is accepted **unverified** and shown as such |
| Whole device restored from a backup | The floor moves back too. The next contact with any newer floor shows it |

### After a rollback is found

Detection is WP5a. Resuming is WP5b and needs a decision, because resuming wrongly is how a driver gets booked twice.

1. Stop new bookings. Never continue on the older file.
2. If the newer store or a copy of it exists, return to it. Every floor must link to it.
3. If it is gone, a new history starts under a **higher epoch**. Before it accepts a booking, it must import every open hold that any participant can prove with a signed agreement or receipt, and hold anyone it cannot account for.
4. An open ride that nobody can prove needs adjudication. That is B4 and is not designed.

### What it will not do

- **If nobody kept a newer head, a rollback stays invisible.** Keep the negative control test that shows this.
- It does not close B3: one administrator can restore the witness and every floor together.
- It cannot force a silent relay to answer.

## GEO-02 package 4b

The stage 3 design stands:

1. A quote service, in its own process, gets a checked route from the providers.
2. It sends the finished quote to the witness on a private, authenticated channel, before any booking.
3. The witness keeps the quote.
4. The participant signs a `Request` that holds the two place tokens and the fare digest.
5. In the transaction that reserves the driver, the witness checks passenger, tokens, digest, price, expiry by its own clock, and single use.
6. The Market relay never supplies, sees or changes a route, distance or price.
7. The witness calls no provider, least of all under its write lock.

### What the code adds to that plan

| Finding | Consequence |
|---|---|
| `state_digest` covers every mutable row, and no row may change without a new head | Adding and expiring unused quotes in those tables would append a head each time. Keep unused quotes in the witness's memory. Store a quote's facts only when a booking uses it, in the same transaction |
| A digest in permanent history cannot be deleted | Keep the two exact points out of the digest, the outcome and the history. Hold them in a separate table that can be emptied. Even a digest of a position can be guessed, so do not store one without a random salt |
| `RideCommand` already carries `route: [String; 2]` and `quote_digest` | **No new signed command.** Two random tokens identify the quote |
| `participant.mjs` and `market.mjs` accept only places that match `lan-[a-z-]+` | Tokens and Valencia names need this changed in both, with tests |
| The witness's only channel is its host's pipe, and its host also serves the Market | The quote channel needs its own identity. A Market certificate must not be able to deliver a quote |
| A restart loses unused quotes | The passenger asks again. No fare survives that the witness cannot check |

### City

Neither store records its city. A Lancaster ride opens under `HUBER_CITY=paris` with no warning.

- **Witness store:** add a city name and a digest of its area, places and price sheet, written at founding and bound into the head through `state_digest`. Opening with another city is refused.
- **Local Market store (format 2):** the same field and check. Its next format must have a different number from the witness's.
- **Lancaster stays the default until both are merged and tested.** Changing the default is a separate pull request.

## Store formats

| Number | Store | State |
|---|---|---|
| 2 | Local Market | In use |
| 3 | In-process history, AUTH-01 package 3 | Never written by a running mode. Do not reuse |
| 4 | Witness | In use. **Frozen: any schema change takes a new number** |
| 5 | Witness with city and accepted quotes | Reserved for WP4b D. WP5b's recovery fields join it only if approved before D starts |
| 6 | Local Market with city and quotes | Reserved for WP4b D |

Rules that keep the packages from colliding:

1. **One open pull request at a time may change a store.** AUTH-01 owns both schemas. WP4b sends its table to that owner and does not edit `retained.sql` on its own branch.
2. Opening compares the version **and the exact schema text**, so two branches that both claim a number refuse each other's files instead of misreading them.
3. Nothing is converted. Each new format starts from fresh synthetic state, and older files are refused unchanged. Converting real data is not authorised.
4. Do not add tables or columns for a later package. An unused field would freeze a design that nobody has tested.
5. WP5's status document signs the exact view, so the quote fields that WP4b adds need no second status format.
6. Floors name the marketplace. A new store is a new marketplace, so an old floor is refused as "another marketplace" and not reported as a rollback.

## Before WP4b can finish

| Prerequisite | Proposal | Decided by |
|---|---|---|
| Fare rule | Cheapest route within 15% of the fastest time. It never costs more than the fastest | **Maintainer** |
| Quote lifetime | 120 seconds by the witness's clock | **Maintainer** |
| How long the two points are kept | Until the ride ends, for synthetic data. Real use stays open (Q26) | **Maintainer** |
| Provider and data version on each quote | Provider and version, map file SHA-256 and **graph build name**. Valhalla's own version does not change when its build rules do | AUTH-01 and GEO-02 owners |
| Quote service identity | Its own key or certificate, pinned when the store is founded | AUTH-01 owner, maintainer review |
| Kept map and address files | [Lasting storage](../../infra/geo-experimental/provenance.md#keeping-the-files) | **Maintainer** |

## Decisions for the maintainer

1. Approve the signed status format, `huber.status` version 1 (WP5a).
2. Who may restart booking after a rollback, and with what evidence (WP5b).
3. The fare rule, quote lifetime and point retention above.
4. Start of WP4b D, and format 5.

WP5a and WP4b's packages B and C can be built before 2 to 4 are settled.
