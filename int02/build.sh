#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$PWD/target/bin:$PATH"
cargo build --locked --release --target wasm32-unknown-unknown -p int02_coordinator -p int02_integrity
hc dna pack bundle
hc app pack bundle
