# Credential revocation and current eligibility

## What each control changes

| Event | Enforcement point | Recovery |
| --- | --- | --- |
| Code consumed or older than two minutes | Participant rejects the exchange | Request a new code locally |
| Session reaches five minutes, logout or operator revocation | Participant rejects subsequent requests. Logout and local revocation issue a new pairing code. | Pair again. A failed logout clears the browser and requires local revocation or expiry |
| Participant restarts | No sessions survive in the new process | Reopen the original cell and explicitly pair |
| Marketplace suspension | The [witness](../development/AUTH01_WITNESS.md) commits it to history from its own host's policy file, then refuses that participant. The Market cannot set or lift it. | Commission a replacement if necessary. Recheck the live ride before reinstating |
| Certificate replaced, expired or no longer approved | TLS handshake or current enrollment check fails | Publish the new binding through trusted approval and restart Market to rebuild TLS trust |
| Lost signing identity | No new consent under that identity | Preserve historical keys and evidence. Keep the slot suspended pending reviewed succession |

A service that observes an upstream 403 invalidates its pairing. A disconnected service might never observe suspension. Explicitly revoke the local session and replace a missing device credential before restoring eligibility. Suspension commits in the same history as bookings, before the next request is served. Previously admitted requests may finish. Log out and suspension cannot recall already issued signatures or erase an allocation.

Status, outcome lookup, discovery, consent preparation, signature submission, authoritative confirmation, receipt acknowledgement and travel transitions require online Market admission. The client may queue allowed progress for an established ride during a short outage. The same-session outbox reconciles by command ID. A fresh pairing clears old pending commands and reads current status. Recheck uncertain outcomes before repeating an action. No previously signed receipt grants a current session or booking entitlement.

## Operator procedure

Run from int02 with the environment in the [runbook](../development/SEC01_IMPLEMENTATION.md). The local OS and Docker operator are the administrative trust root. These commands are outside the browser API. Slot 2 is illustrative.

```sh
./sec01/fleet.sh revoke 2
python sec01/policy.py suspend 2
```

For actual loss, suspend first even if the participant container cannot be reached. Observe the counterparty's authoritative status. An operator should check the claimant through an independent channel, document the decision, verify custody of the original agent and compare the new public enrollment out of band. Where the original service is still available and trusted, the following rotates only its transport credential.

```sh
./sec01/fleet.sh stop 2
./sec01/fleet.sh replace 2
./sec01/fleet.sh agent 2
# Wait for ready and compare the new public certificate and unchanged agent key.
./sec01/fleet.sh stop market
./sec01/fleet.sh approve 2
./sec01/fleet.sh market
```

Resume only after the recovery decision, evidence check and safety review. Use `python sec01/policy.py resume 2` and request a fresh pairing. A replacement credential must never be issued solely from a receipt, slot number or email claim. Certificate expiry independently blocks new TLS connections. Replacing the server certificate requires redistributing its public pin to all participants. No automated renewal is provided.

If control of the original agent is in doubt, stop here. Preserve the old key for historical verification. A future succession record needs the old and new identities, authorization evidence, effective epoch, cutoff and independent review. An old-key signature alone is insufficient after compromise. See the [proposed succession procedure](IDENTITY_SUCCESSION.md). Do not rewrite signed terms, copy an active chain, erase the binding or reuse a participant's slot to evade an outstanding hold.
