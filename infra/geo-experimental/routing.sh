#!/bin/sh
set -eu

pbf=/input/map.osm.pbf
test -s "$pbf"
hash=$(sha256sum "$pbf")
hash=${hash%% *}
cd /state

# Graph formats and costs change between releases, so each cache name carries the engine version.
case "$1" in
  valhalla)
    graph="tiles-3.9.3-$hash-v2"
    if [ ! -d "$graph" ]; then
      stage=$(mktemp -d .build.XXXXXX)
      trap 'rm -rf "$stage"' EXIT
      (
        cd "$stage"
        # Upstream opens permit-only streets to every car and lets trips start on a ferry line.
        sed -e '/^access = {/,/^}/ s/\["permit"\] = "true"/["permit"] = "false"/' \
          -e '/^motor_vehicle = {/,/^}/ s/\["permit"\] = "true"/["permit"] = "false"/' \
          -e 's/local ferry = kv\["route"\] == "ferry"/local ferry = false/' \
          /jars/valhalla-graph-3.9.3.lua > graph.lua
        test "$(diff /jars/valhalla-graph-3.9.3.lua graph.lua | grep -c '^>')" = 3
        # The admin path needs a parent directory. The builder aborts on a bare file name.
        valhalla_build_config --mjolnir-tile-dir tiles --mjolnir-tile-extract "" \
          --mjolnir-graph-lua-name "$PWD/graph.lua" --mjolnir-admin ./admins.sqlite --mjolnir-concurrency 2 > valhalla.json
        valhalla_build_admins -c valhalla.json "$pbf"
        valhalla_build_tiles -c valhalla.json "$pbf"
      )
      mv -T "$stage" "$graph"
      trap - EXIT
    fi
    cd "$graph"
    exec valhalla_service valhalla.json 2
    ;;
  osrm-build)
    graph="mld-26.11.0-$hash-v1"
    if [ -d "$graph" ]; then
      printf '%s\n' "Already prepared: $graph"
      exit 0
    fi
    stage=$(mktemp -d .build.XXXXXX)
    trap 'rm -rf "$stage"' EXIT
    (
      cd "$stage"
      cp "$pbf" map.osm.pbf
      osrm-extract -t 2 -p /opt/car.lua map.osm.pbf
      osrm-partition -t 2 map.osrm
      osrm-customize -t 2 map.osrm
      rm map.osm.pbf
    )
    mv -T "$stage" "$graph"
    trap - EXIT
    ;;
  osrm)
    graph="mld-26.11.0-$hash-v1"
    test -d "$graph" || { echo "Run the osrm-build command for this PBF first." >&2; exit 1; }
    # The default INFO level logs every request path, which holds the trip coordinates.
    exec osrm-routed -t 2 --verbosity WARNING --algorithm mld --ip 0.0.0.0 "$graph/map.osrm"
    ;;
  graphhopper)
    config=/config/graphhopper.yml
    config_hash=$(sha256sum "$config")
    exec java -Xmx1200m "-Ddw.graphhopper.datareader.file=$pbf" \
      "-Ddw.graphhopper.graph.location=/state/graph-11.2-$hash-${config_hash%% *}" \
      -jar /jars/graphhopper-web-11.2.jar server "$config"
    ;;
  *)
    echo "Usage: routing.sh valhalla|osrm-build|osrm|graphhopper" >&2
    exit 2
    ;;
esac
