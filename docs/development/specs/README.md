# Implementation specifications

Status: **Proposed**, 2026-12-23, progress updated 2026-12-31. **No milestone is complete.** Each package begins only when the maintainer approves it.

Branch from `main`, the authoritative application baseline. The [roadmap](../ROADMAP.md) gives the order and the milestones not specified here.

| Specification | Goal | Progress and next step |
|---|---|---|
| [AUTH-01](AUTH-01.md) | Detect a rolled-back booking store and stop | Packages 1 to 4 merged. INT-02 and SEC-01 use the separate witness. Detection arrives with package 5, [planned before WP4b](../NEXT_PACKAGES.md) |
| [REL-01](REL-01.md) | Explain and reduce Holochain runtime errors | Package 1 merged. Package 2 merged. Faults, long run and release comparison not started |
| [GEO-02](GEO-02.md) | Real roads, addresses and arrival estimates | Packages 1 to 4a merged. The adapters are not connected to the application. Valhalla and Photon chosen for experiments. [WP4b planned](../GEO02_WP04B_PLAN.md) |
| [SEC-02](SEC-02.md) | Participants the Market operator cannot impersonate | Design, statement library and package 2c, signed ride commands, merged. Independent custody and recovery not started. **Blocks any independent participant**, see the [blocker register](../SECURITY_BLOCKERS.md) |
| [GEO-03](GEO-03.md) | Authenticated driver presence, dependencies only | Synthetic package 1 merged, not connected to the Market |
| [RT-01](RT-01.md) | Private live position for one ride | Synthetic package 1 merged, with no network or encryption. Real sessions wait for GEO-03 |
| [MOBILE-01](MOBILE-01.md) | Decide whether phones can run Holochain | Feasibility merged. Needs physical phones |

## Rules for every milestone

- Synthetic data only. No deployment, real payment or public service.
- Only `crates/int01` over `huber-core` decides bookings.
- Signed v2 agreements stay verifiable. The golden vector in `int02/protocol` must keep passing.
- A change to the integrity zome, HDI or the DNA properties changes the DNA hash. Record both hashes and treat old state as a separate network.
- `int02/protocol` is compiled into the coordinator only. Changing it alters signed messages **without** changing the DNA hash, so a matching hash does not show that two builds sign the same bytes. Rely on the golden vector.
- Existing tests keep passing without weaker assertions. Say whether each new result is simulated, on real conductors or on a physical device.
- Record the decision in an ADR, and update the threat model and research matrix.
