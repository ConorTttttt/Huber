#!/usr/bin/env bash
# Build the XCFramework and Swift bindings. Needs macOS with Xcode.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(uname -s)" = Darwin || { echo "needs macOS with Xcode" >&2; exit 1; }
# Keep equal to the deployment target in the Xcode project.
export IPHONEOS_DEPLOYMENT_TARGET=16.0
rm -rf generated/swift generated/headers generated/HuberMobile.xcframework
mkdir -p generated/swift generated/headers
libraries=()
for target in aarch64-apple-ios aarch64-apple-ios-sim; do
  rustup target add "$target"
  cargo rustc --locked --release -p huber_mobile --lib --target "$target" --crate-type staticlib
  libraries+=(-library "target/$target/release/libhuber_mobile.a" -headers generated/headers)
done
# The host build keeps the symbols that the generator reads.
(unset IPHONEOS_DEPLOYMENT_TARGET && cargo build --locked -p huber_mobile --lib)
cargo run --locked --quiet -p bindgen -- generate target/debug/libhuber_mobile.dylib \
  --language swift --no-format --out-dir generated/swift
mv generated/swift/HuberMobileFFI.h generated/headers/
# Xcode only finds a module map with this exact name.
mv generated/swift/HuberMobileFFI.modulemap generated/headers/module.modulemap
xcodebuild -create-xcframework "${libraries[@]}" -output generated/HuberMobile.xcframework
