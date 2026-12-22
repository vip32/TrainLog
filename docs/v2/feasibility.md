# TrainLog V2 feasibility checks

[Architecture](architecture.md) · [Implementation plan](implementation-plan.md)

**Decision status** · Both gates are open. This document distinguishes public evidence from tests that require a registered application, isolated browsers and an authorized test athlete. No credentials were used, OAuth grants changed or calendar records created for this review.

| Gate | Decision affected | Evidence available | Evidence still needed |
|---|---|---|---|
| A · Direct HTML and OAuth | Q4, Q11, Q22, Q32, Q68–Q74 | Public-client flow documented. Anonymous OPTIONS responses inspected. | Registered end-to-end sign-in, callback, token exchange and authorized reads on each target, including raw files. |
| B · Shared configuration | Q44, Q56–Q59, Q72–Q73, Q82, Q89 | Calendar schema and V1 event writer reviewed. No documented conditional update found on single-event PUT. | Provider acceptance of this use, independent discovery, round trip, conflicting writes, recovery and cleanup. |

Both checks start in P1. Use a disposable test account or explicitly authorized test records. Keep real credentials, callback URLs with query strings, raw account data and screenshots of private calendars out of test reports. CI uses fixtures. A live test runs separately with deliberate authorization.

## Gate A. Standalone HTML and OAuth

### What is established

The [official OAuth guide](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759) documents registered public clients using authorization code with S256 PKCE without a shared secret. Public clients must register redirect addresses. A registered loopback redirect permits a variable port. A local file cannot itself listen on that port. Direct file callbacks are unconfirmed.

