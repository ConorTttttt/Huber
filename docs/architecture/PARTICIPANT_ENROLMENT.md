# Remote participant enrolment

Status: **Proposed**. It replaces the local file copy described in [identity and credentials](IDENTITY_AND_CREDENTIALS.md#enrollment-and-current-authority). Exact bytes are in the [message formats](SEC02_MESSAGE_FORMATS.md). Threats are in the [custody model](INDEPENDENT_CUSTODY_THREAT_MODEL.md).

## Keys

| Key | Created | Purpose | Leaves the device |
|---|---|---|---|
| Agent | In the participant's Lair | Consent, retention, ride commands, statements | Never in enrolment. No backup is offered at first ([ADR-015](decisions/ADR-015-enrolment-rules.md)) |
| Device | On the device | TLS client authentication | Never |
| Vault | On the device | Encrypts local evidence | Only inside a sealed recovery envelope |
| Recovery | On separate offline media, optional ([ADR-015](decisions/ADR-015-enrolment-rules.md)) | Supports a later succession claim | Must not stay on the device |

The Market, approvers and witness receive public keys, a certificate and signatures. Any step that asks a participant for a private key, seed or passphrase is an attack.

## Protocol

```mermaid
sequenceDiagram
  participant P as New participant
  participant M as Market front end
  participant A as Independent approver
  participant W as Retained authority
  A->>P: Marketplace code, through a separate channel
  M->>P: Genesis, roster, network details, one-use challenge
  P->>P: Check genesis against the code, create keys locally
  P->>M: Enrolment request and possession proofs
  M->>A: Same request
  P->>A: Comparison code, through the separate channel
  A->>A: Check proofs, code, person and duplicates
  A->>M: Signed admission
  M->>W: Request, proofs and admission
  W->>W: Check everything, use up the challenge, bind the number
  W-->>P: Signed outcome and head
```

1. **Invitation.** The participant gets the marketplace digest from an approver, not only from the Market. The digest covers the authority key, witness key, first approvers, their [approval policy](SEC02_MESSAGE_FORMATS.md#approval-policy) and a random salt, so it identifies one marketplace. Market number `1` does not.
2. **Local creation.** The participant verifies the software digest, creates its keys and pins the genesis, roster and policy. It stops unless the first roster matches the genesis in both members and policy.
3. **Request.** One statement binds marketplace, DNA, purpose, role, agent key, certificate fingerprint, recovery key, challenge and expiry. The agent key and device key both sign it. So does the recovery key if present.
4. **Comparison.** Both sides read a code computed from the **whole request**. Use at least 80 bits. The proposal is 20 base32 characters, 100 bits. A six-digit or eight-character code is unsafe here, because an attacker can generate keys offline until a short code matches.
5. **Independent approval.** An approver from the roster signs an admission naming the request digest and the participant number. The Market operator's agreement is not an approval.
6. **Activation.** The authority checks every signature, consumes the challenge and stores the binding in one transaction. Before that commit the participant has no access. A valid request without an approval changes nothing.
7. **Confirmation.** The participant verifies the signed outcome against its pins before showing itself as enrolled.

The first version should carry requests as files or messages over any channel. They are signed and hold no secret. That avoids opening an unauthenticated endpoint on the Market, which today accepts only approved client certificates.

### Signing before the cell is running

The current `session` function signs any 64-character challenge under a prefix that names no marketplace. It must **not** be reused as enrolment proof, because one verifier could relay another's challenge. Enrolment needs a signer that parses the statement, checks that it names the local agent, and signs only that form.

This affects membership proofs later. In Holochain 0.7.2 an app installed with `allow_deferred_memproofs` waits in `AwaitingMemproofs`, and its cells are unavailable. A participant could not call a zome to sign a request before receiving its proof. [A test](SEC02_OPEN_DECISIONS.md#technical-assumptions-now-tested) confirmed the refusal, and that a separate Lair server can sign during the wait. The embedded Lair used today cannot. That server signs any bytes, so access to it must be limited to a signer that checks the statement. Package 2 does not need this: today's cell runs before enrolment and can sign in a zome.

## Replay and substitution

| Attack | Blocked by | Test |
|---|---|---|
| Resubmit an accepted request | Challenge used once. An exact retry of the same command returns the original outcome | EN-02 |
| Submit after it lapses, or check it early and admit it late | Request **and** admission expiry both checked at commit, with the authority's clock | EN-03, EN-17 |
| Send a request to another marketplace | Marketplace digest and DNA in the signed bytes | EN-04 |
| Market enrols a key it owns | Approver signature and comparison code | EN-05 |
| Swap the certificate, keep the agent key | Both keys sign the same digest | EN-06 |
| Swap every key in transit | Comparison code over the whole request | EN-07 |
| Present someone else's public key as one's own | Possession proof for each key | EN-08 |
| Use a join request as a succession claim | `purpose` and `participant` are signed | EN-09 |
| Reuse a proof as ride consent | Separate domains. Ride messages begin `["huber.consent"` | EN-10 |
| Enrol the same key under two numbers | Agent and device keys unique across all versions, past and present | EN-11 |
| Substitute the marketplace itself | Digest learned from an approver, then pinned | EN-12 |
| Offer the real approvers with weaker approval rules | Genesis binds the policy | EN-15, EN-16 |
| Present an old roster that includes a removed approver | Admission names the roster digest, and it must be current | EN-13 |

One person can still enrol twice with fresh keys, and so avoid a hold. Cryptography cannot detect that. The approver's duplicate check is the only control, and it must not put identity documents on the DHT or in the booking store.

## Certificate renewal and revocation

| Event | Required proof | Independent approval |
|---|---|---|
| **Renew** before expiry, same device | Agent, old device and new device keys | Not needed. [ADR-015](decisions/ADR-015-enrolment-rules.md) |
| **Replace** a lost, expired or exposed device key | Agent and new device keys | Required. One approver proposed, [D20](SEC02_OPEN_DECISIONS.md) |
| **Suspend** | Any one of: the participant's agent or recovery key, the Market operator's [suspend key](SEC02_MESSAGE_FORMATS.md#operator-suspension), an approver | Not needed |
| **Reinstate** | Approver signature and the next standing sequence | Required |

- **Overlap.** Old and new certificates are both valid for a stated window. Proposed: start renewal with 72 of 168 hours left, overlap 24 hours. At most two certificates per participant.
- Both certificates map to the same participant number, so overlap adds no booking capacity.
- **Check the certificate on every request**, against current bindings. Removing a certificate from the TLS settings does not end a connection that is already open. Do not set fixed session ticket keys.
- Renewal during a ride changes no ride, revision, hold or session evidence. If a certificate expires during a ride, access stops and **holds stay**.
- Renewal is refused while suspended. Otherwise a thief could renew a stolen device.
- **Market certificate.** Participants pin a set, not one value. The Market announces a successor signed by the old TLS key, the new TLS key and the witness head key. A participant offline for the whole overlap needs the new pin through the enrolment channel.
- **Revocation is enforced at the authority**, at the point of commit. A certificate or a membership proof cannot be recalled from someone holding it.

## Required before package 2 is written

The maintainer accepted the [five policy rules](decisions/ADR-015-enrolment-rules.md) on 2026-12-31. These technical properties are the proposed acceptance criteria:

1. No private key, seed or passphrase appears in any message, log or command argument.
2. Every key in a request has a possession proof over the same digest.
3. The signed bytes name a unique marketplace, DNA, purpose, challenge and expiry.
4. The authority, not the front end, checks signatures, approval, roster and challenge.
5. No approval, no access. The default for any missing or malformed field is refusal.
6. Agent and device keys can never be bound twice, including after retirement.
7. The comparison code covers the full request and has at least 80 bits.
8. The participant verifies the marketplace before sending and the outcome after.
9. Enrolment never changes a ride, hold or existing binding.
10. The two-host test uses different administrators, or its report says it does not show independent custody.
