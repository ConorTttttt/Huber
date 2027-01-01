#!/usr/bin/env bash
# Fetches and builds the pinned PeerKit commit into ./upstream, which Git ignores. Nothing from
# PeerKit is copied into Huber. To use a checkout that is already built, skip this script, run
# `npm ci` and set PEERKIT_DIR to its absolute path.
set -euo pipefail
cd "$(dirname "$0")"
sha=42b21524a3c261a1cd50415e5dcdde4106bf8da6
if [ ! -d upstream ]; then
  git init -q upstream
  git -C upstream fetch -q --depth 1 https://github.com/holochain/peerkit.git "$sha"
  git -C upstream checkout -q FETCH_HEAD
fi
[ "$(git -C upstream rev-parse HEAD)" = "$sha" ] || { echo "upstream is not at $sha" >&2; exit 1; }
(cd upstream && npm ci --no-fund --no-audit && npm run build:dist)
npm ci --no-fund --no-audit
