# MOBILE-01 — native mobile Holochain feasibility

Status: **Proposed**. Depends on: SEC-02 (key custody) and REL-01 (runtime baseline). Needs physical phones.

## Question

Can an ordinary phone run a Holochain conductor well enough for a ride, or should it hold only its keys and use a remote conductor? "No" is an acceptable answer.

## Out of scope

Store release, the full rider and driver interface, navigation, payments, and real journeys. No existing web code is replaced.

## Design

1. Two **diagnostic** apps, Kotlin on Android and Swift on iOS, over one shared Rust library. The library exposes a few coarse calls: start, stop, sign, retain, verify, report.
2. Two placements behind the same calls:
   - **Embedded:** conductor, Lair and vault on the phone.
   - **Remote:** keys and vault on the phone, conductor elsewhere. The remote side must be unable to sign.
3. Keys are wrapped by Android Keystore or iOS Keychain and the Secure Enclave. Whether the hardware can hold the Ed25519 key itself is something to test, not assume.
4. The app reuses `huber-core`, `int02/protocol` and the golden vector unchanged.
5. Each run writes a report without identifiers: device model, OS, build, network type and measurements.

## Decisions needed first

| Question | Recommendation |
|---|---|
| Phones | One low-memory iPhone (4 GB), one recent iPhone, one Pixel, one Samsung |
| Holochain licence (CAL-1.0) in a store app | Get qualified advice before distributing. It does not block a local diagnostic build |
| Holochain version | Whatever REL-01 settles on |

## Work packages

1. Cross-compile the shared library and pass the golden vector on both platforms.
2. Embedded start, stop and signing on Android, then iOS.
3. Hardware-backed key wrapping and vault recovery.
4. Remote placement.
5. Measurement runs and an ADR-004 decision.

## Measurements

The starting thresholds come from report R04 (MBENCH-01, 02, 04 and 05). They are **research proposals, not results**. Confirm them before the first run.

| Measure | Proposed pass | Proposed switch to remote |
|---|---|---|
| Cold start p95, release build | under 5 s | over 10 s |
| Peak memory on a 4 GB iPhone | under 450 MB | more than 30% of app-switch cycles killed |
| Recovery after 30 to 90 s without network | under 5 s | repeated stalls over 15 s |
| Idle battery, screen off | under 3% per hour | maintainer decides |

Report sample counts, p50 and p95, and failures. An emulator result never counts as a phone result.

## Acceptance tests

- A synthetic agreement is signed on the phone and verified by the existing desktop code.
- Force-stop at each vault and retention step. Restarting recovers, without a second booking or a lost receipt.
- Airplane mode, a Wi-Fi to mobile switch, low memory, reboot and device lock.
- Vault and key files copied to another device cannot be opened.
- With remote placement, a hostile remote conductor cannot sign or read the vault.
- An ADR records embedded, remote or stop for each platform, with the evidence.

## Risks

iOS forbids just-in-time compilation, so it needs a slower WASM engine. Background limits differ by manufacturer. Conductor size, licence terms and store rules may each decide the answer.

## Rollback

The diagnostic apps live in their own directory and can be deleted without touching the web app.
