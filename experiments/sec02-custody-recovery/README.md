# SEC-02 research: custody, recovery and adjudication

2027-01-01, against `main` at `b0909f4`. Research for the maintainer to choose the next SEC-02 work. **Nothing is approved, and no application code, format, key or certificate changed. B3 and B4 stay open.** Synthetic data only.

## Answer

1. **Custody.** Aim for participants' own devices with a remote witness, run by **three** administrators. Prove it on ordinary computers before phones. Containers on one host are not custody.
2. **Recovery.** Human-approved replacement under the same participant number, so holds carry over. Before building it, close three gaps that the running code showed: [P1, P2 and P3](THREAT_ANALYSIS.md#findings).
3. **Stuck rides.** Keep holding. For a first pilot, require two approvers always, and add a way for a suspended person to object. No release once travel may have started until a safety adviser answers D3.
4. **First decisions.** [M1, M2, M3 and M5](MAINTAINER_DECISIONS.md#answer-first).

The most serious finding: **lifting a suspension makes commands signed before it work again.** A thief's held-back "ride complete" closed the ride and released both people.

## Documents

| Read | For |
|---|---|
| [Maintainer decisions](MAINTAINER_DECISIONS.md) | What to decide, in order |
| [Threat analysis](THREAT_ANALYSIS.md) | Findings, custody options, enrolment, abuse cases |
| [Identity recovery matrix](IDENTITY_RECOVERY_MATRIX.md) | Twelve recovery cases, device replacement |
| [Adjudication options](ADJUDICATION_POLICY_OPTIONS.md) | Review of `Resolve`, decisions by ride state, approver options |
| [Separate-host test plan](TWO_HOST_TEST_PLAN.md) | Commands, rehearsal, acceptance matrix |

## State of each mechanism

| Mechanism | Implemented | Tested | Otherwise |
|---|---|---|---|
| Signed ride commands, checked by the witness | Yes | Yes, with real conductors | |
| Holds by participant number | Yes | Yes | |
| Suspension from committed state | Yes, unsigned file on the witness host | Yes | Record and safe reinstatement: proposed |
| Participant history floors | PR #45 only | There | Not on `main` |
| Enrolment, admission, renewal, signed suspension | Library only | Messages only | No running mode uses them |
| Succession and resolution formats | Library, behind an off-by-default feature | Messages only | Policy undecided |
| Succession, `Resolve`, objection, reinstatement | No | No | Proposed |
| Certificate renewal, Market and witness included | No | No | Seven days, then service stops |
| Custody between administrators | No | **No** | Plan ready |
| Evidence of a safe end, epoch restart, witness successor | No | No | **Unresolved** |

## Mobile

From [MOBILE-01](../../docs/development/MOBILE01_FEASIBILITY.md). Platform facts rechecked on 2027-01-01. No phone has been used.

| Question | Android | iOS |
|---|---|---|
| Ed25519 inside secure hardware | Possible in the trusted environment with [KeyMint 2, Android 13](https://source.android.com/docs/security/features/keystore). Varies by phone. Not in [StrongBox](https://developer.android.com/privacy-and-security/keystore) | **No.** The [Secure Enclave](https://developer.apple.com/documentation/cryptokit/secureenclave) lists P-256, ML-KEM and ML-DSA only |
| Hardware-backed **Holochain** signing | **Not available.** Lair keeps its own keys in software | **Not available**, same reason |
| Realistic option | Hardware wraps the secret, Lair signs in memory | Same, through the Enclave or Keychain |
| What wrapping stops | A copied file. **Not** a compromised app or unlocked phone | Same |
| After device replacement | Hardware keys do not move, so it is always a new key | Same. Keychain items can outlive an uninstall, so check for stale keys |

- **Signed statements fit phones already.** The witness checks plain Ed25519 over canonical text. MOBILE-01 showed Kotlin and Swift reaching the same Rust verifier. An Android hardware key could sign Huber statements without Holochain. Holochain could not use that key, so this would be a different design, not a shortcut.
- **Remote conductor.** Its operator sees the source chain and can refuse service. It must never be able to request a signature. That needs a bridge that shows the phone each statement. Forwarding Lair's socket would hand over the key's use. Write the threat model first.
- **Future Kotlin and Swift code** should call one Rust function per statement: parse, show, then sign those exact bytes. Keys must not cross as strings. Ask for local authentication before `Acknowledge`, `Dispute` and any objection.

## Interfaces SEC-02 needs

Names describe purpose, not final formats. New signed bytes need approval.

| Interface | Purpose | Exists |
|---|---|---|
| Participant signer: parse one known statement, sign only that | No arbitrary signing | `author` in the zome, ride commands only |
| Binding history: number, role, key version, start and end sequence | Succession, old evidence | Table with version 1 only |
| Standing record: signed, numbered, never deleted | P2, P3 | No |
| Challenge store | One use per enrolment | No |
| Admission shown with a booking | P4 | No |
| Objection from a suspended participant | P1 | `huber.statement` has the bytes. Nothing accepts it |
| Proof of cause for a closed ride | P5 | Outcome proof names the command by digest. The signature is stored but not served |
| Approver read and submit, without the Market | Operator loss or abuse | No. Only the Market's certificate is accepted |
| Floor start from a supplied signed head | P7 | File format allows it. No command |
| Verifier outside the zome | Old agreements after succession | Partly, in the mobile library |

Keep all of them outside `int02/protocol`, which is frozen.

## Dependencies on AUTH-01 WP5

Read from [PR #45](https://github.com/ConorTttttt/Huber/pull/45) at `a80da14`. **Its two formats, `huber.status` and the floor file, are not approved yet.** Nothing here changes them.

| SEC-02 needs | WP5 provides | Still missing |
|---|---|---|
| Refuse older history before trusting a suspension, succession or release | Yes, for participants with a floor | Approvers hold no floor |
| Stop on a lost floor | Yes: `Missing` and `Corrupt` | Who may start a new one (M10) |
| Start a replacement device safely | A floor head can be checked by anyone with the pin. P7 copied one between participants successfully | A deliberate command. Ask AUTH-01's owner |
| Evidence for approvers | A signed status proves what one participant was shown | It names that participant and has their whole view. Hand over by consent |
| Detect a false **newer** history | **No** (P5) | Proof of cause, M7 |
| Survive a new epoch or head key | No. Every floor becomes invalid | Approved epoch change, M9 |
| Keep witness format 4 | Yes | Succession, standing and admissions need a later number. 5 and 6 are [already reserved](https://github.com/ConorTttttt/Huber/blob/claude/project-thread-3sr4ts/docs/development/NEXT_PACKAGES.md#store-formats), in PR #44 |

**Order:** WP5 merges before any succession or release is enabled. 2b can be built before, but not relied on for revocation.

## Suggested packages

Ordered by risk removed and by what each depends on. Names follow [package 1](../../docs/development/SEC02_WP01_DESIGN.md#work-packages-from-here).

| Order | Package | Depends on | Touches bookings |
|---|---|---|---|
| 1 | **Custody test on separate hosts**, as a baseline | M1, two willing administrators | No |
| 2 | **2b** Enrolment: admissions at founding, challenges, admission shown to both parties | M5, founding thresholds (D2, D5, D12), new store format | No rides or holds |
| 3 | **Standing**: signed records, safe reinstatement | M2, D19, WP5, AUTH-01's owner | Suspension only |
| 4 | **3** Certificate renewal, Market and witness included | 2b. Replacement waits for D20 | No |
| 5 | **Proof of cause** | M7, WP5 | Reading only |
| 6 | **5** Succession with starting floor | Standing, D5, D8, D10, M10, M11 | Holds kept, never changed |
| 7 | **4a** Objection, then `Resolve` with `NoStart` | All above, D1, D2, D4, D12, D13, M3, M4, M9 | **Yes. Highest risk** |
| 8 | **4b** `EndedSafely` | D3, D11 | Yes. May never be built |

Packages 5b (signed vault archive) and 6 (membership proof) keep their place in package 1's plan. Neither blocks anything here.

Package 1 put `Resolve` before succession. This order reverses them, because a wrong release can put someone in danger while a successor limited to reading and statements (D10) cannot release anyone.

## Evidence

One Linux machine, 2027-01-01.

| Check | Result |
|---|---|
| [probes.mjs](probes.mjs) on `main` | P1 to P6 reproduced, P7 skipped (no floors there) |
| Same on PR #45 at `a80da14` | P1 to P7 reproduced |
| `node tests/sec02_unsigned.mjs` on `main` | Passed: all 16 commands refused without the participant's signature |
| `cargo test --locked -p huber-statements --all-features` | 11 tests passed |
| Split-host commands with real conductors, on one machine | One ride completed. [Limits](TWO_HOST_TEST_PLAN.md#rehearsal) |
| Separate administrators, phones, `Resolve`, succession | **Not run** |

```sh
cargo build --locked -p int01
node experiments/sec02-custody-recovery/probes.mjs      # about 5 seconds
```

The probes pass while a gap exists. When one is fixed they fail, which means this package needs an update. They use Node's built-in SQLite, tested with Node 22.24.

Existing tests named elsewhere in these documents were read, not all re-run.

## Limits

Not a security audit, safety advice or legal advice. The probes act as the Market host or the witness host, not as an outsider. Only the listed code paths were examined.
