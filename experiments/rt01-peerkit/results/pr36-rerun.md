PR #36 harness, commit 48b782fdae6ae5028d9739e249c2066491c0ebe8, unmodified, run again on this machine on 1 January 2027.

| Scenario | Transport | Received | Over 1 s old | Oldest received, s | Age p50, s | Age p95, s | Age max, s | Failures | Notes |
|---|---|---|---|---|---|---|---|---|---|
| address-change-3s | MoQ | 14 | 1 | 1.0 | 1.6 | 3.0 | 4.0 | 0 | fresh after 4.0 s |
| address-change-3s | MoQ | 14 | 1 | 1.0 | 1.6 | 3.0 | 4.0 | 0 | fresh after 4.0 s |
| address-change-3s | MoQ | 14 | 1 | 1.0 | 1.6 | 3.0 | 4.0 | 0 | fresh after 4.0 s |
| address-change-3s | WebSocket | 12 | 1 | 1.5 | 1.9 | 8.6 | 10.5 | 1 | fresh after 10.0 s; first failure at 16.0 s: deadline has elapsed |
| address-change-3s | WebSocket | 11 | 0 | 0.5 | 2.0 | 10.6 | 12.5 | 1 | fresh after 10.5 s; first failure at 18.0 s: deadline has elapsed |
| address-change-3s | WebSocket | 12 | 1 | 1.5 | 1.9 | 8.6 | 10.5 | 1 | fresh after 10.0 s; first failure at 16.0 s: deadline has elapsed |
| address-change-3s | WebSocket, unpaced | 11 | 0 | 0.5 | 2.0 | 10.6 | 12.5 | 1 | fresh after 10.5 s; first failure at 18.0 s: deadline has elapsed |
| address-change-3s | WebSocket, unpaced | 11 | 0 | 0.5 | 2.0 | 10.6 | 12.5 | 1 | fresh after 10.5 s; first failure at 18.0 s: deadline has elapsed |
| address-change-3s | WebSocket, unpaced | 12 | 1 | 1.5 | 1.9 | 8.6 | 10.5 | 1 | fresh after 10.0 s; first failure at 16.0 s: deadline has elapsed |
| app-stalled-from-start | MoQ | 70 | 45 | 10.0 | 0.1 | 0.2 | 4.6 | 0 |  |
| app-stalled-from-start | MoQ | 70 | 45 | 10.0 | 0.1 | 0.2 | 7.6 | 0 |  |
| app-stalled-from-start | MoQ | 70 | 46 | 10.0 | 0.1 | 0.2 | 5.6 | 0 |  |
| app-stalled-from-start | WebSocket | 21 | 1 | 10.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| app-stalled-from-start | WebSocket | 22 | 1 | 10.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| app-stalled-from-start | WebSocket | 22 | 1 | 10.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| app-stalled-from-start | WebSocket, unpaced | 70 | 45 | 10.0 | 0.1 | 0.2 | 9.8 | 0 |  |
| app-stalled-from-start | WebSocket, unpaced | 70 | 45 | 10.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| app-stalled-from-start | WebSocket, unpaced | 70 | 46 | 10.0 | 0.1 | 0.2 | 10.0 | 0 |  |
| app-stalled-later | MoQ | 39 | 0 | 0.6 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | MoQ | 39 | 0 | 0.6 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | MoQ | 39 | 0 | 0.6 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket | 37 | 1 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket | 38 | 1 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket | 37 | 1 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket, unpaced | 85 | 44 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket, unpaced | 85 | 44 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| app-stalled-later | WebSocket, unpaced | 85 | 45 | 9.8 | 1.6 | 9.2 | 10.0 | 0 |  |
| cut-25s-3s | MoQ | 13 | 1 | 2.0 | 2.5 | 23.1 | 26.0 | 2 | fresh after 1.0 s; first failure at 20.0 s: connection to the publisher was lost: session error: webtransport erro |
| cut-25s-3s | MoQ | 12 | 0 | 0.0 | 2.5 | 24.1 | 27.0 | 2 | fresh after 1.0 s; first failure at 20.0 s: connection to the publisher was lost: session error: webtransport erro |
| cut-25s-3s | MoQ | 13 | 1 | 2.0 | 2.5 | 23.1 | 26.0 | 2 | fresh after 1.0 s; first failure at 20.0 s: connection to the publisher was lost: session error: webtransport erro |
| cut-25s-3s | WebSocket | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-25s-3s | WebSocket | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-25s-3s | WebSocket | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-25s-3s | WebSocket, unpaced | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-25s-3s | WebSocket, unpaced | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-25s-3s | WebSocket, unpaced | 13 | 1 | 2.1 | 2.5 | 23.2 | 26.1 | 2 | fresh after 1.0 s; first failure at 16.0 s: deadline has elapsed |
| cut-6s-200ms | MoQ | 170 | 0 | 0.0 | 0.2 | 4.3 | 6.2 | 0 | fresh after 0.2 s |
| cut-6s-200ms | MoQ | 170 | 0 | 0.0 | 0.2 | 4.3 | 6.2 | 0 | fresh after 0.2 s |
| cut-6s-200ms | MoQ | 170 | 0 | 0.0 | 0.2 | 4.3 | 6.2 | 0 | fresh after 0.2 s |
| cut-6s-200ms | WebSocket | 168 | 1 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-200ms | WebSocket | 168 | 1 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-200ms | WebSocket | 168 | 1 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-200ms | WebSocket, unpaced | 200 | 29 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-200ms | WebSocket, unpaced | 200 | 29 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-200ms | WebSocket, unpaced | 200 | 29 | 6.7 | 0.2 | 5.0 | 6.9 | 0 | fresh after 0.9 s |
| cut-6s-3s | MoQ | 13 | 1 | 1.9 | 1.8 | 5.9 | 7.8 | 0 | fresh after 2.0 s |
| cut-6s-3s | MoQ | 13 | 1 | 1.8 | 1.8 | 5.9 | 7.8 | 0 | fresh after 2.0 s |
| cut-6s-3s | MoQ | 13 | 1 | 1.9 | 1.8 | 5.9 | 7.8 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket | 14 | 2 | 5.7 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket | 14 | 2 | 5.7 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket | 14 | 2 | 5.6 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket, unpaced | 14 | 2 | 5.7 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket, unpaced | 14 | 2 | 5.7 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| cut-6s-3s | WebSocket, unpaced | 14 | 2 | 5.6 | 1.8 | 6.7 | 8.6 | 0 | fresh after 2.0 s |
| grant-expiry-5s | MoQ | 57 | 0 | 0.1 | 0.2 | 0.3 | 0.6 | 2 | 31 received from 0.5 s after expiry; first failure at 5.0 s: the publisher asked this viewer to retry admission (close code 0x4145, |
| grant-expiry-5s | MoQ | 57 | 0 | 0.1 | 0.1 | 0.3 | 0.6 | 2 | 31 received from 0.5 s after expiry; first failure at 5.0 s: the publisher asked this viewer to retry admission (close code 0x4145, |
| grant-expiry-5s | MoQ | 57 | 0 | 0.1 | 0.1 | 0.3 | 0.6 | 2 | 31 received from 0.5 s after expiry; first failure at 5.0 s: the publisher asked this viewer to retry admission (close code 0x4145, |
| grant-expiry-5s | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| grant-expiry-5s | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| grant-expiry-5s | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| grant-expiry-5s | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| grant-expiry-5s | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| grant-expiry-5s | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | 0 received from 0.5 s after expiry; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| late-join-35s | MoQ | 1 | 1 | 35.0 | 37.0 | 38.8 | 38.9 | 0 |  |
| late-join-35s | MoQ | 1 | 1 | 35.0 | 37.0 | 38.8 | 38.9 | 0 |  |
| late-join-35s | MoQ | 1 | 1 | 35.0 | 37.0 | 38.8 | 38.9 | 0 |  |
| late-join-35s | WebSocket | 0 | 0 | - | - | - | - | 0 |  |
| late-join-35s | WebSocket | 0 | 0 | - | - | - | - | 0 |  |
| late-join-35s | WebSocket | 0 | 0 | - | - | - | - | 0 |  |
| late-join-35s | WebSocket, unpaced | 0 | 0 | - | - | - | - | 0 |  |
| late-join-35s | WebSocket, unpaced | 0 | 0 | - | - | - | - | 0 |  |
| late-join-35s | WebSocket, unpaced | 0 | 0 | - | - | - | - | 0 |  |
| loss-10% | MoQ | 200 | 0 | 0.1 | 0.1 | 0.2 | 0.2 | 0 |  |
| loss-10% | MoQ | 200 | 0 | 0.1 | 0.2 | 0.2 | 0.3 | 0 |  |
| loss-10% | MoQ | 200 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| loss-10% | WebSocket | 187 | 0 | 0.7 | 0.1 | 0.4 | 0.8 | 0 |  |
| loss-10% | WebSocket | 189 | 0 | 0.2 | 0.2 | 0.4 | 1.4 | 0 |  |
| loss-10% | WebSocket | 192 | 0 | 0.4 | 0.2 | 0.4 | 0.6 | 0 |  |
| loss-10% | WebSocket, unpaced | 200 | 0 | 0.4 | 0.1 | 0.3 | 0.6 | 0 |  |
| loss-10% | WebSocket, unpaced | 200 | 0 | 0.5 | 0.2 | 0.4 | 0.6 | 0 |  |
| loss-10% | WebSocket, unpaced | 200 | 0 | 0.4 | 0.2 | 0.3 | 0.6 | 0 |  |
| revoke | MoQ | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: Your access to this session was removed by the publisher. |
| revoke | MoQ | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: Your access to this session was removed by the publisher. |
| revoke | MoQ | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: Your access to this session was removed by the publisher. |
| revoke | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke | WebSocket | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke | WebSocket, unpaced | 25 | 0 | 0.0 | 1.2 | 6.6 | 7.1 | 14 | cut 0 ms after revocation; 0 received after it; first failure at 5.0 s: WebSocket protocol error: Connection reset without closing handshake:  |
| revoke-while-cut | MoQ | 26 | 0 | 0.0 | 10.0 | 23.5 | 24.9 | 35 | never fresh again; cut 4485 ms after revocation; 0 received after it; first failure at 12.5 s: connection to the publisher was lost: session error: webtransport erro |
| revoke-while-cut | MoQ | 26 | 0 | 0.0 | 10.0 | 23.5 | 24.9 | 35 | never fresh again; cut 4549 ms after revocation; 0 received after it; first failure at 12.5 s: connection to the publisher was lost: session error: webtransport erro |
| revoke-while-cut | MoQ | 26 | 0 | 0.0 | 10.0 | 23.5 | 24.9 | 34 | never fresh again; cut 4790 ms after revocation; 0 received after it; first failure at 12.8 s: connection to the publisher was lost: session error: webtransport erro |
| revoke-while-cut | WebSocket | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 4020 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| revoke-while-cut | WebSocket | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 4012 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| revoke-while-cut | WebSocket | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 3980 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| revoke-while-cut | WebSocket, unpaced | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 4023 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| revoke-while-cut | WebSocket, unpaced | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 4012 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| revoke-while-cut | WebSocket, unpaced | 27 | 1 | 6.8 | 9.8 | 23.3 | 24.7 | 36 | never fresh again; cut 3980 ms after revocation; 1 received after it; first failure at 12.0 s: IO error: Connection reset by peer (os error 104): Connection reset by |
| steady-200ms | MoQ | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | MoQ | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | MoQ | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket, unpaced | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket, unpaced | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-200ms | WebSocket, unpaced | 100 | 0 | 0.0 | 0.1 | 0.2 | 0.2 | 0 |  |
| steady-3s | MoQ | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | MoQ | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | MoQ | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket, unpaced | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket, unpaced | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| steady-3s | WebSocket, unpaced | 10 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | MoQ | 0 | 0 | - | - | - | - | 3 | first failure at 10.0 s: connecting to the publisher failed: admission setup timed out |
| udp-blocked-3s | MoQ | 0 | 0 | - | - | - | - | 3 | first failure at 10.0 s: connecting to the publisher failed: admission setup timed out |
| udp-blocked-3s | MoQ | 0 | 0 | - | - | - | - | 3 | first failure at 10.0 s: connecting to the publisher failed: transport unavailable |
| udp-blocked-3s | WebSocket | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | WebSocket | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | WebSocket | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | WebSocket, unpaced | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | WebSocket, unpaced | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
| udp-blocked-3s | WebSocket, unpaced | 12 | 0 | 0.0 | 1.5 | 2.9 | 3.0 | 0 |  |
