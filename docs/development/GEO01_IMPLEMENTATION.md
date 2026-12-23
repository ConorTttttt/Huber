# GEO-01 · Nearby driver discovery

The proposed branch codex/geospatial-geo01 builds on [BASE-01](BASE01_INTEGRATION.md) at 1975a29f94b3006103e5de5e53a767a0c486db9a. Review it against that branch. The [architecture note](../architecture/GEOSPATIAL_DISCOVERY.md) covers research, H3, licences, privacy and later stores and routing.

## Local scenario

Use the [INT-01 prerequisites](INT01_IMPLEMENTATION.md). Use a fresh database and fresh browser profiles when switching between branches. The driver shift schema changed and there is no cross-version migration for active rides. Preserve any previous file separately. Run the following from the repository root on Linux.

```sh
bun install --frozen-lockfile
mkdir -p target
INT01_DB="$PWD/target/geo01.sqlite" cargo run --locked -p int01
```

In another terminal run `bunx vite --host 127.0.0.1 --port 3000 --strictPort`. Use one window per actor.

1. Open [Passenger 2](http://127.0.0.1:3000/?geo01=2). With no shifts the sheet reports no drivers available.
2. Go online in [Driver 1](http://127.0.0.1:3000/?geo01=1), [Driver 4](http://127.0.0.1:3000/?geo01=4) and [Driver 5](http://127.0.0.1:3000/?geo01=5). The fixture locations are Dalton Square, the railway station and the university respectively. Each driver has a separate outbox. The browser fixtures are stationary. Index movement is exercised by Rust tests and benchmarks.
3. Pick the station and university. The sheet and MapLibre show candidate choices. The nearest driver at the station is 4. The fixed £12.95 demo quote is independent of distance. Select 5 explicitly and request. Decline in Driver 5 and go offline there. Select 4 and submit a new request. [Passenger 3](http://127.0.0.1:3000/?geo01=3) can contend for the same driver.
4. Accept in Driver 4 and observe pending, then authoritative confirmation. Follow the [original pickup and completion flow](INT01_IMPLEMENTATION.md#run-it). Completion remains unpaid. To exercise withdrawal, go offline before confirmation on a different run. To test expiry, close the driver session for at least 30 seconds. Once confirmed, losing presence does not release the ride.

The original INT-01 links share this Market. The default URL still runs the separate simulation. Roll back by stopping both processes and reopening the baseline with its own state.

## Checks

At 760df27 the following passed with Rust 1.100.1, Node 24.22.3, Bun 1.5.0 and Chromium 156. For the final two commands leave Vite running and stop the manual Market. Each test starts its own disposable authority on port 4317.

```sh
bun install --frozen-lockfile
bun run test
bun run lint
bun run build
cargo fmt --all --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked
cargo build --locked -p int01
CHROMIUM=/usr/bin/chromium node tests/int01.mjs
CHROMIUM=/usr/bin/chromium node tests/int01.mjs --geo
```

- 20 web tests and 23 Rust tests passed. The latter comprise nine core, nine authority and five spatial tests. [Spatial checks](../../crates/int01/tests/spatial.rs) include boundary neighbours, all 12 resolution-8 pentagons, the antimeridian, radius expansion, invalid samples, relocation, duplicate and late updates, expiry and deterministic ties.
- [Authority checks](../../crates/int01/src/tests.rs) cover scoped offers, unavailability after discovery, lost presence before commit, contention, two concurrent rides on distinct drivers, stale epochs, expiry, disputes and absence of coordinates in checkpoints and outcomes.
- The two-context regression and four-context GEO-01 browser test passed. The latter chose 5 from three candidates, handled decline and removal, then confirmed 4 on both screens. Both recovered after a lost reply, pending outage, two process restarts, reloads and queued travel. External HTTPS was blocked, so no assertion about basemap tiles or provider accuracy follows. Vite retained configuration and chunk-size warnings.

## Reproducible microbenchmark

```sh
cargo build --release --locked -p int01 --example bench
for n in 100 1000 10000 100000; do
  target/release/examples/bench "$n"
done
```

Observed on Debian 13 x86-64, Linux 6.18.64, Intel Xeon Platinum 8573C, two CPU quota and 8 GiB memory limit. One release process per size. [The generator](../../crates/int01/examples/bench.rs) deterministically maps ID and sample second into a 0.3° by 0.5° Lancaster-area rectangle. Build includes generation. RSS is the process VmRSS increase immediately after construction. It includes allocator effects and is approximate. Move the first min(N, 1000) drivers once each, then run 100 fixed 1,500 m searches with all drivers eligible. Timings below are nearest-rank p50 / p95. Update time excludes point generation. Query time includes H3 traversal, filtering and sorting. Outside the timer, compare every returned ID set with a full scan using the same spherical metric. Advance the clock to second 32 and purge both sample cohorts.

| Drivers | Build ms | RSS KiB | Update µs | Query µs | Total hits | Expired | Purge ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0.557 | 116 | 1.30 / 2.72 | 6.18 / 7.43 | 39 | 100 | 0.062 |
| 1,000 | 2.146 | 632 | 1.37 / 1.63 | 13.01 / 15.98 | 579 | 1,000 | 0.621 |
| 10,000 | 11.304 | 2,800 | 1.41 / 1.75 | 167.27 / 2,320.21 | 6,096 | 10,000 | 11.010 |
| 100,000 | 186.911 | 22,632 | 1.66 / 2.14 | 2,380.91 / 6,799.93 | 62,723 | 100,000 | 124.480 |

All 400 comparisons matched. This measures index correctness against the reference filter, not independent geodesic accuracy. Tails varied between runs. An earlier 100,000-driver run recorded about 15.5 ms at the 96th ordered query. The table uses the final nearest-rank harness. This is a single-threaded synthetic measurement. It excludes network, SQLite, browser, booking checks and the demo service's copying of its three-driver index during staging. Benchmark the full service with representative density and concurrency before considering deployment.
