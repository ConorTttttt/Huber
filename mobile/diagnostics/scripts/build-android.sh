#!/usr/bin/env bash
# Build the Rust library for Android and generate the Kotlin bindings from it.
# ABIS="arm64-v8a" limits the build. ANDROID_NDK_HOME defaults to the pinned NDK in ANDROID_HOME.
set -euo pipefail
cd "$(dirname "$0")/.."
NDK=${ANDROID_NDK_HOME:-${ANDROID_HOME:?set ANDROID_HOME}/ndk/29.0.14206865}
MIN_SDK=26
case "$(uname -s)" in Darwin) host=darwin-x86_64 ;; *) host=linux-x86_64 ;; esac
tools="$NDK/toolchains/llvm/prebuilt/$host/bin"
test -x "$tools/llvm-readelf" || { echo "NDK not found at $NDK" >&2; exit 1; }

rm -rf generated/jniLibs generated/kotlin
for abi in ${ABIS:-arm64-v8a armeabi-v7a x86_64}; do
  case $abi in
    arm64-v8a) target=aarch64-linux-android clang=aarch64-linux-android ;;
    armeabi-v7a) target=armv7-linux-androideabi clang=armv7a-linux-androideabi ;;
    x86_64) target=x86_64-linux-android clang=x86_64-linux-android ;;
    *) echo "unknown ABI $abi" >&2; exit 1 ;;
  esac
  rustup target add "$target"
  name=$(tr a-z- A-Z_ <<<"$target")
  env "CARGO_TARGET_${name}_LINKER=$tools/$clang$MIN_SDK-clang" \
    cargo build --locked --release -p huber_mobile --lib --target "$target"
  out=target/$target/release/libhuber_mobile.so
  # Android 15 devices with 16 KB pages refuse a smaller alignment.
  if [ "$abi" != armeabi-v7a ] &&
    "$tools/llvm-readelf" -lW "$out" | awk '$1=="LOAD"{print $NF}' | grep -qv 0x4000; then
    echo "$abi is not aligned for 16 KB pages" >&2
    exit 1
  fi
  install -Dm644 "$out" "generated/jniLibs/$abi/libhuber_mobile.so"
done

# Bindings come from an unstripped library. The host build also serves the desktop unit test.
cargo build --locked -p huber_mobile --lib
case "$(uname -s)" in Darwin) ext=dylib ;; *) ext=so ;; esac
cargo run --locked --quiet -p bindgen -- generate "target/debug/libhuber_mobile.$ext" \
  --language kotlin --no-format --out-dir generated/kotlin
ls -l generated/jniLibs/*
