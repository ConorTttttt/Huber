#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/../hc01/target/bin:$PATH"
cargo build --locked -p hc02_authority
cargo build --locked --release --target wasm32-unknown-unknown -p hc02_integrity -p hc02_coordinator
hc dna pack bundle
hc app pack bundle
ln -sf hc02.happ bundle/hc01.happ
