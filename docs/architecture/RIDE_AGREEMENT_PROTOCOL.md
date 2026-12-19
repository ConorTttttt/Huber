# Ride agreement protocol v2

Only the opt-in INT-02 worker uses this protocol. The previous HC-02 domain and signatures are incompatible. Its hardcoded epoch, public keys and example signatures have no authority here.

## Canonical bytes

[Shared Rust types](../../int02/protocol/src/lib.rs) define a compact UTF-8 JSON object in declaration order. No whitespace, unknown fields, fractional numbers or alternative encodings. The zome parses and re-encodes before accepting exact bytes. Integers are unsigned decimal. Keys and digests use 64 lowercase hexadecimal characters. Keys are the raw 32 Ed25519 bytes of each Holochain agent or the pinned Market public key. Signatures are Ed25519 over the exact message bytes, encoded as hexadecimal for transport.

| Fields in order | Meaning |
| --- | --- |
| domain, version | huber.ride, 2 |
| market, epoch, request | Local marketplace 1, durable authority epoch, immutable request ID |
| reservation | Decimal market-epoch-request separated by hyphens |
| passenger, driver | Distinct installed agent keys, selected by the pinned registry |
| quote | SHA-256 of the compact Rust FareQuote, including the immutable price sheet, estimate and allocation |
| authority | Public key pinned as a DNA property and in the worker binding |
| revision, expiry, outcome | Required commit revision 5, reservation deadline in Unix seconds, Confirmed |

The object commits to the *required* outcome. Its existence is never evidence of a commit. Route IDs, location, addresses, contact details, dispute notes and tracking history are excluded. The existing fixed demo quote applies to every pair. The agreement does not authenticate the route. This format would need a separate privacy review and private route-binding design before use with real rides.

Let D be lowercase hex SHA-256 of the canonical bytes. Each line below denotes compact JSON with variables substituted as string values. R is the complete serialized receipt message embedded as a JSON string.

```text
consent = ["huber.consent",2,role,D]
R       = ["huber.commit",2,D,5,"Confirmed"]
ack     = ["huber.retained",2,role,R]
```

Roles are passenger and driver. Both sign the same D with role separation. No agent signs arbitrary caller-provided bytes. The separate startup challenge signs the ASCII prefix huber.session.v2/ followed by a fresh 32-byte hex nonce. A signed consent cannot serve as a retention acknowledgement or a receipt.

## Ordering

```mermaid
stateDiagram-v2
    Offered --> ReservationPending: Market accepts and holds both parties
    ReservationPending --> ReservationPending: Verify and persist either consent
    ReservationPending --> Expired: Deadline
    ReservationPending --> Cancelled: Withdrawal or cancellation
    ReservationPending --> Recording: Market commits and seals with both signatures
    Recording --> Recording: Verify and record one side
    Recording --> Confirmed: Both signed retention acknowledgements
    Confirmed --> CompletedUnpaid: Existing pickup, travel and passenger acknowledgement
    Confirmed --> Disputed: Existing travel, report and dispute
```

HC-02 checked both consents before allocating. GEO-01 already reserves at acceptance. INT-02 keeps that short exclusive hold so agents know the exact chosen pair and reservation before signing. A non-responsive participant can occupy the hold until expiry. Acceptance at revision 4 is visible as pending. Signing never increments the Market revision. Each signature is verified strictly against the locally generated role message before storage. The authority checks expiry, presence and exclusivity on the existing confirmation path. The worker stages a seal only after Market transitions to revision 5. It publishes nothing until SQLite commits.

The private evidence object contains the canonical terms string, passenger and driver consent signatures and the Market seal. Each coordinator independently verifies all three and its own membership. Historical verification allows expired terms without granting a fresh reservation. The UI phase Recording hides an already exclusive Market confirmation until both acknowledgements are durable. The authority also rejects premature travel commands. A driver's report still requires the passenger's decision. Settlement never follows automatically.
