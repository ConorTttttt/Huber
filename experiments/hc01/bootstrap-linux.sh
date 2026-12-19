#!/usr/bin/env bash
# Install only into the ignored build directory. Digests from the GitHub release API.
set -euo pipefail
cd "$(dirname "$0")"
test "$(uname -sm)" = "Linux x86_64"
mkdir -p target/bin
while read -r digest name; do
  file="target/bin/$name"
  if ! echo "$digest  $file" | sha256sum --check --status 2>/dev/null; then
    curl -fsSL --retry 3 "https://github.com/holochain/holochain/releases/download/holochain-0.7.2/$name-x86_64-unknown-linux-gnu" -o "$file.download"
    echo "$digest  $file.download" | sha256sum --check
    chmod +x "$file.download"
    mv "$file.download" "$file"
  fi
  "$file" --version
done <<'DIGESTS'
52af35d1d68ebe40b15af8ae998b0a2dc50bd3bb488451b609d48587a68171bb hc
7db9c857fe06beae6eb81491bfbbd2f09aa1c8d540f86b8fe78d2bfc29acc3c2 holochain
c235d6e4af1a056f164541443964d4e9bb9a01a6399f203d014c2e0ab6721fa4 kitsune2-bootstrap-srv-iroh-relay
DIGESTS
rustup target add wasm32-unknown-unknown
npm ci --ignore-scripts
