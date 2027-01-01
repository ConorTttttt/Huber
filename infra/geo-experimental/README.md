# GEO-02 local provider experiment

This Linux Docker Compose project gives GEO-02 a local Valhalla router and
Photon geocoder. Huber's [GEO-01 discovery](../../docs/development/GEO01_IMPLEMENTATION.md)
still runs independently. Call the providers directly for this experiment.
[ADR-005](../../docs/architecture/decisions/ADR-005-geospatial-stack.md) accepts
Valhalla and Photon for experiments and synthetic demonstrations only. [Provenance](provenance.md) records the exact source and runtime pins.

| Service | Loopback port | Compose profile |
| --- | ---: | --- |
| Valhalla | 18002 | Default |
| Photon | 12322 | Default |
| OSRM | 15000 | `benchmark-osrm` |
| GraphHopper | 18989 | `benchmark-gh` |
| Valkey | 16379 | `cache-valkey` |
| Martin | 13000 | `tiles-martin` |

These ports are outside Huber's Vite, Market and conductor ranges. Keep the
stack on a trusted local machine. Runtime containers join a dedicated project bridge with inter-container traffic
and IP masquerading disabled. All published ports bind to IPv4 loopback. Use Docker Engine
28+ with current Compose v2 for localhost publishing. The services run with
dropped capabilities, no privilege escalation, read-only root filesystems,
bounded logs and process, CPU and memory limits. Use synthetic journeys and
public landmarks or streets for search. Keep query outputs out of Git.
Valkey has no password or persistence in this localhost experiment.

## Choose the area

`GEO_AREA` selects a block of [`areas.json`](areas.json): map, address dump, bounds, fixtures and probe
points. The default is `valencia`. Set `GEO_AREA=lancaster` for the regression area. Each area has its own
map file and address index, and router graphs are named by map hash, so both can stay on one disk.

## Set up the two default services

From the repository root:

```sh
cd infra/geo-experimental
cp .env.example .env
./setup.sh routing
./setup.sh photon
docker compose -f compose.experimental.yaml up -d --wait --wait-timeout 600
docker compose -f compose.experimental.yaml ps
./verify.sh
```

The setup scripts use Bash, GNU coreutils, curl, jq, flock, Python 3,
bzip2 and zstd. The default download cache is the ignored `.local/` directory.
Set `GEO_STATE_DIR` to an absolute local path outside the checkout to put
downloads on another disk. Docker-managed volumes hold generated state.
Container UID 0 maps to the daemon user on rootless Docker. Public inputs
must be readable by the daemon and are mounted read-only. Use rootless Docker
where available.

