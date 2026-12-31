#!/usr/bin/env bash
set -euo pipefail

# Synthetic points in the chosen area. No journey data.
probe() {
    jq -er --arg area "${GEO_AREA:-valencia}" ".[\$area]$1" "$(dirname -- "${BASH_SOURCE[0]}")/areas.json"
}
lon_a=$(probe '.probe.from[0]')
lat_a=$(probe '.probe.from[1]')
lon_b=$(probe '.probe.to[0]')
lat_b=$(probe '.probe.to[1]')
country=$(probe '.photon.country | ascii_upcase')

get() {
    curl --noproxy '*' --fail --silent --show-error --max-time 10 "$@"
}

valhalla() {
    get http://127.0.0.1:18002/status | jq -e '.version | strings'
    # POST only. Valhalla logs the full URL of a GET, which would hold the coordinates.
    get http://127.0.0.1:18002/route --data \
        "{\"locations\":[{\"lat\":$lat_a,\"lon\":$lon_a},{\"lat\":$lat_b,\"lon\":$lon_b}],\"costing\":\"auto\"}" |
        jq -e '.trip.summary | (.length > 0 and .time > 0)'
}

photon() {
    get -G http://127.0.0.1:12322/api \
        --data-urlencode "q=$(probe .probe.street)" --data-urlencode 'limit=5' |
        jq -e --arg country "$country" --arg expect "$(probe .probe.expect)" 'any(.features[]; .properties.countrycode == $country and
            ([.properties.name, .properties.street] | map(strings) | any(test($expect; "i"))))'
    get -G http://127.0.0.1:12322/reverse \
        --data-urlencode "lat=$lat_a" --data-urlencode "lon=$lon_a" --data-urlencode 'limit=1' |
        jq -e --arg country "$country" 'any(.features[]; .properties.countrycode == $country and .geometry.type == "Point")'
}

case "${1:-default}" in
    default) valhalla; photon ;;
    valhalla) valhalla ;;
    photon) photon ;;
    osrm)
        get "http://127.0.0.1:15000/route/v1/driving/$lon_a,$lat_a;$lon_b,$lat_b?overview=false" |
            jq -e '.code == "Ok" and any(.routes[]; .distance > 0 and .duration > 0)'
        ;;
    graphhopper)
        get -G http://127.0.0.1:18989/route --data-urlencode 'profile=car' \
            --data-urlencode "point=$lat_a,$lon_a" --data-urlencode "point=$lat_b,$lon_b" |
            jq -e 'any(.paths[]; .distance > 0 and .time > 0)'
        ;;
    *)
        echo "Usage: $0 [default|valhalla|photon|osrm|graphhopper]" >&2
        exit 2
        ;;
esac
