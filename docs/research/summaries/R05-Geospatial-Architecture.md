# R05 — geospatial routing, geocoding and ETA

Source: [Huber R05 Geospatial Architecture Research.md](../reports/Huber%20R05%20Geospatial%20Architecture%20Research.md), a Google Gemini Deep Research report dated 31 December 2026.

## Provenance

- Supplied by the maintainer on 2026-12-31 as `Huber R05 Geospatial Architecture Research.md`, 65,693 bytes.
- Stored byte for byte. SHA-256 `13db43821650d080a6cbc61dc83839391131b2e518f85802c5b8ce139c54b85e`.
- The export contains stray `span_…` markers inside some URLs and words. They are kept. Do not copy commands or links from it without checking them.
- The author read ADR-005, GEOSPATIAL_DISCOVERY, GEO-02.md, the PR #17 review and the PR #23 description. By its own account it did not read AGENTS.md, ADR-003, `fare.rs`, `authority.rs`, `booking.ts`, `fixtures/lancaster.json` or PR #22, and it ran nothing.

## What it recommends

- Self-hosted Valhalla for roads and self-hosted regional Photon for addresses, behind the Market's Rust ports (sections 1, 4, 5, 13).
- OSRM and GraphHopper as comparators. Pelias, Nominatim and commercial APIs deferred, the last mainly because they reveal rider searches.
- Lancaster only. Set error limits before measuring (sections 6, 11, 14).
- Keep requested, geocoded, selected and snapped points distinct. Refuse a quote when the snap is too far (section 5.2).
- State that estimates exclude live traffic. Never extrapolate a stale position (section 6).
- Keep driver discovery in memory with H3 resolution 8. Never use Valkey as a booking lock (section 7).

## What remains unproven

The report contains no measurements. Capacity, memory, hosting cost and "low RAM" statements are estimates. Several versions, tags, paths, endpoint names and pull request states in it are out of date or never existed.

[The engineering review](../../development/GEO02_R05_REVIEW.md) checks each claim against upstream sources, the repository and real engines. Use the review, not the report, when choosing versions or commands.
