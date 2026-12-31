# Holochain workload report

Verdict: **passed**. Seed `rel01`, commit `747619715d31fadbc5eef7a2a9da6b920979bb2f`, Holochain 0.7.2, no preload library, 24 campaign(s).

Percentiles are nearest rank over observed values. `–` means not measured, or fewer than 20 samples for p95.

## Journeys and receipts

| Configuration | Planned | Run | Passed | Failed | Failure rate | Receipts held | Lost | Duplicate | Conflicting | Unsettled | Vaults read | Unaudited runs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |
| delayed | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |
| restart | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |
| clean-restart | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |
| conductor-kill | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |
| lost-response | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 100 of 100 | 0 |

## Faults, calls and processes

| Configuration | Faults recovered | Commands resent | Zome calls | Refused on purpose | Other failed calls | Zome retries | Injected exits | Unexpected exits | Leftover processes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | market-kill 20/20, conductor-restart 40/40 | – | 500 | 80 | 0 | 0 | 0 | 0 | 0 |
| delayed | market-kill 20/20, conductor-restart 40/40 | – | 500 | 80 | 0 | 0 | 0 | 0 | 0 |
| restart | conductor-restart 20/20 | 0 | 240 | 0 | 0 | 0 | 0 | 0 | 0 |
| clean-restart | fleet-restart 20/20 | 0 | 400 | 0 | 0 | 0 | 0 | 0 | 0 |
| conductor-kill | conductor-kill 20/20 | 0 | 240 | 0 | 0 | 0 | 20 | 0 | 0 |
| lost-response | lost-response 60/60 | 40 | 280 | 0 | 0 | 0 | 0 | 0 | 0 |

## Runtime messages per run

| Configuration | Lock p50 | Lock p95 | Lock max | Closed p50 | Closed p95 | Closed max | Named |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | 8 | 14 | 14 | 40 | 41 | 42 | 956 of 957 |
| delayed | 3 | 4 | 4 | 43 | 54 | 56 | 910 of 910 |
| restart | 6 | 13 | 15 | 66 | 93 | 94 | 1605 of 1605 |
| clean-restart | 7 | 13 | 15 | 36 | 37 | 39 | 876 of 876 |
| conductor-kill | 9 | 13 | 15 | 62 | 93 | 95 | 1536 of 1536 |
| lost-response | 5 | 8 | 12 | 36 | 39 | 40 | 843 of 843 |

## normal

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 166 | 20 | 0 | 0 | 20 | 94 |
| connection-dropped | 789 | 20 | 0 | 0 | 51 | 789 |
| zome-error | 80 | 20 | 80 | 80 | 0 | 0 |
| transport-error | 3 | 2 | 0 | 0 | 1 | 2 |
| connection-unknown | 1 | 1 | 0 | 0 | 0 | 1 |
| connection-superseded | 1 | 1 | 0 | 0 | 0 | 0 |

Untraced: connection-unknown kitsune2_transport_iroh-0.5.4/src/connection_context.rs:470 (1)

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 64746 | 87832 | 89675 | 0 |
| startup | 140 | 1776 | 2527 | 2782 | 0 |
| initialize | 140 | 3157 | 5161 | 5467 | 0 |
| prepare | 20 | 4.08 | 9.6 | 11.19 | 0 |
| consent | 40 | 9.79 | 17.99 | 27.55 | 0 |
| verify | 80 | 8.66 | 15.02 | 18.88 | 0 |
| record | 80 | 68 | 114 | 132 | 0 |
| commitFromSecondClick | 20 | 545 | 622 | 816 | 0 |
| partialRecovery | 20 | 2607 | 3187 | 3718 | 0 |
| restart | 40 | 2456 | 3324 | 3328 | 0 |
| recovery: market-kill | 20 | 2607 | 3187 | 3718 | 0 |
| recovery: conductor-restart | 40 | 2456 | 3324 | 3328 | 0 |
| zome session | 140 | 4.86 | 232 | 254 | 0 |
| zome consent | 40 | 9.1 | 17.68 | 27.21 | 0 |
| zome consent, refused or failed | 40 | 8.74 | 16.1 | 18.53 | 0 |
| zome verify | 120 | 7.53 | 14.76 | 36.27 | 0 |
| zome verify, refused or failed | 40 | 9.43 | 18.16 | 23 | 0 |
| zome retain | 120 | 11.75 | 33.1 | 51.51 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 358 | 373 | 376 |
| peak open files | 100 | 73 | 77 | 78 |
| database growth without the zome cache, KiB | 100 | 1183 | 1831 | 2048 |

