# Holochain workload report

Verdict: **passed**. Seed `rel01`, commit `3a4fd9daf176970dc149c51df505caec8eaea847`, Holochain 0.7.2, no preload library, 24 campaign(s).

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

## Signed commands

| Configuration | Decided | Accepted | Signature verified | Completed rides with every step checked | Problems |
| --- | ---: | ---: | ---: | ---: | ---: |
| normal | 380 | 360 | 380 of 380 | 20 | 0 |
| delayed | 380 | 360 | 380 of 380 | 20 | 0 |
| restart | 320 | 320 | 320 of 320 | 20 | 0 |
| clean-restart | 320 | 320 | 320 of 320 | 20 | 0 |
| conductor-kill | 320 | 320 | 320 of 320 | 20 | 0 |
| lost-response | 320 | 320 | 320 of 320 | 20 | 0 |

## Faults, calls and processes

| Configuration | Faults recovered | Commands resent | Zome calls | Refused on purpose | Other failed calls | Zome retries | Injected exits | Unexpected exits | Leftover processes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | market-kill 20/20, conductor-restart 40/40 | – | 980 | 160 | 0 | 0 | 0 | 0 | 0 |
| delayed | market-kill 20/20, conductor-restart 40/40 | – | 980 | 160 | 0 | 0 | 0 | 0 | 0 |
| restart | conductor-restart 20/20 | 0 | 560 | 0 | 0 | 0 | 0 | 0 | 0 |
| clean-restart | fleet-restart 20/20 | 0 | 720 | 0 | 0 | 0 | 0 | 0 | 0 |
| conductor-kill | conductor-kill 20/20 | 0 | 560 | 0 | 0 | 0 | 20 | 0 | 0 |
| lost-response | lost-response 60/60 | 40 | 640 | 0 | 0 | 0 | 0 | 0 | 0 |

## Runtime messages per run

| Configuration | Lock p50 | Lock p95 | Lock max | Closed p50 | Closed p95 | Closed max | Named |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | 13 | 17 | 18 | 39 | 41 | 42 | 1044 of 1044 |
| delayed | 3 | 5 | 5 | 53 | 65 | 65 | 1138 of 1138 |
| restart | 7 | 12 | 12 | 64 | 81 | 93 | 1475 of 1475 |
| clean-restart | 6 | 9 | 12 | 37 | 38 | 40 | 871 of 871 |
| conductor-kill | 12 | 14 | 15 | 61 | 81 | 82 | 1534 of 1534 |
| lost-response | 7 | 13 | 15 | 36 | 38 | 39 | 886 of 886 |

## normal

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 263 | 20 | 0 | 0 | 26 | 141 |
| connection-dropped | 781 | 20 | 0 | 0 | 52 | 781 |
| zome-error | 160 | 20 | 160 | 160 | 0 | 0 |
| gossip-error | 2 | 1 | 0 | 0 | 0 | 1 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 87185 | 90660 | 90806 | 0 |
| startup | 140 | 2015 | 2527 | 3033 | 0 |
| initialize | 140 | 4918 | 5229 | 5509 | 0 |
| author | 340 | 11.79 | 29.37 | 394 | 0 |
| prepare | 20 | 23.34 | 37.01 | 40.23 | 0 |
| consent | 40 | 8.16 | 14.13 | 28.82 | 0 |
| verify | 80 | 9.24 | 19.81 | 32.21 | 0 |
| commitFromSecondClick | 20 | 552 | 588 | 603 | 0 |
| record | 80 | 94.05 | 148 | 176 | 0 |
| partialRecovery | 20 | 2846 | 3455 | 3505 | 0 |
| restart | 40 | 2799 | 3082 | 3088 | 0 |
| recovery: market-kill | 20 | 2846 | 3455 | 3505 | 0 |
| recovery: conductor-restart | 40 | 2799 | 3082 | 3088 | 0 |
| zome session | 140 | 5.77 | 237 | 263 | 0 |
| zome author | 400 | 12.22 | 28.46 | 394 | 0 |
| zome author, refused or failed | 80 | 9.28 | 20.31 | 27.85 | 0 |
| zome consent | 40 | 7.89 | 13.61 | 28.53 | 0 |
| zome consent, refused or failed | 40 | 9.41 | 20.88 | 26.34 | 0 |
| zome verify | 120 | 8.62 | 20.03 | 31.97 | 0 |
| zome verify, refused or failed | 40 | 10.11 | 18.52 | 26.15 | 0 |
| zome retain | 120 | 16.96 | 41.14 | 61.42 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 351 | 366 | 371 |
| peak open files | 100 | 74 | 77 | 79 |
| database growth without the zome cache, KiB | 100 | 1215 | 2100 | 2261 |

