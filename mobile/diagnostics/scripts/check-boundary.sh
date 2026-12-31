#!/usr/bin/env bash
# Fail if booking authority, storage, networking or Holochain reaches the shipped library.
# UniFFI's crate also lists build tools such as tempfile. The linker drops them, see README.
set -euo pipefail
cd "$(dirname "$0")/.."
tree=$(cargo tree --locked -p huber_mobile -e normal,no-proc-macro --target all --prefix none)
banned='^(int01|int02_coordinator|int02_integrity|hdk|hdi|holochain|lair_keystore|rusqlite|libsqlite3-sys|tiny_http|tokio|reqwest|hyper|rand) '
if grep -E "$banned" <<<"$tree"; then
  echo "banned dependency in the mobile library" >&2
  exit 1
fi
echo "boundary ok: $(sort -u <<<"$tree" | grep -vc '(\*)') packages"
