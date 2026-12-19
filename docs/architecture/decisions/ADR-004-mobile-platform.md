# ADR-004 — Keep web prototype; shared Rust and native mobile candidate

Status: **Proposed** (2026-12-19). Sources: R03 pp. 12–13; R04 pp. 1–21, 42–50, 62–64; existing Huber frontend.

## Decision
Preserve the React/Vite UI as interactive design reference and deterministic test harness. Build protocol/domain logic in isolated shared Rust. Evaluate Kotlin/Compose and Swift/SwiftUI via a coarse FFI boundary. Experiment with embedded single city DNA plus encrypted local vault; keep non-custodial remote runtime fallback behind HolochainPort. Do not embed or ship native runtime based on a research estimate alone.

## Alternatives
Tauri or React Native could reduce UI duplication; R04 flags RAM, lifecycle and native integration questions. Remote-only may ease hardware pressure but complicates availability and trust; verify local signing and privacy. Do not prescribe framework changes without measured constraints.

## Consequences
Two native shells require platform expertise. Web remains useful for rapid prototyping. Plan push/lifecycle recovery separately from realtime and booking. Keep keys on user devices or a separately reviewed custody model.

## Gate
Diagnostic Android/iOS apps after desktop proof. Measure cold start, memory, process death, background notifications, offline journal, network handoff and battery on low-memory physical devices. Verify dependency/store/license constraints with qualified review before distributing apps. Choose runtime placement using evidence.
