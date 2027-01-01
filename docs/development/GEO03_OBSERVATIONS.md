# GEO-03 package 1 · Driver observations and shifts

Status: **draft for review**. A new crate, [`huber-presence`](../../crates/huber-presence), checks driver positions and decides which phone holds a driver's shift. It uses synthetic data only. Nothing in the application calls it, so bookings, GEO-01 discovery and every public interface are unchanged.

Presence says who seems to be nearby and willing. The Market alone says who is booked. The crate cannot create, confirm or release a hold.

## What it reuses

| Existing code | Use here |
|---|---|
| `huber_core::fare::MarketplaceId`, `u64` driver numbers | Used directly |
| h3o 0.11.2 and its distance | Same version and measure as GEO-01. A test compares both on shared places |
| `int01::Spatial`, the GEO-01 index | Not copied or changed. Tests feed accepted updates into its real source and compare results |
| Client certificate digest from SEC-01 | Names the device in `Caller` |
| `huber_geo::Point`, `int01::Point`, `huber_core::Sample` | Not used. They hold floating-point degrees and their debug output prints them |

## Rules for a shift

1. **Identity comes from the connection.** The caller passes a `Caller` proven by the transport. A message that names a driver is refused.
2. **One shift for each driver.** Another device is refused unless the driver chose to replace the first. Replacing raises the epoch and erases the old position. The old device can no longer publish or stop the shift.
3. **One epoch counter for the whole marketplace.** A driver's epochs still only rise, and closed shifts need no memory. This replaces the replay list of closed shifts in R05B. The counter's last value must be stored durably before package 4.
4. **A sequence number works once.** It is used up even if the fix is then refused, so a refused jump cannot be sent again when it would look possible.
5. **The server clock decides expiry.** A position lasts 30 seconds, less the time the fix had already spent in transit. The phone's clock can shorten that but never extend it. This keeps GEO-01's rule. R05B counts from arrival, which would allow a position up to 60 seconds old.
6. **Two server clocks.** Expiry uses one that never goes back. Unix time is only compared with the phone's claim.
7. **The phone's clocks are checked.** The time since boot must advance, and must stay within 30 seconds of the server's, counted from the first fix. Without it, the phone's wall clock must advance.
8. **Movement** is limited by the time between fixes, not between arrivals, with both accuracy radii allowed.
9. **A mock or approximate fix withdraws the position at once.** A poor fix is refused and the earlier position runs out normally.
10. **Eligibility is asked of the Market on every read** and never stored.

All limits are R05B proposals in `PresenceRules::provisional()`: 30 s life, 30 s maximum age, 60 s clock lead, 40 m accuracy, 45 m/s and a 10 minute idle limit. The cap of 10,000 shifts is a guess. None is approved.

`Debug` output hides positions, motion and session IDs. Errors carry no data. `decode` also drops the JSON parser's message, because that message can quote a coordinate.

## What a browsing passenger could see

R05B section 7 proposes resolution 7 areas, hidden low counts and two-minute arrival bands. The [leakage tests](../../crates/huber-presence/tests/leakage.rs) model one passenger asking from 61 cell centres about a single driver near the City of Arts and Sciences:

| Design | Area the driver must be in |
|---|---:|
| R05B, `none` or `limited` only | 0.26 km² |
| R05B with arrival bands and jitter | 0.20 km² |
| One resolution 7 cell, the finest detail intended | 5.08 km² |
| This crate | Not narrowed at all |

R05B's circles start at a cell centre but are measured to the exact driver position. Their edges overlap and cut the area down. These figures come from one position, a 100 m grid and straight lines at 25 km/h in place of road times.

The crate changes four things:

- **Each driver counts only in its own cell.** Without overlapping circles, answers cannot be subtracted from each other.
- **None, one and two drivers give the same answer,** `limited`. There is no `busy` tier, because it would reveal bookings.
- **Everyone shares one table, replaced at most every 60 seconds.** More queries or accounts reveal nothing extra, and no jitter is needed.
- **An arrival band appears only with three or more drivers.** It starts at 0 to 4 minutes, then two-minute steps up to 20.

**This is not anonymity.** Known limits:

- Two drivers working with a passenger can tell when a third is in their cell. A test shows this.
- Changes between tables show areas filling and emptying. Repeated over days, that can reveal routines.
- `available` places at least three drivers within about 5 km².
- A passenger near a cell edge does not see supply just across it.

## Limits