The [API terms](https://www.intervals.icu/api-terms/) require OAuth or an approved alternative for multi-user applications. They also cover registration, disclosure, revocation, source restrictions and onward processing. Do not copy the V1 personal-key flow into public V2. The [provider's clarification](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759?page=2) says the latest scopes apply to all tokens for an athlete and app. Warn before reducing a grant and test on both devices.

Browsers commonly assign [opaque origins to local files](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy#file_origins). Multiple unrelated contexts may serialize as `null`. [MDN explains why trusting that origin is unsafe](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin). A working local HTML shell says little about callback registration, script loading, storage or authenticated requests.

### Public checks performed

Unauthenticated HTTP OPTIONS probes used synthetic origins `https://trainlog.example.org` and `null`. These were requests for headers only. No user account was read. The observations are a diagnostic snapshot, not an API guarantee.

| Requested operation under https://intervals.icu | Requested headers | Observed on both probes |
|---|---|---|
| POST `/api/oauth/token` | content-type | 200, no Access-Control-Allow-Origin observed |
| GET `/api/v1/athlete/0/events` | authorization | 200, supplied origin echoed, requested method and header advertised |
| PUT `/api/v1/athlete/0/events/1` | authorization, content-type | 200, supplied origin echoed, requested method and headers advertised |

A [form-encoded request may avoid preflight](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS#simple_requests). The actual response must still be readable by the browser. Neither token failure nor token success follows from these OPTIONS responses. Do not weaken browser security to make a test pass.

### A1. Prove the hosted control first

1. Register an isolated test public client. Declare exact HTTPS callbacks for preview and the static Docker host, plus a registered development loopback path. Keep production credentials and grants separate from tests. Use the real Pages subpath where applicable. Process OAuth on a static callback route before restoring the typed hash route.
2. Start from a clean browser. Generate a fresh verifier, S256 challenge and unpredictable state per attempt. Bind the response to the initiating browser, origin, redirect and short-lived session. Avoid persisting athlete data in session-only mode. Validate state, reject mismatched or replayed callbacks and remove transient URL material immediately.
3. Exchange the code directly from the browser using the documented public-client form. Verify that the response is readable, identity resolves, returned permissions are enforced and one authorized read succeeds. Record sanitized status and CORS outcomes. No client secret, API proxy, user key or credentials in built files.
4. Exercise cancel, wrong state, denied scopes, expired code, reload and a second attempt. Verify sign-out, optional remembered sessions, app-wide disconnection and scope changes between two independent profiles. Distinguish stale access from a temporary outage.
5. Check browser history, diagnostics, service-worker caches and exported data for leakage. Use a dedicated origin for deployments that remember credentials. A path under a shared origin provides no storage isolation.

### A2. Prove direct-file operation separately

| Target | Required exercise | Result |
|---|---|---|
| Pages over HTTPS | Desktop Chromium, Firefox, mobile Safari and Android Chrome. Test hash routes, subpath callbacks and installed mode where supported. | Pending |
| Docker static deployment | HTTPS on phone and PC, registered loopback for local development. Use only static hosting. | Pending |
| Extracted file archive | Open index.html directly in desktop Chromium, Firefox and Safari where available. Move the folder, use a path containing spaces, then repeat from a clean profile. | Pending |

Build an archive with relative assets and a file-compatible entry point. Check startup without service workers, module fetching assumptions or a running server. Test whether a permitted registered redirect can securely return control and bind the verifier to the initiating file in arbitrary install locations. A fixed path on one developer machine is insufficient. Verify sign-in, authorized fetch, navigation, cache availability, logout and failed callback behavior. Document observed differences by browser. An HTTPS callback that simply opens the hosted app counts only as hosted success.

**Pass** when repeatable evidence covers the complete supported flow for each target without secrets, untrusted message relays or weakened browser protections. Record unsupported browser capabilities separately.

**If blocked**, isolate the failure to startup, registration, callback, token response, API access or storage. Continue independent hosted work and keep Q32 open. Escalate unsupported redirects or CORS to the provider. A static loopback launcher or handoff to the hosted app would change the direct-file promise and requires an explicit product decision. No API-key fallback or backend is authorized.

## Gate B. Shared configuration

### What is established

The [public OpenAPI document](https://intervals.icu/api/v1/docs) exposes `NOTE`, `TARGET`, `SEASON_START`, race, plan and workout event categories. The event schema includes `id`, `uid`, `updated`, `description`, `external_id` and ownership-related fields. Field presence alone establishes neither writability nor uniqueness. The inspected device-class settings route exposes GET. Arbitrary application preferences cannot be assumed writable there.

| Contract to exercise | Purpose |
|---|---|
| GET `/api/v1/athlete/{id}/events` with category, oldest and newest | Discover notes using explicit inclusive local dates. The default range is too short for cold-start discovery. |
| POST `/api/v1/athlete/{id}/events` with explicit `upsertOnUid` | Create an authorized synthetic note. Independently test whether a controlled UID can prevent duplicate first saves. |
| GET, PUT, DELETE `/api/v1/athlete/{id}/events/{eventId}` | Verify exact identity, update, independent read-back and cleanup of the recorded test ID only. |

The schema describes updating a matching UID, without establishing safe conditional updates. No version precondition appears among the documented single-event PUT parameters. Treat `updated` as evidence for comparison, never as proof of atomicity. Review [provider terms](https://www.intervals.icu/api-terms/) and confirm this application-specific use is permitted, including visibility to calendars, coaches and exports, before enabling production writes.

### B1. Proposed note convention for the test

Use native settings when their semantics and write capability match. Store only remaining non-sensitive shared settings in one athlete-owned note. Clearly disclose the visible calendar entry before first save. Test a documented, fixed provider-local discovery date across time zones and empty accounts. The date is a prototype parameter until calendar range and visibility checks pass. Use a stable marker in the body and a friendly title. Titles alone never prove ownership.

Example body for testing, with synthetic preferences only:

```text
TrainLog preferences
[trainlog:settings:v1]
{"version":1,"comparisonDays":42,"period":"weekly","weekStart":1,"sports":["cycling","running"],"refreshMinutes":5,"layout":["readiness","trend"]}
[/trainlog:settings]
```

Limit writes to a validated, bounded allowlist. Preserve unrelated prose and unknown compatible fields. Keep secrets, physiological data, location, app conversations, diagnostic logs, device policy and unsaved drafts out of the note. Separate goal notes use their own marker, version and stable goal identifier. Exclude configuration and goal markers from phase detection, workouts and load calculations. V1 annotations such as `TrainLog week: Z1-Z2` remain distinct.

A cached event ID is a lookup hint. A fresh device must be able to rediscover the note without it. If the normal lookup misses, search bounded calendar windows for moved entries before offering creation. An incomplete search or denied read must not be interpreted as absence. On duplicates, malformed settings or unsupported versions, retain safe reads, explain the issue and block destructive repairs. Never automatically delete a duplicate.

### B2. Two-device verification script

Start with isolated profiles A and B on the same authorized test athlete. Verify that neither browser has any local account state. Record only synthetic test identifiers and sanitized counts in the test log.

| Test | Action | Required observation |
|---|---|---|
| B01 · Baseline | Inventory test-window entries, unrelated notes, scopes and protected calendars. Read with calendar access disabled. | No writes during discovery. Permission denial is distinct from absence. |
| B02 · Create | Preview and approve one visible note on A. Read it again from the service. | One owned event, stable identity, exact structured content, no extra workout, load or notification side effects. |
| B03 · Recover | Open B without sharing a URL, event ID, cookie or cache. Then clear A's cache and reconnect. | Both discover the same settings. Their active pages remain independent. |
| B04 · Update | B changes period. A subsequently changes layout from a stale screen. Preserve unrelated prose and a synthetic unknown field. | Fresh-read patch retains both changes and the unknown field. Both clients converge on refresh. |
| B05 · Same field | Save different values sequentially to the same field on A then B. | The last verified save wins. Both show B's value. |
| B06 · Races | Synchronize first creation on two browsers. Separately force both clients to read the same version before writing different fields. | No duplicate and no silent loss. Record any unsafe interleaving even if ordinary sequential tests pass. |
| B07 · Uncertain outcome | Drop a response after the service accepts a write. Reopen and reconcile before retrying. | Exactly one expected record. An indeterminate result requests review. |
| B08 · External edits | Move, rename, duplicate, corrupt and remove only disposable test fixtures. Include a newer schema and a protected lookalike. | Discover valid moved records. Block unsafe edits. Explain missing or incompatible settings. Never overwrite unrelated notes. |
| B09 · Limits | Exercise Unicode, line endings, long layouts, allowed ranges, time-zone changes and realistic future fields. | Document tested size ceiling and any normalization. Fail closed on truncation or changed meaning. |
| B10 · Goals | Repeat discovery and update with two separately identified goal notes, one without a deadline. | No interference with configuration, phase matching or native targets. |
| B11 · Cleanup | Re-read the recorded synthetic IDs and verify ownership and marker. Remove only authorized fixtures, then compare the final inventory with the baseline. | Test records gone, all unrelated records intact. If ownership is uncertain, stop cleanup and report it. |

**Concurrency limit.** A read, merge, write and verification can still lose an update when two devices write simultaneously. Even two successful immediate read-backs can precede a later stale overwrite. In addition to ordinary tests, require a documented server-side concurrency guarantee or a demonstrated design that satisfies Q72 under these interleavings. A local lock coordinates tabs on one device only.

**Pass** when the use is permitted, independent recovery works, behavior under races meets Q59/Q72, unsupported versions fail safely and cleanup is verified. Record results per operation. If safe shared writes cannot be established, leave affected writes disabled. Continue native features and explicitly temporary experiments. Seek a provider-supported alternative or a deliberate revision to the single-note requirement. Never silently make browser preferences authoritative.

## Evidence to retain

For each run record build and schema versions, deployment type, browser versions, device isolation, sanitized request method and response status, test ID, expected and actual outcome, remaining risk, cleanup result and reviewer. Record pass, fail or blocked for each target. Link the reviewed report from the relevant release checklist. A mock proves client behavior only.
