# ADR-007 — Simulated payment first; explicit settlement adapter

Status: **Proposed** (2026-12-19). Sources: R01 pp. 72–73; R02 pp. 61–62; R09 pending; current Huber mockUnytAdapter.

## Decision
Retain existing wallet and receipt UX with clear demo status. Use deterministic integer minor-unit money values, currency/asset codes, versioned quotes and an explicit PaymentPort. A fake payment ledger must be visibly simulated, idempotent and separate from trip completion. Integrate neither Unyt/RAVE nor fiat payment provider until actual interfaces, licences, reconciliation, refund/dispute and operating requirements are established.

## Alternatives
Make existing mock hashes represent final settlement (invalid), choose a token/credit model before product research, or introduce live card handling now (premature). Evaluate actual Unyt and regulated fiat rails as separate research tracks.

## Gate
Test quote consistency, rounding, repeated settlement requests, payment failure, trip completed but unsettled and refund/dispute transitions. Before real money: obtain maintainer approval, verify chosen rail, security, financial/legal/operational requirements. No invented currency policy or licence.
