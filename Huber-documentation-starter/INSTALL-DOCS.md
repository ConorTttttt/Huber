# Installing this documentation pack

Extract the archive; copy the contents of the Huber documentation folder into the root of your existing Huber Git checkout (merge docs directories, do not replace the repository). Files named AGENTS.md and README.md belong at the root. If either already exists, review and merge instead of overwriting.

The research report files are intentionally absent; add your Gemini originals under docs/research/reports/ using the names in its README. Add Markdown exports where possible; optional PDF archive copies can coexist.

Review the proposed ADRs and roadmap, then use a small documentation commit (or draft pull request). This pack contains no application source, no real user data and no production configuration. No GitHub changes have been made by creating it.

Suggested Codex instruction:

> Read AGENTS.md, README.md, docs/development/ROADMAP.md, docs/architecture/SYSTEM_ARCHITECTURE.md and docs/research/RESEARCH_INTEGRATION.md. Review the current checkout and start P1 on a small branch. Preserve the Google AI Studio frontend design and existing UI behaviour. Use the research summaries and original reports only for relevant sections. Treat ADRs as proposed, clearly distinguish simulation from actual Holochain integration and test claims, and report all baseline and changed test outcomes. Do not deploy, merge, enable real payments or implement speculative future phases. Return the next smallest unblocked engineering task and any blockers.
