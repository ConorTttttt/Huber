# MOBILE-01 preliminary engineering

Draft for review, 2026-12-31, against `main` `fe96dfc`. This prepares work package 1 of [MOBILE-01](specs/MOBILE-01.md). It does not complete the milestone, which still depends on SEC-02, REL-01 and physical phones.

## Answer so far

- **Huber's domain and verification code can be reused in native apps without changing it.** The same Rust source passes the frozen golden vector through Kotlin on an Android emulator and through Swift on an iPhone simulator.
- **Hardware-backed Holochain signing is not available as it stands.** Some Android phones can hold an Ed25519 key in hardware. iPhones offer no way to. Holochain's keystore uses neither.
- **Neither place for Holochain is shown to work.** Nothing here ran a conductor. The remote option also has a gap that code must close first.

No physical phone was used.

## The library

[`mobile/diagnostics/ffi`](../../mobile/diagnostics/ffi/src/lib.rs) exposes these calls through [UniFFI](../architecture/decisions/ADR-013-mobile-ffi.md).

| Call | Returns | Reuses |
|---|---|---|
| `versions` | Interface, protocol and library versions | |
| `verify_golden_vector` | Digest, recomputed on this processor | `int02_protocol` |
| `validate_agreement` | Summary of exact canonical terms | `Terms::parse`, `digest` |
| `statement_text` | The text that a role signs | `consent`, `receipt`, `retained` |
| `verify_statement` | Whether one signature is valid | Same, with `ed25519-dalek` |
| `agreement_status` | Unsigned, partly signed, awaiting seal or sealed | Same |
| `verify_evidence` | Terms and the caller's role, after three signatures | `Evidence`, same |
| `ride_status` | Phase, revision and holds of a serialized core ride | `huber_core::Ride::holds` |

What it deliberately does not do:

- **Decide or change a booking.** No transition is exported, and `int01` is not a dependency.
- **Sign, or accept a private key.** Signing waits for a custody decision.
- **Claim a live status.** `Sealed` means the Market committed at revision 5. It says nothing about later travel, a dispute or settlement. `ride_status` reads unsigned data and trusts its source. The Market does not send that exact shape to clients today.
- **Judge expiry.** Old agreements must stay verifiable.

Errors are classes with no input, key or parser text. Input over 16 KB is refused before parsing.

### Isolation

- Own workspace and `Cargo.lock`. The root and `int02` manifests, locks and sources are unchanged, so the DNA hash cannot change.
- [`check-boundary.sh`](../../mobile/diagnostics/scripts/check-boundary.sh) fails if the Market, SQLite, HTTP, an async runtime, Holochain or a random generator becomes a dependency.
- The Android library imports no socket function. The Android app requests no permission.
- Outside `mobile/diagnostics/` this adds one workflow, this record, ADR-013 and its index line.

### One repeated call

The Market's signature check is private to the `int01` program, and linking that program would bring in booking authority. The library therefore calls `verify_strict` itself. [A test](../../mobile/diagnostics/ffi/tests/parity.rs) compiles the Market's own source, has it produce evidence, and flips a bit in each byte of a signature to confirm that both sides always agree. The long-term fix is a small verifier crate that both use, outside `int02/protocol` so that the DNA is untouched.

## Evidence

GitHub runs use the workflow [`mobile-diagnostics.yml`](../../.github/workflows/mobile-diagnostics.yml). Each app runs the same nine checks: versions, the golden vector, signed evidence, and six refusals that must arrive as the right error class.

