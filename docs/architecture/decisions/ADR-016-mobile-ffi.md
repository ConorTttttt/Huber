# ADR-016 — UniFFI over a read-only mobile library

Status: Proposed
Date: 2026-12-31
Decision owner: repository maintainer

## Context and sources

[ADR-004](ADR-004-mobile-platform.md) proposes native apps over shared Rust. [MOBILE-01](../../development/specs/MOBILE-01.md) asks for one library that reuses `huber-core` and `int02/protocol` unchanged. This records how that library is exposed. It does not choose where Holochain runs.

## Decision

1. Use UniFFI 0.32.2, pinned exactly, for Kotlin and Swift. The generator comes from the same lock as the library, and generated code is never committed.
2. Keep the calls coarse, synchronous and stateless. Inputs are canonical strings, so the protocol crate stays the only parser of signed bytes.
3. Export verification and read-only status. No call signs, holds a key, opens storage, uses a network or changes a ride.
4. Return error classes without input, keys or parser text.
5. Keep the library in its own Cargo workspace under `mobile/diagnostics/`. A script fails if the booking service, storage, networking or Holochain becomes a dependency.
6. Build with unwinding panics, so a Rust panic becomes a Kotlin or Swift error instead of ending the app.

## Alternatives considered

| Option | Why not now |
|---|---|
| Handwritten C interface with JNI and a Swift wrapper | No runtime dependency and the smallest binary, but every string, error and free is manual `unsafe` code in three languages. The fallback if JNA becomes a problem |
| `jni` crate for Android and `swift-bridge` for iOS | Two interfaces to keep equal, two sets of tests |
| Diplomat | Suits libraries for many languages. Its Kotlin output also uses JNA, so it removes no dependency |
| Gobley, Kotlin Multiplatform over UniFFI | Useful only if Kotlin code is shared with iOS, which ADR-004 does not propose |
| Reimplementing verification in Kotlin and Swift | Duplicates security-critical code. Rejected |

## Consequences and limits

- UniFFI is before 1.0. Upgrades can change generated code, so library and bindings must ship together.
- Android gains JNA, which adds 116 to 166 KB for each ABI and needs R8 keep rules.
- Signature checking calls `ed25519-dalek` directly, because the Market's checker is private to the `int01` program. The messages still come from `int02_protocol`. A test compiles the Market's own source and compares both. A shared verifier crate would remove the repeated call.
- Signing is left out until [key custody](../../development/MOBILE01_FEASIBILITY.md#key-custody) is measured.

Licences are listed in the [feasibility record](../../development/MOBILE01_FEASIBILITY.md#dependencies-and-licences).

## Validation / acceptance gate

Builds, emulator and simulator runs are in the feasibility record. A physical Android phone and iPhone must pass the same checks before this is accepted.

## Reconsider if

A conductor in the same process needs callbacks or async calls that UniFFI handles badly, JNA fails on a supported device, or measured call cost matters.

## Approval / evidence

Pending maintainer review.
