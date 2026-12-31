# Recovery and state-transition matrix

Status: **Proposed**. It extends the [SEC-01 loss table](AGREEMENT_RECOVERY.md#sec-01--permanent-participant-loss) and uses the phases and holds in [AUTH-01 WP1](../development/AUTH01_IMPLEMENTATION.md#state-and-transition-matrix). Rules for approval are in the [adjudication policy](ADJUDICATION_POLICY.md) and [succession](IDENTITY_SUCCESSION.md).

## How to read it

- **Holds stay** means both participants remain unable to take another ride.
- **Closed** means Completed, SettlementPending, Settled, Cancelled, Declined, Expired and the proposed Resolved. Requested, Searching and Accepted exist only inside one Market command, so they never wait on anyone.
- **After D3** means impossible until the [evidence decision](SEC02_OPEN_DECISIONS.md) is made. Until then the hold simply stays.
- **Independent approval** names what could close the case. It is never triggered by the event itself. "None" means none is needed or none is possible.
- Settlement is refused in every row except an ordinary completed ride.

`Stale`, `Invalid`, `Busy` and `Conflict` are existing errors. `Denied` is proposed for any failed identity, signature, challenge, expiry or approval check. `Expired` and `Cancelled` are phases.

## Rules for every negative test

Each row has one test, named `RM-` plus its number. Fixed clock, fixed keys, no real network. Unless the row says otherwise, assert after the refused step that **phase, revision, hold rows, settlement and key bindings are unchanged**, that no success was stored, and that a following valid step still works. Tests marked after D3 check refusal now, with `EndedSafely` absent.

Events A, B and C partly run against today's Market. D to G need later packages. The [test plan](../development/SEC02_TEST_PLAN.md) says which.

## A. Passenger permanently disappears

Suspend the passenger once the loss is reported. Until then the ride only waits.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| A1 | Offered | Offer expires at its deadline, or the driver declines. Ordinary rules | Confirming without the passenger's consent | None | Driver accepts, no passenger consent, clock passes the deadline. Expect `Expired`, never `Confirmed` |
| A2 | ReservationPending | Expires at the deadline, or cancels on suspension | Confirming with one consent | None | Driver signs, passenger does not, clock +5 s then past the deadline. Expect no seal and `Expired` |
| A3 | Recording | Both holds stay. Driver's acknowledgement is still accepted before suspension | Travel, driver cancellation, timed release | Adjudication: `NoStart` | Clock +1 year. Expect `Recording`, both holds, `Approach` `Invalid` |
| A4 | Confirmed, DriverEnRoute, DriverArrived | Both holds stay. Before suspension the driver may approach and arrive | Pickup without the passenger, timed no-show release | Adjudication: `NoStart`, or `EndedSafely` if travel happened | Driver sends `Verify` for the passenger. Expect `Invalid`. Clock +1 year keeps holds |
| A5 | PickupVerified, InProgress, Halfway | Both holds stay. **Welfare first** | Driver's own word as an end, any release by time | Adjudication: `EndedSafely`, two approvers, after D3 | One valid approval for `EndedSafely`. Expect `Denied` and holds unchanged |
| A6 | Reported | Report is kept. Both holds stay | Inventing an acknowledgement | Adjudication: `EndedSafely`, two approvers, after D3 | Driver-signed `Acknowledge`. Expect `Invalid`. Clock +1 year stays `Reported` |
| A7 | Disputed | Both holds and evidence stay | Release on the driver's account | Adjudication: `EndedSafely`, two approvers, after D3 | `NoStart` with two valid approvals. Expect `Invalid`, wrong decision for the phase |
| A8 | Closed | No hold exists. History stays readable to the driver | Reopening the ride | None | `Resolve` on a completed ride. Expect `Invalid` and no new hold |

## B. Driver permanently disappears

The passenger today has no step at all between confirmation and a report, so only adjudication can free them.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| B1 | Offered | Cancels when the driver's shift lapses, up to 30 s | Assigning another driver inside the same request | None | Shift lapses, then a late `Accept`. Expect `Stale` or `Invalid`, no driver hold |
| B2 | ReservationPending | Cancels when the shift lapses, or on suspension, or by the passenger | Confirming an absent driver, even with both consents | None | Both consents stored, shift lapses before +5 s. Expect `Cancelled`, no seal |
| B3 | Recording | Both holds stay. Passenger's acknowledgement is still accepted before suspension | Passenger cancellation, timed release | Adjudication: `NoStart` | Passenger `Cancel`. Expect `Invalid`, both holds |
| B4 | Confirmed, DriverEnRoute, DriverArrived | Both holds stay. Passenger seeks other transport outside Huber | A second Huber request, timed release | Adjudication: `NoStart`, or `EndedSafely` if travel happened | Passenger sends a new `Request`. Expect `Busy` |
| B5 | PickupVerified, InProgress, Halfway | Both holds stay. **Welfare first.** The passenger can call for help regardless | Treating loss of signal as arrival | Adjudication: `EndedSafely`, two approvers, after D3 | Passenger sends `Acknowledge` before any report. Expect `Invalid` |
| B6 | Reported | Not suspended: the passenger may acknowledge or dispute, and the ride closes normally. Suspended: both holds stay | Acknowledging while the driver is suspended | None if not suspended. Otherwise Adjudication: `EndedSafely` | Driver suspended, passenger acknowledges. Expect `Invalid`, both holds |
| B7 | Disputed | Both holds stay | Settlement, passenger releasing alone | Adjudication: `EndedSafely`, two approvers, after D3 | Passenger sends `Acknowledge` after disputing. Expect `Invalid` |
| B8 | Closed | No hold exists. Suspended driver cannot go online | New offers to a suspended driver | None | Suspended driver sends `Available`. Expect `Stale` or `Denied` |

## C. Market restarts

Assumes the latest store. An **older** store is covered by the rollback tests and must be refused by AUTH-01, not by this matrix.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| C1 | Offered | Continues or expires by the stored deadline | Extending the deadline | None | Restart after the deadline. Expect `Expired` on the first step |
| C2 | ReservationPending | Stored consents survive. Driver must send fresh presence. Otherwise cancels or expires | Confirming on presence from before the restart | None | Restart with both consents, no new presence. Expect no confirmation |
| C3 | Recording | Seal, consents and acknowledgements survive. Retry acknowledgements | Creating a second seal or a new revision | None | Replay both acknowledgements after restart. Expect the original results and the same revision |
| C4 | Confirmed, DriverEnRoute, DriverArrived | Continues at the same phase and revision | Releasing because presence was lost | None | Restart with nobody online, clock +1 day. Expect both holds |
| C5 | PickupVerified, InProgress, Halfway | Same. Queued steps replay by command ID | Applying a queued step twice | None | Send `Start` twice across the restart. Expect one revision change |
| C6 | Reported | Same. The passenger's choice stays open | Automatic acknowledgement | None | Restart, clock +1 day. Expect `Reported` |
| C7 | Disputed | Same | Clearing a dispute | None | Restart. Expect `Disputed`, both holds |
| C8 | Closed | Stays closed. Resolution and succession records survive | Reviving a hold | None | Restart after `Resolve`. Expect no hold and the identical stored outcome |

## D. One participant loses their signing identity

The person is reachable but cannot sign. Suspend at once. Assumes [signed commands](SEC02_MESSAGE_FORMATS.md#ride-command), so a working TLS session is not enough.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| D1 | Offered | Cancels on suspension | Accepting unsigned or session-only consent | Succession | Valid TLS session sends unsigned `Accept`. Expect `Denied` |
| D2 | ReservationPending | Cancels on suspension | Consent by any other key | Succession | New key signs the old terms. Expect `Invalid` |
| D3 | Recording | Both holds stay. If the lost key had already acknowledged, Recording can still finish once reinstated or succeeded | A new key acknowledging the old terms | Succession, then Adjudication: `NoStart` if not acknowledged | New key signs `retained`. Expect `Invalid`, still `Recording` |
| D4 | Confirmed, DriverEnRoute, DriverArrived | Both holds stay | Progress by the affected party | Succession, then Adjudication | Unsigned `Approach` over valid TLS. Expect `Denied` |
| D5 | PickupVerified, InProgress, Halfway | Both holds stay. **Welfare first** | Treating key loss as the end of a ride | Succession, then Adjudication: `EndedSafely`, after D3 | Succession commits. Expect phase, revision and holds unchanged |
| D6 | Reported | Both holds stay | Unsigned acknowledgement | Succession, then Adjudication: `EndedSafely`, after D3 | Unsigned `Acknowledge` over valid TLS. Expect `Denied` |
| D7 | Disputed | Both holds stay | Closing the dispute through recovery | Succession, then Adjudication: `EndedSafely`, after D3 | Succession that omits the disputed ride from its obligations. Expect `Stale` |
| D8 | Closed | Old agreements still verify against the old key | Re-signing history | Succession | Verify a v2 agreement against the new key. Expect failure. Against the old key, success |

## E. A participant reconnects under a successor identity

Succession has committed. The successor has the same participant number.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| E1 | Offered | Cannot occur. Succession refuses while an offer is open | Succession over an open offer | None | Submit a succession with a ride `Offered`. Expect `Invalid` |
| E2 | ReservationPending | Cannot occur. Same rule | Succession over a reservation | None | Same with `ReservationPending`. Expect `Invalid` |
| E3 | Recording | Read and give statements | Acknowledging retention, new bookings | Adjudication: `NoStart` | Successor sends `Retain` with its own signature. Expect `Invalid` |
| E4 | Confirmed, DriverEnRoute, DriverArrived | Read and give statements | Moving the ride, new bookings | Adjudication | Successor passenger sends `Request`. Expect `Busy`. A successor driver never appears as a candidate |
| E5 | PickupVerified, InProgress, Halfway | Read and give statements. Report danger | Ending the ride, new bookings | Adjudication: `EndedSafely`, after D3 | Successor sends `Report`. Expect `Denied` |
| E6 | Reported | Read and give statements | Acknowledging completion | Adjudication: `EndedSafely`, after D3 | Successor passenger sends `Acknowledge`. Expect `Denied`, both holds |
| E7 | Disputed | Read and give statements | Withdrawing the dispute to free the hold | Adjudication: `EndedSafely`, after D3 | Successor sends any ride step. Expect `Denied` |
| E8 | Closed | Fully active. Books with the new key | New consent by the old key | None | New v2 terms name the new key, old key consents. Expect `Invalid` |

## F. An adjudication request arrives twice

The first valid commit wins. *Repeat* means identical bytes. *Conflicting* means a different valid statement for the same ride.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| F1 | Offered | Not adjudicable. Both copies refused | Any `Resolve` | None | `Resolve` twice. Expect `Invalid` twice, and the offer unchanged |
| F2 | ReservationPending | Not adjudicable. Both copies refused | Any `Resolve` | None | Same. Expect a later valid confirmation still works |
| F3 | Recording | First releases. Repeat returns the original outcome | A second release or revision | Adjudication: `NoStart` | Repeat after the driver has a new ride. Expect the original outcome and the **new** hold intact |
| F4 | Confirmed, DriverEnRoute, DriverArrived | Same | Conflicting decision after the first | As required | Two different valid `NoStart` statements for one revision. Expect the second `Stale` |
| F5 | PickupVerified, InProgress, Halfway | Same, once D3 permits | Counting one approver twice | Two approvers, after D3 | One approver signs twice with two approvals sent. Expect `Denied` |
| F6 | Reported | Same, once D3 permits. A passenger who acknowledges first wins | Resolving a ride that moved | Two approvers, after D3 | `Acknowledge` commits, then `Resolve` at the old revision. Expect `Stale`, `Completed` |
| F7 | Disputed | Same, once D3 permits | Approvals gathered before the dispute | Two approvers, after D3 | Approvals name `Reported`, ride is now `Disputed`. Expect `Stale` |
| F8 | Closed | Repeat of the committing statement returns the original. Anything else is refused | Reopening or releasing again | None | New valid statement for a resolved ride. Expect `Stale` or `Invalid`, no change |

## G. An old revoked identity sends a delayed response

The old key is retired. Its bytes may have been signed long before. Arrival order in the retained history decides.

| # | Phase | Safe outcome and allowed steps | Refused | Independent approval | Negative test |
|---|---|---|---|---|---|
| G1 | Offered | Refused. A later request uses the new key | `Accept` or `Decline` by the old key | None | Old-key `Accept` arrives after succession. Expect `Denied`, no hold |
| G2 | ReservationPending | Refused. The reservation was already cancelled | Late consent reviving it | None | Old-key consent, valid for the cancelled terms. Expect `Denied`, still `Cancelled` |
| G3 | Recording | Refused. Bytes may go into the case file | Late acknowledgement completing the record | Adjudication: `NoStart` | Genuine old-key `Retain` arrives after the cutoff. Expect `Denied`, still `Recording` |
| G4 | Confirmed, DriverEnRoute, DriverArrived | Refused | Any step by the old key | Adjudication | Old-key `Arrive` queued offline before the cutoff. Expect `Denied`, revision unchanged |
| G5 | PickupVerified, InProgress, Halfway | Refused. May be a sign of danger, so tell a person | Report by the old key | Adjudication: `EndedSafely`, after D3 | Old-key `Report`. Expect `Denied`, and a notice in the case |
| G6 | Reported | Refused | Acknowledgement by the old key releasing the ride | Adjudication: `EndedSafely`, after D3 | Old-key `Acknowledge`. Expect `Denied`, both holds |
| G7 | Disputed | Refused | Old key ending the dispute | Adjudication: `EndedSafely`, after D3 | Old-key statement submitted as a command. Expect `Denied` |
| G8 | Closed | Refused. Stored outcomes are unchanged | New booking, old session, renewal | None | Old key renews its certificate. Expect `Denied` |

## Combined events

| Case | Required result |
|---|---|
| Both parties disappear | Holds stay. `EndedSafely` needs evidence about both people. Two approvers |
| A lost participant returns before a resolution commits | Any step they take changes the revision and defeats the pending approval. Reinstatement still needs approval |
| A lost participant returns after a resolution | The ride stays closed. They see the signed record and may appeal. Holds are not restored |
| Succession and resolution submitted together | Either order is safe. If the resolution commits first, the obligation digest is `Stale` and the succession must be re-approved |
| Market restarts between two approvals | Approvals live outside the authority until submitted, so nothing is lost |
| Authority unavailable | No booking, succession or resolution. All holds stay |
