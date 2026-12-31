#!/usr/bin/env bash
# Usage: sudo ./run.sh [scenario ...]     (RUNS=3 repeats each one; no arguments means all)
# Each scenario gets its own pair of network namespaces, so they run at the same time.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "needs root to make network namespaces" >&2; exit 1; }
cargo build --locked --release --quiet
bin=${CARGO_TARGET_DIR:-target}/release/rt01-transport
[ $# -gt 0 ] || mapfile -t names < <("$bin" list)
[ $# -eq 0 ] || names=("$@")
out=$(mktemp -d)
made=()
cleanup() { for ns in "${made[@]}"; do ip netns del "$ns" 2>/dev/null || true; done; rm -rf "$out"; }
trap cleanup EXIT

i=0
pids=()
for run in $(seq "${RUNS:-1}"); do
  for name in "${names[@]}"; do
    i=$((i + 1))
    s="rt01-$$-$i-s" c="rt01-$$-$i-c"
    ip netns add "$s"; made+=("$s")
    ip netns add "$c"; made+=("$c")
    ip -n "$s" link add veth0 type veth peer name veth0 netns "$c"
    ip -n "$s" addr add 10.99.0.1/24 dev veth0
    ip -n "$c" addr add 10.99.0.2/24 dev veth0
    for ns in "$s" "$c"; do ip -n "$ns" link set lo up; ip -n "$ns" link set veth0 up; done
    RT01_SERVER_NS=$s RT01_CLIENT_NS=$c "$bin" "$name" >"$out/$(printf %04d "$i")" 2>"$out/err-$i" &
    pids+=("$!")
  done
done
failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
echo "| Scenario | Transport | Received | Over 1 s old | Oldest received, s | Age p50, s | Age p95, s | Age max, s | Failures | Notes |"
echo "|---|---|---|---|---|---|---|---|---|---|"
sort -s -t'|' -k2,3 "$out"/0*
[ "$failed" = 0 ] || { cat "$out"/err-* >&2; exit 1; }
