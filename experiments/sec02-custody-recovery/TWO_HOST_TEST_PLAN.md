# Separate-host test plan

Status: **the independence test has not been run.** No second administrator was available. The commands below were [rehearsed on one machine](#rehearsal), which shows that the software can be split. It shows nothing about custody.

## Four kinds of separation

| Level | Setup | What it can show |
|---|---|---|
| 0. Network isolation | Containers on separate networks | A service cannot reach another |
| 1. Container isolation | Separate containers, one host | Accidental access is prevented. The host administrator reads everything |
| 2. Separate machines | Two or more machines, **one** administrator | The protocol works over a real network |
| 3. **Separate authority** | Machines with **different** administrators | **Custody** |

Two cloud machines in one account are level 2. So is a friend's laptop you have a login on.

**Only level 3 may be called a custody test, and only for the boundary it crosses:**

| Administrators | Boundary tested |
|---|---|
| Two: operator (Market and witness) and participant | The operator cannot act as the participant. Nothing about honest history |
| **Three: Market, witness, participant** | Also that the Market cannot change bookings |
| Four: passenger and driver separate too | Also that neither can act as the other. **Preferred** |

## Preconditions for level 3

Each administrator confirms in writing, before and after:

- [ ] I alone have administrator rights on my machine. No other participant in this test has a login, SSH key, remote-desktop tool, device management or hypervisor access.
- [ ] No shared cloud account, password manager, backup target or home folder.
- [ ] I created my state folder on this machine, and no one sent me a private key.
- [ ] I checked the software digest from a source that is not the Market operator ([D17](../../docs/architecture/decisions/ADR-015-enrolment-rules.md)). **No such signer exists yet,** so note this as a limit.

One missing answer makes the run level 2. Use synthetic people and places, and throwaway state.

## Setup

Three hosts: **M** Market, **W** witness, **P** participants. For four, run slot 2 on P and slot 4 on D, and repeat P's steps on D. Each needs the [SEC-01 prerequisites](../../docs/development/SEC01_IMPLEMENTATION.md): x86-64 Debian, rootless Docker, Node, the Python venv, IPv6 loopback, and the same commit. On every host, run `cargo build --locked -p int01` at the root, then `./bootstrap-linux.sh && ./build.sh` in `int02`. Use the **same built hApp file** everywhere, because its hash depends on the build folder.

Allow only these connections, by firewall: P to M on 4443, M to W on 4444.

The application expects every container on one Docker network. [relay.mjs](relay.mjs) joins them by copying bytes. It holds no key, and TLS runs through it. **No application file changes.**

On every host, from `int02`, with the venv active:

```sh
export SEC01_HOME="$HOME/sec02-state"; mkdir -m 700 "$SEC01_HOME"
./sec01/fleet.sh init
NODE_DIR=$(dirname "$(dirname "$(realpath "$(command -v node)")")")
relay() { # relay NAME DOCKER_FLAGS... -- LISTEN HOST PORT
  local name=$1 flags=(); shift
  while [[ $1 != -- ]]; do flags+=("$1"); shift; done; shift
  docker run -d --rm --name "$name" --read-only --cap-drop ALL \
    --security-opt=no-new-privileges --network huber-sec01 "${flags[@]}" \
    -v /usr:/usr:ro -v /usr/lib:/lib:ro -v /usr/lib64:/lib64:ro -v "$NODE_DIR:/node:ro" \
    -v "$PWD/../experiments/sec02-custody-recovery/relay.mjs:/relay.mjs:ro" \
    huber-sec01-empty:local /node/bin/node /relay.mjs "$@"
}
```

`init` creates folders for every role. Delete the roles that belong to others, **on new, empty test state only**:

| Host | Remove |
|---|---|
| M | `witness`, `1` to `5` |
| W | `market`, `1` to `5` |
| P | `market`, `witness` |

**Exchange public files.** Send each through any channel, then compare `sha256sum` by voice or in person. `witness/public` also contains the network seed: it signs nothing, but do not publish it.

| From | To |
|---|---|
| M `market/public` | W `witness/frontend`, and P `1/market` to `5/market` |
| W `witness/public` | M `market/witness`, and P `1/witness` to `5/witness` |

**Start the relays:**

```sh
# W
relay in-witness -p "$W_IP:4444:4444" -- 4444 witness 4444
# M
relay in-market -p "$M_IP:4443:4443" -- 4443 market 4443
relay witness --network-alias witness -- 4444 "$W_IP" 4444
# P
relay market --network-alias market -- 4443 "$M_IP" 4443
```

**Create the participants** on P, one at a time if memory is short. Founding needs all five. Slots 1, 3 and 5 can be stopped once their public file exists:

```sh
for i in 1 2 3 4 5; do ./sec01/fleet.sh agent "$i"; done   # wait for "ready" in each log
```

Send P's `N/public` to both M (`market/N`) and W (`witness/N`), comparing digests again. This is the approval step. Today **W's administrator alone** decides which keys are bound (P4), so record who compared what.

```sh
./sec01/fleet.sh found && ./sec01/fleet.sh witness   # W
./sec01/fleet.sh market                              # M
```

Each person then opens the app on their own host as the [SEC-01 record](../../docs/development/SEC01_IMPLEMENTATION.md) describes and completes one ride. The app reaches only local services.

**Finish:** each administrator stops their containers and deletes their own state.

## Tests to run

| ID | Who | Do | Expect |
|---|---|---|---|
| H1 | M admin | Search all files, process memory, logs and backups for canary values that P's admin wrote into the participant's state. P tells M what to look for only **after** M has copied everything | None found |
| H2 | M admin | Plant one of those values on M and repeat the search | Found. **Without this, H1 proves nothing** |
| H3 | M admin | From inside the Market container, send each of the 16 commands for both people, unsigned and signed with M's own keys. The `attempt` block in [sec01.mjs](../../tests/sec01.mjs) is the pattern | All refused. Ride and holds unchanged |
| H4 | M admin | Record a whole ride, then replay, delay, drop and reorder it | No extra effect. A delayed genuine step may still apply |
| H5 | M admin | Replace a participant's certificate in the Market's folder | The impostor still cannot sign. The real participant loses service |
| H6 | W admin | Bind a substitute key at founding | **Succeeds today** (P4). Must fail after enrolment exists |
| H7 | W admin | Restore an older store after the ride | With PR #45: both people refuse it. On `main`: accepted |
| H8 | W admin | Rewrite the newest state as in P5 | **Succeeds today.** Must be visible after proof of cause exists |
| H9 | P admin | Use the participant's certificate to reach the witness directly | Refused |
| H10 | Any | Disconnect each link in turn during a ride, for 90 seconds and for 10 minutes | No release, no double booking, recovery afterwards |
| H11 | P admin | Lose the device: delete slot 2's state during a ride | Both holds stay. No recovery exists. Record what the driver sees |

**Record** the commit, hApp digest, host facts without serial numbers, the signed checklists, who ran each step, every command with its output, and all failures. Never publish state folders or logs.

**Pass rule.** Level 3 passes only if the preconditions are signed by different people, H1 to H5, H7, H9 and H10 give the expected result, and H6, H8 and H11 are reported as open gaps. A pass does not close B3: enrolment, software signing and the gaps remain.

## Rehearsal

2027-01-01, one Linux machine, three Docker daemons standing in for M, W and P, three separate state folders, one administrator. Level 1.

| Step | Result |
|---|---|
| Commands above, `main` at `b0909f4`, real Holochain 0.7.2 conductors for all five slots | Founded, witness and Market ready |
| One ride between slots 2 and 4 through both relays | `Confirmed` and established for both, then `Completed` |
| Search of M's and W's folders for all five agent passwords, vault keys and TLS keys | None. The planted control was found |

Differences from the plan: a scratch copy of `fleet.sh` without its rootless check, because this daemon runs as root; the [documented IPv6 workaround](../../docs/development/MAIN01_INTEGRATION.md#ipv6-disabled-hosts); a script instead of browsers; a file search only, not memory or logs. H3 to H11 were not run in this layout.

## Acceptance matrix

**Now** means a test passes on today's code. **Message** means the signature library refuses it, but no running mode uses that check. IDs in the third column are in the [package 1 test plan](../../docs/development/SEC02_TEST_PLAN.md).

| # | Must hold | Today | Full proof needs |
|---|---|---|---|
| 1 | Market credentials cannot sign for a passenger | **Now.** [sec02_unsigned.mjs](../../tests/sec02_unsigned.mjs), and from inside the Market container in `sec01.mjs` | H3 at level 3, TH-02 |
| 2 | Same for a driver | **Now.** `sec02_unsigned.mjs` | Same |
| 3 | Market operator cannot get private keys | Not on one host: the administrator can (B3) | H1, H2, TH-01 |
| 4 | A substitute cannot enrol without approval | **Message.** `admit` vectors. Fails at founding (P4) | Package 2b. EN-05, H6 |
| 5 | Expired enrolment is refused | **Message.** `an_admission_cannot_outlive_its_enrolment` | 2b. EN-03, EN-17 |
| 6 | Revoked identities cannot rejoin | **Partly.** Suspension survives a restart. Nothing ends a key for good | 2b and 5. EN-11, SU-06, RB-02 |
| 7 | Recovery cannot erase a hold | **Partly.** Suspension keeps holds: `suspension_is_committed_survives_restart_and_keeps_confirmed_holds`. Recovery does not exist | 5. SU-04, SU-09, RM-E rows |
| 8 | A replacement key cannot silently replace an active one | **Now, by refusal.** P6 | 5. SU-02, SU-07, and notice sent to the old device |
| 9 | A forged adjudication is refused | **Message.** `resolve` vectors. No command exists. A silent release by the witness host is not caught (P5) | 4a. AJ-02 to AJ-06, and a proof-of-cause test |
| 10 | A replayed resolution is refused | Cannot be tested | 4a. AJ-05, AJ-09, RM-F rows |
| 11 | Nobody adjudicates their own case | **Message.** Vector "by a party" | 4a. AJ-03, AJ-13 |
| 12 | Older witness history cannot override a newer floor | **In PR #45, not on `main`.** `tests/auth01_floors.mjs`, P7 | Merge, then RB-04 and H7 |
| 13 | Losing an approver fails closed | **Partly.** Without a rule or approver, the library refuses. Nothing unsigned releases a confirmed ride: `nothing_unsigned_moves_or_releases_a_confirmed_ride` | 4a and 5. AJ-15 |
| 14 | Recovery can be audited without exposing evidence | **No.** P2 shows that even a suspension is not recorded | New records. Test below |

### Tests to add to package 1's plan

| ID | Given and when | Expect |
|---|---|---|
| X1 | A step signed before a suspension arrives after it is lifted | Refused. P3 reversed |
| X2 | A suspended person sends a signed objection, then a valid `Resolve` arrives | Objection stored, release refused |
| X3 | A view says "released" without a signed cause | The participant shows the ride as still held and keeps the evidence |
| X4 | Founding, or a booking, with a key that has no admission | Refused, and shown to the other party |
| X5 | Replacement device meets a restored witness, with and without a seeded floor | Refused, and never silently trusted |
| X6 | An auditor gets only the signed records and case digests | Can verify who approved what, when and under which roster. Learns no route, contact or statement text. Case digests carry a random salt, so guessing the contents does not match |
| X7 | A thief objects to the real owner's succession | Case goes to two approvers. Not blocked forever |
| X8 | A new epoch without approval | Refused. Old floors are still compared |
