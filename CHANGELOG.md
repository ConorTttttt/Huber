# Changelog

## Unreleased — proposed 0.1.0-alpha.1

Development alpha. Name and version approved, not published. Synthetic data only.

### Added

- One application baseline containing Phase 1, BASE-01, GEO-01, INT-02 and SEC-01 with their original commits.
- GitHub Actions for web, Rust, protocol and browser checks, and a manual Holochain workflow.
- Pinned Rust toolchain and an environment template.
- Seeded exclusivity schedules and an independently produced agreement-format vector.
- Independent review, release readiness, consolidation record, ADR-010 and an index of pinned experiments.

- A SEC-01 job in the manual Holochain workflow, and implementation specifications for six milestones.

### Changed

- Corrected milestone specifications: changing `int02/protocol` alters signed messages but not the DNA hash.
- The product name is Huber throughout. The visual design is unchanged.
- Web and root Rust packages are versioned 0.1.0-alpha.1.

### Fixed

- A suspension racing a retention acknowledgement no longer leaves a ride stuck in Recording after resume.
- Unknown `int01` and `geo01` actors stop instead of showing the simulation.
- The simulated receipt and split fares no longer claim verification or signatures.

### Known limitations

See [release readiness](docs/development/RELEASE_READINESS.md#known-limitations).