Markers integrated elsewhere: 0 of 0 while measuring, 200 of 200 at the end, counting the author.

## delayed

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| zome-error | 80 | 20 | 80 | 80 | 0 | 0 |
| connection-dropped | 858 | 20 | 0 | 0 | 536 | 607 |
| sqlite-lock-workflow | 52 | 19 | 0 | 0 | 19 | 41 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 65387 | 70102 | 70557 | 0 |
| startup | 140 | 1763 | 2027 | 2274 | 0 |
| initialize | 140 | 3102 | 3506 | 3856 | 0 |
| prepare | 20 | 4.19 | 10.34 | 11.97 | 0 |
| consent | 40 | 8.41 | 16.09 | 21.95 | 0 |
| verify | 80 | 7.41 | 14.93 | 23.3 | 0 |
| record | 80 | 60.67 | 84.23 | 97.72 | 0 |
| commitFromSecondClick | 20 | 542 | 571 | 572 | 0 |
| partialRecovery | 20 | 2374 | 2825 | 2904 | 0 |
| restart | 40 | 2216 | 2457 | 2499 | 0 |
| recovery: market-kill | 20 | 2374 | 2825 | 2904 | 0 |
| recovery: conductor-restart | 40 | 2216 | 2457 | 2499 | 0 |
| zome session | 140 | 4.21 | 169 | 210 | 0 |
| zome consent | 40 | 7.77 | 15.77 | 21.41 | 0 |
| zome consent, refused or failed | 40 | 8.2 | 14.18 | 15.71 | 0 |
| zome verify | 120 | 6.78 | 13.69 | 23.02 | 0 |
| zome verify, refused or failed | 40 | 8.26 | 13.26 | 20.1 | 0 |
| zome retain | 120 | 10.85 | 30.88 | 42.62 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 358 | 373 | 375 |
| peak open files | 100 | 71 | 76 | 79 |
| database growth without the zome cache, KiB | 100 | 885 | 1066 | 1114 |

Markers integrated elsewhere: 0 of 0 while measuring, 116 of 200 at the end, counting the author.

## restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 144 | 20 | 0 | 0 | 23 | 95 |
| connection-dropped | 1393 | 20 | 6 | 0 | 681 | 1393 |
| dependency-fetch-failed | 10 | 9 | 0 | 0 | 10 | 10 |
| transport-error | 68 | 17 | 0 | 0 | 0 | 0 |
| connection-timeout | 68 | 17 | 0 | 0 | 0 | 0 |
| gossip-error | 2 | 1 | 0 | 0 | 0 | 2 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 146249 | 156653 | 156861 | 0 |
| startup | 120 | 1762 | 2263 | 3016 | 0 |
| initialize | 120 | 3198 | 5208 | 5385 | 0 |
| prepare | 20 | 2.43 | 3.19 | 3.29 | 0 |
| consent | 40 | 4.84 | 7.03 | 8.59 | 0 |
| restart | 20 | 1639 | 2175 | 2176 | 0 |
| verify | 40 | 4.82 | 7.29 | 9.04 | 0 |
| record | 40 | 46.58 | 63.45 | 66.71 | 0 |
| secondSignatureToEstablished | 20 | 2208 | 2974 | 3437 | 0 |
| recovery: conductor-restart | 20 | 1663 | 2209 | 2210 | 0 |
| zome session | 120 | 4.36 | 107 | 140 | 0 |
| zome consent | 40 | 4.61 | 6.46 | 8.34 | 0 |
| zome verify | 40 | 4.65 | 7.09 | 8.65 | 0 |
| zome retain | 40 | 13.19 | 16.69 | 17.51 | 0 |
| publication to another conductor | 160 | 5405 | 115307 | 126524 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 375 | 379 |
| peak open files | 100 | 72 | 76 | 78 |
| database growth without the zome cache, KiB | 100 | 1022 | 1666 | 1794 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## clean-restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| connection-dropped | 719 | 20 | 0 | 0 | 0 | 719 |
| sqlite-lock-workflow | 157 | 20 | 4 | 0 | 0 | 96 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 45805 | 57062 | 60311 | 0 |
| startup | 200 | 1762 | 2270 | 2528 | 0 |
| initialize | 200 | 450 | 5230 | 5908 | 0 |
| prepare | 20 | 1.9 | 3.23 | 3.99 | 0 |
| consent | 40 | 4.69 | 6.5 | 10.29 | 0 |
| verify | 80 | 4.85 | 9.27 | 16.49 | 0 |
| record | 80 | 43.15 | 71.66 | 148 | 0 |
| secondSignatureToEstablished | 20 | 4591 | 4993 | 5236 | 0 |
| restart | 100 | 1639 | 2437 | 2464 | 0 |
| recovery: fleet-restart | 20 | 8390 | 12246 | 12495 | 0 |
| zome session | 200 | 31.53 | 140 | 170 | 0 |
| zome consent | 40 | 4.52 | 6.05 | 9.88 | 0 |
| zome verify | 80 | 4.66 | 8.72 | 15.68 | 0 |
| zome retain | 80 | 11.19 | 17.35 | 23.21 | 0 |
| publication to another conductor | 160 | 1333 | 5895 | 5944 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 370 | 378 |
| peak open files | 100 | 73 | 75 | 79 |
| database growth without the zome cache, KiB | 100 | 913 | 2004 | 2225 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## conductor-kill

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 178 | 20 | 0 | 0 | 18 | 96 |
| connection-dropped | 1278 | 20 | 0 | 0 | 53 | 1278 |
| dependency-fetch-failed | 5 | 5 | 0 | 0 | 1 | 0 |
| transport-error | 80 | 20 | 0 | 0 | 0 | 0 |
| connection-timeout | 80 | 20 | 0 | 0 | 0 | 0 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 146634 | 159109 | 161083 | 0 |
| startup | 120 | 2012 | 2279 | 2775 | 0 |
| initialize | 120 | 4204 | 5110 | 5818 | 0 |
| prepare | 20 | 2.41 | 3.61 | 3.64 | 0 |
| consent | 40 | 4.82 | 6.73 | 6.86 | 0 |
| verify | 40 | 5.08 | 7.42 | 8.7 | 0 |
| record | 40 | 53.85 | 69.56 | 71.55 | 0 |
| restart | 20 | 1903 | 2198 | 2201 | 0 |
| secondSignatureToEstablished | 20 | 6331 | 7516 | 7530 | 0 |
| recovery: conductor-kill | 20 | 6278 | 7467 | 7479 | 0 |
| zome session | 120 | 4.72 | 129 | 151 | 0 |
| zome consent | 40 | 4.64 | 6.45 | 6.6 | 0 |
| zome verify | 40 | 4.85 | 7.11 | 8.45 | 0 |
| zome retain | 40 | 15.28 | 19.03 | 23.18 | 0 |
| publication to another conductor | 160 | 4837 | 109689 | 116697 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 373 | 379 |
| peak open files | 100 | 73 | 76 | 77 |
| database growth without the zome cache, KiB | 100 | 941 | 1862 | 2185 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## lost-response

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| connection-dropped | 732 | 20 | 0 | 0 | 0 | 732 |
| sqlite-lock-workflow | 111 | 20 | 3 | 0 | 0 | 77 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 35643 | 43067 | 47960 | 0 |
| startup | 100 | 1762 | 2265 | 2276 | 0 |
| initialize | 100 | 3214 | 5254 | 5278 | 0 |
| prepare | 20 | 2.42 | 2.79 | 5.47 | 0 |
| consent | 60 | 4.5 | 5.88 | 7.79 | 0 |
| verify | 40 | 4.71 | 10.93 | 14.58 | 0 |
| record | 40 | 45.27 | 71.22 | 786 | 0 |
| secondSignatureToEstablished | 20 | 4428 | 4776 | 5499 | 0 |
| recovery: lost-response | 60 | 10 | 29 | 32 | 0 |
| zome session | 100 | 3.8 | 6.89 | 11.79 | 0 |
| zome consent | 60 | 4.32 | 5.72 | 7.41 | 0 |
| zome verify | 40 | 4.46 | 10.76 | 14.37 | 0 |
| zome retain | 80 | 6.08 | 15.99 | 22.68 | 0 |
| publication to another conductor | 160 | 1355 | 5926 | 10457 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 374 | 380 |
| peak open files | 100 | 73 | 75 | 78 |
| database growth without the zome cache, KiB | 100 | 736 | 1372 | 1714 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## Runs that did not pass

None.