- A phone that lies about its position consistently, at a believable speed, is accepted.
- Positions are not kept past 30 seconds, so a driver can avoid the movement check by waiting or restarting the shift.
- A phone clock running up to 60 seconds ahead hides delay. The first fix could then be almost 90 seconds old when accepted. Later fixes may lag it by under 30 seconds more, unless the phone sends no boot clock, when any fix can be that old.
- A phone whose boot clock restarts or drifts over 30 seconds needs a new shift.
- The caller must run `prune` at least every 30 seconds to erase expired positions from memory. Reads ignore them either way.
- There is no rate limit. A flood costs time, not memory.
- Erasure means dropped from the data structure. Memory is not overwritten.

## Checks

From `crates/huber-presence`, with the pinned Rust 1.100.1:

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
for n in 100 1000 10000 100000; do cargo run --release --locked --example bench $n; done
```

40 tests passed: 6 on messages, 21 on shifts, 4 on discovery and 9 on leakage. The booking test drives the real `huber-core` rules to a confirmed ride, then loses presence in five ways. The journey runs from the airport through the centre to the port in straight lines. No recorded track, real phone, network or Market process was used.

| Drivers | Decode and check, p50 / p95 | Supply table | Prune | Memory |
|---:|---:|---:|---:|---:|
| 100 | 0.76 / 1.01 µs | 0.36 ms | 0.001 ms | 312 KiB |
| 1,000 | 0.68 / 0.74 µs | 0.47 ms | 0.008 ms | 784 KiB |
| 10,000 | 0.78 / 1.10 µs | 5.0 ms | 0.20 ms | 3,952 KiB |
| 100,000 | 0.87 / 1.11 µs | 47 ms | 3.0 ms | 29,312 KiB |

Assumptions: one run for each size, one thread, a virtual Intel Xeon at 2.10 GHz with four processors, and drivers spread evenly over a box around Valencia. Two updates each, 15 seconds apart. Memory is the growth of the process, including the harness's own lists. Networking, login and the Market are excluded.

## What the next packages need

| Package | Needs | Must do |
|---|---|---|
| 2. Feed the GEO-01 index | This crate. `int01` gains a dependency on it. New Valencia tracks | Send `order` as GEO-01's sequence, since the phone's restarts with each shift. Remove a driver from the index on stop, replacement, revocation and withdrawal, or check the registry on every hit. Agree with GEO-01 on the same input |
| 3. Coarse supply | Package 2, and a road-time source. A recorded one is enough at first. The approved service area | Work out road times from cell centres, never from a driver's position, and not from the nearest driver alone. Require a signed-in passenger. Replace the exact candidates passengers get today (review finding M8). Add a rate limit |
| 4. Market endpoints | The merged AUTH-01 agreement and its package 4, SEC-02's enrolment package, and the integration owner for `int01` | Build `Caller` only from the verified certificate. Store the epoch counter durably before using an epoch. Generate session IDs from a secure random source. Revoke on suspension |

Real phones come later and also need MOBILE-01 and a privacy review for Valencia.

## Folding it into the root workspace

The crate has its own workspace, lock and [workflow](../../.github/workflows/presence.yml) and keeps them until a running mode needs the crate ([ADR-018](../architecture/decisions/ADR-018-separate-cargo-workspaces.md)). To fold it in then:

1. Delete `[workspace]` from its `Cargo.toml`, its `Cargo.lock`, its `.gitignore` and the workflow.
2. Add `crates/huber-presence` to the root members and refresh the root lock. Its lock holds only versions already in the root lock.
3. Link this page from the roadmap, threat model, ADR-003 and [GEO-01](../architecture/GEOSPATIAL_DISCOVERY.md).

To remove the crate, delete its folder, the workflow and this page. There is no stored data.

## Decisions for the maintainer

- Approve the one-table supply design, or accept R05B's wider search with the leak above. An ADR would be number 017. None is written yet.
- Approve or change the provisional limits after tests on real phones.
- Whether a second phone may take over a shift with login alone.

## Sources

- Huber [R05B](https://github.com/ConorTttttt/Huber/blob/68e5047c825b29abc369b14fd39f16ba34f15403/docs/research/reports/Huber%20R05B%20Live%20GPS%20and%20Tracking.md), sections 3, 6, 7, 11, 14 and 16. It could not read this repository, so its types were not copied.
- [GEO-01](GEO01_IMPLEMENTATION.md), [ADR-003](../architecture/decisions/ADR-003-location-privacy.md), [RT-01](specs/RT-01.md), [SEC-02](specs/SEC-02.md) and [AUTH-01](specs/AUTH-01.md).
- Cited by R05B and not checked here: [Zhao et al., NDSS 2019](https://doi.org/10.14722/ndss.2019.23052) on harvesting driver positions, and [de Montjoye et al., 2013](https://doi.org/10.1038/srep01376) on identifying people from few points.
- [h3o 0.11.2](https://docs.rs/crate/h3o/0.11.2), BSD-3-Clause.
