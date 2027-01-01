#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

compose=(docker compose -f compose.experimental.yaml)
state=$("${compose[@]}" config --format json |
    jq -er '.services.photon.volumes[] | select(.target == "/jars") | .source | rtrimstr("/jars")')
area=${GEO_AREA:-valencia}
pin() { jq -er --arg area "$area" ".[\$area]$1" areas.json; }
pin "" > /dev/null || { echo "Unknown GEO_AREA: $area" >&2; exit 2; }
mkdir -p -- "$state"/{downloads,input,jars,tiles}
# The managed daemon may run as a separate host user. The only shared
# bind-mount inputs are public files. Keep the parent cache directory private.
chmod a+rx -- "$state/jars" "$state/tiles"
exec 9>"$state/.setup.lock"
flock 9

check_sha() {
    printf '%s  %s\n' "$1" "$2" | sha256sum -c -
}

try_url() {
    curl --fail --silent --show-error --location --retry 5 --retry-delay 15 --retry-connrefused --max-time 1800 \
        --proto '=https' --proto-redir '=https' "$1" -o "$2" && check_sha "$sha" "$2"
}

# A copy that geo-datasets.yml kept as a GitHub artifact. It expires after 90 days at most.
try_retained() {
    local name=$1 repo=${GEO_RETAINED_REPO:-${GITHUB_REPOSITORY:-}} id
    [[ -n "$name" && -n "$repo" ]] && command -v gh > /dev/null && command -v unzip > /dev/null || return 1
    id=$(gh api "repos/$repo/actions/artifacts?name=$name&per_page=100" \
        --jq '[.artifacts[] | select(.expired | not)][0].id // empty') && [[ -n "$id" ]] || return 1
    gh api "repos/$repo/actions/artifacts/$id/zip" > "$2.zip" &&
        unzip -p "$2.zip" "$file" > "$2" && check_sha "$sha" "$2"
}

# download URL TARGET SHA256 [RETAINED_ARTIFACT]. Installs exactly this file or fails.
download() (
    url=$1 target=$2 sha=$3 file=${1##*/}
    if [[ -f "$target" ]]; then
        check_sha "$sha" "$target"
        chmod a+r -- "$target"
        exit
    fi
    part=$(mktemp "$target.XXXXXX")
    trap 'rm -f -- "$part" "$part.zip"' EXIT
    # GEO_SOURCE=retained tests the kept copy of a dataset alone.
    if [[ -z "${4:-}" || "${GEO_SOURCE:-any}" != retained ]] && try_url "$url" "$part"; then
        echo "Fetched $file from its publisher"
    elif try_retained "${4:-}" "$part"; then
        echo "Fetched $file from the retained artifact $4"
    else
        echo "Cannot get $file with SHA-256 $sha." >&2
        echo "Put a copy with that hash at $target and run this again. Another dated file is another" >&2
        echo "dataset: give it its own pin, fixtures and results. See provenance.md." >&2
        exit 3
    fi
    chmod 0644 "$part"
    mv -T -- "$part" "$target"
)

fetch_map() {
    download "$(pin .map.url)" "$state/input/$area.osm.pbf" "$(pin .map.sha256)" \
        "geo02-$area-map-$(pin .map.sha256)"
}

fetch_photon() {
    local source
    source=$(pin .photon.url)
    download "$source" "$state/downloads/${source##*/}" "$(pin .photon.sha256)" \
        "geo02-$area-photon-$(pin .photon.sha256)"
}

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
                java -Xmx1536m -jar /jars/photon-1.3.0.jar import -languages "$2" \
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
    ' sh "$@"
}

case "${1:-}" in
    fetch)
        case "${2:-}" in
            map) fetch_map ;;
            photon) fetch_photon ;;
            *) echo "Usage: $0 fetch map|photon" >&2; exit 2 ;;
        esac
        ;;
    routing)
        url=$(pin .map.url)
        pbf="$state/input/$area.osm.pbf"
        sha=$(pin .map.sha256)
        fetch_map
        download https://raw.githubusercontent.com/valhalla/valhalla/3.9.3/lua/graph.lua \
            "$state/jars/valhalla-graph-3.9.3.lua" e594750d6dd407a55d627a5165da0901b7c1900411de96326bf2d4c1e7b2fe6e
        jq -n --arg url "$url" --arg sha "$sha" --arg verified "$(date -u +%FT%TZ)" \
            --arg published "$(pin .map.published)" --argjson bytes "$(wc -c < "$pbf")" \
            '{source_url: $url, verified_locally_at: $verified, sha256: $sha,
              size_bytes: $bytes, source_last_modified: $published,
              licence: "ODbL 1.0", attribution: "© OpenStreetMap contributors"}' \
            > "$state/input/$area.json"
        ;;
    graphhopper)
        download https://github.com/graphhopper/graphhopper/releases/download/11.2/graphhopper-web-11.2.jar \
            "$state/jars/graphhopper-web-11.2.jar" d896ca70d4623131d8e1afff0f839ce7c5a3640ed3043c87e6c53193e6719136
        ;;
    photon-jar)
        photon_jar
        ;;
    photon)
        photon_jar
        source=$(pin .photon.url)
        file=${source##*/}
        sha=$(pin .photon.sha256)
        if [[ $# == 2 ]]; then
            archive=$2
            check_sha "$sha" "$archive"
        else
            archive="$state/downloads/$file"
            fetch_photon
        fi
        filtered=$(mktemp "$state/downloads/.$area.XXXXXX")
        trap 'rm -f -- "$filtered"' EXIT
        zstd -dc -- "$archive" | python3 filter-photon.py "$area" > "$filtered"
        install_photon import "$(pin .photon.languages)" < "$filtered"
        jq -n --arg url "$source" --arg sha "$sha" --arg installed "$(date -u +%FT%TZ)" \
            --argjson bounds "$(jq -c --arg area "$area" '.[$area].bounds' areas.json)" \
            '{source_url: $url, sha256: $sha, installed_at: $installed,
              bounds_wgs84: $bounds, licence: "ODbL 1.0",
              attribution: "© OpenStreetMap contributors"}' > "$state/downloads/photon-$area.json"
        ;;
    photon-archive)
        [[ $# == 3 && $2 = /* && $3 =~ ^[0-9a-f]{64}$ ]] ||
            { echo "Usage: $0 photon-archive /absolute/archive.tar.bz2 SHA256" >&2; exit 2; }
        check_sha "$3" "$2"
        photon_jar
        bzip2 -dc -- "$2" | install_photon archive
        ;;
    *)
        echo "Usage: $0 routing|photon [dump]|fetch map|fetch photon|photon-jar|photon-archive|graphhopper" >&2
        exit 2
        ;;
esac
