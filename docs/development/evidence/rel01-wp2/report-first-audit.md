# Holochain workload report, first audit

> Superseded by [report.md](report.md). This campaign's audit did not open the vaults of the three participants outside the ride and accepted signature text with trailing characters or capitals. It is kept as evidence for what it did measure.

Verdict: **passed**. Seed `rel01`, commit `8535f7235bb46dbb5bc6d50e6023f8570c4d519d`, Holochain 0.7.2, no preload library, 24 campaign(s).

Percentiles are nearest rank over observed values. `–` means not measured, or fewer than 20 samples for p95.

## Journeys and receipts

| Configuration | Planned | Run | Passed | Failed | Failure rate | Receipts held | Lost | Duplicate | Conflicting | Unsettled | Unaudited runs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| normal | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |
| delayed | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |
| restart | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |
| clean-restart | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |
| conductor-kill | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |
| lost-response | 20 | 20 | 20 | 0 | 0% | 40 of 40 | 0 | 0 | 0 | 0 | 0 |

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
| normal | 12 | 15 | 15 | 39 | 41 | 42 | 1013 of 1013 |
| delayed | 3 | 4 | 4 | 55 | 62 | 69 | 1118 of 1118 |
| restart | 8 | 11 | 16 | 62 | 93 | 100 | 1514 of 1514 |
| clean-restart | 7 | 13 | 13 | 37 | 39 | 40 | 901 of 902 |
| conductor-kill | 7 | 12 | 14 | 72 | 93 | 94 | 1601 of 1601 |
| lost-response | 6 | 11 | 11 | 37 | 39 | 40 | 863 of 863 |

## normal

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| connection-dropped | 785 | 20 | 0 | 0 | 44 | 785 |
| sqlite-lock-workflow | 228 | 20 | 0 | 0 | 17 | 104 |
| zome-error | 80 | 20 | 80 | 80 | 0 | 0 |
| transport-error | 1 | 1 | 0 | 0 | 1 | 1 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 74003 | 87382 | 90836 | 0 |
| startup | 140 | 2022 | 2774 | 3030 | 0 |
| initialize | 140 | 4087 | 5240 | 5383 | 0 |
| prepare | 20 | 4.65 | 8.6 | 17.14 | 0 |
| consent | 40 | 10.1 | 19.7 | 24.89 | 0 |
| verify | 80 | 8.56 | 17.56 | 23.6 | 0 |
| record | 80 | 67.46 | 166 | 409 | 0 |
| commitFromSecondClick | 20 | 553 | 607 | 916 | 0 |
| partialRecovery | 20 | 2649 | 3350 | 3541 | 0 |
| restart | 40 | 2751 | 3531 | 3592 | 0 |
| recovery: market-kill | 20 | 2649 | 3350 | 3541 | 0 |
| recovery: conductor-restart | 40 | 2751 | 3531 | 3592 | 0 |
| zome session | 140 | 4.62 | 225 | 263 | 0 |
| zome consent | 40 | 9.68 | 19.4 | 24.59 | 0 |
| zome consent, refused or failed | 40 | 9.84 | 17.99 | 23.6 | 0 |
| zome verify | 120 | 8.12 | 17.24 | 23.27 | 0 |
| zome verify, refused or failed | 40 | 7.91 | 16.9 | 18.92 | 0 |
| zome retain | 120 | 14.81 | 34.26 | 52.54 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 374 | 378 |
| peak open files | 100 | 73 | 77 | 81 |
| database growth without the zome cache, KiB | 100 | 1139 | 2060 | 2241 |

Markers integrated elsewhere: 0 of 0 while measuring, 200 of 200 at the end, counting the author.

