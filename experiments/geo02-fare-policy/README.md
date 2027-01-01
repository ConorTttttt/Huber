# GEO-02 fare policy study

2027-01-01. **Research only. The maintainer has not chosen a fare policy, and nothing in the application uses this folder.**

It tests the proposal to charge for the cheapest route within 15% of the fastest time, on the 272 recorded Valencia trips and on a second map.

| Read | For |
|---|---|
| [FARE_POLICY_RECOMMENDATION.md](FARE_POLICY_RECOMMENDATION.md) | The recommendation, the exact WP4b contract and the decisions to make |
| [RESULTS.md](RESULTS.md) | What was measured, simulated or assumed, and its limits |
| [ALGORITHMS.md](ALGORITHMS.md) | Formal definitions, proofs and tie-breaking |
| [results/tables.md](results/tables.md) | Every generated table |

## Run it

Python 3.10 or later, standard library only, from this folder:

```sh
python3 analyse.py            # Checks the inputs, then rewrites results/. About 5 seconds.
python3 -m unittest           # The 18 edge cases and the property tests.
python3 fare_cases.py         # Rewrites the random fares used by the Rust check.
(cd fare-check && cargo run --locked)   # Repeats the choices with huber-core's own fare code.
(cd ../.. && node --import tsx experiments/geo02-fare-policy/ts-compare.mjs)   # Needs bun install.
```

## Files

| File | Contents |
|---|---|
| `policy.py` | The policies and the fare formula, in integers |
| `contract.py`, `vectors.json` | Model of the proposed WP4b contract, and cases that both languages must pass |
| `analyse.py`, `data_sets.py` | The tables. They stop if an input is not the recorded file |
| `fare-check/` | Rust check in its own workspace, so the root manifest and lock do not change |
| `ts-compare.mjs` | Compares the demo's TypeScript calculator. Changes nothing |
| `utrecht.py` | The second-map measurement |

## Where the data comes from

| Data | Source |
|---|---|
| `data/valencia-candidates.txt` | All 2,391 routes printed by [this run](https://github.com/ConorTttttt/Huber/actions/runs/53027486230) at commit `9bb6642`, copied unchanged before its log expires. SHA-256 `dd5c178a…7f3`. Point names only, no positions |
| Map for that run | `valencia-261201.osm.pbf`, SHA-256 `ac0959b9…bc27`, Valhalla 3.9.3, graph build `v2`, the same as [package A](../../docs/development/GEO02_PACKAGE_A_RESULTS.md) |
| `data/utrecht-candidates.txt` | Made here with the same image, graph settings and requests. 300 random trips, numbered, no positions |
| Map for that run | `utrecht_netherlands.osm.pbf` from [Valhalla's 3.9.3 test data](https://github.com/valhalla/valhalla/tree/3.9.3/test/data), SHA-256 `8522f893…9fa7` |

Road data © OpenStreetMap contributors, ODbL 1.0.

Package A kept only the fastest and the shortest-within-15% route of each trip. That cannot test the other policies, so the study uses the later run that printed every route. `analyse.py` first proves that the two agree: **all 272 committed rows and 24 committed fare totals come out exactly.**

Each line is `CAND trip request position metres seconds toll dropped cut_through_m`.

## Repeat the Utrecht run

From the repository root, with Docker, both files from the 3.9.3 tag in `$D`, and the image pinned in `compose.experimental.yaml`:

```sh
docker run -d --name fare-utrecht -p 127.0.0.1:18102:8002 --memory 2g \
  -v $D/utrecht_netherlands.osm.pbf:/input/map.osm.pbf:ro -v $D/graph.lua:/jars/valhalla-graph-3.9.3.lua:ro \
  -v $PWD/infra/geo-experimental/routing.sh:/opt/huber-routing.sh:ro -v fare-utrecht-state:/state \
  --entrypoint /bin/sh ghcr.io/valhalla/valhalla:3.9.3@sha256:cf618ccafdead96829282acc81a70aa00947c2f28ddcf118f0194acf2fbc7e9d \
  /opt/huber-routing.sh valhalla
python3 tools/geo-benchmark/osm_roads.py $D/utrecht_netherlands.osm.pbf --bbox 4.95 51.95 5.25 52.20 --out $D/roads.json
for mode in candidates cost; do
  python3 experiments/geo02-fare-policy/utrecht.py $mode $D/roads.json http://127.0.0.1:18102 fare-utrecht
done
docker rm -f fare-utrecht && docker volume rm fare-utrecht-state
```

The routes repeat exactly. The timings do not.

## Rollback

Delete this folder. Nothing depends on it.
