#!/usr/bin/env bash
# Build the release app, run it on a booted simulator and print the report.
# usage: run-ios-simulator.sh [simulator UDID]
set -euo pipefail
cd "$(dirname "$0")/../ios"
device=${1:-booted}
app=org.huber.diagnostics
xcodebuild -quiet -project HuberDiagnostics.xcodeproj -scheme HuberDiagnostics \
  -configuration Release -destination 'generic/platform=iOS Simulator' ARCHS=arm64 \
  -derivedDataPath build build
xcrun simctl install "$device" build/Build/Products/Release-iphonesimulator/HuberDiagnostics.app
log=$(mktemp)
xcrun simctl launch --console-pty --terminate-running-process "$device" $app >"$log" 2>&1 &
trap 'xcrun simctl terminate "$device" $app >/dev/null 2>&1 || true; kill %1 2>/dev/null || true' EXIT
for _ in $(seq 180); do
  if grep -q '^RESULT' "$log"; then
    cat "$log"
    grep -q '^RESULT PASS' "$log"
    exit
  fi
  sleep 1
done
echo "no result after 180 s" >&2
cat "$log" >&2
exit 1
