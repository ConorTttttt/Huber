# SEC-01 service boundaries

```mermaid
flowchart LR
  P[Passenger browser] -->|loopback session| PS
  D[Driver browser] -->|loopback session| DS
  subgraph Passenger container
    PS[Participant service] --> PC[Conductor and embedded Lair]
    PS --> PV[(SQLCipher)]
  end
  subgraph Driver container
    DS[Participant service] --> DC[Conductor and embedded Lair]
    DS --> DV[(SQLCipher)]
  end
  PS -->|mutual TLS| G
  DS -->|mutual TLS| G
  subgraph Market container
    G[Device approval and policy] -->|private pipes| M[Rust Market]
    M --> DB[(SQLite)]
  end
```

The test runs five participant containers and one Market container on a rootless Docker bridge. Each service has one private writable host bind, a temporary filesystem and read-only runtime and application mounts. Containers drop Linux capabilities and disable privilege gain. Only the browser ports are published on host loopback. Market has no host port. Each conductor admin interface stays on its container loopback. Each has a local bootstrap and relay. This deliberately isolates peer discovery. Consent, private retention and verification work without a shared DHT view.

Each participant owns its own password, embedded Lair, admin and app sockets, TLS private key, session, receipt cache and SQLCipher vault. The participant code verifies Market terms before invoking its local consent zome following an explicit Sign action. The UI presents the synthetic route and fare. Protocol v2 signs the quote commitment, pair, reservation and conditional outcome. It does not sign the route or guarantee trusted display. The participant process can exercise all its local grants. Host administrators can control all containers and the browser. Separate mounts and network namespaces give software isolation under **one administrator**.

The fleet helper passes public bundles between roots. It has no secret transport step. The browser harness reads disposable pairing codes in the operator role. The authority receives public enrollments, signatures and acknowledgements. An administrator with host or Docker access could read every root or substitute code. No independently operated host or physical device was tested.

## Retained authority interface for a later review

HC-03 showed a complete store restore could revive incompatible history. HC-04 moved validation into the retained trust domain. A future authority port should expose three operations.

1. Read a fresh signed head bound to region, epoch, sequence, predecessor, state digest, signing key version and caller nonce. Compare to the independently retained floor and accepted succession history.
2. Submit the command ID, canonical request digest, actor evidence and expected head to the validating writer. Atomically validate, fence older writers, transition and retain the outcome and new head. Deliver only a receipt bound to that committed outcome. Return the same outcome for identical retries and reject conflicting payloads.
3. Fetch a committed outcome and continuity proof after restore. Reject a stale epoch, fork, gap, unexpected signer or replayed nonce. Freeze new bookings if the independent root is unavailable. Recover by authenticated replay and comparison before serving. Rotate authority keys only through a retained, authorized transition binding the new key and preserving old verification keys.

These are design requirements. The local worker has no independent floor, quorum, nonce proof or rollback defense. Do not copy the experimental full-image format into the application.
