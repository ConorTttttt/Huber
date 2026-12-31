# GEO-03 — authenticated driver presence: dependencies

Status: **Proposed**, 2026-12-31. This is not a full specification. It records what each step needs, after checking [R05B](../../research/summaries/R05B-Realtime-Networking.md) against the code. The scope and acceptance rule are in the [roadmap](../ROADMAP.md#geo-03--authenticated-distributed-driver-presence).

## What exists

GEO-01 keeps one position for each driver in memory, on a grid of H3 resolution 8 cells. A sample expires 30 seconds **after the time in the sample**, and that moment itself counts as expired. Future, repeated and older samples are refused. There is no login, session or epoch, and passengers receive exact coordinates.

## Rules any version must keep

- Expiry uses the server's clock, compared with the sample's own time, as GEO-01 does. R05B's example code counts 30 seconds from **arrival** instead, which keeps a delayed position alive for longer. If a design uses arrival time because phone clocks are unreliable, it must also refuse samples that were already old on arrival.
- Losing presence never confirms, releases or changes a ride.
- No position in storage, logs, crash output or the DHT. Types that hold coordinates must not print them.
- A restart must not let an old sequence number back in. Today the check is lost with memory.

## What each step needs

| Step | Needs | Can start |
|---|---|---|
| 1. Observation, session and update types in a new crate, with synthetic tests | Nothing | **Started** on `claude/geo03-wp01-observation-foundation` |
| 2. One active session for each driver, bounded sequence memory, speed check on recorded tracks | Step 1. New Valencia tracks in new files | Rules are part of the same branch. Wrapping `PresenceStore` comes later |
| 3. Coarse supply before booking | Step 2, and a road-time source. A recorded one is enough at first | Types now. Real times need GEO-02 package 4 |
| 4. Market endpoints for shifts and presence | AUTH-01's agreement, AUTH-01 package 4, SEC-02 package 2b | No |
| 5. Phone positions | MOBILE-01, physical phones, privacy review for the place of use | No |

## Decisions needed first

| Question | Note |
|---|---|
| What a passenger sees before booking | R05B proposes resolution 7 cells, hiding counts below three, and two-minute time bands. A time band based on a single driver still reveals roughly where that driver is |
| Driver login before SEC-02 | R05B suggests keys enrolled by the Market. Whoever runs the Market could then impersonate a driver. Acceptable for synthetic tests only |
| Update interval, accuracy and battery limits | All of R05B's numbers are untested |

## Out of scope

Matching rules (MATCH-01), live tracking of a booked ride (RT-01), and real positions of any person.
