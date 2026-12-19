# Unyt integration boundary

**Proposed, simulation only.** No Unyt connection, supported production API, payment permission or settlement proof established. See [pinned reviews and licenses](REUSE_ASSESSMENT.md).

## What can transfer

The [historical rideshare example](https://github.com/unytco/unyt-sandbox/blob/main/release_docs/rideshare_v0.42.0.md) demonstrates independent groups pricing kilometres and minutes into payment units. A regional marketplace could select an Accounting Alliance, versioned price sheet, service indexes, payment asset, credit constraints and cooperative fees. No cross-alliance equivalence or convertibility is implied. A driver earns an allocation under agreed rules. Available peer credit, limits, recipient acceptance and reconciliation are separate questions. A group may aggregate eligible claims for the same receiver while preserving a per-trip audit trail. Dispatch and booking remain outside Unyt.

[Public documentation](https://unyt.co/docs/) and the [sandbox wrapper](https://github.com/unytco/unyt-sandbox) describe configuration, application bundles and a versioned CLI. At review the GitHub latest release was [v1.0.3](https://github.com/unytco/unyt-sandbox/releases/tag/v1.0.3), with tag cli-v1.0.0.0 observed for its minor line. Match actual DNA bytes, app, CLI build, schemas, network and checksums before use. The wrapper documents patch releases sharing minor-line network services. Full arc retains the DHT and requires storage and operational capacity. Zero arc keeps own history and caches, relies on peers for remote reads and still participates in validation. Benchmark availability, latency and phone lifecycle independently.

Public [rave_engine](https://crates.io/crates/rave_engine/0.15.0) 0.15.0 declares HDI ^0.8.1 and HDK ^0.7.1 in registry metadata. Semver overlap alone cannot identify the engine embedded in a release. The skill's 0.13.0 examples need rechecking. No private application sources consulted. Establish documented external invocation and status-query support with the vendor before designing an AppWebsocket or CLI adapter. A release asset alone does not promise an embedding API.

## Economic objects and lifecycle

1. **Ride Agreement** privately binds request, actors, authority decision, region, price version and accepted quote. Rust RideAgreement is unsigned candidate terms. Confirmation makes it active in the simulator. A real agreement needs an expiry, signatures and an explicit rule for quote versus revised fare.
2. **Smart Agreement** configures reusable economic code, allowed roles, evidence, permitted executors and inputs. An approved quantity record needs authenticated completion and mutually accepted distance, travel and waiting quantities. Never send raw routes, contacts or PINs.
3. **RAVE** records verifiable execution. Validate the right agreement version, participants, input references and outcome. It cannot establish physical pickup by itself.
4. **Allocation** specifies source units distributed to driver, cooperative or return address. Check asset conservation and consumption per source before aggregating.
5. **Acceptance and reconciliation** require attributable accounting records matching all expected debits and credits. A local receipt, execution record or proposed allocation alone is insufficient.

Proposed rail states follow completed/unpaid → evidence validated → fare calculated → execution requested → RAVE checked → allocations pending acceptance → accepted → reconciled/settled. Rejected evidence goes to dispute, rejected allocations to review. Timeout or missing confirmation stays uncertain. Query by alliance, agreement, obligation and original execution key before retry. Never create a second spend on timeout. Partial acceptance remains open. Refunds require a separate linked compensating operation.

Rust currently models Completed → SettlementPending → Settled (simulated acceptance only), with dispute before acceptance and an offline acknowledgement guard. One immutable request per simulation scopes one settlement. Changed quantities on retry conflict. No validated evidence, accounting ledger, real finality, credit enforcement or refund handling. Legacy web completion still debits its mock wallet immediately.

## Arithmetic and conversion

crates/huber-core/src/fare.rs computes nonnegative integer minor units using widened intermediates. Round each distance, time and billable wait component half up, apply the configured minimum, then round the cooperative surcharge in basis points. Driver receives the subtotal in this example. Service sizes are metres or seconds per configured unit. No implicit FX. The payment map adapter formats string indexes and fixed-scale decimal strings, e.g. 1295 at scale 2 becomes `{"0":"12.95"}`. This is a proposed payment-only encoding. Confirm permitted decimal normalization, signed service amounts and rounding rules for each alliance before introducing reverse parsing or full unit maps. Reject unknown indexes, scale mismatch, overflow and ambiguous duplicates.

The web model rounds kilometres to hundredths and minutes to tenths, applies optional multipliers and discounts, and uses JavaScript numbers. The shared fixture checks one simple trip. Discounts, vouchers, waiting thresholds, pool, split, caps and disputed meters need more vectors before any replacement.

## Rideshare template review

Under library/_lane_proof_of_service_rideshare, agreement_definition_input.json expects one spender with ParkedSpendCredit. runtime_input_signature.json pairs spender_allocations, receiver and return_address arrays by position. Their lengths and recipient authority need explicit verification. service_agent_address is read but omitted from required inputs. condition_to_meet is required but its substance is not evaluated. output_signature.json permits a broad amounts shape using type any. Verify against the selected validator. other_options.json enables aggregate execution, repeat runs and Lane permissions.

agreements/agreement_rules_{3,4,5}.json set Amsterdam, Berlin and Barcelona index ranges 1–4, 5–8 and 9–12 respectively. Each has a placeholder service address, Any qualification and executor, spender-supplied recipients and an executor-provided condition. Restrict to exact qualified roles and a scoped executor. Bind each unique consumed source to the signed agreement, agreed recipients, validated meter and dispute status. Never accept a boolean alone.

execution_code.rhai hardcodes rates 1/km and 2/min, fee 1 and base index 0. It parses floats, rounds, applies tolls and a signed surge adjustment, then tests exact equality. Success splits base earnings and fee and routes service indexes to the service agent. Failure returns base. Account explicitly for omitted indexes, sign conventions, bounds, rounding and conservation on both paths. Follow the [other template decisions](REUSE_ASSESSMENT.md) before adapting any logic.

## Isolated proof gate

Use an approved private test network without shared release endpoints, synthetic spender, driver, cooperative and unauthorised agent, two price sheets and valueless units. First reproduce CLI/API discovery and verify DNA, role and engine compatibility. Run accepted, rejected, wrong market, duplicate source, incorrect scale, insufficient credit, unauthorised executor, timeout, restart, partial allocation and refund cases. Compare independently read balances and accepted source records to expected minor units. Inspect public metadata for linkability and compare full versus zero arc. Stop on unmatched obligations or any external exposure. No such tests ran in Phase 1.
