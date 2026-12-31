# Huber — Claude Code entry point

@AGENTS.md

`AGENTS.md` holds the engineering rules for every agent. This file adds only what to do first. If the two differ, follow `AGENTS.md`.

## Before editing

1. Run `git fetch origin` and branch from `origin/main`, the authoritative baseline. Draft pull requests are not part of it.
2. Read the [active work register](docs/development/ACTIVE_WORK.md), then check it against the open pull requests on GitHub. The register is a dated snapshot. GitHub is current.
3. Compare the files you plan to change with those of every open pull request. If they overlap, follow the [handoff guide](docs/development/AGENT_HANDOFF.md#conflicts-and-merge-order).
4. Run the [README checks](README.md#checks) and record any failure that exists before your change.

## Never without the maintainer's approval

Merge, deploy, tag, release, add a license, change `int02/protocol`, or use real people, locations, payments or credentials.
