# ADR-009 — Isolated participant services and conservative loss handling

Proposed for maintainer review on 2026-12-19.

## Context and decision

ADR-008's shared bridge could act as every participant. Keep the same v2 evidence and Rust exclusivity while moving consent and retention into one container per participant. Approve TLS credentials separately from Holochain keys. Use short local browser sessions. Treat reported permanent loss as a policy decision checked before Market advances.

## Alternatives and consequences

A single controller with different browser tokens still holds every vault credential. A forced agent-key swap would invalidate identity assumptions for old receipts. Automatic expiry of confirmed journeys mistakes lost connectivity for safe physical completion. Prefer explicit retained holds until independent authority exists to resolve them. The design still trusts the host, commissioning operator, local enrollment and single writer.

## Review gate and rollback

See the [runbook](../../development/SEC01_IMPLEMENTATION.md) and [threat model](../THREAT_MODEL.md). Require independently administered devices, authenticated recovery and a surviving authoritative history before wider deployment. Roll back by stopping this fleet and using the separate INT-02 root. Preserve SEC-01 holds and state for recovery. Never open the new ledger under an earlier mode or reassign an unresolved trip.
