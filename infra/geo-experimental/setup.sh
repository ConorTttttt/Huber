#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

compose=(docker compose -f compose.experimental.yaml)
state=$("${compose[@]}" config --format json |
    jq -er '.services.photon.volumes[] | select(.target == "/jars") | .source | rtrimstr("/jars")')
mkdir -p -- "$state"/{downloads,input,jars,tiles}
# The managed daemon may run as a separate host user. The only shared
# bind-mount inputs are public files. Keep the parent cache directory private.
chmod a+rx -- "$state/jars" "$state/tiles"
exec 9>"$state/.setup.lock"
flock 9

check_sha() {
    printf '%s  %s\n' "$1" "$2" | sha256sum -c -
}

download() (
    url=$1 target=$2 sha=$3
    if [[ -f "$target" ]]; then
        check_sha "$sha" "$target"
        chmod a+r -- "$target"
        exit
    fi
    part=$(mktemp "$target.XXXXXX")
    trap 'rm -f -- "$part"' EXIT
    curl --fail --silent --show-error --location --retry 2 --max-time 1800 \
        --proto '=https' --proto-redir '=https' "$url" -o "$part"
    check_sha "$sha" "$part"
    chmod 0644 "$part"
    mv -T -- "$part" "$target"
)

photon_jar() {
    download https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar \
        "$state/jars/photon-1.3.0.jar" a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5
}

install_photon() {
    "${compose[@]}" run --rm --no-deps -T --entrypoint /bin/sh photon -eu -c '
        if [ -e /data/photon_data ]; then
            echo "Photon index already exists. Select a fresh project before replacing it." >&2
            exit 1
        fi
        stage=$(mktemp -d /data/.install.XXXXXX)
        trap "rm -rf -- \"$stage\"" EXIT
        case "$1" in
            import)
                java -Xmx1536m -jar /jars/photon-1.3.0.jar import -languages en \
                    -data-dir "$stage" -import-file -
                index="$stage/photon_data"
                ;;
            archive)
                tar -xf - --no-same-owner --no-same-permissions -C "$stage"
                find "$stage" -type d -name photon_data > "$stage/indices"
                [ "$(wc -l < "$stage/indices")" -eq 1 ] ||
                    { echo "Expected one photon_data directory." >&2; exit 1; }
                IFS= read -r index < "$stage/indices"
                ;;
        esac
        [ -d "$index" ] && [ -n "$(ls -A "$index")" ]
        mv -T "$index" /data/photon_data
    ' sh "$1"
}

case "${1:-}" in
    routing)
        url=https://download.geofabrik.de/europe/united-kingdom/england/lancashire/lancashire-261225.osm.pbf
        pbf="$state/input/lancashire.osm.pbf"
        sha=ddfd8a516aa38be6410b4922a49462f6a73ab5d579cec5b3ba26cb881bb1e4bf
        download "$url" "$pbf" "$sha"
        jq -n --arg url "$url" --arg sha "$sha" --arg verified "$(date -u +%FT%TZ)" \
            --argjson bytes "$(wc -c < "$pbf")" \
            '{source_url: $url, verified_locally_at: $verified, sha256: $sha,
              size_bytes: $bytes, osm_replication_timestamp: "2026-12-25T21:21:35Z",
              source_last_modified: "2026-12-26T00:24:35Z",
              licence: "ODbL 1.0", attribution: "© OpenStreetMap contributors"}' \
            > "$state/input/source.json"
        ;;
    graphhopper)
        download https://github.com/graphhopper/graphhopper/releases/download/11.1/graphhopper-web-11.1.jar \
            "$state/jars/graphhopper-web-11.1.jar" 8462f758d9ea49edaded557cec5c687a0a24f004ec371cd4daaeb0534824ea33
        ;;
    photon-jar)
        photon_jar
        ;;
    photon)
        photon_jar
        file=photon-dump-british-islands-release-261220.jsonl.zst
        source="https://download1.graphhopper.com/public/europe/british-islands/$file"
        sha=9ac13e712c1fcd5e007bada640e2000fa80e7f8682d1ea5886df6c5471d246b3
        if [[ $# == 2 ]]; then
            archive=$2
            check_sha "$sha" "$archive"
        else
            archive="$state/downloads/$file"
            download "$source" "$archive" "$sha"
        fi
        filtered=$(mktemp "$state/downloads/.lancaster.XXXXXX")
        trap 'rm -f -- "$filtered"' EXIT
        zstd -dc -- "$archive" | python3 filter-photon.py > "$filtered"
        install_photon import < "$filtered"
        jq -n --arg url "$source" --arg sha "$sha" --arg installed "$(date -u +%FT%TZ)" \
            '{source_url: $url, sha256: $sha, installed_at: $installed,
              bounds_wgs84: [-2.92, 53.98, -2.67, 54.12], licence: "ODbL 1.0",
              attribution: "© OpenStreetMap contributors"}' > "$state/downloads/photon-source.json"
        ;;
    photon-archive)
        [[ $# == 3 && $2 = /* && $3 =~ ^[0-9a-f]{64}$ ]] ||
            { echo "Usage: $0 photon-archive /absolute/archive.tar.bz2 SHA256" >&2; exit 2; }
        check_sha "$3" "$2"
        photon_jar
        bzip2 -dc -- "$2" | install_photon archive
        ;;
    *)
        echo "Usage: $0 routing|photon [dump]|photon-jar|photon-archive|graphhopper" >&2
        exit 2
        ;;
esac
