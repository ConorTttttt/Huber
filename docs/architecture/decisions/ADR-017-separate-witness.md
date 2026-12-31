# ADR-017 — Check participant signatures in a separate witness

Status: Proposed for AUTH-01 WP4 review
Date: 2026-12-31

## Context

The Market process accepted 14 of 16 ride commands without a participant signature, so its operator could complete a passenger's ride. [ADR-013](ADR-013-signed-authority-head.md) signs what the authority committed, not who asked for it.

## Decision

- One witness process owns the store, clock, receipt key and head key. The Market is a stateless front end that reaches it over mutual TLS.
- The witness verifies each command's `huber.command` signature under the write lock, against keys in its own committed rows. The signature is stored and bound into the head history.
- A store is created only by an explicit founding step.
- Suspension is a committed row set by the witness's host. No request can carry it.

## Alternatives

- **Check signatures in the Market.** Its operator could skip the check or edit the store.
- **Trust the TLS certificate as consent.** The Market terminates that connection, so it proves nothing to anyone else.
- **Separate witness crate.** Cleaner, but moves the booking code in the same change that alters its rules. The witness is a mode of the existing binary for now.
- **Keep the old modes for compatibility.** Any mode that accepts unsigned commands with real agent keys keeps the hole open.

## Consequences

The witness is a single point of failure: without it there are no new bookings and every hold stays. Its operator is still trusted, and on one host that is the same administrator. Restoring an old witness store is not detected until participants keep floors in WP5.

## Gate

A real witness needs its own host and administrator (SEC-02), a founded approver roster, and WP5 floors.
