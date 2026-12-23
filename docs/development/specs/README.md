# Implementation specifications

Status: **Proposed**, 2026-12-23. No work has started on any of these. Each one begins only when the maintainer starts it. AUTH-01 and REL-01 are prepared to run side by side: use the [parallel session guide](PARALLEL_SESSIONS.md).

Branch from `main`, the authoritative application baseline. The [roadmap](../ROADMAP.md) gives the order and the milestones not specified here.

| Specification | Goal | Can start |
|---|---|---|
| [AUTH-01](AUTH-01.md) | Detect a rolled-back booking store and stop | Now. **Recommended first** |
| [REL-01](REL-01.md) | Explain and reduce Holochain runtime errors | Now, alongside AUTH-01 |
| [GEO-02](GEO-02.md) | Real roads, addresses and arrival estimates | Port work now. Provider choice waits for R05 or a decision to go without it |
| [SEC-02](SEC-02.md) | Participants the Market operator cannot impersonate | After AUTH-01 |
| [RT-01](RT-01.md) | Private live position for one ride | After REL-01 and GEO-03 |
| [MOBILE-01](MOBILE-01.md) | Decide whether phones can run Holochain | After SEC-02 and REL-01. Needs physical phones |

## Rules for every milestone

- Synthetic data only. No deployment, real payment or public service.
- Only `crates/int01` over `huber-core` decides bookings.
- Signed v2 agreements stay verifiable. The golden vector in `int02/protocol` must keep passing.
- A change to the integrity zome, HDI or the DNA properties changes the DNA hash. Record both hashes and treat old state as a separate network.
- `int02/protocol` is compiled into the coordinator only. Changing it alters signed messages **without** changing the DNA hash, so a matching hash does not show that two builds sign the same bytes. Rely on the golden vector.
- Existing tests keep passing without weaker assertions. Say whether each new result is simulated, on real conductors or on a physical device.
- Record the decision in an ADR, and update the threat model and research matrix.
