# MAIN-01 independent code review

Reviewed 2026-12-23 at SEC-01 `d7ecc91`, then corrected on `claude/main01-consolidation`. Scope: `crates/`, `int02/`, `tests/`, the booking path in `src/`, manifests, and documentation claims. The simulation adapter and large presentational components were checked for misleading claims, not line by line.

This is a code review with local tests. It is not a security audit and does not establish production security.

**Critical** means exploitable or data-losing within the supported local modes. **High** breaks a core guarantee or blocks any real use. **Medium** is a weakness with limited reach today. **Low** is hygiene.

## Summary

No Critical finding within the supported synthetic, single-host modes. One High defect was found and fixed. Three High limitations were already documented and remain open. They would be Critical in any deployment with real people.

## High

| ID | Finding | Outcome |
|---|---|---|
| H1 | **A racing suspension could strand a ride forever.** Participants acknowledge retention with a deterministic command ID, `retain-<slot>-<digest>`. If the other party was suspended between the status read and that command, the Market rejected it and stored the rejection as that ID's permanent outcome. After resume, every retry replayed the rejection, so the ride stayed in Recording with both holds. The existing contract test covered the adapter's deferral, not the race. | **Fixed** in `crates/int01/src/main.rs`. Rejected `Retain` commands are no longer journaled. Successful ones still are. The new test fails on the old code. |
| H2 | Restoring an old copy of the whole Market store is undetectable and can fork booking history. Reproduced in the HC-03 and HC-04 labs. The application has no defence. | Open. AUTH-01 |
| H3 | One host administrator can read every participant's keys and impersonate all of them. Containers separate mistakes, not a hostile operator. | Open. SEC-02 |
| H4 | A lost Holochain signing identity cannot be recovered, and a permanently lost participant leaves both holds in place with no authorised way to release them. | Open. SEC-02 |

## Medium

| ID | Finding | Outcome |
|---|---|---|
| M1 | `?int01=9` or `?geo01=9` (unknown actor) silently showed the full simulation. The Holochain modes already stopped. | **Fixed.** All named modes stop. Browser assertion added. |
| M2 | The simulated receipt was titled "Verified Peer Receipt (RAVE)" and fare shares said "Accepted · Signed". Nothing was verified or signed. | **Fixed.** Both now say simulated. |
| M3 | The `exact_bytes` protocol test never pinned any bytes. Reordering a field would have passed and made every retained agreement unverifiable. | **Fixed.** Vector produced independently in Python. |
| M4 | Exclusivity tests were short hand-written schedules. | **Fixed.** Seeded schedules recompute overlap from ride state. Confirmed to fail when both guards are disabled. |
| M5 | No CI and no compiler pin. | **Fixed.** `ci.yml`, `rust-toolchain.toml`. |
| M6 | The rule for which phases hold a driver exists twice. `huber-core` excludes `Disputed`; `State::busy` in `int01` includes it. The composed behaviour is correct and tested, but core used alone would release a disputed driver. | Open. Unify in AUTH-01, because it changes core semantics. |
| M7 | The Market database is plaintext and keeps routes, signatures and a snapshot per command with no retention limit. | Open. AUTH-01. Synthetic data only. |
| M8 | Any passenger can read exact candidate coordinates before booking. Harmless for fixed synthetic places, unacceptable for real drivers. | Open. Gate on GEO-03 |
| M9 | Signed terms bind the quote, parties and reservation, not the route. All routes share one fixed fare, so an agreement cannot prove the destination. | Open, documented in the protocol. Needs a v3 format with GEO-02 |
| M10 | SQLite lock errors and closed connections recur in conductor logs. No run lost a receipt. | Open. REL-01 |

## Low

- Participant and Market TLS certificates last seven days and nothing renews them. Participants have `fleet.sh replace`. The Market has no equivalent command.
- A SEC-01 session ends five minutes after pairing regardless of activity, so a longer ride needs another pairing.
- Holochain 0.7.2 exits when the kernel has IPv6 disabled. See the [workaround](MAIN01_INTEGRATION.md#ipv6-disabled-hosts).
- Anyone holding the network seed can join the DNA. There is no membership proof. Payloads stay private; peer metadata does not.
- `int01` has no authentication and its outcome lookup is not scoped to an actor. This matches its documented trusted-actor model. Never expose port 4317.
- `bun run dev` listens on all interfaces. Use the explicit loopback command on shared networks.
- `@google/genai`, `express`, `dotenv`, `leaflet` and `autoprefixer` are declared but never imported. Left alone to keep the lockfile unchanged.
- The INT-02 and SEC-01 adapter stores its test canary strings inside each vault record.
- ~~`package.json` still uses the template name `react-example`.~~ Fixed in MAIN-02.

## Future improvement

- The Market rewrites its whole JSON state on each change. Fine for a handful of rides; replace it with rows during AUTH-01.
- `Terms::parse` fixes revision 5, which ties the wire format to today's state machine.

## Checked and found sound

- **Exclusivity.** Every command runs in one immediate SQLite transaction. Failed commands discard all staged changes. The clock advances before the command, so expired reservations cannot confirm.
- **Idempotency.** Same ID and body returns the stored outcome. Same ID with a different body returns Conflict.
- **Signatures.** Strict Ed25519 verification, role-separated messages, exact canonical bytes, and an authority key bound in the DNA properties. Evidence from two live INT-02 runs and two SEC-01 rides also verified with OpenSSL alone, outside Huber and Holochain code. Swapped signatures failed.
- **Holochain boundary.** One private entry type holding a salted digest. No public application entry, link or signal. Exclusivity never depends on DHT consistency.
- **Credentials.** Pinned client certificates over TLS 1.3, checked against slot, agent key and current approval on each request. Pairing codes are random and single use. Browsers never send signatures.
- **Location.** Coordinates exist only in memory with a 30-second lifetime. Tests check that stored state and outcomes contain none.
