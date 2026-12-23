# TrainLog V2 architecture specification

**Status** · Accepted decisions Q1–Q106 with a single TrainLog application and two sign-in methods. The dashboard and reviewed calendar creates are implemented. Live calendar qualification remains open.

**Companion documents** · [Phased implementation plan](implementation-plan.md) · [Feasibility checks and evidence](feasibility.md) · [Running V1](../../README.md)

An athlete must be able to clear every TrainLog cache, sign in on a new phone and recover the same training records, plans, saved preferences and goals from Intervals.icu. The phone can show today's readiness while a PC shows a previous season. Neither device needs the other to be online.

This specification records the chosen answers from ten design rounds. Letters identify the selected options. Later decisions refine earlier ones. The delivery column identifies the phase that demonstrates the decision. **F1** and **F2** are deferred work. Concrete module names, test fixtures and implementation sequences are proposed engineering details.

## System boundaries

```text
PC browser / phone browser / installed PWA
  React feature views and typed routes
      │  queries, explicit commands
  Application services ──────────────── Training domain
      │                                  pure rules, evidence and proposals
      ├── identity and permissions
      ├── sync coordinator ──────────── memory or disposable IndexedDB cache
      ├── provider interfaces ───────── Intervals.icu adapter ── HTTPS REST
      └── approved future integrations  supplementary sources, AI interpretation
```

All application logic runs in the browser. The static host distributes assets. It sees no training API requests by design. The domain depends on typed training concepts and explicit inputs such as dates and thresholds. Only infrastructure understands network payloads, authentication, browser storage or service workers. Application services own orchestration and decide when to fetch, recompute or request approval.

## Authentication

TrainLog ships one application. The same `src/app/main.tsx` entry, multisport dashboard, data adapters and settings serve every deployment. One `npm run build` produces `dist/` for GitHub Pages or a static server and a self-contained `dist/TrainLog.html` made with the same JavaScript and styles. The test preview and simulated provider stay outside the release. This amendment refines Q11, Q32 and Q68–Q74 without changing the decision IDs.

The sign-in screen derives available methods from the current origin, exact registered callback and provider approval. Enabling OAuth leaves local API-key access intact. Browser preferences, query parameters and failed authorization cannot enable additional methods.

| Where TrainLog runs | OAuth disabled | OAuth enabled |
|---|---|---|
| Local HTML file or private loopback server without a registered callback | Personal API key | Personal API key |
| Registered loopback address in a top-level window | Personal API key | OAuth or personal API key |
| GitHub Pages at its registered callback | Download for local use | OAuth sign-in and download for local use |
| Other shared origins or embedded frames | No sign-in | No sign-in until the host is registered and the app is opened in its own tab |

The local key form is for the owner's own data. Restrict key entry, restoration and use to top-level local files and loopback. Shared deployments follow the [API terms](https://www.intervals.icu/api-terms/). OAuth uses a public client with authorization code and S256 PKCE. Validate state, callback, expiry, issuer and scope. Process any callback before restoring a key. On failure, return to sign-in without opening a different session. Switching methods requires disconnecting the active session.

The browser calls the same HTTPS REST endpoints with either method. The infrastructure layer supplies Basic authentication for the personal key or a bearer token for OAuth. Features receive a connection that can load weekly data and history, request details and disconnect. They never receive authorization headers. Effective access intersects provider permissions, implemented operations and athlete choices. A personal key may grant broader access than the app uses. Activity access is required. Optional read permissions for wellness, calendar and settings determine which resources are included in history sync. The adapter checks both the job plan and each outbound request. Calendar saves request CALENDAR:WRITE only after an explicit choice. All writes follow the same validation, preview, approval and read-back rules.

