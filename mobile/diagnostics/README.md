# Mobile diagnostics

Two small apps that ask one question: does Huber's existing Rust verification work inside a native Android and iOS app? Synthetic data only. They are not Huber clients, cannot book or sign for a participant, and must not be published.

Findings, key limits and the phone test plan: [MOBILE-01 feasibility](../../docs/development/MOBILE01_FEASIBILITY.md). Design decision: [ADR-016](../../docs/architecture/decisions/ADR-016-mobile-ffi.md).

| Path | Contents |
|---|---|
| `ffi/` | The shared library: read-only calls over `int02_protocol` and `huber-core` |
| `bindgen/` | UniFFI generator, build time only |
| `fixtures/` | The frozen golden vector, and a signed one from public test seeds |
| `android/` | Kotlin app, no permissions |
| `ios/` | Swift app and Xcode project |
| `scripts/` | Builds, runs and the dependency boundary check |

This directory has its own Cargo workspace and lock. Bindings and binaries go to ignored directories.

## Library

```sh
cargo test --locked -p huber_mobile
scripts/check-boundary.sh
python3 scripts/fixtures.py --check   # needs the cryptography package
```

## Android

You need JDK 17 or newer, Gradle 9.9.4 and these SDK packages: `platforms;android-37.0`, `build-tools;36.0.0`, `ndk;29.0.14206865`. Installing them means accepting Google's SDK licence.

```sh
export ANDROID_HOME=/path/to/sdk
scripts/build-android.sh                       # ABIS="arm64-v8a" builds one
(cd android && gradle testDebugUnitTest assembleDebug assembleRelease)
scripts/run-android.sh android/app/build/outputs/apk/release/app-release.apk
```

The last command needs `adb` and one phone with USB debugging, or an emulator. The release build is optimised and minified but signed with your local debug key, so it installs for measurement and cannot be distributed.

## iOS

You need a Mac with Apple silicon, Xcode 26 or newer with an iOS simulator, and `rustup`.

```sh
scripts/build-ios.sh
xcrun simctl boot "iPhone 17"                  # any installed simulator
scripts/run-ios-simulator.sh
```

For a physical iPhone running iOS 16 or later:

1. Run `scripts/build-ios.sh`, then open `ios/HuberDiagnostics.xcodeproj`.
2. Under Signing & Capabilities choose your team and a bundle identifier of your own. A free Apple account works, and its profile expires after seven days.
3. Turn on Developer Mode on the iPhone, then connect it.
4. Edit the scheme, set Run to **Release** and untick **Debug executable**. A debug run gives wrong timings.
5. Run. The report appears on screen.

Do not commit your team identifier, certificates or profiles.

## Reading the report

`PASS` and `FAIL` lines are checks. `INFO` lines describe the device and what its key storage can do, and never fail the run. The report has no serial number, account or location. Say whether it came from a phone, an emulator or a simulator whenever you quote it.
