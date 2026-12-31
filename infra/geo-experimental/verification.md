# Local verification, 2026-12-26 UTC

Based on Huber main `9e2229ed612d5eb4c1c6444a2f49f8215d6e7abe`.
Cloud Linux x86-64, two CPUs and 8 GiB at the enclosing cgroup, Docker
29.9.2 and Compose v2.40.3. Docker reported storage driver `vfs` and
cgroup driver `none` in rootless mode. The YAML resource limits rendered
correctly but the daemon did not enforce per-container cgroup limits here.
`docker stats` repeated enclosing-group counters and `docker top` failed
to resolve the individual paths. The RSS values below come from the host
process table, in KiB, after synthetic smoke checks. They are single-process
snapshots, not peak process-tree measurements or benchmark results.

| Profile or service | Command or check | Outcome |
| --- | --- | --- |
| Compose | `docker compose -f compose.experimental.yaml [--profile PROFILE] config --quiet` | Passed default, each of the four profiles individually and all profiles together. The resolved services had digest pins, loopback bindings, read-only root filesystems and read-only bind mounts. |
| Data and JARs | `./setup.sh routing`, `./setup.sh graphhopper`, `./setup.sh photon-jar` | The downloaded bytes matched the pinned SHA-256 values. Also compared the routing PBF and Photon dump with their published MD5 sums. |
| Valhalla | `pull valhalla`, image CLI probes and `up -d --wait valhalla` | The pinned image pulled and the image probes confirmed curl and the tile, admin and concurrency configuration flags. Three local startup attempts, including after removing the Java and optional images, hit `no space left on device` during VFS container creation. Valhalla did not reach tile generation, readiness, route, restart or resource checks. |
| Photon | `./setup.sh photon /path/to/pinned-dump`, `up -d photon`, `./verify.sh photon`, `restart photon`, `stop photon` | The filter selected 36,203 place records. Embedded OpenSearch imported 36,203 documents, using 14 MiB on disk. Forward and reverse probes passed before and after restart. The loopback endpoint stopped answering after shutdown. Java process RSS 330,588 KiB. |
| OSRM | `run --rm --no-deps osrm osrm-build`, `up -d osrm`, `./verify.sh osrm` | Extract, partition and customize completed in about 96 seconds combined. The MLD data used 130.8 MiB on disk. A synthetic route returned positive distance and duration. BusyBox `wget -Y off -T 3` returned HTTP 200 inside the container. OSRM process RSS 96,380 KiB. |
| GraphHopper | `up -d graphhopper`, `./verify.sh graphhopper` | Imported with Java 21, bundled `car.json`, explicit ignored highways and car contraction hierarchy. The graph used about 24 MiB. A synthetic route returned positive distance and duration. Java process RSS 440,012 KiB. |
| Valkey | `up -d valkey`, `exec valkey valkey-cli ping` | Returned `PONG`. Process RSS 13,520 KiB. |
| Martin | `up -d martin`, `GET /health`, `GET /catalog`, `martin health` | Served the catalog entry for a locally generated empty synthetic MBTiles fixture. Both health probes passed. Process RSS 21,852 KiB. |

Initial attempts exposed several runtime conditions. Docker expands VFS
layers while creating a container. Valhalla initially ran out of space on
the 7.9 GiB filesystem. The separate rootless daemon UID could read
public files after setting their read mode, but could not write host-owned
state, so the stack uses named volumes. The original internal-only Docker
network suppressed host port publishing here. The dedicated bridge with
inter-container communication and masquerading disabled allowed published
loopback ports. GraphHopper initially rejected the absent
`import.osm.ignored_highways` property. The tagged config supplies the
car-specific value. OSRM's BusyBox probe timed out with the inherited proxy
and passed with proxy use disabled. Photon logged that the temporary mount
did not support mapping JNA's native library and continued with native
methods disabled. Import, serving and restart all succeeded.

The root app's Bun and Rust toolchains were absent in this Cloud workspace.
Application CI and conductor campaigns were outside this isolated stack
check. No application contracts or fixture files changed.

The two default services were tested sequentially to free Docker image storage.
The project was shut down at the end with the named volumes and verified
local downloads retained. The prebuilt Europe Photon archive was not
downloaded or exercised.

# Local verification, 2026-12-31 UTC

Linux x86-64, 4 CPUs, 15 GiB, Docker 29.10.2 with the `overlayfs` snapshotter and cgroup v1. Compose v5.8.1.

| Service | Check | Outcome |
| --- | --- | --- |
| Compose | `config --quiet` for the default, each profile and all profiles | Passed |
| Photon 1.3.0 | `setup.sh photon`, `measure.py photon` | Passed on real Lancaster data. 36,203 places imported, 18 of 19 lookups, 423 MiB peak, answered 5.8 s after a kill. Filtering and import took 8 minutes |
| Valhalla 3.9.3 | `measure.py valhalla` | First attempt aborted in `valhalla_build_admins` because of a bare database file name. Passed after the fix, on synthetic streets only |
| OSRM 26.11.0 | `measure.py osrm` | Passed on synthetic streets only |
| GraphHopper 11.2 | `measure.py graphhopper` | Passed on synthetic streets only |
| Lancashire PBF | `setup.sh routing` | **Blocked.** The network policy allowed `download.geofabrik.de` but every TLS connection was reset. Run it on another host, or place the file at `input/lancashire.osm.pbf` and rerun `setup.sh routing`, which verifies it |
| Valkey, Martin | Configuration only | Not started in this session |

[Results and limits](../../docs/development/GEO02_R05_REVIEW.md).

## Real Valencia map, same day

| Service | Where | Outcome |
| --- | --- | --- |
| Valhalla, OSRM, GraphHopper | GitHub runner, [run 53014024588](https://github.com/ConorTttttt/Huber/actions/runs/53014024588) | Built and measured on `valencia-261201.osm.pbf`. Two earlier runs exposed the permit-street and ferry faults |
| Photon | Cloud container | 98,678 places imported. 25 of 26 lookups |
| Geofabrik from the cloud container | | Still reset. GitHub's runners can download it, with one refused connection in five runs |

[Results and limits](../../docs/development/GEO02_VALENCIA_BENCHMARK.md).
