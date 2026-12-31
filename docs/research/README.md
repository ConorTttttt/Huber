# Huber research library

Research is input to engineering, not implementation instructions or proof. Start with the short summaries, then examine the primary report sections and linked upstream sources relevant to the task.

| ID | Report | Repository basename (use .md, .pdf or both) | Working summary | Status |
|---|---|---|---|---|
| R01 | Technical Reference Report: Implementing Ride-Hailing on an Agent-Centric Holochain Architecture | R01-Foundational-Architecture | [R01](summaries/R01-Foundational-Architecture.md) | Reviewed from attached PDF (103 pp.) |
| R02 | Independent Technical Architecture Review and Research Advancement | R02-Technical-Architecture-Review | [R02](summaries/R02-Technical-Architecture-Review.md) | Reviewed from attached PDF (69 pp.) |
| R03 | Advanced Agent-Centric Ride-Hailing Coordination | R03-Coordination-Architecture | [R03](summaries/R03-Coordination-Architecture.md) | Reviewed from attached PDF (46 pp.) |
| R04 | Mobile Holochain Engineering and Deployment Architecture | R04-Mobile-Engineering | [R04](summaries/R04-Mobile-Engineering.md) | Reviewed from attached PDF (69 pp.) |
| R05 | Geospatial Routing, Geocoding and ETA Engineering Research | Huber R05 Geospatial Architecture Research | [R05](summaries/R05-Geospatial-Architecture.md) | Supplied 2026-12-31 as Markdown. [Reviewed](../development/GEO02_R05_REVIEW.md) with corrections |
| R05B | Live GPS, Authenticated Driver Presence and Private Real-Time Tracking | Huber R05B Live GPS and Tracking | See below | Supplied 2026-12-31. Checked against the code, not approved |
| R06 | Product requirements, passenger/driver UX and accessibility | TBD | — | Proposed |
| R07 | Matching, marketplace liquidity and simulation | TBD | — | Proposed |
| R08 | Trust, identity, safety and privacy | TBD | — | Proposed |
| R09 | Pricing, payments and settlement | TBD | — | Proposed |
| R10 | Governance, local operation and federation | TBD | — | Proposed |

**R05B was supplied on 2026-12-31** as `reports/Huber R05B Live GPS and Tracking.md`. See the [checked summary](summaries/R05B-Realtime-Networking.md).

Numbers R06–R10 are a suggested sequence; renumbering or merging sessions is a maintainer decision.

## Source format and intake

Place original research in `reports/`. Prefer a faithful Markdown export from Gemini for agent search, diffs and links. Preserve full headings, tables, figures or figure descriptions, code, bibliography and source URLs. If retaining PDFs, use the same basename, not two unrelated names. Keep PDF as a fixed visual archival copy, not a second independently edited source. Use page references in summaries to refer to the supplied PDF even when Markdown is the working copy. Do not replace original findings with AI paraphrases under the original report name.

For each new report:
1. Record its ID, date, source filename and scope; preserve its epistemic classifications and citations.
2. Add a concise summary with page/section references and explicit supersessions, evidence, risks and recommended experiments.
3. Update [integration matrix](RESEARCH_INTEGRATION.md) and [open questions](../architecture/OPEN_QUESTIONS.md). If a decision changes, propose a new or superseding ADR, then obtain maintainer review.
4. Add or revise roadmap tasks with observable gates; never automatically treat an AI-generated “accepted” decision as an approved project decision.

Do not upload private information or proprietary third-party material to a public repository. Review report citations and content before publication.
