#!/bin/bash
set -eu
umask 077
lab=$(cd "$(dirname "$0")" && pwd)
export HC03_CONDUCTOR="$lab/../hc01/target/bin/holochain"
export PATH="$lab/meter:$lab/../hc01/target/bin:$PATH"
export HC01_VERBOSE=1
export HC03_LOGDIR="$(realpath "$1")"
mkdir -p "$HC03_LOGDIR"
cd "$lab/../hc01"
timeout -k 8 450 taskset -c "$2" node ../hc03/runtime.mjs "$HC03_LOGDIR/rows.json" >"$HC03_LOGDIR/local.log" 2>&1
