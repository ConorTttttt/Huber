# GEO-02 component and data provenance

Checked 2026-12-26 UTC. OSRM and GraphHopper were changed and checked on 2026-12-31. The image hashes are multi-platform registry index
digests queried with `docker buildx imagetools inspect`. Docker pulled their
Linux x86-64 images. The GitHub release API published both executable JAR
SHA-256 values and the locally downloaded files matched. These pins are for
this experiment. [ADR-005](../../docs/architecture/decisions/ADR-005-geospatial-stack.md)
accepts Valhalla and Photon for experiments and synthetic demonstrations only.

| Component | Upstream release and publication (UTC) | Verified artifact and SHA-256 | Runtime, licence and notices |
| --- | --- | --- | --- |
| Valhalla | [3.9.3](https://github.com/valhalla/valhalla/releases/tag/3.9.3), 2026-11-17 | [`ghcr.io/valhalla/valhalla:3.9.3`](https://github.com/valhalla/valhalla/pkgs/container/valhalla), `cf618ccafdead96829282acc81a70aa00947c2f28ddcf118f0194acf2fbc7e9d` | Native Ubuntu 24.04 base image. Use the version-matched executables to build and read tiles. MIT. Preserve the [copyright and permission notice](https://github.com/valhalla/valhalla/blob/3.9.3/COPYING). |
| Photon | [1.3.0](https://github.com/komoot/photon/releases/tag/1.3.0), 2026-08-07 | [`photon-1.3.0.jar`](https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar), `a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5`. Runs in Temurin below. | Java 21+. Embedded OpenSearch 3.8.0 observed at runtime, OpenSearch 3.x required for external mode. Use 1.x prebuilt indexes or compatible Nominatim JSONL. Apache-2.0. Preserve the [licence](https://github.com/komoot/photon/blob/1.3.0/LICENSE) and bundled `META-INF/LICENSE*`, `META-INF/NOTICE*` and dependency notices. |
| OSRM | [v26.11.0](https://github.com/Project-OSRM/osrm-backend/releases/tag/v26.11.0), 2026-11-01 | [`ghcr.io/project-osrm/osrm-backend:v26.11.0-debian`](https://github.com/Project-OSRM/osrm-backend/pkgs/container/osrm-backend), `e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b` | Debian 13 image with bash and the shipped Lua profiles, without curl or wget. Build and serve MLD files with the same image. BSD-2-Clause. Preserve the [copyright, conditions and disclaimer](https://github.com/Project-OSRM/osrm-backend/blob/v26.11.0/LICENSE.TXT). |
| GraphHopper | [11.2](https://github.com/graphhopper/graphhopper/releases/tag/11.2), 2026-12-29 | [`graphhopper-web-11.2.jar`](https://github.com/graphhopper/graphhopper/releases/download/11.2/graphhopper-web-11.2.jar), `d896ca70d4623131d8e1afff0f839ce7c5a3640ed3043c87e6c53193e6719136`, 47,330,506 bytes. Runs in Temurin below. | [Java 17+](https://github.com/graphhopper/graphhopper/blob/11.2/README.md), with Java 21 here. The release includes [`car.json`](https://github.com/graphhopper/graphhopper/blob/11.2/core/src/main/resources/com/graphhopper/custom_models/car.json). Use the encoded values in the [11.2 example](https://github.com/graphhopper/graphhopper/blob/11.2/config-example.yml). Apache-2.0. Preserve the [licence](https://github.com/graphhopper/graphhopper/blob/11.2/LICENSE.txt) and bundled `META-INF/LICENSE*` and `META-INF/NOTICE*` files. |
| Martin | [martin-v2.1.0](https://github.com/maplibre/martin/releases/tag/martin-v2.1.0), 2026-12-07 | [`ghcr.io/maplibre/martin:2.1.0`](https://github.com/maplibre/martin/pkgs/container/martin), `9c65d7f9cff64805d9cc0a1e7d36ce37e5ed525949d1c9a1ea19f8dcbc7d1493` | Native image with no shell. Supplies `martin health`. Needs local MBTiles or PMTiles for this profile. Dual [Apache-2.0](https://github.com/maplibre/martin/blob/martin-v2.1.0/LICENSE-APACHE) or [MIT](https://github.com/maplibre/martin/blob/martin-v2.1.0/LICENSE-MIT). Preserve licence and copyright notices. |
| Valkey | [9.2.2](https://github.com/valkey-io/valkey/releases/tag/9.2.2), 2026-12-09 | [`docker.io/valkey/valkey:9.2.2`](https://hub.docker.com/r/valkey/valkey), `4f4df4329a2987d49cc51196136f523cbba2f8bd331cca23a7d85ca058e2d28d` | Native server and `valkey-cli`. BSD-3-Clause. Retain [notices and conditions](https://github.com/valkey-io/valkey/blob/9.2.2/COPYING). Configured as a disposable local cache. |
| Eclipse Temurin | [21.0.11+10](https://github.com/adoptium/temurin21-binaries/releases/tag/jdk-21.0.11%2B10), JVM build dated 2026-04-21 | [`docker.io/library/eclipse-temurin:21.0.11_10-jre-noble`](https://hub.docker.com/_/eclipse-temurin), `b251c6e60516a48d6511a33b9afc2f8b1a427e53a598b16c1f29390c9bf916bd` | Ubuntu 24.04 JRE image, verified `java -version`. OpenJDK GPL-2.0 with Classpath Exception. Preserve the image and JVM [licence and notices](https://adoptium.net/about/). |

The Git tag prefix for Martin differs from its registry tag.

## Version changes on 2026-12-31

**OSRM v6.0.0 to v26.11.0.** The earlier record found no image because current
tags end in `-debian`. `:v26.11.0` still returns not found, `:v26.11.0-debian`
resolves to the digest above and its label names source revision
`00338a142ace7c0b92d74c630e230f074296ab30`. The v6.0.0 image is 20 months older.

**GraphHopper 11.1 to 11.2.** [GHSA-mg8w-mq9r-f9c6](https://github.com/graphhopper/graphhopper/security/advisories/GHSA-mg8w-mq9r-f9c6)
is critical: an unauthenticated `POST /route` with a crafted `custom_model` runs
Java code in versions 3.0 to 11.0. The advisory lists 11.1 as fixed. Comparing the
two JARs file by file, 11.2 changes three classes, all of them custom-model
parsing (`CustomModelParser`, its inner class and `ValueExpressionVisitor`), plus version metadata. We
treat that as further hardening of the same input path. The 11.2 release page could
not be read during this check, so its own explanation is not quoted here. The GitHub
JAR matches the SHA-256 published by [Maven Central](https://repo1.maven.org/maven2/com/graphhopper/graphhopper-web/11.2/).
A loopback port does not make this moot, because any local program can post to it.

**Valhalla stays at 3.9.3** and Photon at 1.3.0. R05 names Valhalla 3.8.3, an older
release from July 2026. GHCR lists no Valhalla release tag above 3.9.3.

## Valencia inputs

| Item | Map | Address dump |
| --- | --- | --- |
| Source | [valencia-261201.osm.pbf](https://download.geofabrik.de/europe/spain/valencia/valencia-261201.osm.pbf) | [photon-dump-spain-release-261220.jsonl.zst](https://download1.graphhopper.com/public/europe/spain/photon-dump-spain-release-261220.jsonl.zst) |
| Published | 2 December 2026, 01:51:43 GMT | 21 December 2026, 07:31:09 GMT. Data to 19 December, 23:59:17 UTC |
| Size | 141,882,049 bytes | 516,116,426 bytes |
| SHA-256 | `ac0959b9ec79fd317e3349edca0687445a90d7bd13fc0e0a6fc52c7c0fc8bc27` | `f215b348e7dd7503f06f6ec301fdcc40374e0f705ffce46b022b0563aee8d02c` |
| Publisher's MD5 | `f238ee16dc7c3d19723b79b55c43fd49`, matched | `faf62e33bdce0439d05b69742e4ea867`, matched |
| Licence | ODbL 1.0, © OpenStreetMap contributors | Same |
| Clipping | None. The whole Valencian Community is routed | Place centres within -0.56, 39.38, -0.27, 39.56. 98,678 places kept |

The 1 December file was chosen because Geofabrik's listing shows first-of-month files outliving daily ones. Its age at deletion is not documented. See [keeping the files](#keeping-the-files).

Valhalla also reads [graph.lua at tag 3.9.3](https://raw.githubusercontent.com/valhalla/valhalla/3.9.3/lua/graph.lua) (MIT), SHA-256 `e594750d6dd407a55d627a5165da0901b7c1900411de96326bf2d4c1e7b2fe6e`. `routing.sh` changes three lines and stops if it changes any other number.

Independent distances come from the [CartoCiudad route service](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf), CC BY 4.0 scne.es.

### Keeping the files

[`areas.json`](areas.json) identifies each file by its dated URL and SHA-256. `setup.sh` tries these in order and installs nothing that has another hash:

1. A file already in `GEO_STATE_DIR`, for example one copied in by hand.
2. The publisher's dated URL in the table above.
3. A copy kept as a GitHub artifact by the [dataset workflow](../../.github/workflows/geo-datasets.yml), named `geo02-valencia-map-<sha256>` or `geo02-valencia-photon-<sha256>`. Each holds the unmodified file and a notice with its source, hash and licence.

With none of them it stops with exit status 3.

**An artifact is a spare, not an archive.** It lasts 90 days at most and disappears with the repository. Run the workflow again before it expires. It renews from the old copy if the publisher's file is gone. Copies exist for Valencia only, not for Lancaster.

To restore outside GitHub, with `gh` signed in:

```sh
export GEO_AREA=valencia GEO_STATE_DIR=/absolute/path/outside/the/checkout
export GEO_RETAINED_REPO=ConorTttttt/Huber
export GEO_SOURCE=retained   # Leave this out to try the publisher first.
./setup.sh fetch map && ./setup.sh fetch photon
```

**Proposal for lasting storage, which needs the maintainer.** Attach both files and the notice to one GitHub pre-release used only for data, such as `data-valencia-2026-12`, and add its URLs as a source in `setup.sh`. Both files are under GitHub's 2 GiB limit for one release file, and a public release has no expiry date or storage charge. ODbL 1.0 allows sharing unmodified copies with the attribution and licence notice. It is not done, because nothing here is released without approval. A storage bucket would also work, but needs an account, credentials and a monthly cost.

**A newer map is another dataset.** The 1 January 2027 file, which Geofabrik's listing suggests it keeps for years, needs its own block in `areas.json`, its own road-rule counts and its own results beside these. Never put its numbers in the December tables.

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

Geofabrik [deletes dated extracts after a while](https://download.geofabrik.de/technical.html).
Its listing keeps only the first of January for past years, so the 25 December file
will stop downloading. Keep a verified copy, or move the pin to the 1 January 2027
file and repeat the measurements.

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
