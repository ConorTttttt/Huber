#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/target/bin:$PATH"
./build.sh
node test.mjs
