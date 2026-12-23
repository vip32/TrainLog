# TrainLog V2 phased implementation plan

[Architecture and decision register](architecture.md) · [Feasibility checks](feasibility.md) · [V1 operating guide](../../README.md)

**Scope** · Eight delivery phases, then two deferred capabilities. [Phase 1 results](phase-1-results.md) cover the preview and synthetic gate tests. Both live gates remain open. The [authentication design](architecture.md#authentication) keeps one TrainLog application and two ways to connect.

**Current sequence** · Hosted sign-in, historical summary reconciliation, the Brave restart and a live Balanced sync with positive power and pace curves passed. Complete detail sync was paused. P3–P5 have a working dashboard and synthetic reconciliation. P6 has a first read-only guidance model. See [methods, evidence and open gates](phase-3-6-results.md). [Phase 7](phase-7-results.md) implements calendar changes, training adherence and reviewed weekly adjustments. Hosted create and restore checks passed. Qualify native updates, deletions and competing changes on a disposable account under P1.5 before relying on them live. P8 covers release readiness.

**Release criterion** · A second browser with no TrainLog data can restore the same athlete's saved environment from the provider. A stale browser cannot silently undo unrelated changes. Calculated results remain explainable and portable across pages. V1 stays available until its replacement passes the relevant checks.

## Delivery sequence

| Phase | Deliverable | Prerequisite | Evidence for completion |
|---|---|---|---|
| P1 | Build, architecture boundaries and feasibility prototypes | Current V1 baseline | Hosted smoke test, architecture checks and explicit gate reports |
| P2 | Authenticated data access, configuration and sync | P1 foundation, Gate A per target, Gate B for shared writes | Two independent sessions, interrupted resync, fresh-device restore |
| P3 | Domain and metric engine | P1 contracts, P2 fixtures | Reference calculations, quality rules and regression suite |
| P4 | Responsive shell and shared UI | P1 foundation and P2 query contracts | Navigable desktop and phone, keyboard and visual baselines |
| P5 | Overview, Activities, Season and Fitness | P2–P4 | Reconciled results, filters, charts and activity drill-downs |
| P6 | Insights and guidance | P3–P5 | Reproducible evidence, controlled uncertainty and no unsafe progression |
| P7 | Planning, seasons, goals and shared writes | P2–P4, P6 for adaptive changes, Gate B for notes | Independent read-back and cross-device convergence |
| P8 | Upgrade, packaging and production cutover | Completed applicable checks for P1–P7 | Verified releases, fresh install, upgrade, rollback and acceptance |
| F1, F2 | Structured workouts and optional AI | Separate approval after core workflows stabilize | Independent scope and release reviews |

P3 and P4 can start against synthetic contracts while P2 is underway. P7 read-only work can start before P6. Block only the operations affected by an unresolved gate. Record a blocked target explicitly. Do not mark the complete distribution ready while direct HTML remains unverified.

## P1 · Foundation and feasibility

**Outcome** · A single browser application serves hosted, loopback and standalone use. A separate test fixture renders a synthetic training week without modifying V1. Both integration risks have reproducible tests.

- [x] **P1.1 Inventory V1.** Capture routes, themes, filters, active period, screenshots at desktop and phone widths, saved settings, API operations, protected records, CSV layouts and disconnect behavior. Run the existing [test commands](../../README.md#browser-checks) against synthetic fixtures. Record existing failures separately.
- [x] **P1.2 Isolate the new application.** Start under a proposed `v2/` directory with a strict TypeScript configuration, React, Vite, one locked package manager, lint, formatting and repeatable build commands. Leave root V1 files runnable. Separate browser origins for preview where feasible. Isolate storage names, service-worker scope and OAuth registration from production.
- [x] **P1.3 Define dependency rules.** Create the modules below as needed for the slice. Add import restrictions, dependency-cycle checks and tests that deliberately exercise forbidden boundaries. Establish feature flags with all unfinished network features off.
- [x] **P1.4a Consolidate the application.** Use one sign-in screen and one release command, `npm run build`. Serve `dist/` from Pages or Docker and package the same code in `dist/TrainLog.html`. Keep samples and simulated OAuth providers inside tests. Derive methods from the origin and OAuth approval. Ensure remote hosts cannot offer or restore keys.
- [ ] **P1.4b Verify API keys under [Gate A](feasibility.md#gate-a-standalone-html-and-oauth).** Verify direct HTML and loopback with an owner-entered key. Record browser compatibility, a read, optional persistence, invalid-key recovery and local disconnect without capturing credentials.
- [ ] **P1.4c Verify OAuth under Gate A.** Client 2747 is approved. Validate registered callbacks, actual scope and CORS behavior, read, sign-out and revocation on supported targets. A failed callback must never restore a remembered key. Verify both sign-in choices on registered loopback and OAuth alone on Pages.
- [ ] **P1.5 Run [Gate B](feasibility.md#gate-b-shared-configuration).** Confirm visibility, ownership, permissions and permitted use. Try the proposed note in isolated test profiles, including a forced concurrent update. Report safe operations, limitations and verified cleanup. Do not use a real training calendar as a disposable fixture.
- [x] **P1.6 Establish CI.** Run type, boundary, lint, unit, fixture contract and production-build checks. Serve the production output under a nested path. Open a deep link and reload. Ensure tests fail on unexpected external requests or personal fixture content.

| Proposed V2 location | Responsibility | Forbidden dependency |
|---|---|---|
| `src/domain/` | Typed observations, periods, metrics, training rules and plan validation | React, network, DOM, persistence |
| `src/application/` | Queries, use cases, proposal lifecycle and provider interfaces | Concrete provider payloads or component code |
| `src/infrastructure/` | Provider adapters, personal key and OAuth adapters, storage, tab coordination and synchronization | Feature rendering |
| `src/features/` | Routed views and feature interactions | Direct API, credentials and database access |
| `src/ui/` | Accessible shared controls, tokens, chart rendering and formatters | Business decisions or provider calls |
| `src/app/` | Composition, router, flags, error handling and lifecycle | Duplicate training calculations |
| `tests/` | Shared synthetic fixtures, contract, integration, browser and visual suites | Private profiles and production credentials |

**Exit review** · Run the slice from a clean checkout. Record the two gate verdicts and unresolved questions. A blocked prototype stays out of normal builds. V1 remains unchanged.

## P2 · Provider, identity, synchronization and recovery

**Outcome** · One authenticated athlete can query consistent data from any feature, with explicit freshness and no dependency on another device.

- [x] **P2.1a Connect the weekly view.** Share one activity reader, local week boundaries, response validation, partial coverage reporting and manual refresh across both sign-in methods. Prioritize the current or selected week.
- [x] **P2.1b Validate identity and activity reads.** Retain only the provider athlete ID from the key profile or OAuth grant. Distinguish missing coverage, incomplete records, invalid payloads, denial, offline state, throttling and temporary failures.
- [x] **P2.1c Complete the adapters.** Map currently used reads and writes in [intervals.js](../../intervals.js) to sport settings, activity details, streams, curves, wellness, events and settings capabilities. Define typed results for missing data, partial ranges, permission failures, rate limits, offline state and malformed records. Validate responses and isolate provider names in adapters. The Phase 7 adapter sends reviewed creates, changes to selected fields and single-entry deletions. Tests use synthetic records.
- [x] **P2.2a Connect with a local API key.** Accept a fresh key, default to memory and save only on explicit consent after a successful read. Clear on disconnect or rejected access. Leave V1 storage alone.
- [x] **P2.2b Exercise OAuth in the same application.** Test state, S256 PKCE, token exchange and `ACTIVITY:READ` with a simulated issuer. Verify identical weekly results, disconnect before switching methods, callback isolation and continuing key support after approval. Exercise full and reduced read grants, resumable history after reauthentication, opt-in caching and cleanup with an intercepted issuer.
- [ ] **P2.2c Complete permissions.** Offer the three permission profiles. Check OAuth scopes and enforce operation limits for key sessions. Add calendar writes only for approved changes and future library writes only when needed. Maintain privacy, retention and disconnect instructions.
- [x] **P2.3 Enforce session boundaries for weekly reads.** Isolate memory per session and persistent activity records by provider and athlete. Enforce consent, abort work on disconnect, clear remembered data on denied access, reject identity changes and test late responses. Require explicit consent for OAuth persistence. Keep encrypted credentials separate from training records, disclose same-origin access and require an authorized read before reopening cached data. Test browser restart, pause recovery, disconnect and denial with a simulated provider.
- [x] **P2.4a Store activity summaries.** Use Dexie for remembered sessions and memory otherwise. Write summaries, empty-day coverage and check timestamps in one transaction. Validate cached rows on read. Fall back to the tab when storage fails.
- [ ] **P2.4b Complete storage.** Create Dexie tables for details, wellness, events, settings snapshots, range coverage, stream and curve caches, derived values and checkpoints. Include provider, athlete and resource in keys. Write records, authoritative deletions, coverage and progress atomically. Use a disposable new V2 cache instead of importing V1 keys or unverified data. The resource store now holds validated details, streams, settings, wellness, calendar and curve snapshots with coverage. Activity days and jobs have separate stores. Derived metric storage remains open.
- [x] **P2.5a Refresh the dashboard.** Start with the visible reporting period, then fill the remainder of the latest 90 days. Check on return, reconnect, manual refresh and a temporary 1, 5 or 10 minute interval. Reuse fresh coverage, respect Retry-After and back off server failures.
- [ ] **P2.5b Extend scheduling.** Progress into older summaries by cache policy, fetch details on demand, coordinate provider-wide throttling and integrate shared refresh preferences after Gate B. Both sign-in methods support opt-in history, daily revalidation, on-demand details and a shared rate-limit deadline. Shared preferences remain gated.
- [x] **P2.6a Reconcile complete activity ranges.** Recalculate selected weeks after changes. Remove missing activities only on complete reads. Keep unrelated activities when an ID moves across dates. Protect saved ranges on uncertain responses.
- [x] **P2.6b Reconcile full history.** Compare historical indexes, revalidate old dates, invalidate dependent streams, curves and refresh the weekly calculations. Additional rolling metrics follow in P3. Verify pause and resume across a year boundary.
- [x] **P2.7a Coordinate remembered activity reads.** Use per-athlete Web Locks when available. Announce committed changes to other tabs, reload from IndexedDB and display activity counts, checked days and estimated payload size.
- [x] **P2.7b Coordinate long-running jobs and quotas.** Elect a synchronization owner with failover. Do not share session-only credentials through persistent storage. Implement cache profiles, pause, resume, Sync all, Resync all and selective eviction. Refresh other tabs only after a successful commit. Profiles, progress, pause, recovery, Web Locks, manual cleanup and multi-tab tests are implemented. Storage pressure now evicts curves, then older streams and detail. Hard quota failures on current summary writes can reclaim old days as a last resort. A browser test closes the active owner mid-import and checks that the successor finishes without repeating the committed year.
- [x] **P2.8 Implement the shared write path.** Read native settings and the approved configuration format. Use field-level patches with fresh reads and preserved unknown data. Require compatible schema, authorization and read-back. Handle uncertain results explicitly. Reuse this pathway for planning. Keep in-place overwrites disabled. Field revisions are separate calendar notes.
- [x] **P2.9a Exercise summary recovery.** Run simulated edits, deletions, failure during reload, incomplete data, revoked access, late responses, account switching and two-tab propagation in Chromium and Firefox.
- [x] **P2.9b Exercise cross-device recovery with a simulated provider.** Three isolated browser profiles recover independent edits and preserve an unknown field. Chromium and Firefox fixtures cover service interruption, a read-only downgrade, revoked access, ownership mismatch, switching accounts and returning to the first account. Live multi-device writes still require Gate B.

**Exit review** · No persistent personal data in session mode. No duplicate synchronization per remembered account. Unknown data cannot erase existing records. An API outage leaves the last valid view usable. Checkpoint resume and cache deletion preserve remote data.

## P3 · Domain and calculation engine

**Outcome** · One set of typed rules feeds cards, charts, exports, planning checks and future AI evidence.

**Calculation engine** · [Period arithmetic](../../v2/src/domain/calendarWeek.ts) supports configurable week starts, anchored fortnight pairs and calendar months. [Training calculations](../../v2/src/domain/training.ts) classify Cycling, Running and other activities, keep overall load independent of the selected sport, and report missing load, zone coverage and measured Z1–Z2 share. [Tests](../../v2/tests/periods.test.ts) exercise date boundaries, coverage and overlapping zones. [Daily fitness](../../v2/src/domain/fitness.ts) uses native readings and computes form before rounding. [Sensor analysis](../../v2/src/domain/sensors.ts) bins power and heart rate by elapsed time and qualifies middle-hour drift. [Fixtures](../../v2/tests/fitness.test.ts) cover missing readings, form boundaries, sparse recordings, invalid charts and partial totals. [Evidence](../../v2/src/domain/evidence.ts) qualifies source associations, recorded totals, threshold comparisons and exports. Derived results are recomputed from inputs. [Calendar calculations](../../v2/src/domain/calendar.ts) preserve native weeks, split boundary estimates and validate in-memory proposals. [Performance calculations](../../v2/src/domain/performance.ts) group seasons, evaluate best efforts and match aerobic benchmarks. [Regression cases](../../v2/tests/reports.test.ts) cover these calculations.

- [x] **P3.1 Model foundational types.** Distinguish instants, local dates, ranges, durations, physical units, source IDs, sport and discipline. Centralize conversions at the adapter and display boundaries. Test daylight-saving changes, year boundaries, 53-week years, fortnight boundaries and non-Monday week starts.
- [x] **P3.2 Register sports.** Implement Cycling and Running capabilities, road, gravel and virtual distinctions, and generic unsupported activities. Include all contributing sports in systemic load. Separate display labels from classification and matching.
- [x] **P3.3 Define source identity.** Map provider and external ID to logical activity identity. Use fixtures to test potential duplicates, user-confirmed links, ignored measurements and source selection. Avoid a durable link UI until the provider can reconstruct those decisions.
- [x] **P3.4 Extract metrics.** Move aggregation out of [app.js](../../app.js), [fitness.js](../../fitness.js) and [insights.js](../../insights.js). Port pure rules from [analysis.js](../../analysis.js) behind the shared metric contract. Define handling of zero, missing, invalid, excluded and partial values per metric.
- [x] **P3.5 Preserve meaning.** Retain native zones, avoid double counting overlapping sweet spot time and distinguish observed from estimated values. Compute coverage from eligible measurements. Separate actual historical thresholds from current-threshold experiments. Invalidate results by method and input version.
- [x] **P3.6 Implement planning math.** Keep configured native weeks intact. Calculate targeted-date attainment separately from period totals. Split cross-boundary estimates explicitly, prefer dated allocations where available and ensure allocation rounding preserves totals.

**Exit review** · All numerical examples in the [acceptance suite](#acceptance-suite) pass. Reviewed differences from V1 have a source, expected result and regression test. Domain tests run without a browser, network or credentials.

## P4 · Navigation, presentation and accessibility

**Outcome** · Responsive, independently navigable PC and phone sessions share preferences.

**Dashboard** · [Hash navigation](../../v2/src/app/routes.tsx) connects Overview, Season, Activities, Fitness, Insights, Planning and Settings. Links carry the sport, period, date, week start, units, theme, appearance and Fitness range. Refresh cadence, enabled sports, comparison window and report selections also travel in the link. The [dashboard](../../v2/src/app/dashboard.css) uses V1's Alpine, Ocean, Iris and Ember palettes, original cycling and running artwork, responsive navigation, metric cards, help dialogs, sortable tables, interval previews and SVG charts. [Browser tests](../../v2/tests/authentication.mjs) exercise reload, back navigation, keyboard chart inspection, opening an activity from Fitness and a 390 px viewport. The Account menu includes Profile, Planning and Settings. Card order and analysis links are validated URL state. Shared defaults use field-level revisions as of P7. The wider accessibility review belongs to P8.

- [x] **P4.1 Build the shell.** Add typed hash routes, deep links, route validation, back navigation and sport selection. Use the V1 header and responsive Account menu from revised Q60–61. Retain Activities before Fitness and keep Planning list-based.
- [x] **P4.2 Port the design language.** Preserve Alpine, Ocean, Iris and Ember with system, light and dark modes. Build accessible controls, dialogs, info buttons, tables, segmented selectors and empty, partial, permission and error states. Test keyboard operation, touch, focus restoration, contrast and reduced motion.
- [x] **P4.3 Evaluate charts.** Compare one representative trend, comparison and dense activity timeline against current SVG behavior. Measure load cost, hidden-tab redraws, mobile touch interaction and accessible alternatives. Record the chart-library decision and keep specialist SVG where warranted.
- [x] **P4.4 Implement Settings.** Expose consent, scopes, account actions, enabled sports, units, week start, Weekly, Fortnight and Monthly periods, comparison presets of 7, 30, 42 (default), 90, 180 and 365 days, themes, widget order, refresh and device cache controls. Explain which settings are shared, temporary or device-specific.
- [x] **P4.5 Report status.** Put last successful refresh on the header control, including keyboard and touch access. Notify briefly after changes. Show persistent context for stale data, partial coverage and blocked writes. Provide an inspectable sanitized diagnostic export. Keep optional external integrations off until consent.

**Exit review** · Exercise keyboard-only and narrow-screen workflows, reload shared links and confirm different pages remain open across devices. A settings update must not reset the other device's active period. The [synthetic PC and phone scenario](../../v2/tests/authentication.mjs) covers shared defaults. Live acceptance is pending.

## P5 · Migrate the core dashboard

**Outcome** · Each existing read workflow has a verified V2 route before its V1 equivalent is retired.

[Season](../../v2/src/features/Season.tsx) supports calendar years and adjacent native markers with weekly, fortnightly and monthly totals, Trend, Comparison, Types and activity inspection. [Synthetic replay](../../v2/tests/parity.mjs) compares totals, tooltip labels, monthly points and exported ordering in both appearances for both sports.

- [x] **P5.1 Activities.** Port search, stable sorting, filters, activity charts, CSV, quick view and full detail. Preserve dates, missing values, units and return position. Load detailed streams only when requested. Test generic sports and invalid chart payloads.
- [x] **P5.2 Overview.** Combine daily status with selected-period cards, current-period navigation, configurable widgets, trend, linked activity rows and a short Insights summary. Apply the P6 evidence rules before showing a load range.
- [x] **P5.3 Season.** Use native season boundaries, including adjacent and partial seasons, with calendar-year fallback on unavailable markers. Keep weekly/monthly Trend and matching totals table, Types, Comparison and visibly distinct series. Verify all date and unit conversions against the engine.
- [x] **P5.4 Fitness.** Preserve provider fitness, fatigue and form, selectable ranges and form zones. Show all sports, explain load contributors and open activity details from chart points. Distinguish missing wellness from rest. Ensure changed historical activity data refreshes affected points.
- [x] **P5.5 Compare views.** Run identical recorded synthetic scenarios through both versions. Reconcile totals, CSV order, chart points and tooltips across sports and themes. Record intended corrections separately from regressions.

**Exit review** · A new activity updates all visible affected views once. An unchanged refresh produces no new-data toast. Navigation, selected sort, date and open activity survive. The V2 routes are enabled together. Roll back the static build as one unit. See the [verification scope](phase-3-6-results.md).

## P6 · Insights and training guidance

**Outcome** · Athletes can see what changed, inspect the evidence and understand when there is too little evidence for guidance.

[Insights](../../v2/src/features/Insights.tsx) offers Review, Endurance, Intensity, Recovery and Performance. The chart and linked effort table share one date range. Review uses the same targeted-date calculation as Planning. Recovery shows observed daily readings and activity links. [Readiness rules](../../v2/src/domain/guidance.ts) use fixed daily and seven-day windows. These are experimental planning limits. Individual long-term calibration remains open.

- [x] **P6.1 Rebuild performance comparisons.** Use one reference selection for chart and table. Preserve cycling efforts from 1 second through 60 minutes, running distance benchmarks, configurable trailing window, previous period, YTD and all time. Show achieved dates and activity links on both sides. Label current and prior date bounds precisely.
- [x] **P6.2 Qualify endurance methods.** Specify inputs, exclusions, minimum coverage and reference cohorts for efficiency, drift, durability and repeatable benchmarks. Test structured discipline, equipment, indoor status, duration, route context and missing context. Show comparable count, sample exclusions and explanation.
- [x] **P6.3 Add zone models.** Keep independent power, heart rate and pace views with native and supported grouped zones. Test thresholds, partial sensors, selectable distributions and absent targets. Explain deviations without inferring intensity from missing data.
- [x] **P6.4 Qualify recommendations.** Specify time windows, freshness, method versions and minimum evidence for daily readiness, weekly ranges and longer progression. Use individual history and latest applicable wellness. Include unselected sport load. Hold progression on missing critical inputs or incomplete periods. Show reasons and uncertainty.
- [x] **P6.5 Close the evidence loop.** Link Overview summaries to the exact Insights context. Each claim opens the underlying inputs. Verify the optional multidimensional view against the classic metrics and recompute from raw history on every method or input change.

**Exit review** · Review synthetic high-fatigue, missing-calendar, sensor-failure, sparse history, taper and multi-sport scenarios. A failed data refresh leaves navigation working. No advice writes to the calendar.

## P7 · Planning, seasons, goals and verified writes

**Outcome** · Accepted plans survive recovery on another device. All changes remain inspectable and attributable to an explicit athlete action.

[Planning](../../v2/src/features/Planning.tsx) and [Shared settings](../../v2/src/features/CalendarReview.tsx) use one approval and read-back path. The [Phase 7 evidence](phase-7-results.md) covers the alternative to unconditional replacement. The original Gate B single-note proposal remains unsafe.

- [x] **P7.1 Restore the calendar model.** Port [plan.js](../../plan.js), [planning.js](../../planning.js) and [seasons.js](../../seasons.js) through the provider interface. Read native season markers, weekly per-sport targets, priorities, workouts, availability, optional phases and explicit phase and zone annotations. Protect linked plans, shared records and unrelated notes.
- [x] **P7.2 Implement proposals.** Stage additions, edits and removals in memory. Preview affected dates and fields, side effects, infeasible constraints and totals. Require explicit selection and approval. Revalidate each approved patch against live data and independently verify each result. Show partial and uncertain outcomes without replaying successful actions. Covers settings and goal revisions plus creation, editing and deletion of eligible phases, weekly targets and seasons. The provider does not document atomic conditional writes.
- [x] **P7.3 Add goals.** Use separate versioned goal notes with priority, sport, objective, baseline, unit, optional deadline and event link where relevant. Recover after a clean sign-in. Distinguish a missing goal from unreadable calendar data.
- [x] **P7.4 Add periodization.** Support custom and predefined phases, optional build/recovery patterns, daily exceptions, sport and time limits. Offer even, progressive, recovery-weighted and manual allocations. Preview weekly distributions and reconcile estimates at boundaries. Availability is read from existing calendar entries. Manual allocation uses relative weekly weights.
- [x] **P7.5 Review adherence.** Compare scheduled and completed volume, intensity and recovery using measured coverage. Propose revisions through the same review path. Leave unmeasured steps unavailable pending F1. Show workout links, missed weekly targets, time, distance, load, measured heart rate, power and pace zones and explicit rest or availability limits. Use all-sport guidance and sport-specific history to propose next Monday’s load.
- [x] **P7.6 Exercise concurrency.** Open two plans on independent devices. Save unrelated fields, then the same field, then simulate deletion, protected entries, a lost response and an interrupted batch. Check simulated remote outcomes, recovery and read-only fallbacks. Live qualification remains under P1.5.

**Exit review** · Verify no mutation before approval, no unintended event creation and no unrelated edits lost. Rebuild on a fresh browser, confirm agreement with the source calendar and preserve operation without phases or goals. Synthetic Chromium and Firefox scenarios cover creates, updates, deletions, a last-minute revision conflict, shared defaults and two-device target adjustments. See [live checks and limits](phase-7-results.md#evidence-and-remaining-checks).

## P8 · Release, migration and rollback

**Outcome** · Reproducible, independently verified distribution and a controlled transition to V2.

- [ ] **P8.1 Package releases.** Deploy the same verified `dist/` to Pages and Docker. Check the standalone download against the same release and verify it contains no saved data. Emit versioned static assets, changelog, version display, stable and preview Pages builds, Docker image and standalone archive. Update [Dockerfile](../../Dockerfile), [.dockerignore](../../.dockerignore), [nginx.conf](../../nginx.conf) and [Compose](../../compose.yaml) to serve the tested output when ready. Include no training data, development fixtures or secrets.
- [ ] **P8.2 Coordinate upgrades.** Replace immediate service-worker takeover with a version-consistent staged update. Protect active edits, sync and pending writes across tabs. Update the shell independently of user data. Exercise offline reload, reconnection, partial asset failure and a previous release still open on a phone.
- [ ] **P8.3 Rehearse a clean start.** Sign in to V2 from an empty device. Restore shared data from the provider and rebuild the disposable cache. Do not read V1 browser data, migrate credentials or offer a legacy importer. Keep V1 as a visual and test reference.
- [ ] **P8.4 Operate preview.** Run the quality checks below with synthetic accounts. Review a representative long history on desktop and a constrained phone. Record initial dashboard latency, request counts, memory, storage, full resync timing and incremental redraws against the baseline. Investigate regressions before promotion.
- [ ] **P8.5 Cut over.** Sign off individual routes and supported targets. Prevent parallel V1 and V2 edits during transition. Verify release version, clean sign-in, read-only mode, saved settings restoration and independent phone access. Record open limitations in release notes.
- [ ] **P8.6 Rehearse rollback.** Disable affected functionality, stop new writes, reconcile uncertain saves and deploy the last verified V2 release. Refuse incompatible schema writes. Rebuild affected cache tables only. Do not roll back real athlete calendar changes by restoring browser state.

**Exit review** · Require successful type, lint, dependency-boundary, security and dependency checks, unit, contract, integration, component, browser and visual tests, accessibility review, upgrade and rollback rehearsal, production build smoke tests and manual acceptance per target. Document any blocked distribution without silently reducing Q32.

## Acceptance suite

The following synthetic fixtures are minimum regression examples. They supplement the existing [V1 tests](../../tests/) and the [gate-specific test matrix](feasibility.md).

| Case | Expected result | Phase |
|---|---|---|
| A remembered PC and a new phone use different pages | Shared settings converge after refresh. Active URLs stay independent. A third fresh profile recovers the same saved data. | P2, P4 |
| A session-only athlete signs out while reads are pending | No personal data survives. Late responses cannot populate another athlete's cache. | P2 |
| A ride moves from December to January during paused resync | One logical update, no double count or false deletion. A failed range cannot be interpreted as empty. | P2 |
| Two tabs overlap, then their sync owner closes | A single successor resumes from the committed checkpoint. Explicit pause is respected. | P2 |
| Outage, quota exhaustion and permission removal | Distinct recoverable states. Eviction removes disposable detail first. Revoked resources stop refreshing. | P2 |
| Four rides total eight hours, three hours with power | Show 37.5% power coverage. Power-zone percentages refer to measured time only. No unsupported period verdict. | P3, P6 |
| 79 min 48 s easy out of 100 min with an 80% target | Display 79.8% and a 12-second gap against the fixed measured duration. No rounded success. | P3, P6 |
| Native Z1–Z7 plus overlapping sweet spot time | Preserve seven zones. Exclude overlapping time from the total. Require actual thresholds for physiological regrouping. | P3, P6 |
| Cycling, running and a strength session with known load | Sport-specific totals remain filtered. Overall load and readiness include the strength session exactly once. | P3, P5 |
| Rename an activity or change an FTP threshold | The title alone never changes benchmark eligibility. Historical thresholds remain the default. | P3, P6 |
| A targeted week records 200 of 300, then 150 in an untargeted week | Show 66.7% attainment, one of two weeks targeted, and 350 total. | P3, P7 |
| A 350-point week has two days in a selected month | Keep the 350 weekly target. An even 100-point monthly allocation is labelled estimated. | P3, P7 |
| A save succeeds remotely but the response is lost | Read before retry. A confirmed match completes once. Ambiguity blocks automatic replay. | P7 |
| An older phone reads a newer configuration | Unknown compatible fields survive. Incompatible writes are disabled with an upgrade explanation. | P8 |
| An update arrives during a plan preview | The draft survives until the athlete finishes or discards it. No mixed application assets. | P8 |

## Deferred delivery

**F1 · Structured workouts (Q51–Q55).** After P7, model ordered steps, repetitions, warm-up, recovery and cooldown. Validate provider library permissions, template ownership and round trips. Link planned and completed activities, match steps to streams and qualify coverage before presenting execution and adherence. Require an approved preview and verified persistence for every scheduling change.

**F2 · AI interpretation (Q43, Q55, Q76–Q79).** After deterministic evidence and the proposal workflow stabilize, evaluate local and delegated browser-compatible providers. Review data rights and disclosure, minimize fields per task and keep conversations temporary. Test denied permissions, untrusted output, unauthorized fields, wrong sport and attempted direct writes. No model can bypass validation, preview or athlete approval. No provider, API subscription or AI implementation is part of P1–P8.

## Definition of done for each change

Identify the decision IDs and phase, check the owning module and remote storage path, add a failing regression case where appropriate, verify success and degraded behavior, and update the documentation. Attach reproducible results rather than personal data. Mark a task complete only after its evidence exists. Record the safe disable or rollback path for deployed changes.