| Where | What ran | Result |
|---|---|---|
| Development VM, Ubuntu 24.04 x86-64, Rust 1.100.1 | Existing workspace format, lint and tests | 69 tests passed |
| Same | Existing `int02_protocol` golden vector | Passed |
| Same | New library: 8 contract and 2 parity tests, boundary check | Passed |
| Same VM, NDK r29, Gradle 9.9.4, Android plugin 9.5.3, JDK 21 | arm64, armv7 and x86-64 libraries. Debug and release apps. Lint | Built |
| Same | Kotlin bindings in a desktop JVM. **Not Android evidence** | Passed |
| [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/52964045716) Android **emulator**, 8.0 (API 26), x86-64 | Debug, then minified release | 9 of 9 in both |
| [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/52964045716) Android **emulator**, 16 (API 36), x86-64, 16 KB memory pages | Debug, then minified release | 9 of 9 in both |
| [Earlier run](https://github.com/ConorTttttt/Huber/actions/runs/52962817847), Android 17 (API 37) emulator, 16 KB pages | Install only | **No result.** The system image's display service crashed repeatedly, and the app never reported |
| [GitHub](https://github.com/ConorTttttt/Huber/actions/runs/52964045716) macOS 26.7.3, Xcode 26.6, arm64 | Release app compiled for a physical iPhone, unsigned, minimum iOS 16.0 | Built, never installed |
| Same run, iPhone **simulator**, iOS 26.5 | Release app | 9 of 9 |
| Physical Android phone | | **Not run** |
| Physical iPhone, signed install | | **Not run** |
| Holochain conductor on any mobile system | | **Not run** |

The golden vector digest was `1745a9765675…` everywhere, matching the frozen value.

Sizes: the release APK is 2.2 MB with three ABIs, and its arm64 Huber library is 587 KB. The unsigned iPhone app is 980 KB. The release app used 11 to 19 MB of memory on the emulators. These describe this small library alone. They say nothing about a phone or a conductor.

The key reports show that the calls work, not where a phone keeps keys. On the Android 16 emulator, Keystore created an Ed25519 key in software and Huber's verifier accepted its signature. StrongBox refused one. On the simulator, a Keychain-stored Ed25519 key also passed, and the Enclave P-256 key came from the Mac that hosts it.

## Packaging

**Android**

- Minimum Android 8.0 (API 26), target API 37. Keystore Ed25519 needs Android 13, so the minimum may rise.
- 64-bit libraries are aligned for 16 KB memory pages, and the build fails otherwise.
- JNA also ships old x86 and MIPS libraries. Without an ABI filter, an APK would install on a device that has no Huber library. The build now filters.
- R8 needs keep rules for JNA and the generated package, because native code finds them by name.
- A 32-bit build works for this library. Whether Holochain supports 32-bit phones was not checked.

**iOS**

- An XCFramework of static libraries, for device and Apple silicon simulator. Intel Mac simulators are left out.
- Minimum iOS 16.0, set in both the Rust build and Xcode. UniFFI does not force this. It is a proposal that covers the phones in the specification.
- A physical iPhone needs a development team, a bundle identifier and a provisioning profile. A free account is enough for a local test. TestFlight or a store needs a paid one, and is out of scope.

**Memory and errors across the boundary**

- Strings are copied both ways and each side frees its own memory. No pointer or long-lived object crosses, so there is nothing to close.
- Calls block. A real app must call them off the main thread, as both diagnostic apps do.
- Panics unwind and become an error that UniFFI raises. The release profile must not use `abort`.
- Private keys must not cross as strings, because Kotlin and Swift strings cannot be reliably erased.

## Key custody

Holochain agent keys are Ed25519. Platform documents say:

| Store | Ed25519 | Source |
|---|---|---|
| Android trusted environment | Required for signing since KeyMint 2, launched with Android 13. A phone upgraded from an older version may lack it | [KeyMint interface](https://android.googlesource.com/platform/hardware/interfaces/+/refs/heads/master/security/keymint/aidl/android/hardware/security/keymint/IKeyMintDevice.aidl), [AOSP](https://source.android.com/docs/security/features/keystore) |
| Android StrongBox | Not supported | Same interface |
| iOS Secure Enclave | Not supported. P-256, ML-KEM and ML-DSA only, and no key can be imported | [CryptoKit](https://developer.apple.com/documentation/cryptokit/secureenclave), [Apple guide](https://developer.apple.com/documentation/security/protecting-keys-with-the-secure-enclave) |
| iOS Keychain | Can store the bytes, but the key is in app memory while signing | Apple guide |

These are documents, not measurements. Both apps ask the device directly: they create a throwaway key, sign a synthetic consent, check it with Huber's own verifier and report where the key lives. Only a phone's answer counts.

**The harder problem is Holochain.** Its keystore, Lair, creates and holds its own Ed25519 keys in software. The conductor configuration in 0.7.2 offers a test keystore, Lair in the same process, or Lair over a local Unix socket or Windows pipe. None can use a key that lives in Android Keystore. So even where the hardware can sign, embedded Holochain could not use it without an upstream change.

The realistic candidate on both systems is **wrapping**: hardware protects the secret at rest, and Lair unlocks it into memory to sign. That protects a stolen file. It does not protect against a compromised app. Use platform encryption and Lair's own format for this, not a new scheme, and have it reviewed under SEC-02.

## Where Holochain could run

Both candidates are open. Neither was run.

| | Embedded | Remote |
|---|---|---|
| On the phone | Conductor, Lair, vault and this library | Keys, vault and this library |
| Elsewhere | Nothing private | Conductor and its source chain, run by someone else |
| Main unknowns | Memory, start time, battery, survival in the background | Signing over a network, privacy from the operator, what happens when it is down |
| Known obstacle, Android | None found so far. [p2p Shipyard](https://darksoil.studio/p2p-shipyard/documentation/faqs.html) reports experimental support | See below |
| Known obstacle, iOS | Just-in-time compilation is blocked. Holochain 0.7.2 has a `wasmer-wasmi` interpreter option, which needs its own speed and memory test | See below |
| Licence | Conductor is CAL-1.0 and would be distributed in the app. Needs qualified advice | Conductor is not distributed, but operating it may carry terms. Needs the same advice |

**Remote has a gap.** The conductor signs every source chain action through its keystore, and 0.7.2 can only reach a keystore on its own machine. "Keys on the phone, conductor elsewhere" therefore needs a signing bridge that does not exist in Huber or in that configuration. Forwarding Lair's socket over a tunnel would let the operator request any signature, which fails the requirement that a remote conductor cannot sign. A bridge must show the phone what it signs and refuse anything else.

There is also a smaller option to measure against: a phone that holds only its key and vault, and signs Huber's own consent messages with no conductor. The Market already checks those signatures itself. It would give up the source chain marker, so it is a product decision and not a proposal here.

## Physical-device test plan

### Phones

One 4 GB iPhone, one recent iPhone, one Pixel and one Samsung, as MOBILE-01 recommends. Add one low-memory Android phone from a maker with strict battery rules.

### Rules

- Release build, unplugged unless stated, debugger detached, battery above 50%, normal room temperature.
- Record model, system version, build commit, network type and sample count. No serial number, account or real location.
- Report p50, p95, maximum and every failure. An emulator or simulator result never fills a cell.
- Run each case three ways: **A** this library only, as the baseline, **B** embedded, **C** remote. Only A can run today. Cases marked † need B or C.

### Matrix

| # | Case | Method | Android difference | iOS difference | Proposed criterion |
|---|---|---|---|---|---|
| 1 | Cold start | 50 starts after a force-stop, to first verified agreement | `am start -W` and in-app time | Instruments App Launch. First start after a reboot listed apart | Under 5 s p95. Over 10 s favours remote * |
| 2 | Memory | Peak over 10 min and 50 app switches | PSS from `dumpsys meminfo` | Physical footprint from Instruments. The system kills by footprint | Under 450 MB on the 4 GB iPhone. Over 30% of switches killed favours remote * |
| 3 | Battery † | 4 h screen off, idle, then 4 h simulated shift, against a control run | Batterystats, per app | MetricKit and battery level. Coarser, so run longer | Under 3% per hour idle * |
| 4 | Network loss † | 30, 60 and 90 s in airplane mode at each protocol step, 20 each | Doze can extend the gap | Sockets die once suspended | Recovery under 5 s. Repeated stalls over 15 s favour remote * |
| 5 | Wi-Fi to mobile data † | 20 switches each way during signing and retention | `ConnectivityManager` callback | `NWPathMonitor` callback | As case 4. No duplicate or lost receipt |
| 6 | Lock screen | Lock for 1, 10 and 60 min, then sign | Test keys with and without unlock required | Items set to "when unlocked" cannot be read while locked | Works, or a clear locked state. Never a silent failure |
| 7 | Foreground and background | 50 cycles of 5 s, 1 min and 30 min | Cached apps may be frozen or killed | Suspended shortly after leaving the screen | State intact. The conductor reconnects or restarts |
| 8 | Force-stop † | At each vault and retention step | No restart until the user opens the app. Alarms are cleared | Swiping the app away. Do not rely on a background relaunch | Recovers on open. No second booking, no lost receipt |
| 9 | Process death † | 20 kills at each vault write | `am kill` in the background, then low memory | Low memory, or a Debug build stopped by Xcode | As case 8 |
| 10 | Reboot | Before first unlock, then after | Credential storage is closed until first unlock | The same for the default protection class | No crash before unlock. Full recovery after |
| 11 | Vault restore † | Copy app files to a second phone. Then a proper export and restore | Keystore keys do not move | "This device only" items do not move, nor do Enclave keys | A copy cannot be opened. A proper restore verifies old agreements |
| 12 | Identity replacement † | Reinstall, wipe, and add or remove a fingerprint | Biometric change can void a key. Uninstall deletes keys | Keychain items can outlive an uninstall | Follows SEC-02 succession. The old key cannot consent |
| 13 | Long driver session † | 8 h with synthetic location and three simulated rides | Location foreground service. The 6 h limit applies to data sync, not location | Location background mode with a background activity session | No unexplained stop. Memory growth explained |
| 14 | Key hardware | Read the app's key report on each phone | Security level for each key, StrongBox included | Enclave available, Keychain round trip | Recorded, no threshold |

\* Threshold from MOBILE-01, taken from research report R04. **A proposal, not a result.** Other criteria are first proposals by this record. Confirm all of them before the first run.

Case 13 needs a decision before it starts, because a diagnostic app with real location access collects real location. Use simulated positions.

### What would decide it

1. Case 14 and cases 1, 2 for A set the baseline.
2. Embedded fails for a platform if case 1 or 2 crosses its switch line on the low-memory phone, or cases 8 and 9 lose a receipt.
3. Remote fails if its operator can obtain any signature or read the vault, or cases 4 and 5 stall.
4. If both fail, stop or consider the smaller option above. Android and iOS may get different answers.

## Dependencies on other milestones

- **SEC-02:** who approves a replacement identity, how enrolment proves a phone's key, and what a restore may contain. Cases 11 and 12 cannot pass without it.
- **REL-01:** which Holochain version to build, and which lock and connection errors are normal. Without that, a phone fault cannot be told apart from a known desktop one.

This library needs neither, so it can be reviewed now.

## Dependencies and licences

| Dependency | Owner | Licence | Shipped |
|---|---|---|---|
| UniFFI 0.32.2 | Mozilla | MPL-2.0. Changes to its own files must be published | Yes, parts |
| JNA 5.19.1 | Java Native Access project | Apache-2.0 or LGPL-2.1-or-later | Android only |
| ed25519-dalek 2.2.0 | Dalek cryptography | BSD-3-Clause. Same version as the Market | Yes |
| hex, serde, serde_json, thiserror and their dependencies | Various | MIT, Apache-2.0 or similar | Yes |
| Android Gradle Plugin, JUnit, org.json | Google, JUnit, JSON-java | Build and test only | No |

This is an inventory, not legal advice. The repository itself has no licence.

## Recommended next work package

**Run this app on two phones, then try to start a conductor on Android.** In order:

1. Run the current release build on one Android phone and one iPhone. Record case 14 and baseline cases 1 and 2. About an hour with the phones, no new code.
2. Extract the shared verifier crate, so the Market and phones use one function.
3. After REL-01 settles the version, cross-compile the conductor for Android and measure start and memory with an empty DNA. Stop there if it fails.
4. Try the iOS interpreter build only if Android passes.
5. In parallel, write the threat model for a remote signing bridge under SEC-02. Write no bridge code before it is reviewed.
