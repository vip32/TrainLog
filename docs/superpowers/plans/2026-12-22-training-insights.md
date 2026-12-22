# TrainLog weekly review and Insights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Implement the approved weekly dashboard, detailed review and four analysis tabs.
**Architecture:** Reuse the browser's authenticated GET adapter, existing activity normalization and weekly navigation. Compute summaries in memory and render them using existing themes.
**Tech Stack:** Vanilla JS, CSS, SVG, nginx, Node and Playwright.
**Spec:** The approved interactive design was a local prototype outside this repository.

## Global Constraints
Read only. No sample values, planning writes, AI, telemetry or extra servers. Use the existing browser profile, week start, sport, units and season. Show the provider name only in the API key panel.

## Review Focus
Missing power must not imply easy time. Keep sports separate except for overall wellness. Ignore unrelated notes. Incomplete weeks must not trigger progression. Late results must not replace a newly selected week.

### Task 1 — Calculations and requests
- [x] In tests/analysis.cjs assert that 326 of 440 minutes is 74%, extra SS buckets do not count, missing sensors are excluded, running targets stay separate, and sparse or incomplete weeks avoid progression. Run node TrainLog/tests/analysis.cjs and verify it fails before implementing.
- [x] In analysis.js implement ReviewData zone, calendar, endurance, performance, and load functions. Add read-only range requests and fields in intervals.js for wellness, calendar, activity measurements and effort curves.
- [x] Repeat tests and check syntax.

### Task 2 — Interactive dashboard
- [x] Extend tests/smoke.cjs and add tests/insights.cjs. Assert the new nav, week changes, read-only requests, per-sport coverage, section persistence, safe empty states and chart links. Run before implementing to see missing controls.
- [x] Add insights.js and insights.css. Integrate with index.html, app.js, Dockerfile and .dockerignore. Reuse activity detail and week picker. Lazy-load effort data, invalidate requests on account change and refresh, and retain section and sensor selections.
- [x] Check browser tests on desktop and narrow widths, both themes, and simulated failures. Review the rendered pages and correct any layout issues.

### Task 3 — Delivery
- [x] Document calculations, limits and API routes in README.md. Rebuild the existing localhost Docker service, rerun browser checks and package the standalone SPA. No Git metadata exists in this workspace.
