# INT-02 · Recovery boundaries

One transaction owns the Market checkpoint, consent and retention slots, receipt and immutable command outcome. There is no distributed transaction with a browser, vault or source chain. Treat a lost response as uncertain. Never allocate a new request just because a response was lost.

```mermaid
sequenceDiagram
  participant P as Passenger
  participant M as Rust Market
  participant D as Driver
  P->>M: Request discovered candidate
  D->>M: Accept scoped offer
  M-->>P: Pending with canonical terms
  M-->>D: Same pending terms
  P->>M: Lair consent via passenger session
  D->>M: Lair consent via driver session
  M->>M: Check expiry and holds, commit and seal
  M-->>P: Recording with evidence
  M-->>D: Recording with evidence
  P->>P: Verify, SQLCipher put, private marker
  P->>M: Signed retention acknowledgement
  D->>D: Verify, SQLCipher put, private marker
  D->>M: Signed retention acknowledgement
  M-->>P: Established on status
  M-->>D: Established on status
```

## Failure matrix

| Interruption | Durable truth and action |
| --- | --- |
| Offer response or browser refresh | Use the tab outbox and actor-scoped UUID lookup. If unknown, replay the same command. Closing the entire tab can lose unsent intentions. Reconnect with the actor code to recover accepted work. |
| Driver accepts while another passenger contends | Market may have multiple offers. Its joint hold allows one pending reservation. The other acceptance is rejected. Signing cannot create a reservation. |
| After reservation, before either consent | The committed pending checkpoint includes immutable terms. Reconnect, check the deadline and sign only the same digest. Cancellation and shift loss can still terminate the hold. |
| After zome signing, before submission | No booking decision follows from local signing. Retry via lookup and exact consent while pending. Duplicate verified bytes fill the same slot. |
| One consent committed | Keep the other slot open. The Market clock advances on incoming operations. Missing consent cannot auto-confirm, even after five seconds. Expiry and cancellation invalidate pending terms. |
| Lost second signature or delayed commit reply | Original outcome lookup and fresh status are distinct. The next transaction checks conditions before committing. An old pending response cannot replace the current view. |
| Market failure before SQLite commit | No staged receipt is sent. Reopen the same worker database and registry. An incomplete transaction rolls back. Signed approvals already committed remain available. |
| After commit, before delivery | The driver and passenger remain held. Recording is a projection of exclusive revision 5. Do not expire a confirmed ride because the original deadline passes. |
| Verification failure or vault conflict | No new acknowledgement. The affected session remains blocked and shows verification failure or recovery pending. Restore the correct credentials and intact vault. Do not overwrite a conflicting row. |
| SQLCipher commit before private action | Repeat the same immutable insert and compare the stored body. Then query the local chain before writing a marker. |
| Marker committed before acknowledgement | Reuse the salted marker by matching its evidence digest, sign the acknowledgement again and send its deterministic ID. A committed but lost acknowledgement is present in status. |
| One acknowledgement only | Recording holds both resources. Neither side can advance the journey. The other participant must reconnect. No unilateral override or automatic release exists. |
| Conductor unavailable or transport interruption | The affected session cannot issue fresh actions through the bridge. Repeat initialization with the same data, passphrase and cell. The manual launcher requires a restart after child failure. The browser retries uncertain delivery. A driver must republish fresh presence before a new commit. |
| Reopening after both acknowledgements | A fresh bridge or restarted agent checks the persisted signed evidence in the coordinator and replays the local vault and marker operations before reporting local verification. Existing private evidence can be reconstructed from the trusted Market if absent. |
| DHT propagation delayed or absent | The protocol never queries public agreement records or waits on signals. A sampled DHT view proves neither universal absence nor convergence. Local, committed and peer observations are separate. |
| Dispute or settlement | The existing dispute hold remains. The signed booking is historical evidence of the allocation only. No signature here attests payment, fulfilment or adjudication. |

## Operator limits

Keep the entire protected state directory and use one bridge. An identity mismatch fails the database pin check. Do not recreate identities over a live ledger, copy a running SQLite database or combine backups from different epochs. Loss of the authority history, consensus partitions, full-store rollback, lost Lair keys, automatic key rotation and recovery from a malicious operator are outside this model. HC-03's whole-store rollback negative control still applies. Independent custody and a retained witness remain separate prerequisites.

In-memory reconciliation caches successful evidence for the life of the connected agent. Storage deletion during that interval is not detected immediately. The browser stores no historical verified status across a cold reload. If the Market is unreachable after a reload, wait for fresh status. No local cache can establish a new agreement.

## SEC-01 · Permanent participant loss

Allocation, cryptographic validity, each party's retention and permission to progress are separate. The v2 signing order is unchanged. After commitment an operator suspension overlays **Recovery required · Holds retained** on the actual phase. The remaining participant may read history. Rust denies progression even if an old button or cached command is submitted. A missing acknowledgement stays pending and is retried on reinstatement. A disconnect by itself is never a finding of permanent loss.

| Last authoritative state | Response to reported permanent loss |
| --- | --- |
| Offered or reserved | With verified suspension the next admitted tick cancels an outstanding offer or reservation before confirming it. Ordinary expiry remains available. |
| Committed, recording or waiting for pickup | Preserve both holds. Establish whether movement began independently of the app. Restore credentials or refer a verified no-start cancellation to independent review. |
| Approaching or arrived | Contact the available party through a separate trusted channel. Verify the pickup situation before considering cancellation. |
| Pickup verified, travelling or halfway | Prioritize welfare and physical handover. A device timeout cannot establish passenger safety or authorize release. |
| Driver-reported completion | Preserve the report, seek independent corroboration and passenger input. Never synthesize an acknowledgement. |
| Physical end disputed | Retain holds and evidence until authorized adjudication. Document case identity, decision makers, evidence and appeal. |
| Financial dispute after safe physical closure | Do not reopen or infer travel from the financial record. Settlement stays disabled. |
| Completed | Keep historical signatures verifiable without reactivating the previous device. |

Record the authenticated report, relevant epoch, request and revision under restricted case access. Suspend the affected slot and check fresh authoritative status from the remaining participant. Separate the claimant from the reviewer. For a recovered identity, follow [credential replacement](CREDENTIAL_REVOCATION.md), verify the pending obligations and resume only when safe. Permanent loss requiring override needs a future independently authorized, audited and idempotent Rust resolution transition with revision checks. No such independent adjudicator exists here. **Unresolved holds may persist indefinitely.** Neither direct database edits nor automatic timeout release are supported. SEC-02 proposes an [adjudication policy](ADJUDICATION_POLICY.md) and a [matrix for every phase](RECOVERY_MATRIX.md). Neither is approved.
