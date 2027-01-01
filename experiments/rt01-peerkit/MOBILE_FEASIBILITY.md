# Mobile feasibility

Huber's planned driver and rider apps are native Kotlin and Swift with Rust libraries.

> **No phone was used.** No handset, emulator run of PeerKit, battery, mobile network or background test was done. Everything below comes from source, official documentation or file sizes, and says which. All device evidence is pending.

## Answer

**There is no PeerKit client that a native Kotlin or Swift app can link today.** The only mobile package is for React Native. Its README says it is [foreground only](https://github.com/holochain/peerkit/blob/42b21524a3c261a1cd50415e5dcdde4106bf8da6/packages/transport-libp2p-react-native/README.md#L151) without extra work per operating system. Huber's main case is a driver with the phone locked or showing another app.

## What PeerKit itself says and tests

| Claim | Evidence |
|---|---|
| Mobile is a long-term goal | [`SPECIFICATIONS.md`](https://github.com/holochain/peerkit/blob/42b21524a3c261a1cd50415e5dcdde4106bf8da6/SPECIFICATIONS.md) lists Android and iOS as targets |
| Mobile is outside the first version | The same file puts mobile outside the first version, "desktop only initially" |
| A React Native transport exists | Needs React Native 0.81 or later, `react-native-webrtc`, `react-native-quick-crypto`, polyfills, and Metro and Babel configuration |
| Tested on phones | No upstream evidence. CI covers Linux, macOS and Windows. The React Native tests use mocks in Node, and passed here |

## Ways to use it from a native app

| Route | Works in principle | Main obstacle | Verdict |
|---|---|---|---|
| React Native module inside the native app ([integration guide](https://reactnative.dev/docs/0.81/integration-with-existing-apps), [Expo brownfield](https://docs.expo.dev/brownfield/overview/)) | Yes | A second runtime, UI framework, build system and WebRTC in both apps, for one 180-byte message | Only route with upstream code |
| Another JavaScript runtime (Hermes, JavaScriptCore, QuickJS) with own bridges | Unproven | WebRTC, crypto, timers and streams must all be bridged by Huber | No |
| Embedded Node ([nodejs-mobile](https://nodejs-mobile.github.io/blog)) | No | Last release posted there is Node 18 from 2023. PeerKit needs Node 22. `node-datachannel` has an Android arm64 binary but none for iOS | No |
| Hidden WebView | Foreground only | The system suspends it in the background, and PeerKit has no browser package | No |
| Rust libp2p behind Huber's own adapter | Fits Huber's Rust libraries best | [`libp2p-webrtc`](https://docs.rs/crate/libp2p-webrtc) is an alpha. PeerKit's handshake, address records and framing would have to be written again. That is a new client, not reuse | Not for RT-01 |
| Reuse only libp2p parts | Same as above | Without PeerKit's protocols nothing of PeerKit remains | That is a libp2p decision, not a PeerKit one |

## Topic by topic

| Topic | Finding | Basis |
|---|---|---|
| Native bridges | Every position would cross Kotlin or Swift, the JavaScript runtime and native WebRTC. Plain positions must be sealed in Rust first, so the JavaScript side only ever holds sealed frames | Design |
| Browser and native interop | PeerKit nodes share WebRTC through a relay. There is no browser package in the inspected commit | Source |
| Binary size | `org.jitsi:webrtc:124.0.0`, the kind of library the React Native route needs: 20.5 MB for all Android ABIs, 11.4 MB installed and 5.4 MB compressed for arm64 alone. Huber's whole diagnostic release APK is 2.2 MB. React Native and Hermes come on top and were **not measured** | Measured files |
| Memory | About 145 MB for a PeerKit node in Node.js, 57 MB for the same program with WebSocket. Phones will differ | Measured here, desktop only |
| Identity | PeerKit wants a raw Ed25519 key in application memory. Secure Enclave has no Ed25519. Use a separate PeerKit key and bind it by signature, see [the security review](SECURITY_REVIEW.md#binding-a-peerkit-node-to-a-huber-participant) | Source and MOBILE-01 |
| Process killed and restarted | The libp2p node ID is new at each start, so the passenger needs the new address record. In the lab a killed driver was visible again about 6 s after restart, against 0.1 s for WebSocket | Source and measured |
| Android background | A `location` foreground service with its permission, started while the app is visible or with background location permission ([start limits](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start), [service types](https://developer.android.com/develop/background-work/services/fgs/service-types)). It would keep the process alive for either transport | Official documentation |
| iOS background | An app is suspended shortly after it leaves the screen unless it has the background location mode and an active session ([Apple](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background)). Apple's support staff say networking works as long as the app [is kept running](https://developer.apple.com/forums/thread/725349) | Official documentation |
| JavaScript timers and WebRTC while locked | Unknown. PeerKit's keep-alive, retry and address renewal all run on JavaScript timers | **Pending on devices** |
| Battery | Unknown. At one position every 3 s PeerKit sent about 12 times as many bytes over an hour, and it keeps UDP paths alive in between, so the radio has less chance to rest. That is a reason to measure, not a result | **Pending on devices** |
| Wi-Fi to mobile data | In the lab an address change took about 10 s on every transport, because all waited for the same silence timer. A native client can react to the system's network-change event, but PeerKit has no call for it | Measured here, simulated |
| Restrictive networks | PeerKit's relay listens on UDP only. Where UDP is blocked, PeerKit delivers nothing. WebSocket over port 443 is the usual way through | Measured here |

**Foreground networking does not show that background tracking works.** Android's and iOS's location modes can keep an app alive, but nobody has shown this PeerKit stack staying connected in one.

## Device tests needed before reopening

On at least one mid-range Android phone, one phone from a maker known for strict battery control, and one iPhone, with synthetic positions:

1. Screen locked for 60 minutes, one position every 3 s. Report the longest gap and bytes sent.
2. Wi-Fi to mobile data and back, 20 times. Report p95 recovery. R05B proposes at most 5 s, not yet approved.
3. Network off for 30 s, 20 times. R05B proposes p95 of at most 10 s, not yet approved.
4. App killed by the system, then restarted by it.
5. Battery use over one hour against the same app with WebSocket.
6. Two or more mobile carriers, and one network that blocks UDP.

WebSocket needs the same tests. It has not passed them either.
