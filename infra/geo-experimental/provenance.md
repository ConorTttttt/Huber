# GEO-02 component and data provenance

Checked 2026-12-26 UTC. The image hashes are multi-platform registry index
digests queried with `docker buildx imagetools inspect`. Docker pulled their
Linux x86-64 images. The GitHub release API published both executable JAR
SHA-256 values and the locally downloaded files matched. These pins are for
this experiment. [ADR-005](../../docs/architecture/decisions/ADR-005-geospatial-stack.md)
is pending.

| Component | Upstream release and publication (UTC) | Verified artifact and SHA-256 | Runtime, licence and notices |
| --- | --- | --- | --- |
| Valhalla | [3.9.3](https://github.com/valhalla/valhalla/releases/tag/3.9.3), 2026-11-17 | [`ghcr.io/valhalla/valhalla:3.9.3`](https://github.com/valhalla/valhalla/pkgs/container/valhalla), `cf618ccafdead96829282acc81a70aa00947c2f28ddcf118f0194acf2fbc7e9d` | Native Ubuntu 24.04 base image. Use the version-matched executables to build and read tiles. MIT. Preserve the [copyright and permission notice](https://github.com/valhalla/valhalla/blob/3.9.3/COPYING). |
| Photon | [1.3.0](https://github.com/komoot/photon/releases/tag/1.3.0), 2026-08-07 | [`photon-1.3.0.jar`](https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar), `a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5`. Runs in Temurin below. | Java 21+. Embedded OpenSearch 3.8.0 observed at runtime, OpenSearch 3.x required for external mode. Use 1.x prebuilt indexes or compatible Nominatim JSONL. Apache-2.0. Preserve the [licence](https://github.com/komoot/photon/blob/1.3.0/LICENSE) and bundled `META-INF/LICENSE*`, `META-INF/NOTICE*` and dependency notices. |
| OSRM | [v6.0.0](https://github.com/Project-OSRM/osrm-backend/releases/tag/v6.0.0), 2025-04-21 | [`ghcr.io/project-osrm/osrm-backend:v6.0.0`](https://github.com/Project-OSRM/osrm-backend/pkgs/container/osrm-backend), `729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564` | Native image with BusyBox runtime tools and shipped Lua profiles. Build and serve MLD files with the same image. BSD-2-Clause. Preserve the [copyright, conditions and disclaimer](https://github.com/Project-OSRM/osrm-backend/blob/v6.0.0/LICENSE.TXT). |
| GraphHopper | [11.1](https://github.com/graphhopper/graphhopper/releases/tag/11.1), 2026-09-29 | [`graphhopper-web-11.1.jar`](https://github.com/graphhopper/graphhopper/releases/download/11.1/graphhopper-web-11.1.jar), `8462f758d9ea49edaded557cec5c687a0a24f004ec371cd4daaeb0534824ea33`. Runs in Temurin below. | [Java 17+](https://github.com/graphhopper/graphhopper/blob/11.1/README.md), with Java 21 here. The release includes [`car.json`](https://github.com/graphhopper/graphhopper/blob/11.1/core/src/main/resources/com/graphhopper/custom_models/car.json). Use the encoded values in the [11.1 example](https://github.com/graphhopper/graphhopper/blob/11.1/config-example.yml). Apache-2.0. Preserve the [licence](https://github.com/graphhopper/graphhopper/blob/11.1/LICENSE.txt) and bundled `META-INF/LICENSE*` and `META-INF/NOTICE*` files. |
| Martin | [martin-v2.1.0](https://github.com/maplibre/martin/releases/tag/martin-v2.1.0), 2026-12-07 | [`ghcr.io/maplibre/martin:2.1.0`](https://github.com/maplibre/martin/pkgs/container/martin), `9c65d7f9cff64805d9cc0a1e7d36ce37e5ed525949d1c9a1ea19f8dcbc7d1493` | Native image with no shell. Supplies `martin health`. Needs local MBTiles or PMTiles for this profile. Dual [Apache-2.0](https://github.com/maplibre/martin/blob/martin-v2.1.0/LICENSE-APACHE) or [MIT](https://github.com/maplibre/martin/blob/martin-v2.1.0/LICENSE-MIT). Preserve licence and copyright notices. |
| Valkey | [9.2.2](https://github.com/valkey-io/valkey/releases/tag/9.2.2), 2026-12-09 | [`docker.io/valkey/valkey:9.2.2`](https://hub.docker.com/r/valkey/valkey), `4f4df4329a2987d49cc51196136f523cbba2f8bd331cca23a7d85ca058e2d28d` | Native server and `valkey-cli`. BSD-3-Clause. Retain [notices and conditions](https://github.com/valkey-io/valkey/blob/9.2.2/COPYING). Configured as a disposable local cache. |
| Eclipse Temurin | [21.0.11+10](https://github.com/adoptium/temurin21-binaries/releases/tag/jdk-21.0.11%2B10), JVM build dated 2026-04-21 | [`docker.io/library/eclipse-temurin:21.0.11_10-jre-noble`](https://hub.docker.com/_/eclipse-temurin), `b251c6e60516a48d6511a33b9afc2f8b1a427e53a598b16c1f29390c9bf916bd` | Ubuntu 24.04 JRE image, verified `java -version`. OpenJDK GPL-2.0 with Classpath Exception. Preserve the image and JVM [licence and notices](https://adoptium.net/about/). |

The OSRM [v26.11.0 release](https://github.com/Project-OSRM/osrm-backend/releases/tag/v26.11.0)
exists. Its registry digest is **unverified**. Both `:v26.11.0` and
`:26.11.0` returned not found in GHCR. The pinned v6.0.0 tag resolved.
The Git tag prefix for Martin differs from its registry tag.

## Lancashire router input

| Evidence | Value |
| --- | --- |
| Canonical URL | [lancashire-latest.osm.pbf](https://download.geofabrik.de/europe/united-kingdom/england/lancashire/lancashire-latest.osm.pbf) |
| Publisher checksum URL | [lancashire-latest.osm.pbf.md5](https://download.geofabrik.de/europe/united-kingdom/england/lancashire/lancashire-latest.osm.pbf.md5), HTTP 200, MD5 `67367fc687699640a6e1a95a9fafa855` |
| Redirect and pinned source | HTTP 307 to [lancashire-261225.osm.pbf](https://download.geofabrik.de/europe/united-kingdom/england/lancashire/lancashire-261225.osm.pbf) |
| Retrieval | Dated download completed 2026-12-26 01:18:14 UTC. Canonical download also completed after a timeout and retry and matched both hashes. |
| Publication | Dated response Last-Modified 2026-12-26 00:24:35 UTC. PBF header replication timestamp 2026-12-25 21:21:35 UTC, sequence 5006. |
| Size | 43,405,860 bytes |
| Local SHA-256 | `ddfd8a516aa38be6410b4922a49462f6a73ab5d579cec5b3ba26cb881bb1e4bf` |
| Terms | [Geofabrik extracts](https://download.geofabrik.de/) use OpenStreetMap data under [ODbL 1.0](https://www.openstreetmap.org/copyright). Attribute © OpenStreetMap contributors and comply with ODbL on public use or distribution of derived databases and produced works. |

## Photon geocoding input

The [British Isles release dump](https://download1.graphhopper.com/public/europe/british-islands/index.html)
is an OpenStreetMap derivative published by GraphHopper for Photon. The
dated [JSONL archive](https://download1.graphhopper.com/public/europe/british-islands/photon-dump-british-islands-release-261220.jsonl.zst)
was 1,047,045,666 bytes. Its header records data timestamp
2026-12-19 23:59:17 UTC and its server Last-Modified was
2026-12-21 07:31:29 UTC. The downloaded archive matched the published
[MD5](https://download1.graphhopper.com/public/europe/british-islands/photon-dump-british-islands-release-261220.jsonl.zst.md5)
`3a39f0d13294b0a90a961da32ddc1712`. The observed SHA-256 was
`9ac13e712c1fcd5e007bada640e2000fa80e7f8682d1ea5886df6c5471d246b3`.
The local index clips place centroids to a Lancaster bounding box and imports
English plus local names. This is a separate data source and date from the
routing extract. The same OpenStreetMap attribution and ODbL terms apply.
