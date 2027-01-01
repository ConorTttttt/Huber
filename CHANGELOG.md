# Changelog

## Unreleased — proposed 0.1.0-alpha.1

Development alpha, subject to maintainer approval. Synthetic data only.

### Added

- One application baseline containing Phase 1, BASE-01, GEO-01, INT-02 and SEC-01 with their original commits.
- GitHub Actions for web, Rust, protocol and browser checks, and a manual Holochain workflow.
- Pinned Rust toolchain and an environment template.
- Seeded exclusivity schedules and an independently produced agreement-format vector.
- Independent review, release readiness, consolidation record, ADR-010 and an index of pinned experiments.

- A SEC-01 job in the manual Holochain workflow, and implementation specifications for six milestones.
- A repeatable Holochain workload with an independent audit of receipts and signed commands, and a `workload` suite in the manual workflow.

- The real-road workflow fails when Valhalla breaks an audited road rule or the proof is incomplete, and the exact Valencia map and address files are kept as a spare copy.

### Changed

- The product name is Huber throughout. The visual design is unchanged.
- Web and root Rust packages are versioned 0.1.0-alpha.1.

### Fixed

- A suspension racing a retention acknowledgement no longer leaves a ride stuck in Recording after resume.
- Unknown `int01` and `geo01` actors stop instead of showing the simulation.
- The simulated receipt and split fares no longer claim verification or signatures.

### Known limitations

See [release readiness](docs/development/RELEASE_READINESS.md#known-limitations).
