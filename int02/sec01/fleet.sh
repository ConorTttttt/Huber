#!/usr/bin/env bash
# Run from int02 on a trusted rootless Docker host. No private key crosses the mounts.
set -euo pipefail
umask 077
: "${SEC01_HOME:?choose a fresh private directory outside the repository}"
: "${VIRTUAL_ENV:?activate the vault venv}"
root=$(realpath "$SEC01_HOME")
[[ "$root" != "$(realpath ..)"* && $(stat -c %a "$root") == 700 ]]
# Older state keeps its bookings and signer with the Market. Refuse before touching any of it.
if [[ $1 == init || $1 == found ]] && [[ -e $root/market/market.sqlite || -e $root/market/signer ]]; then
 echo "Older SEC-01 state. Use fresh state" >&2
 exit 1
fi
image=huber-sec01-empty:local
nodehome=$(dirname "$(dirname "$(realpath "$(command -v node)")")")
pythonhome=$(dirname "$(dirname "$(realpath "$VIRTUAL_ENV/bin/python3")")")
# A standard rootless daemon maps host ownership to container uid 0. Some
# managed daemons preserve numeric IDs. Detect the actual mapping on the mount.
owner(){ docker run --rm --network none --cap-drop ALL -v /usr:/usr:ro -v /usr/lib:/lib:ro -v /usr/lib64:/lib64:ro -v "$root/$1:/state:ro" "$image" /usr/bin/stat -c %u:%g /state; }
run() {
 local name=$1; shift
 local flags=(--user "$(owner "$name")" --rm --read-only --cap-drop ALL --security-opt=no-new-privileges --tmpfs /tmp --network huber-sec01
 -v /usr:/usr:ro -v /usr/lib:/lib:ro -v /usr/lib64:/lib64:ro
 -v /etc/ssl:/etc/ssl:ro -v "$nodehome:/node:ro"
 -v "$PWD:/app/int02:ro" -w /app/int02 -v "$root/$name:/state"
 -e HOME=/state -e PATH=/node/bin:/app/int02/target/bin:/venv/bin:/usr/bin)
 if [[ $name == market ]]; then
 : # A front end: no booking binary, store or signing key.
 elif [[ $name == witness ]]; then
 flags+=(-v "$(realpath ../target/debug/int01):/app/target/debug/int01:ro")
 else
 flags+=(-v "$pythonhome:$pythonhome:ro" -v "$VIRTUAL_ENV:/venv:ro" -e SEC01_SLOT="$name" -e INT02_HOME=/state
 -v "$(realpath ../target/debug/huber-floor):/app/target/debug/huber-floor:ro")
 fi
 docker run "${flags[@]}" "$@"
}
slot(){ [[ $1 =~ ^[1-5]$ ]]; }
case "$1" in
init)
 docker info --format '{{json .SecurityOptions}}' | grep -q rootless
 docker image inspect "$image" >/dev/null 2>&1 || tar -cf - --files-from /dev/null | docker import - "$image"
 docker network inspect huber-sec01 >/dev/null 2>&1 || docker network create huber-sec01
 mkdir -p "$root/market" "$root/witness"
 for name in market witness; do run "$name" "$image" node sec01/device.mjs "$name"; done
 cp "$root/market/public" "$root/witness/frontend"
 cp "$root/witness/public" "$root/market/witness"
 for i in 1 2 3 4 5; do
 mkdir -p "$root/$i"
 cp "$root/market/public" "$root/$i/market"
 cp "$root/witness/public" "$root/$i/witness"
 done
 ;;
agent)
 slot "$2"
 [[ -f "$root/$2/market" ]]
 run "$2" -d --name "sec01-$2" -p "127.0.0.1:432$2:4320" "$image" node sec01/agent.mjs
 ;;
approve)
 slot "$2"
 [[ -f "$root/$2/market" ]]
 for name in market witness; do
 cp "$root/$2/public" "$root/$name/$2.new"
 mv "$root/$name/$2.new" "$root/$name/$2"
 done
 ;;
# Once, after all five approvals. Never part of a restart: it refuses an existing store.
found) run witness "$image" node sec01/witness.mjs found ;;
witness) run witness -d --name sec01-witness --network-alias witness "$image" node sec01/witness.mjs ;;
market) run market -d --name sec01-market --network-alias market "$image" node sec01/market.mjs ;;
replace)
 slot "$2"
 if docker inspect "sec01-$2" >/dev/null 2>&1; then echo "Stop participant first" >&2; exit 1; fi
 run "$2" "$image" node sec01/device.mjs replace
 ;;
revoke) slot "$2"; docker kill -s USR2 "sec01-$2" ;;
stop) [[ $2 == market || $2 == witness ]] || slot "$2"; docker stop "sec01-$2" ;;
*) exit 1 ;;
esac
