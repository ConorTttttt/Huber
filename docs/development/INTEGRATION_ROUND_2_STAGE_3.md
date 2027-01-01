# Integration round 2, stage 3

2026-12-31. The Valencia routing research ([#31](https://github.com/ConorTttttt/Huber/pull/31)) and the Valhalla and Photon adapters ([#38](https://github.com/ConorTttttt/Huber/pull/38)), reviewed, reconciled with the [separate witness](AUTH01_WITNESS.md) and merged. Synthetic data only. Nothing was deployed, and no feature was added. [Stage 2](INTEGRATION_ROUND_2_STAGE_2.md) has the authority work.

**The adapters are on `main` but nothing in the application uses them.** Huber is still not safe for independent real participants: B2 to B6 are open. See the [register](SECURITY_BLOCKERS.md).

## Commits and merged pull requests

| | Commit |
|---|---|
| `main` at the start | `144ab579b85d5b3bebdd31b2d2df3a799425d100` |
| [#42](https://github.com/ConorTttttt/Huber/pull/42), stage 2 documents, merged | `a8c0d4629d032fa0f2f5648bf92114a64071bae2` |
| #31 before, `ba149f9`. Reconciled and tested | `d44daac17d432822293ff3aa1a07fbecffedb3b8` |
| #31 merged, files identical to `d44daac` | `ff8f6d291118da0f2152f695012ec7cf0135bc8c` |
| #38 before, `cabd812`. Reconciled and tested | `755ea977ae0fc5d4819c3ee203ab31666a6a6fbd` |
| **#38 merged, files identical to `755ea97`. `main` at the end** | `598b9d9e970d758fe56968e4fd3a158dcaf6e460` |

The pull request that adds this page comes after that and changes no application code. It also corrects one benchmark check, [described below](#new-tests). All merges are merge commits, with no force push.

## Stage 2, checked first

- #41 and #30 are merged, at the commits stage 2 records.
- The Market front end has no store or signing key. It relays signed bytes to the witness, which checks them under its write lock.
- All 16 ride commands are refused without the participant's own signature. Repeated here on `144ab57`.
- The [120-run campaign](https://github.com/ConorTttttt/Huber/actions/runs/53045183270) finished with all 24 jobs and its pooled report green.
- B1 is fixed for the synthetic INT-02 and SEC-01 paths only.

## What was reconciled

Git reported no conflict in either pull request. These corrections were needed anyway.

| File | Correction |
|---|---|
| [WP4b plan](GEO02_WP04B_PLAN.md) | It had the booking authority look a quote up by token over the network. Now the quote service delivers each quote to the **witness** beforehand on a private channel. The witness checks passenger, tokens, fare digest, expiry and single use in the transaction that reserves the driver. No price or place passes through the Market relay |
| [Valencia benchmark](GEO02_VALENCIA_BENCHMARK.md) | It did not say that latency covers 210 of 241 trips. The other 31 have a pin over 250 m from a road |
| `geo-adapters-smoke.yml` | It used #31's old commit `78103db`. It now uses the stack of the commit under test, records that commit, and still pins images by digest and data by SHA-256 |
| [Adapter record](GEO02_WP04A_ADAPTERS.md), ADR-005, GEO-02 specification, Valencia record, fixture notes | Status, the accepted experimental area, and the witness as the place that checks a price |
| [System architecture](../architecture/SYSTEM_ARCHITECTURE.md), handoff guide, specification index, roadmap | These still described the design before stage 2, with the Market deciding signed rides |

`ci.yml` keeps every earlier job and gains `geo`. `holochain.yml`, `signed-statements.yml`, `src`, `int02`, `tests`, `crates/int01`, `huber-core`, `huber-authority`, `huber-statements`, the root Cargo files and the Lancaster fixtures have **no change** from the start of this stage.

## New tests

| What ran | Commit | Result |
|---|---|---|
| CI for #31: Rust, web, protocol, browser, geo | `d44daac` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53053409492) |
| CI for #38 | `755ea97` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53054601585) |
| Root Rust format, Clippy, 114 tests, and forgery and replay | `755ea97` | Passed |
| Adapter tests, 18, including all 14 required fault cases | `755ea97` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53054601602) |
| Presence 40, live position 36 | `755ea97` | Passed |
| Benchmark 62, contract 11, both OpenAPI files, Compose file | `d44daac`, `755ea97` | Passed |
| Session, fare, migration and REL-01 workload tests, vault and recovery | `755ea97` | Passed |
| **Real roads**, three routers, 241 trips and 202 road-rule trips | `ff8f6d2`, `755ea97` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53054511752), [passed](https://github.com/ConorTttttt/Huber/actions/runs/53054594872) |
| **Real roads**, 272 route-choice trips | `d44daac` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53053341150) |
| **Real Valhalla and Photon through the adapters** | `755ea97` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53054601632) |
| CI on final `main` | `598b9d9` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53056165562) |
| INT-02 normal and delayed, SEC-01 two rides, real conductors | `598b9d9` | [Passed](https://github.com/ConorTttttt/Huber/actions/runs/53056165577) |

**Reused, not repeated:** the 120-run campaign. No conductor, witness, participant or workload code has changed since.

**Two results needed a second look**

- The first real-road run on `d44daac` measured nothing, because the map host refused the download. Its rerun never started. #31 was merged on CI, the route-choice run, and an [earlier run](https://github.com/ConorTttttt/Huber/actions/runs/53031168910) with the same routing inputs. The full run then passed on `main`.
- **Both later real-road runs reported trip coordinates in Valhalla's log. I saw this only after merging #38.** The check also matched clock times: one pin is at latitude 39.5, and Valhalla stamps its log lines with fractions of a second, such as `23:20:39.512`. A test reproduces this. The adapter run on the same 241 trips removes clock times first and found nothing in 6,055 log lines. The benchmark check now does the same and fails the run on a real finding. A [new real-road run](https://github.com/ConorTttttt/Huber/actions/runs/53056256090) with that fix found no coordinate in any of the three logs, and gave the same answers for all 241 trips.

## Verified benchmark evidence

Map: `valencia-261201.osm.pbf`, SHA-256 `ac0959b9…8bc27`. Addresses: the 20 December 2026 Spain data, SHA-256 `f215b348…8d02c`. Full values are in the [provenance record](../../infra/geo-experimental/provenance.md#valencia-inputs).

| Claim | Check |
|---|---|
| 241 trips on Valhalla 3.9.3, OSRM 26.11.0 and GraphHopper 11.2 | Every recorded distance and time came back identical |
| No checked road rule broken, except three banned turns by GraphHopper | Same result |
| 272 route-choice trips | All rows identical, including fares |
| Valhalla p95 30 ms, or 81 ms with four clients | 31 and 84 ms |
| Adapter gives the same answers as the separate Python reader | 210 of 210 at a 250 m limit. At 50 m, 110 quoted and 131 refused |
| Photon 1.3.0 through the adapter | 26 lookups answered in each language. Right place first in 15 of 16 with a known position. One reverse lookup was empty |

**Repeating a run shows that it is reproducible, not that it is accurate.** Distance and arrival-time accuracy are unmeasured. The road-rule check reads the same map as the routers.

## Provider adapters

- They call one fixed loopback or private address, with a deadline, size limits, and limits on calls at once and per second. No retry, second provider or straight-line fallback.
- Any other version than the configured one is refused. A swapped map or graph build is **not** detected.
- Searches and points are in no adapter log, and none was found in Valhalla's or Photon's.
- **The crate keeps its own Cargo workspace.** Joining the root would add an HTTP client to the shared lock and turn trace logging off in the witness and Market. Decide this in the final baseline review, together with `huber-presence` and `huber-rt`.

## Restrictions confirmed

| Restriction | State |
|---|---|
| Valencia is the planned development location, Lancaster the code default | Unchanged. The application does not switch city |
| A database does not record its city | **Still open**, in the local Market's store and the witness's |
| ADR-005 | Accepted for experiments and synthetic demonstrations only |
| Snap limit | 50 m |
| 17 kerbside points | Drafts, not checked on the street and not approved for pickup |
| Provider answers and bookings | No path between them. No crate depends on the adapters, and every fare is still the one fixed quote |
| Real payment, phone GPS, production tracking | Disabled |

## Security status

B1 stays fixed for the synthetic signed modes. **B2, B3, B4, B5 and B6 are open**, and this stage changes none of them. Agreement v2, signed-command formats, authority storage and the DNA source are untouched.

## Geospatial limits that remain

- Independent distances and timed drives.
- Street checks of pickup points, and access rules for the old town.
- Load beyond four clients.
- The dated map and address files will be deleted by their publishers. The real-provider workflows then stop until the pins move.
- The map background loads from a third party, so real addresses must wait for self-hosted tiles.
- The real-road workflow does not fail when a road rule is broken. Its output must be read.

## Decisions for the maintainer

| Decision | Recommendation |
|---|---|
| Fare rule | The cheapest route within 15% of the fastest time. It never costs more than the fastest route |
| Quote lifetime | 120 seconds, by the witness's clock |
| How long a booked ride's two points are kept | Until the ride ends, for synthetic data |
| Start of WP4b, and of AUTH-01 package 5 | Package 5 first. It closes B2, and both change the witness's store |
| License | Still none |

## Stage 4: check the whole baseline

1. Run every README check and the real-conductor suite on one final commit.
2. Decide on one Cargo workspace for the three separate crates.
3. Compare the documents with the code once more, and close or update old draft pull requests.
4. Keep verified copies of the Valencia map and address files, or move the pins to the 1 January 2027 map.
5. Make the real-road workflow fail on a broken road rule by the chosen router.
6. Agree the order of AUTH-01 package 5 and WP4b, because both need a new store format.
