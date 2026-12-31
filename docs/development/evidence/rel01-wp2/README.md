# REL-01 package 2 reports

Both campaigns ran **before signed ride commands** (AUTH-01, [#41](https://github.com/ConorTttttt/Huber/pull/41)). They say nothing about command signatures, use an older results format and cannot be pooled with later runs. The files are unchanged.

| Report | Commit | Audit |
|---|---|---|
| [report-first-audit.md](report-first-audit.md) | `8535f72` | Weaker: skipped three vaults and accepted malformed signature text |
| [report.md](report.md) | `7476197` | Every vault and chain, strict signature text |

A campaign with signed commands is pending. The [workload guide](../../REL01_WORKLOAD.md) explains the checks.