If a publisher has deleted a pinned file, setup looks for a [kept copy](provenance.md#keeping-the-files) with the
same SHA-256. Without one it stops with exit status 3 and never takes a newer file.

Routing setup verifies the pinned Geofabrik snapshot before installing it as
`input/<area>.osm.pbf`. Each router sees the same read-only file. To compare
another snapshot, select a new state directory, record and verify the new
download independently, and place it at that path before starting the
routers. Keep the snapshot hash with any results.

Valhalla's official base image takes the actual PBF path as an argument to
`valhalla_build_admins` and `valhalla_build_tiles`. The first start builds
an admin database and tiles in a temporary directory, then publishes the
completed tree as `tiles-3.9.3-<pbf-sha>-v2` in the Valhalla volume. The service
starts with two workers after building. This configuration serves static
road routing, with no live traffic, terrain, transit or timezone dataset.
Follow the build with
`docker compose -f compose.experimental.yaml logs -f valhalla`.
A restart reuses completed tiles. To rebuild the same snapshot independently,
stop the service and use a new Compose project name. Cache names carry the
engine version. Bump the suffix in `routing.sh` when changing other build inputs.
The graph is limited to the extract. Routes beyond the boundary and paths
affected by omitted regional data require separate coverage tests.

Photon setup verifies the official 1.3.0 JAR, downloads the area's dated address
dump, verifies its SHA-256 and filters to place centroids within the area's `bounds`. Only the clipped JSONL is staged for import. Photon creates an
embedded OpenSearch index at `/data/photon_data` in its Docker volume.
Compose runs
`java -jar /jars/photon-1.3.0.jar serve -data-dir /data -listen-ip 0.0.0.0 -listen-port 2322`
with the Java 21 image and configured heap limit. The data-dir is the
**parent** of `photon_data` and must be writable for OpenSearch. Start-up
takes time. Run `./verify.sh` when Valhalla and Photon are ready. It checks
positive route distance/time, forward search for a known street
and a reverse result near a synthetic point.

### Coordinates in engine logs

Engine defaults break Huber's rule against logging trip coordinates:

| Engine | Default | This stack |
| --- | --- | --- |
| OSRM | Logs every request path, which contains the points. The API has no body form | `--verbosity WARNING` |
| GraphHopper | Logs the points of each GET request | `com.graphhopper.resources` at `WARN` |
| Valhalla | Logs the full URL of a GET, but only the path of a POST | Use POST only |

`measure.py` searches each engine's log for the benchmark coordinates after a run.
Any proxy placed in front of these services needs the same care.

### Install a prebuilt Photon index

The Lancaster JSONL path above is sized for a workstation. To try an
upstream prebuilt index, open the [Photon dump index](https://download1.graphhopper.com/public/)
and pick a **dated release** `tar.bz2` for Photon 1.x covering Britain.
The upstream British Isles page offers JSONL. The Europe page offers a
prebuilt database. Verify the publisher checksum, then keep the locally
calculated SHA-256 with the source URL, date and byte size.

```sh
# Set archive_url to the dated release archive URL from the upstream index.
(
  set -e
  archive=/absolute/local/downloads/photon.tar.bz2
  curl -fL "$archive_url" -o "$archive"
  curl -fL "$archive_url.md5" -o "$archive.md5"
  expected_md5=$(awk 'NR == 1 { print $1 }' "$archive.md5")
  printf '%s  %s\n' "$expected_md5" "$archive" | md5sum -c
  sha=$(sha256sum "$archive")
  ./setup.sh photon-archive "$archive" "${sha%% *}"
)
docker compose -f compose.experimental.yaml up -d photon
```

If replacing an index, stop the old project and set a new
`COMPOSE_PROJECT_NAME` before installing and starting Photon. The installer
extracts the trusted archive inside the new volume, finds the single populated
`photon_data` tree at any depth and moves it under `/data`. The old volume
can be reused by selecting its project name again.
The prebuilt index may have different languages and features from the
Lancaster import.

All included geographical data comes from OpenStreetMap. Attribute
**© OpenStreetMap contributors** and follow the
[Open Database License](https://www.openstreetmap.org/copyright) when sharing
results or derived databases as applicable. UK address coverage depends on
OSM tagging. This experiment includes no Royal Mail PAF, OS AddressBase or
other separately licensed address dataset. Obtain applicable rights before
importing any additional source.

## Optional benchmark profiles

Use the same PBF hash for all three routers. Their costing models differ.
The smoke test only confirms they can route a pair of synthetic points.

```sh
docker compose -f compose.experimental.yaml --profile benchmark-osrm run --rm --no-deps osrm osrm-build
docker compose -f compose.experimental.yaml --profile benchmark-osrm up -d --wait osrm
./verify.sh osrm

./setup.sh graphhopper
docker compose -f compose.experimental.yaml --profile benchmark-gh up -d --wait graphhopper
./verify.sh graphhopper
```

OSRM preprocessing runs `osrm-extract -t 2 -p /opt/car.lua map.osm.pbf`,
`osrm-partition -t 2 map.osrm` and
`osrm-customize -t 2 map.osrm` in that order. The script stages a copy
of the shared PBF so OSRM can place sidecars beside its input, discards the
copy and publishes the complete MLD graph as `mld-26.11.0-<pbf-sha>-v1` in its Docker volume.
Serving uses `osrm-routed --algorithm mld`. Run the build first and rerun it
when the snapshot changes. Run one build per cache directory at a time.

GraphHopper imports on first start. It uses the JAR's bundled `car.json`,
release-compatible car encoded values and a contraction hierarchy. The profile
sets `turn_costs`. Without it GraphHopper ignores OSM turn restrictions, so it would
drive through banned turns and report distances that look too short.
`-Ddw.graphhopper.datareader.file` and `-Ddw.graphhopper.graph.location`
supply the PBF and version-specific work path via Dropwizard. The path uses
the engine version and both PBF and configuration hashes. If an interrupted import leaves an
unopenable cache, stop GraphHopper and use a new Compose project name.
Valhalla uses its shipped curl for health. The OSRM image has neither curl nor wget,
so its probe uses bash. The host smoke test uses curl and jq for consistent
assertions across providers.

## Measure all four providers

After the setup steps above, with nothing else using the ports:

```sh
./setup.sh graphhopper
./measure.py                    # or: ./measure.py valhalla photon
```

For each provider in turn this builds the graph or index, runs the
[benchmark](../../tools/geo-benchmark/README.md) at concurrency 1 and 4, freezes and
kills the container while a route is requested, and times the restart. It records
latency, snap distances, peak memory, data size and whether coordinates reached the
log. Reports go to the ignored `results/` directory. They contain synthetic route
geometry. Results from one host are not production capacity figures.

[A GitHub workflow](../../.github/workflows/geo-routing.yml) runs the routing part on the real Valencia map,
with the route audit, the CartoCiudad comparison and the Rust port check. Use it where Geofabrik is
unreachable. It runs by hand, and on pushes to a branch that touch its inputs.
It [fails](../../tools/geo-benchmark/README.md#road-rule-gate) if Valhalla breaks an audited road rule.

## Settings that differ from upstream

Both were found by auditing routes on the real Valencia map.

- **Permit-only streets.** Valhalla's `graph.lua` opens `motor_vehicle=permit` to every car, including the
  pedestrian squares by the cathedral. `routing.sh` builds with a patched copy that closes them.
- **Ferries.** Valhalla and GraphHopper started harbour trips on a shipping line. The Valhalla patch and the
  GraphHopper `custom_model` leave ferries out. OSRM did not do this.

## Optional cache and tiles

```sh
docker compose -f compose.experimental.yaml --profile cache-valkey up -d valkey
docker compose -f compose.experimental.yaml --profile cache-valkey exec valkey valkey-cli ping

# First put a licensed local .mbtiles or .pmtiles file in .local/tiles/.
docker compose -f compose.experimental.yaml --profile tiles-martin up -d martin
curl --noproxy '*' -fsS http://127.0.0.1:13000/health
curl --noproxy '*' -fsS http://127.0.0.1:13000/catalog
```

Valkey uses at most 128 MiB for keys with eviction and no persistence.
Martin reads locally supplied files, with no PostGIS, remote PMTiles or
tile generation in this stack. Keep the tile provider's attribution and
export terms with any tiles you add.

## Hardware and storage

Use a Linux x86-64 host with cgroup v2 support and two CPU cores available
for this experiment. Two is the configured preprocessing thread count and
the CPU quota of the verification host. Allow 5 GiB for the two default
container memory limits plus room for Docker and the operating system. An
8 GiB host budget is a practical starting point for the default stack.
Allow a further 2 GiB per routing benchmark container or run the benchmark
profiles one at a time. These are configuration budgets. Actual minimum RAM
depends on the storage driver, data and query load.

Before downloading, account for the 1,047,045,666-byte Photon archive,
43,405,860-byte PBF, 98 MB Photon JAR, 47 MB optional GraphHopper JAR and
Docker's unpacked images and container layers. The tested Valhalla and
Temurin images report about 674 MB and 288 MB respectively. Docker's
copying `vfs` driver exhausted the 7.9 GiB Cloud filesystem while creating
Valhalla alongside the other images. For a similar `vfs` host, budget at
least 12 GiB of free SSD workspace for downloads, image copies and graph
builds. Keep additional space if retaining multiple snapshots. Docker
storage drivers with copy-on-write layers may use less space. A full
Europe prebuilt Photon archive is a different workload. The publisher
listed approximately 32 GB compressed for Europe 1.x, and installation
also needs space for the extracted index and any index retained for rollback.
See the [upstream dump listing](https://download1.graphhopper.com/public/europe/index.html)
and [Photon requirements](https://github.com/komoot/photon/tree/1.3.0#requirements)
for full-region sizing.

## Stop and check configuration

```sh
docker compose -f compose.experimental.yaml config --quiet
docker compose -f compose.experimental.yaml --profile benchmark-osrm config --quiet
docker compose -f compose.experimental.yaml --profile benchmark-gh config --quiet
docker compose -f compose.experimental.yaml --profile cache-valkey config --quiet
docker compose -f compose.experimental.yaml --profile tiles-martin config --quiet
docker compose -f compose.experimental.yaml --profile '*' down
```

The down command removes the project's containers and bridge network.
The download cache and named graph and index volumes persist across shutdown.
Existing Huber CI runs application and browser checks independently. See the
[local runtime verification record](verification.md).