## delayed

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| zome-error | 80 | 20 | 80 | 80 | 0 | 0 |
| connection-dropped | 1062 | 20 | 0 | 0 | 599 | 727 |
| sqlite-lock-workflow | 56 | 20 | 0 | 0 | 22 | 41 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 85722 | 89166 | 89253 | 0 |
| startup | 140 | 2263 | 2778 | 3030 | 0 |
| initialize | 140 | 4663 | 5072 | 5526 | 0 |
| prepare | 20 | 5.74 | 11.44 | 11.81 | 0 |
| consent | 40 | 9.81 | 19.73 | 21.02 | 0 |
| verify | 80 | 9.09 | 16.74 | 21.62 | 0 |
| record | 80 | 72.15 | 115 | 127 | 0 |
| commitFromSecondClick | 20 | 541 | 569 | 614 | 0 |
| partialRecovery | 20 | 2734 | 3513 | 3879 | 0 |
| restart | 40 | 3070 | 3550 | 3606 | 0 |
| recovery: market-kill | 20 | 2734 | 3513 | 3879 | 0 |
| recovery: conductor-restart | 40 | 3070 | 3550 | 3606 | 0 |
| zome session | 140 | 4.86 | 256 | 285 | 0 |
| zome consent | 40 | 9.53 | 19.22 | 20.71 | 0 |
| zome consent, refused or failed | 40 | 11.68 | 21.6 | 24.77 | 0 |
| zome verify | 120 | 8.25 | 15.3 | 21.28 | 0 |
| zome verify, refused or failed | 40 | 8.12 | 16.8 | 20.47 | 0 |
| zome retain | 120 | 13.78 | 37.26 | 50.73 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 356 | 372 | 379 |
| peak open files | 100 | 71 | 77 | 81 |
| database growth without the zome cache, KiB | 100 | 893 | 1090 | 1195 |

Markers integrated elsewhere: 0 of 0 while measuring, 119 of 200 at the end, counting the author.

## restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 156 | 20 | 0 | 0 | 20 | 90 |
| connection-dropped | 1282 | 20 | 1 | 0 | 554 | 1282 |
| transport-error | 76 | 19 | 0 | 0 | 0 | 0 |
| connection-timeout | 76 | 19 | 0 | 0 | 0 | 0 |
| unclassified | 4 | 3 | 1 | 0 | 4 | 4 |

Untraced: unclassified crates/holochain/src/core/workflow/sys_validation_workflow.rs:529 (4)

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 149724 | 160273 | 165477 | 0 |
| startup | 120 | 2011 | 2265 | 2521 | 0 |
| initialize | 120 | 4215 | 5050 | 5163 | 0 |
| prepare | 20 | 2.52 | 4.05 | 10.84 | 0 |
| consent | 40 | 5.19 | 7.24 | 8.09 | 0 |
| restart | 20 | 1903 | 2175 | 2176 | 0 |
| verify | 40 | 5.83 | 8.63 | 10.82 | 0 |
| record | 40 | 59.69 | 204 | 252 | 0 |
| secondSignatureToEstablished | 20 | 2232 | 2764 | 3201 | 0 |
| recovery: conductor-restart | 20 | 1954 | 2204 | 2211 | 0 |
| zome session | 120 | 4.9 | 129 | 142 | 0 |
| zome consent | 40 | 4.95 | 7.03 | 7.94 | 0 |
| zome verify | 40 | 5.57 | 8.42 | 10.52 | 0 |
| zome retain | 40 | 15.21 | 18.34 | 22.12 | 0 |
| publication to another conductor | 160 | 1893 | 116664 | 128959 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 356 | 373 | 376 |
| peak open files | 100 | 71 | 75 | 78 |
| database growth without the zome cache, KiB | 100 | 905 | 1870 | 2059 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## clean-restart

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 156 | 20 | 3 | 0 | 0 | 92 |
| connection-dropped | 744 | 20 | 1 | 0 | 0 | 744 |
| unclassified | 1 | 1 | 0 | 0 | 0 | 1 |
| transport-error | 2 | 1 | 0 | 0 | 0 | 2 |
| connection-unknown | 1 | 1 | 0 | 0 | 0 | 1 |
| connection-superseded | 1 | 1 | 0 | 0 | 0 | 1 |

