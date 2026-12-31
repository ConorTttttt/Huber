# ADR-012 — Opt-in runtime diagnostics that never record content

Status: Proposed
Date: 2026-12-31
Decision owner: repository maintainer

## Context and sources

Conductor runs log SQLite lock errors and closed connections, and nothing links them to a zome call or a restart. [REL-01](../../development/specs/REL-01.md) needs that link before any change is made. Logs and call inputs can hold ride terms, keys and places, so the usual answer of logging everything breaks the [privacy boundary](ADR-003-location-privacy.md).

## Decision

1. Diagnostics run only when `INT02_DIAGNOSTICS=1`. Otherwise no recorder exists and no file is created.
2. Identifiers are added in `Agent.call`, the only path to a zome. A test fails if another file calls a zome directly.
3. Events hold identifiers, function names, times, results, error classes, and the module and source line of a log message. They never hold inputs, results, error messages or log text. An unrecognised message is reported by source line only.
4. A repeated input is recognised by a keyed digest held in memory. Neither the key nor the digest is written.
5. Classes come from fixed rules checked against Holochain 0.7.2 and kitsune2 0.5.4 source. A rule may recognise a message without knowing its cause. Those messages count as untraced, so the 95% target cannot be met by a catch-all.
6. Diagnostics observe only. They do not retry, change a timeout or alter an error, and a failed write is counted rather than raised.

## Alternatives considered

- **Parse the saved raw log afterwards.** It cannot be tied to calls, and it requires keeping log text.
- **Pass an identifier into the zome.** Conductor log lines still would not carry it, and it changes the coordinator.
- **OpenTelemetry or a log service.** A new dependency and a place for private data to leak, for a local test harness.
- **Raise the log level.** More context, but it changes timing and prints more content. It stays at `error`.

## Consequences and limits

A log line is related to a call by conductor and time. Overlap is a lead, not proof of cause. Rules depend on upstream wording and source paths, so a Holochain upgrade needs them checked again. Several closed-connection classes are routine in kitsune2 but still logged as errors.

## Validation

[REL01_IMPLEMENTATION.md](../../development/REL01_IMPLEMENTATION.md) records the tests and conductor runs.

## Reconsider if

Holochain offers its own call tracing, or participants stop running on one trusted host.
