# R02 — technical architecture review: engineering digest

Source: *Huber Technical Architecture Review.pdf*, 69 PDF pages, December 2026. Page references are PDF page numbers. Claims below are attributable to the report and require independent verification for implementation.

## Key contributions
- Audits R01's claims against Holochain source/release notes and highlights gaps in compatibility, storage, sharding, countersigning, clone upgrades, and mobile background behaviour (pp. 2–18).
- Distinguishes a logical coordination authority from organisational monopoly and compares alternative hybrid/federated architectures (pp. 19–24).
- Introduces an epoch-fenced Witness/Relay bilateral protocol (proposed Architecture D+) and a more explicit privacy/identity design.
- Defines a verification and experimentation programme, formal model, failure cases and proposed ADRs (pp. 46–58). Its executive priorities include physical iPhone tests, real cellular signalling, race testing, Holochain data-volume testing, and legal review (pp. 59–62).

## Corrections from R03
R02's model is not the final contract. R03 reports overlapping passenger/request bookings, terminal/recovery inconsistencies and privacy/capability-grant assumptions that require revision. Use R03's joint driver/request authority and its proposed local vault; do not implement R02's TLA model verbatim. R04 further specifies mobile runtime and a native-shell approach.

## Engineering use
Retain the critique of R01, testing methodology and distinction between shared proof and hot state. Turn the reported SQLite/op-volume and clone upgrade concerns into reproducible tests; do not apply an upstream patch without confirming the selected version still needs it. Keep legal assessments as research leads, not permission to launch.