Credentials and summaries stay in memory by default. With explicit device consent, save a verified API key and athlete ID in unencrypted local storage and use a disposable, per-athlete IndexedDB cache. Only a current key and owner record can restore a local sign-in. Ignore earlier key-only values. OAuth offers temporary, cache-only and remembered sessions. Remembering a sign-in also enables the unencrypted training cache partitioned by provider, athlete and connection method. Encrypt the validated grant in a separate IndexedDB database with AES-GCM and a non-extractable Web Crypto key. Bind it to issuer, client and exact callback. This limits accidental plaintext disclosure. Same-origin scripts can still use the key, so require explicit trusted-device consent. Cache-only consent never authorizes saving a token. Reopen it only after a new authorized activity read. Prune excluded resource groups and bind the checkpoint to the granted groups. Never import V1 keys, sync credentials between devices or embed them in a build. Disconnect clears local access and the corresponding cache. Revoke a grant or regenerate a key separately at the provider.

[Gate A](feasibility.md#gate-a-standalone-html-and-oauth) verifies each sign-in method and deployment. Client 2747 is approved. Account-level verification remains open. [Gate B](feasibility.md#gate-b-shared-configuration) still blocks updating a shared note in place. [Phase 7](phase-7-results.md) uses separate calendar additions and detects conflicting field revisions.

## Decision register

[1. Direction](#1-direction) · [2. Foundation](#2-foundation) · [3. Identity and data](#3-identity-and-data) · [4. Engineering](#4-engineering) · [5. Analysis](#5-analysis) · [6. Planning](#6-planning) · [7. Experience](#7-experience) · [8. Trust](#8-trust) · [9. Operations](#9-operations) · [10. Domain rules](#10-domain-rules)

### 1. Direction

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q1 | C | Public application for many athletes, hosted on GitHub Pages. No account-specific constants or bundled personal data. | P1, P8 |
| Q2 | C | Cover analysis, planning, execution review and coaching. AI is optional and comes later. | P5–P7, F1–F2 |
| Q3 | B | Intervals.icu owns the authoritative records. Previously synchronized data remains available for read-only analysis during outages, subject to session and revocation rules. | P2 |
| Q4 | A | Browser-only operation is mandatory. No TrainLog backend, proxy, hosted database or server-side job. | P1, P8 |
| Q5 | C | Define interchangeable provider interfaces. Implement the primary adapter first. | P2 |

### 2. Foundation

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q6 | C | Use React, TypeScript and Vite for the new frontend. | P1 |
| Q7 | C | Organize by feature with shared domain rules and infrastructure behind interfaces. | P1 |
| Q8 | C | Use one query interface for cached summaries and on-demand expensive details such as streams. Make unavailable offline ranges explicit. | P2 |
| Q9 | B | One primary source with optional supplementary sources. Only the primary owns shared athlete state. | P2, P3 |
| Q10 | A | Offline use covers previously synchronized views. Saving requires connectivity. Never queue offline edits. | P2, P7 |
| Q11 | B | Offer OAuth on approved registered addresses and personal keys for local use in one application. Remember this device requires explicit consent. | P2 |
| Q12 | B | Establish a V2 foundation alongside V1. Migrate and verify features individually. | P1–P8 |

### 3. Identity and data

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q13 | A | One connected athlete per browser profile. Disconnect the current local identity before switching. Key records by stable provider and athlete identity independently of tokens. | P2 |
| Q14 | B | Model generic activities with sport-specific data. Start with Cycling and Running. | P3 |
| Q15 | C | Suggest likely duplicates and require confirmation to associate source records with one logical activity. Never silently merge or double count. | P3 |
| Q16 | C | Fill missing signals from confirmed supplementary sources. Support per-measurement source choice and retain provenance. Persist overrides only through a proven remote mapping. | P3 |
| Q17 | C | Prefer primary provider measurements and metrics. Compute complementary metrics locally and label their origin. | P3 |
| Q18 | C | Use the thresholds applicable at recording time by default. Allow an explicitly labelled comparison using current thresholds without changing history. | P3, P6 |
| Q19 | C | Fetch 90 recent days first, then progressively load older summaries while the app runs, subject to the selected cache profile. | P2 |
| Q20 | C | Publish committed changes to all affected tables, charts and tabs. Preserve selection, scroll context and open details where still valid. | P2, P4 |
| Q21 | B | Separate data, credentials, preferences, navigation, component state and invalidatable results by owner and lifetime. | P2, P4 |
| Q22 | B | Without device consent, keep credentials and athlete data temporary. No persistent personal cache or history checkpoints. | P2 |

### 4. Engineering

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q23 | D | Use React hooks and Context for UI state with reactive queries for synchronized data. Avoid duplicate global copies. | P4 |
| Q24 | B | Use Dexie.js over IndexedDB for the persistent cache. Offer equivalent memory-backed queries in session mode. | P2 |
| Q25 | C | Use TanStack Router with typed hash routes and validated search parameters. Support deep links on static hosts. | P4 |
| Q26 | B | Validate all external input with Zod at boundaries, including remote notes and migrated cache entries. Isolate invalid records and report gaps. | P2, P3 |
| Q27 | B | Show usable observations with explicit coverage and reliability. Suppress unsupported conclusions and load increases when evidence is insufficient. | P3, P6 |
| Q28 | D | Preserve TrainLog's visual language using custom components with accessible Radix UI primitives. | P4 |
| Q29 | D | Adopt a library for standard charts and keep custom SVG for specialist views. Evaluate Apache ECharts before choosing the standard implementation. | P4 |
| Q30 | C | Maintain unit, integration, component, end-to-end and visual regression coverage. | P1, P8 |
| Q31 | B | Prefer established infrastructure and UI dependencies. Keep training-specific rules under project control. | P1 |
| Q32 | C | Use one build for Pages, static Docker and the downloadable HTML file. Test each supported target separately. | P1, P8 |

### 5. Analysis

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q33 | C | Support several prioritized goals with measurable objectives and optional deadlines, including long-term development. | P7 |
| Q34 | A | Physiological profile values come exclusively from the provider. Treat unavailable values as unknown. | P2, P3 |
| Q35 | A + C | Keep fitness, fatigue and form as the classic view. Offer an optional assessment combining independent trends with supporting evidence. | P5, P6 |
| Q36 | C | Analyze aerobic efficiency, durability, heart-rate drift and repeatable benchmarks separately. | P6 |
| Q37 | C | Score comparability using context such as discipline, terrain, equipment, indoor setting, duration and effort. Explain matches, exclusions and unknown factors. | P6 |
| Q38 | C | Support selectable training models and custom intensity distributions, including observation without a target. | P6 |
| Q39 | C | Analyze power, heart rate and pace separately. Explain disagreement and retain each signal's coverage. | P6 |
| Q40 | C | Combine individual baselines, recent load, available wellness, subjective fatigue, intensity and phase. Stale or missing indicators lower confidence. | P6 |
| Q41 | C | Give quantified suggested training ranges with reasons, limits and evidence when justified. Allow the athlete to decide. | P6 |
| Q42 | C | Distinguish daily readiness, weekly guidance and longer progression. Changing the report period must not redefine physiological time windows. | P6 |
| Q43 | C | Deterministic calculations and validation remain authoritative. Future AI can explain evidence, ask questions and propose changes. | P6, F2 |

### 6. Planning

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q44 | B | Persist TrainLog goals as identifiable structured Intervals.icu calendar notes. Keep native events and targets linked where applicable. | P1, P7 |
| Q45 | C | Support performance, endurance, consistency, volume, event and personal development goals. | P7 |
| Q46 | C | Use native A/B/C race priorities for preparation, phase, taper and recovery proposals. | P7 |
| Q47 | C | Phases are optional. Offer standard and custom phases with dates, objectives and constraints. Analysis must work with no phases. | P7 |
| Q48 | C | Support configurable build and recovery patterns with suggested adaptations based on recovery evidence. | P7 |
| Q49 | C | Allocate period targets evenly, progressively, with recovery weighting or manually. Preserve intended totals and show weekly previews. | P7 |
| Q50 | C | Respect day-specific availability, maximum time, allowed sports and exceptions. Surface infeasible goals before saving. | P7 |
| Q51 | C | Eventually support a structured builder for warm-ups, steps, intervals, repetitions, recovery and cooldowns. | F1 |
| Q52 | C | Support provider libraries, remotely stored personal templates and bundled standard templates. | F1 |
| Q53 | C | Compare planned steps against recorded streams, explicitly identifying unmatched steps, missing sensors and gaps. | F1 |
| Q54 | C | Report completion, volume, intensity, execution and recovery independently. | P7, F1 |
| Q55 | C | Deviations produce reviewable revisions. Each change needs validation, preview, approval and remote verification. No automatic catch-up workouts. | P7, F1–F2 |

### 7. Experience

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q56 | C, revised | Prefer native calendar records. Store non-sensitive display preferences in one logical document with a visible note for each approved patch. Never replace a shared note. | P1, P2, P7 |
| Q57 | C | Synchronize saved preferences. Keep active page, period and navigation independent in each URL. | P4 |
| Q58 | C | Check changes on open, return to foreground and the configured 1, 5 or 10 minute interval. Retain manual refresh. | P2 |
| Q59 | A, revised | A save supersedes observed revisions of the same fields. Require explicit reconciliation for concurrent changes to the same field. Preserve both revisions until that decision. | P2, P7 |
| Q60 | C, revised | Preserve the V1 desktop header and sport and season selectors. Group Profile, Planning and Settings under Account at the upper right. This replaces the original sidebar decision. | P4 |
| Q61 | C, revised | Keep the same destinations and Account control on narrow screens with responsive navigation. This replaces the proposed separate More menu and keeps the V1 layout. | P4 |
| Q62 | C | Combine today's readiness and the current reporting period on Overview. | P5, P6 |
| Q63 | B | Allow enabling, hiding and reordering predefined dashboard cards. Share that arrangement across devices. | P4, P5 |
| Q64 | A | Keep activity tables and planning lists. No dedicated calendar page. | P5, P7 |
| Q65 | C | Provide both a quick activity popup and a full analysis page with a deep link. | P5 |
| Q66 | C | Lead with understandable summaries. Offer info buttons, calculation details and activity drill-downs. | P4–P6 |
| Q67 | B | Use short notifications for changes and contextual warnings for unresolved issues. Avoid a persistent notification inbox. | P4 |

### 8. Trust

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q68 | C | Offer Analytics only, Training management and Custom profiles. Request OAuth scopes as needed. Enforce operation limits for local key connections even when the key grants wider access. | P2 |
| Q69 | C | Make restricted features discoverable, explain missing access and provide an authorization action while keeping permitted reads usable. | P2, P4 |
| Q70 | C | Explicit consent can retain both authentication and a reconstructable cache on a trusted device. Explain exposure and provide removal controls. | P2 |
| Q71 | C | Distinguish device-only sign-out and purge from revoking OAuth access or regenerating a personal key at the provider. An offline device learns of revocation upon reconnecting. | P2 |
| Q72 | C | Re-read the remote record and merge only the fields explicitly changed. Preserve unrelated edits and unknown compatible fields. | P1, P2, P7 |
| Q73 | C | Allow clearly labelled session-only experiments for unsupported settings. Block durable features that lack remote persistence. | P2, P4 |
| Q74 | C | Register TrainLog centrally. Shared deployments need a registered public client and callback. Keep personal key use local to the owner. Never embed a client secret. | P1, P8 |
| Q75 | C | No automatic telemetry. Let the athlete inspect and export a sanitized diagnostic report on demand. | P4, P8 |
| Q76 | C | Require separate disclosure and opt-in per external integration, including map tiles and weather. | P4, F2 |
| Q77 | C | Allow future browser-local models and external providers with browser-safe delegated authorization behind one AI interface. No provider selected. | F2 |
| Q78 | C | Use the smallest permitted structured evidence set for the task. Extra wellness detail and raw streams need separate permission. Exclude GPS, identifiers and credentials. | F2 |
| Q79 | C | Keep AI conversations temporary. Persist only explicitly accepted outcomes through existing remote workflows. | F2 |

### 9. Operations

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q80 | C | Download updates automatically. Offer activation when safe and protect drafts, writes and sync jobs from interruption. | P8 |
| Q81 | C | Publish versioned stable and preview releases with changelogs, static assets, Docker images and downloadable archives. | P8 |
| Q82 | C | Version shared formats. Preserve unknown compatible fields, refuse incompatible writes and explain necessary upgrades. | P1, P8 |
| Q83 | C | Migrate simple cache changes in place and selectively rebuild incompatible entries. Avoid unnecessary whole-history downloads. | P2, P8 |
| Q84 | C | Offer device-specific Minimal, Balanced, Complete and Custom cache policies. Default to Balanced. | P2 |
| Q85 | C | Evict derived charts first, then infrequently used streams, older detail and finally older summaries. Show usage and protect recent dashboard data. | P2 |
| Q86 | C | Combine frequent recent refresh with historical index checks, selective revalidation and manual full reconciliation. | P2 |
| Q87 | C | Resume interrupted sync from verified checkpoints while open and online. Respect explicit pause until the athlete resumes. | P2 |
| Q88 | C | During transient outages show the last usable snapshot, its age and retry status. Disable live operations. Handle revoked access separately. | P2 |
| Q89 | C | Resolve ambiguous saves by reading remote state before retrying. If still uncertain, require review and avoid duplicate records. | P2, P7 |
| Q90 | C | Coordinate one active sync across same-origin tabs for a remembered account, publish committed updates and support leader handover. Isolate temporary sessions. | P2 |
| Q91 | C | Control unfinished capabilities using deployment or build flags. Disabled features must not request scopes or contact providers. | P1, P8 |
| Q92 | C | Gate releases on automated quality, compatibility, security and deployment checks plus manual acceptance. Use synthetic or anonymized data. | P8 |

### 10. Domain rules

| ID | Choice | Decision and consequence | Delivery |
|---|---|---|---|
| Q93 | C | Separate Athlete, Sports, Activities, Fitness, Performance, Recovery, Planning, Goals, Insights and Analytics with explicit ownership and shared value types. | P1, P3 |
| Q94 | C | Register sport definitions with supported measures, analysis and display conventions. Add capabilities without scattering sport branches across pages. | P3 |
| Q95 | C | Retain unsupported sports as generic activities with available metrics. Include their load in athlete-wide analysis. | P3, P5 |
| Q96 | C | Normalize provider data into a rich domain model and isolate necessary source-specific metadata in adapters. | P2, P3 |
| Q97 | C | Declare provider capabilities and intersect them with granted permissions. Each feature handles unsupported, unauthorized and temporarily unavailable states distinctly. | P2 |
| Q98 | C | Centralize metric inputs, methods, units, aggregation, missing-data behavior, precision and method version across views, exports and future AI. | P3 |
| Q99 | C | Provide explanations plus inspectable per-result inputs, reference period, inclusion counts, exclusions, confidence and source activities. | P4, P6 |
| Q100 | C | Version methods, invalidate affected results and recompute comparable history consistently. Explain significant changes and preserve observations. | P3, P6 |
| Q101 | C | Show measured results and coverage. Limit target verdicts and coaching when measurements are incomplete. | P3, P6 |
| Q102 | C | Preserve native zone counts and boundaries. Offer simplified, physiological and model groupings only with valid mappings. | P3, P6 |
| Q103 | C | Evaluate attainment only on targeted dates. Display full-period totals and target coverage separately. | P3, P7 |
| Q104 | C | Preserve native weekly targets crossing boundaries. Label proportional period estimates and use dated workouts when available for finer allocation. | P3, P7 |
| Q105 | C | Calculate and compare at full precision. Round for display with additional precision near decision boundaries. | P3, P4 |
| Q106 | C | Enforce module boundaries, adapter isolation, workflow approval and regression coverage through automated checks and architectural review. | P1, P8 |

## Operating contracts

### Ownership and recovery

| Data | Durable authority | Browser behavior |
|---|---|---|
| Activities, samples, wellness, threshold history, native metrics | Primary provider, with provenance for authorized enrichment | Fetch summaries first, detail on demand. A confirmed relationship or override needs a recoverable mapping before it can be saved. |
| Seasons, events, phases, weekly targets and availability | Native calendar structures and recognized annotations | Read protected or linked records without modifying them. Preserve calendar-local dates. |
| Athlete goals | Individual structured goal notes with stable identity | Discover separately from configuration, free text and ordinary training phases. |
| Shared preferences | One logical document, rebuilt from versioned calendar notes | Includes enabled sports, layout, display defaults, period, week start, refresh and comparison window. Defaults fill missing values. |
| Current selection | Typed URL and temporary component state | Restore navigation on reload. Saved defaults apply when a URL omits a selection. Keep private text and authentication material out of navigation. |
| Cache policy, installed shell, sync progress | Device operational state | Safe to discard. Minimal retains 90 days, Balanced all summaries progressively plus recent streams, Complete all authorized history and available streams, Custom explicit limits. |
| Authentication and permissions | Provider grant or personal key, bounded device session | Sign-in per browser. Remembered credentials are a separate trust decision. No credentials in the cache of app assets, notes, exports, logs or URLs maintained by the app. |
| Calculations, experiments, drafts and chat | Reproducible or temporary | Recompute results. Keep unapproved work in memory. Guard navigation and updates while an edit is open. |

The browser can only recover information still available from authorized providers. It cannot promise permanent archival storage, cross-device continuity of unsaved drafts or immediate remote erasure on an offline device.

### Read and refresh

**Current activity implementation** · The key adapter resolves the authenticated athlete on connection. The OAuth adapter uses the grant identity. A remembered key session can show its last complete reporting period during a temporary outage. A verified identity mismatch or denied access ends the session and purges the partition. Daily records combine activity summaries, ID indexes and timestamps. The visible week, fortnight or calendar month loads first. For the current period a background request fills recent history through the preceding day. The typed hash route holds the active page and view selections. Installing the router after authentication keeps callback parameters out of route state. Disconnect discards its session context. The dashboard can estimate serialized cache size on demand. History sync supports checkpoints, daily checks, manual resync and cleanup on both methods. Above 90% estimated origin usage the cache can evict curves, then older streams and detail in retrieval order, preserving the latest 90 days. A failed current summary write can reclaim up to one year of older days as a last resort. Quota errors get one bounded retry after cleanup. Settings recovery now reads approved revision notes directly. Hosted shared settings restoration passed in another browser. See [Phase 7](phase-7-results.md) for the remaining live checks.

1. Resolve the active provider and athlete, grant and requested period. Derive a cache key from identity, resource, coverage, inputs and relevant schema or algorithm versions.
2. Return any valid snapshot with coverage and freshness. A known empty day is distinct from a missing day. Fetch missing data through the coordinator. Keep costly streams lazy unless explicitly requested.
3. Validate each response. Commit rows, coverage and checkpoints together. Infer deletions only from an authoritative complete range. A moved ride retains identity, including across years. Ignore late responses belonging to a previous account or view.
4. Invalidate affected calculations, including rolling windows after a historical edit. Publish once per changed batch. Unchanged checks update the refresh tooltip without resetting views or announcing new data.
5. Apply provider rate limits and bounded retries. On temporary failure retain the last successful snapshot with its timestamp. On confirmed revocation stop access, invalidate credentials and clear affected data. A scope reduction disables the affected resources.

### Commands and recovery

All manual, deterministic and future assistant proposals use one path.

```text
draft → validate → preview individual changes → athlete approval
      → fresh read → merge approved changes → revalidate → online write
      → independent read-back → commit or show unresolved outcome
```

Rebuild an approved patch against the latest valid remote state. The next save names the observed versions of each selected field. Reject stale approvals. Expose concurrent, different values for a new decision. Changes outside the patch survive. Re-preview if validation changes the action, target identity, affected records or side effects. A deleted, protected or incompatible record blocks the affected action. A missing record never authorizes implicit recreation.

For native phases, targets and seasons, compare the reviewed values, calendar owner, creator, edit rights and provider revision with fresh list and individual reads. Serialize participating tabs with Web Locks when available. Change only selected fields or delete a single identified entry. Verify both the individual event and calendar list independently. No client-side check can exclude another device editing between the final read and write without a provider-enforced condition.

[Adherence](../../v2/src/domain/adherence.ts) evaluates the selected period. [Adaptive planning](../../v2/src/domain/adaptation.ts) uses today as the anchor for the next native week. It produces a load-only draft using all-sport evidence, sport history, constraints and prior adherence. It has no write capability. Calendar changes remain subject to the same approval path.

For multi-record saves report verified, failed, unattempted and uncertain operations separately. Reconcile uncertain outcomes before retry. Never promise atomic multi-record writes. The configuration race and failure policy are specified in [Gate B](feasibility.md#gate-b-shared-configuration).

### Metric and analysis contracts

- **Inputs.** Each observation carries source identity, sport, discipline, local date, time basis, canonical units and quality flags. Exclude ignored sensors throughout zones, benchmark matching, effort curves and recommendations. Distinguish missing, invalid, estimated and measured zero.
- **Time.** Keep provider calendar days distinct from instants. Use half-open internal intervals and convert provider boundaries once. Respect configurable week start, stable fortnight pairing, calendar months and season clipping. Preserve native target weeks. Comparison defaults to 42 days. Reporting choices never change native fitness calculations.
- **Output.** A reusable result contains value or reason unavailable, scope, units, method and version, data freshness, valid and eligible duration or count, provenance and relevant exclusions. Views format the same result used for export and proposed guidance.
- **Confidence.** Publish method-specific coverage and comparability requirements before enabling advice. Check overall load across sports even when filtered to cycling. A sensor failure is never recovery evidence. Keep recommendations unavailable when prerequisites fail.
- **Evidence.** A renamed ride keeps its structured discipline. The same route on road and gravel bikes may be unsuitable for comparison. Missing equipment context lowers confidence. A changed formula must not masquerade as a physiological gain.
- **Future AI.** Project permitted metrics into a purpose-specific evidence set. Enforce provider terms, source restrictions and consent before disclosure. Treat generated content as untrusted input. Only the application command path holds write authority.

### Visual continuity with V1

Retain Overview, Activities, Fitness, Season, Insights and Planning including their existing chart interactions, sorting, units, themes and activity detail access. Keep provider branding confined to connection and required disclosure surfaces. Read native provider targets and explicit phase and zone annotations. The old app is a visual and synthetic test reference only. Do not ship V1 source, compatibility aliases, storage migration or a second set of calculations. V1 personal keys and browser-specific identifiers have no role in V2 authentication. V2 starts with its own disposable cache. Q83 governs subsequent V2 cache upgrades.

### Change control

For any new capability identify the owning domain, required provider capability and scope, reconstructable data source, offline behavior, quality limits, failure state and tests. A change to an accepted decision must identify its Q number, rationale and migration impact. Repeated decisions in implementation tickets refer back to this register.
