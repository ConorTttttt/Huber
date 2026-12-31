# Security blocker register

2026-12-31. Checked against the running code, not only the documents. Synthetic data on test machines. This is not a security audit.

**No independent participant, real person or real location may use Huber while B1 to B4 are open.** They are acceptable only for today's single-host synthetic modes.

| ID | Blocker | Status | Closed by |
|---|---|---|---|
| **B1** | Whoever runs the Market can act for a passenger or driver, because most ride commands carry no participant signature | **Reproduced** on `main` and on the combined branches | SEC-02 package 2c with AUTH-01 package 4 |
| **B2** | Restoring an older Market database is not detected and can fork booking history | Known. #27 adds signed history but **does not** detect this | AUTH-01 packages 4 and 5 |
| **B3** | One host administrator can read every participant's keys. Containers on one host are not independent custody | Known | SEC-02 package 2b on two hosts with separate administrators |
| **B4** | A lost signing identity cannot be recovered, and a stuck ride has no authorised release | Known. Design in #28 | SEC-02 packages 4 and 5, after policy decisions |
| **B5** | Every passenger receives exact driver coordinates before booking | Known. Synthetic places only | GEO-03 |
| **B6** | R05B's live-tracking design has unresolved security gaps | Found in this review | [RT-01](specs/RT-01.md#required-before-each-step), before encryption code |

## B1: unsigned ride commands

The Market worker reads commands from its host. It checks a participant signature on two of them only.

| Command | Without a valid participant signature |
|---|---|
| `Sign`, `Retain` | **Refused** |
| `Request`, `Accept`, `Decline`, `Cancel` | Accepted |
| `Available`, `Away` | Accepted |
| `Verify`, `Approach`, `Arrive`, `Start`, `Progress` | Accepted |
| `Report`, `Acknowledge` | Accepted. **An unsigned passenger `Acknowledge` moved a ride to Completed and released both holds** |
| `Dispute` | Accepted. Both holds stay |

**Demonstrated consequence.** After that forged completion, another passenger could book the same driver. Suspension is also only a value the host supplies on each line, so leaving it out lifts it.

**What still holds.** A ride cannot be confirmed without both parties' real signatures. An outsider without a pinned certificate cannot send these commands in SEC-01. This is power held by the operator, not an outside attack.

**Evidence.** `cargo build --locked -p int01 && node tests/sec02_unsigned.mjs` drives the real worker with synthetic keys and a throwaway database. It passes while the gap exists and **fails if the set of unsigned commands changes**. #28 reached the same conclusion separately.

### Tests required to close it

When package 2c lands, change that script so every party command must be refused, and add:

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
| No position in public Holochain data | Holds by design and sampling. The one entry type is private and holds a salted digest | Zome source, INT-02 inspection. Sampling is not proof |
| No claim of independent custody | Documents are accurate. #28 and #29 state the limits | Read in review |

## Lower severity

- **The booking clock is read before the database lock is held**, on `main` and in #27. A writer that waits could judge an expiring offer with an old time. The fix for #27 is with its owner. The path on `main` needs the same one.
- **SEC-02's founding approval policy is not fixed by the marketplace identity** in #28 and #35. Close this before enrolling anyone.
- **The DNA hash depends on where it was built.** The same integrity source gives `uhC0k5iA…` on development machines and `uhC0k9sF…` on GitHub. Changing only Cargo's directory changed the compiled zome, because it contains file paths. Two parties who each build from source would join different networks. Distribute one built file for now. SEC-02's rule that participants run a reproducible build (ADR-015 in #28) needs path-independent builds first, and fixing that changes the DNA hash once.
- A Market database does not record its city. See the [Valencia record](VALENCIA_GEOGRAPHY.md#the-paris-demo-in-25).
- `Point`, `Presence` and `Candidate` in `crates/int01` print exact coordinates through `Debug`. Harmless for synthetic places. Remove before GEO-03 uses real positions.
- Presence sequence checks live in memory and are lost on restart.
- #27 hashes whole tables on each commit and the whole history when opened. Correct, but it will slow down as history grows. Measure before package 4.
