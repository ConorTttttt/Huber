# Security blocker register

2026-12-31, checked again on 2027-01-01 for [stage 4](INTEGRATION_ROUND_2_STAGE_4.md) with no change of status. Checked against the running code, not only the documents. Synthetic data on test machines. This is not a security audit.

**No independent participant, real person or real location may use Huber while B2, B3 or B4 is open.** They are acceptable only for today's single-host synthetic modes.

| ID | Blocker | Status | Closed by |
|---|---|---|---|
| **B1** | Whoever runs the Market can act for a passenger or driver, because most ride commands carry no participant signature | **Fixed on `main` for the integrated synthetic command paths** (INT-02 and SEC-01), 2026-12-31, by [#41](https://github.com/ConorTttttt/Huber/pull/41) | SEC-02 package 2c with AUTH-01 package 4 |
| **B2** | Restoring an older Market database is not detected and can fork booking history | **Open.** The witness signs its history but **does not** detect this. Participants keep no floor yet | AUTH-01 package 5: history floors held by participants. [Plan and limits](NEXT_PACKAGES.md#auth-01-package-5) |
| **B3** | One host administrator can read every participant's keys. Containers on one host are not independent custody. The same administrator controls the witness | **Open** | SEC-02 package 2b on two hosts with separate administrators |
| **B4** | A lost signing identity cannot be recovered, and a stuck ride has no authorised release | **Open.** Neither the recovery and adjudication policy nor its code exists | SEC-02 packages 4 and 5, after policy decisions |
| **B5** | Every passenger receives exact driver coordinates before booking | **Open.** Synthetic places only | GEO-03 |
| **B6** | R05B's live-tracking design has unresolved security gaps | **Open.** Nothing is encrypted or connected | [RT-01](specs/RT-01.md#required-before-each-step), before encryption code |

## B1: unsigned ride commands

**Before.** The Market accepted 14 of 16 ride commands with no participant signature. An unsigned passenger `Acknowledge` completed a ride and released both holds, and another passenger could then book the driver. Suspension was a value the host supplied on each line, so leaving it out lifted it. This was reproduced on `main` at `0cc1a2e`.

**Now.** The [witness](AUTH01_WITNESS.md) refuses all 16 without the participant's own signature, and reads suspension from its own committed rows. The Market holds no booking store and no signing key.

**What fixed means here.** The attack regression passed on `main` at `7e1fec8`, and the same attacks failed through real conductors and separate containers. INT-01 and GEO-01 still accept unsigned commands by design: they are local simulations with no participant keys. An [independent review](INTEGRATION_ROUND_2_STAGE_2.md#security-review-of-41) found no path around the signature. It is not an external audit.

**What B1 never covered.** One administrator still controls every container (B3), a restored store is still not detected (B2), and the Market can still withhold or misreport.

**Evidence.** `cargo build --locked -p int01 && node tests/sec02_unsigned.mjs` drives the real witness as the Market host would. It fails if any command is accepted unsigned.

### Tests that closed it

[Where each one is](AUTH01_WITNESS.md#evidence):

1. Each party command with no signature, the other party's signature, and a stranger's signature: refused, with the ride and both holds unchanged.
2. A valid signature reused for another ride, revision, role, command ID or Market: refused.
3. An exact retry returns the first outcome. The same ID with different content is a conflict.
4. A signature made before a key was revoked or a participant suspended: refused after it.
5. Suspension comes from committed state. A host that leaves it out changes nothing.
6. Commands from the Market itself, such as expiry, are listed by name. They can never complete a ride or release a started one.
7. The same tests through the participant service and real conductors, not only the worker.

## Other guarantees checked

| Guarantee | Result | Evidence |
|---|---|---|
| One active ride for each driver and passenger | Holds | Seeded schedules, unique constraints and contention tests, on combined code |
| Exact retries return the first outcome | Holds | Rust and browser tests |
| Format 2 and format 3 stores refuse each other | Holds | #27 tests both directions, by version and exact schema |
| Signed head detects tampering | Holds for edits and gaps, **not for a restored older file** | #27 has a test that shows this limit |
| v2 signed bytes unchanged | Holds | `int02_protocol` vector, and the same vector through the mobile library |
| Receipts match on both parties' conductors | Holds in the runs listed | [Test evidence](STABILISATION_REPORT.md#test-evidence) |
| **GPS and live tracking** | **Not implemented**, so nothing here secures them. B5 and B6 come first | [GEO-03](specs/GEO-03.md), [RT-01](specs/RT-01.md) |
| No position in public Holochain data | Holds by design and sampling. The one entry type is private and holds a salted digest | Zome source, INT-02 inspection. Sampling is not proof |
| No claim of independent custody | Documents are accurate. #28 and #29 state the limits | Read in review |

## Lower severity

- **Fixed by #39 and #27:** the booking clock was read before the database lock was held, so a writer that waited could judge an expiring offer with an old time.
- **The DNA hash depends on where it was built.** The same integrity source gives `uhC0k5iA…` on development machines and `uhC0k9sF…` on GitHub. Changing only Cargo's directory changed the compiled zome, because it contains file paths. Two parties who each build from source would join different networks. Distribute one built file for now. SEC-02's rule that participants run a reproducible build (ADR-015 in #28) needs path-independent builds first, and fixing that changes the DNA hash once.
- A Market database does not record its city. See the [Valencia record](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25).
- `Point`, `Presence` and `Candidate` in `crates/int01` print exact coordinates through `Debug`. Harmless for synthetic places. Remove before GEO-03 uses real positions.
- The geospatial types in `crates/huber-geo` print positions and address labels through `Debug`. Nothing in the application uses them yet. Remove before WP4b.
- A provider running another map or graph build under the same version is not detected. [Adapter limits](GEO02_WP04A_ADAPTERS.md#known-limits).
- The map background loads from a third party, which can see the area a user views. Self-host tiles before any real address.
- Presence sequence checks live in memory and are lost on restart.
- #27 hashes whole tables on each commit and the whole history when opened. Correct, but it will slow down as history grows. [Measured in package 4](AUTH01_WITNESS.md#evidence).