Markers integrated elsewhere: 0 of 0 while measuring, 200 of 200 at the end, counting the author.

## delayed

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| zome-error | 160 | 20 | 160 | 160 | 0 | 0 |
| connection-dropped | 1075 | 20 | 0 | 0 | 633 | 758 |
| sqlite-lock-workflow | 63 | 20 | 0 | 0 | 25 | 46 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 77796 | 89393 | 89835 | 0 |
| startup | 140 | 2031 | 2766 | 3032 | 0 |
| initialize | 140 | 4211 | 5171 | 5215 | 0 |
| author | 340 | 9.81 | 25.86 | 52.22 | 0 |
| prepare | 20 | 16.35 | 28.68 | 52.36 | 0 |
| consent | 40 | 8.26 | 14.74 | 15.71 | 0 |
| commitFromSecondClick | 20 | 552 | 810 | 821 | 0 |
| verify | 80 | 8.39 | 17.2 | 24.61 | 0 |
| record | 80 | 77.46 | 108 | 135 | 0 |
| partialRecovery | 20 | 2876 | 3298 | 3436 | 0 |
| restart | 40 | 2777 | 3335 | 3580 | 0 |
| recovery: market-kill | 20 | 2876 | 3298 | 3436 | 0 |
| recovery: conductor-restart | 40 | 2777 | 3335 | 3580 | 0 |
| zome session | 140 | 4.64 | 239 | 275 | 0 |
| zome author | 400 | 9.24 | 24.57 | 51.84 | 0 |
| zome author, refused or failed | 80 | 7.87 | 21.92 | 25.43 | 0 |
| zome consent | 40 | 8 | 14.38 | 15.48 | 0 |
| zome consent, refused or failed | 40 | 7.95 | 13.87 | 15.39 | 0 |
| zome verify | 120 | 7.75 | 16.98 | 29.63 | 0 |
| zome verify, refused or failed | 40 | 8.12 | 17.16 | 17.55 | 0 |
| zome retain | 120 | 12.34 | 32.04 | 46.82 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 350 | 363 | 370 |
| peak open files | 100 | 71 | 77 | 79 |
| database growth without the zome cache, KiB | 100 | 998 | 1175 | 1304 |

Markers integrated elsewhere: 0 of 0 while measuring, 120 of 200 at the end, counting the author.

## restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 135 | 20 | 2 | 0 | 24 | 85 |
| connection-dropped | 1280 | 20 | 4 | 0 | 535 | 1280 |
| transport-error | 60 | 15 | 0 | 0 | 0 | 0 |
| connection-timeout | 60 | 15 | 0 | 0 | 0 | 0 |
| dependency-fetch-failed | 7 | 6 | 0 | 0 | 7 | 7 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 140375 | 155554 | 157990 | 0 |
| startup | 120 | 1762 | 2020 | 3275 | 0 |
| initialize | 120 | 3386 | 4432 | 5396 | 0 |
| author | 280 | 3.94 | 6.06 | 9.45 | 0 |
| prepare | 20 | 8.11 | 17.13 | 25.88 | 0 |
| consent | 40 | 3.93 | 4.66 | 7.42 | 0 |
| restart | 20 | 1640 | 1910 | 1916 | 0 |
| verify | 40 | 4.6 | 7.04 | 16.1 | 0 |
| record | 40 | 48.7 | 187 | 360 | 0 |
| secondSignatureToEstablished | 20 | 2426 | 3227 | 3281 | 0 |
| recovery: conductor-restart | 20 | 1663 | 1948 | 1954 | 0 |
| zome session | 120 | 4.17 | 109 | 132 | 0 |
| zome author | 320 | 3.87 | 7.18 | 15.08 | 0 |
| zome consent | 40 | 3.8 | 4.44 | 7.04 | 0 |
| zome verify | 40 | 4.38 | 6.66 | 7.94 | 0 |
| zome retain | 40 | 13.85 | 16.61 | 19.05 | 0 |
| publication to another conductor | 160 | 4853 | 113301 | 122466 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 351 | 365 | 368 |
| peak open files | 100 | 72 | 75 | 78 |
| database growth without the zome cache, KiB | 100 | 957 | 1774 | 2402 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## clean-restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 128 | 20 | 4 | 0 | 0 | 83 |
| connection-dropped | 743 | 20 | 0 | 0 | 0 | 743 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 43558 | 51875 | 52336 | 0 |
| startup | 200 | 1511 | 2013 | 2514 | 0 |
| initialize | 200 | 397 | 4340 | 4998 | 0 |
| author | 280 | 3.71 | 6.72 | 11.57 | 0 |
| prepare | 20 | 8.13 | 9.88 | 12.16 | 0 |
| consent | 40 | 3.76 | 6.4 | 8.18 | 0 |
| verify | 80 | 4.25 | 6.06 | 7.96 | 0 |
| record | 80 | 42.7 | 59.5 | 78.51 | 0 |
| secondSignatureToEstablished | 20 | 4442 | 5215 | 5228 | 0 |
| restart | 100 | 1635 | 1906 | 2159 | 0 |
| recovery: fleet-restart | 20 | 8380 | 10047 | 10094 | 0 |
| zome session | 200 | 10.84 | 120 | 131 | 0 |
| zome author | 320 | 3.71 | 7.71 | 11.26 | 0 |
| zome consent | 40 | 3.61 | 4.24 | 8.06 | 0 |
| zome verify | 80 | 4.1 | 5.93 | 7.64 | 0 |
| zome retain | 80 | 11.45 | 14.35 | 17.81 | 0 |
| publication to another conductor | 160 | 811 | 5905 | 6408 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 351 | 364 | 371 |
| peak open files | 100 | 71 | 75 | 77 |
| database growth without the zome cache, KiB | 100 | 941 | 1811 | 2543 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## conductor-kill

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 209 | 20 | 1 | 0 | 19 | 103 |
| connection-dropped | 1245 | 20 | 0 | 0 | 68 | 1245 |
| transport-error | 80 | 20 | 0 | 0 | 0 | 0 |
| connection-timeout | 80 | 20 | 0 | 0 | 0 | 0 |
| dependency-fetch-failed | 1 | 1 | 0 | 0 | 1 | 0 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 146450 | 161687 | 164445 | 0 |
| startup | 120 | 2012 | 2272 | 2776 | 0 |
| initialize | 120 | 4564 | 5415 | 6448 | 0 |
| author | 280 | 4.65 | 6.72 | 11.19 | 0 |
| prepare | 20 | 9.41 | 13.32 | 17.43 | 0 |
| consent | 40 | 4.42 | 5.11 | 8.1 | 0 |
| verify | 40 | 4.66 | 5.85 | 8.04 | 0 |
| record | 40 | 59.74 | 241 | 770 | 0 |
| restart | 20 | 1924 | 2185 | 2194 | 0 |
| secondSignatureToEstablished | 20 | 6202 | 6961 | 6963 | 0 |
| recovery: conductor-kill | 20 | 6144 | 6906 | 6913 | 0 |
| zome session | 120 | 4.87 | 139 | 153 | 0 |
| zome author | 320 | 4.56 | 7.48 | 11.01 | 0 |
| zome consent | 40 | 4.26 | 4.93 | 7.9 | 0 |
| zome verify | 40 | 4.56 | 5.65 | 7.83 | 0 |
| zome retain | 40 | 15.86 | 18.33 | 20.33 | 0 |
| publication to another conductor | 160 | 3926 | 110742 | 122132 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 352 | 366 | 372 |
| peak open files | 100 | 73 | 76 | 79 |
| database growth without the zome cache, KiB | 100 | 953 | 1790 | 2261 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## lost-response

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 149 | 20 | 0 | 0 | 0 | 92 |
| connection-dropped | 737 | 20 | 0 | 0 | 0 | 737 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 36109 | 42881 | 46392 | 0 |
| startup | 100 | 1761 | 2023 | 3017 | 0 |
| initialize | 100 | 4137 | 5156 | 5456 | 0 |
| author | 320 | 3.98 | 6.16 | 14.3 | 0 |
| prepare | 20 | 8.13 | 11.85 | 13.16 | 0 |
| consent | 60 | 3.82 | 5.08 | 5.44 | 0 |
| verify | 40 | 4.65 | 8.25 | 10.54 | 0 |
| record | 40 | 53.18 | 73.92 | 81.56 | 0 |
| secondSignatureToEstablished | 20 | 4037 | 5001 | 5008 | 0 |
| recovery: lost-response | 60 | 22 | 33 | 36 | 0 |
| zome session | 100 | 4.27 | 7.07 | 12.08 | 0 |
| zome author | 360 | 4.07 | 7.77 | 18.27 | 0 |
| zome consent | 60 | 3.66 | 4.89 | 5.25 | 0 |
| zome verify | 40 | 4.42 | 7.92 | 10.26 | 0 |
| zome retain | 80 | 6.36 | 16.66 | 21.68 | 0 |
| publication to another conductor | 160 | 1327 | 5920 | 10420 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 351 | 365 | 370 |
| peak open files | 100 | 73 | 75 | 77 |
| database growth without the zome cache, KiB | 100 | 740 | 1593 | 1955 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## Runs that did not pass

None.