Untraced: unclassified crates/holochain/src/core/workflow/sys_validation_workflow.rs:529 (1), connection-unknown kitsune2_transport_iroh-0.5.4/src/connection_context.rs:470 (1)

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 49797 | 54526 | 54981 | 0 |
| startup | 200 | 1761 | 2262 | 2778 | 0 |
| initialize | 200 | 433 | 4941 | 5371 | 0 |
| prepare | 20 | 2.19 | 4.26 | 6.02 | 0 |
| consent | 40 | 4.7 | 6.02 | 6.51 | 0 |
| verify | 80 | 5.24 | 8.63 | 11.21 | 0 |
| record | 80 | 41.85 | 70.69 | 206 | 0 |
| secondSignatureToEstablished | 20 | 4434 | 5114 | 5202 | 0 |
| restart | 100 | 1900 | 1926 | 2158 | 0 |
| recovery: fleet-restart | 20 | 9784 | 10039 | 10086 | 0 |
| zome session | 200 | 11.17 | 132 | 152 | 0 |
| zome consent | 40 | 4.51 | 5.8 | 6.25 | 0 |
| zome verify | 80 | 5.06 | 8.37 | 10.77 | 0 |
| zome retain | 80 | 11.69 | 15.93 | 18 | 0 |
| publication to another conductor | 160 | 428 | 5919 | 6910 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 372 | 377 |
| peak open files | 100 | 71 | 75 | 77 |
| database growth without the zome cache, KiB | 100 | 982 | 2149 | 2438 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## conductor-kill

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 148 | 20 | 0 | 0 | 10 | 84 |
| connection-dropped | 1373 | 20 | 0 | 0 | 54 | 1373 |
| unclassified | 10 | 9 | 1 | 0 | 2 | 0 |
| transport-error | 80 | 20 | 0 | 0 | 0 | 0 |
| connection-timeout | 80 | 20 | 0 | 0 | 0 | 0 |

Untraced: unclassified crates/holochain/src/core/workflow/sys_validation_workflow.rs:529 (10)

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 144938 | 157407 | 163622 | 0 |
| startup | 120 | 1768 | 2264 | 2775 | 0 |
| initialize | 120 | 3349 | 4431 | 5736 | 0 |
| prepare | 20 | 2.18 | 3.51 | 3.73 | 0 |
| consent | 40 | 4.45 | 7.34 | 8.26 | 0 |
| verify | 40 | 4.89 | 5.53 | 6.77 | 0 |
| record | 40 | 51.34 | 165 | 315 | 0 |
| restart | 20 | 1878 | 2150 | 2157 | 0 |
| secondSignatureToEstablished | 20 | 6089 | 6803 | 6890 | 0 |
| recovery: conductor-kill | 20 | 6041 | 6582 | 6835 | 0 |
| zome session | 120 | 3.94 | 115 | 125 | 0 |
| zome consent | 40 | 4.27 | 7.14 | 7.98 | 0 |
| zome verify | 40 | 4.68 | 5.33 | 6.49 | 0 |
| zome retain | 40 | 13.74 | 15.26 | 15.81 | 0 |
| publication to another conductor | 160 | 4890 | 111322 | 131786 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 358 | 373 | 379 |
| peak open files | 100 | 72 | 75 | 79 |
| database growth without the zome cache, KiB | 100 | 945 | 1738 | 2108 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## lost-response

| Message class | Count | Runs | During a call | During a failed call | Within 5 s of a stop | While another conductor joins |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sqlite-lock-workflow | 130 | 20 | 1 | 0 | 0 | 77 |
| connection-dropped | 733 | 20 | 0 | 0 | 0 | 733 |
| gossip-error | 1 | 1 | 0 | 0 | 0 | 1 |

| Milliseconds | n | p50 | p95 | Max | Failed runs included |
| --- | ---: | ---: | ---: | ---: | ---: |
| whole run | 20 | 39024 | 45029 | 46238 | 0 |
| startup | 100 | 2009 | 2264 | 2276 | 0 |
| initialize | 100 | 3971 | 4716 | 4947 | 0 |
| prepare | 20 | 2.11 | 4.1 | 8.16 | 0 |
| consent | 60 | 4.68 | 7.94 | 11.95 | 0 |
| verify | 40 | 5.16 | 7.7 | 8.46 | 0 |
| record | 40 | 52.69 | 59.94 | 76.71 | 0 |
| secondSignatureToEstablished | 20 | 3939 | 4997 | 5000 | 0 |
| recovery: lost-response | 60 | 9 | 33 | 41 | 0 |
| zome session | 100 | 3.82 | 5.87 | 11.6 | 0 |
| zome consent | 60 | 4.49 | 7.27 | 11.76 | 0 |
| zome verify | 40 | 4.91 | 7.45 | 8.2 | 0 |
| zome retain | 80 | 6.52 | 15 | 22.99 | 0 |
| publication to another conductor | 160 | 1329 | 5947 | 10496 | 0 |

| Per conductor | n | p50 | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| peak memory, MiB | 100 | 357 | 371 | 379 |
| peak open files | 100 | 71 | 75 | 77 |
| database growth without the zome cache, KiB | 100 | 720 | 1489 | 1875 |

Markers integrated elsewhere: 160 of 160 while measuring, 200 of 200 at the end, counting the author.

## Runs that did not pass

None.
