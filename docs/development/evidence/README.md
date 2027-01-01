# Test and experiment evidence

Dated records of runs that support a claim, as the [research integration guide](../../research/RESEARCH_INTEGRATION.md#evidence-record-template) requires. Its [vocabulary](../../research/RESEARCH_INTEGRATION.md#evidence-vocabulary) defines "reported", "implemented" and "verified".

| Record | What it holds |
|---|---|
| [geo02-valencia-2026-12-31](geo02-valencia-2026-12-31/) | Three routers on 241 Valencia trips |
| [geo02-package-a-2026-12-31](geo02-package-a-2026-12-31/) | Balanced routes and travel-time matrix |
| [rel01-wp2](rel01-wp2/README.md) | 120-run Holochain workload reports |

Other results are in the implementation records in [docs/development](../), and they stay there.

## When to add one

Add a record for a measurement, a comparison, a fault or soak run, or a real conductor or device run that a decision relies on. Routine lint, build and unit test results belong in the pull request.

Name it `YYYY-MM-DD-<task>-<topic>.md`, for example `2027-01-15-rel01-baseline.md`. Do not rewrite an old record. Add a new one and link the two.

## What not to commit

Real locations, personal data, keys, vaults, raw conductor logs, map extracts or large outputs. Commit a short redacted summary. If the raw file is kept elsewhere, give its SHA-256.

## Template

```markdown
# <Task> — <what was tested>

Date:
Kind: simulated | Rust integration | real conductors | physical device
Commit, and whether the tree was clean:
Related specification, ADR or report:

## Question
What was expected, and what would disprove it. State pass limits before running.

## Environment
Machine, operating system, tool versions, network conditions.

## Input
Synthetic dataset or fixture, version, checksum, random seed.

## Commands
Exact commands, in order.

## Results
Sample counts, failures and skipped cases. For timings give p50, p95 and maximum.

## Limitations
What this does not show.

## Follow-up
```
