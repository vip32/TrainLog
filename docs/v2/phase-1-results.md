# TrainLog V2 Phase 1 evidence

[Implementation plan](implementation-plan.md) · [Gate criteria](feasibility.md) · [Reproduction commands](../../v2/README.md)

**Hosted verification, December 2026** · Client 2747 was approved. The GitHub Pages app completed OAuth and read the authorized account. The activity index count matched the independent provider count and 19 sampled weeks matched across all recorded years. The Complete import was paused during detail downloads. This was a separate, temporary session. In a subsequent remembered session Brave restored sign-in and the existing device cache across a process restart. A historical detail retained its original check time. This does not verify a complete archive, live revocation or the local-key targets.

On 23 December the hosted Balanced sync completed all tasks and displayed positive power and pace curve counts. This check covered summary history and recent streams. It did not restart the earlier Complete import or independently verify every effort value.

**Isolated verification** · On Chromium and Firefox, two independent profiles applied changes to different fields and a third recovered both from the synthetic service. Unknown compatible data survived. Connectivity loss, denied reads and wrong ownership stopped further writes. The concurrent unconditional PUT counterexample below still prevents live writes. Keep real calendars out of these fixtures.

**Original outcome** · The synthetic dashboard and test harness ran locally. At the time of this experiment there was no registered test client. Calendar work was limited to synthetic records by request.

**Subsequent change** · Client 2747 was registered with approval pending. The [authentication design](architecture.md#authentication) supersedes the original direct-file OAuth requirement below. One application supports local keys and registered OAuth callbacks. The original probes remain here for context. See the [current verification matrix](feasibility.md#gate-a-standalone-html-and-oauth).

## Verification after the authentication amendment

- `npm run check` passed with eight unit tests, type, lint and dependency checks and Chromium and Firefox tests. Both browsers exercised API-key access from a local file and loopback against intercepted activity responses. The tests covered weekly navigation, rejected access, recovery from temporary failure, storage consent and denial, reload, V1 isolation and disconnect across remembered tabs.
- Both browsers rejected key entry on the shared site despite stored credentials and query parameters. The pending sign-in page offered the standalone download. The same application accepted a local key before and after simulated OAuth approval. On a registered loopback host, the tests connected by key, disconnected, signed in via simulated OAuth, compared weekly totals and switched back. A rejected callback triggered no key read from the activity API. A simulated Pages sign-in also succeeded.
- A Chromium smoke test opened the unified static Docker deployment on loopback, loaded a synthetic empty week and disconnected. The temporary container was stopped.
- Anonymous preflight requests succeeded for the activities endpoint from the local file and loopback origins. Actual account reads, provider grants and mobile devices remain unverified. These results leave Gate B unchanged.

## Gate A · Can a downloaded app sign in?

| Check | Result | What it establishes |
|---|---|---|
| Browser sign-in through intercepted HTTPS origins | Passed in Chromium and Firefox | A clean profile generates fresh state and a PKCE verifier. The mock independently hashes the verifier, validates the challenge and returns a synthetic grant. A scoped read succeeds. |
| Negative cases | Passed in both engines | Wrong state, cancellation, expired authorization code response, insufficient scope and replay are rejected. The callback query is cleared. A second attempt succeeds. Reload and logout discard the memory-only token. |
| Relocated folder with spaces | Passed in both engines | The compiled classic script and relative assets load from a local file, including after reload. The file build needs no service worker or local server. |
| Simulated HTTPS page navigating back to a temporary file | No successful return | Firefox refused the attempted navigation. Chromium did not reach the file within the observation window. The independent probe sent no code or token. The client itself refuses unsupported file callbacks before starting sign-in. |
| Docker under a nested path | Passed on local HTTP loopback | The static artifact served at /TrainLog/ loaded and reloaded the week view. This tests static distribution only. |
| Registered Pages, Docker HTTPS and direct-file authorization | Blocked | No registered test client or real callback. Provider CORS, registration, actual grants, remembered sessions, revocation, scope propagation and mobile browsers remain unverified. |

**Original experiment** · The test preview ran without authentication. Avoid an opaque-origin callback relay. Start the next live check with the [registered HTTPS control](feasibility.md#a1-prove-the-hosted-control-first) using the provider's [public client instructions](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759). A production Pages URL has not been deployed. A loopback launcher would require a decision about Q32.

## Gate B · Can one calendar note preserve independent saves?

The prototype uses a complete synthetic inventory and a normalized owner and protection flag. It can recognize versioned settings and isolate two goal markers. Only approved preference keys can be patched. The 4 KiB input limit is a conservative test parameter. Neither the size limit nor the fixture's owner flag represents a provider guarantee.

| Test family | Local evidence | Open work |
|---|---|---|
| B01–B03, B11 | Fixture absence, insertion, cold rediscovery and cleanup preserve other notes. Incomplete inventories fail closed. | Real date-window discovery, ownership, permissions, visibility, side effects and cleanup. |
| B04–B05 | Sequential patches preserve unknown compatible fields, Unicode, line endings and unrelated prose. Last explicit change to the same field wins. | Verify remote normalization and update semantics. |
| B06 | Two check-then-create operations produce duplicates without uniqueness. Two isolated browsers lose a field under unconditional replacement. See the trace below. | Provider-enforced unique creation and atomic update conditions. |
| B07 | A lost response is reconciled once. A missing effect returns review without repeating the write. | Lost network response with a real provider. |
| B08–B10 | Malformed markers, unsupported versions, duplicates, protected and foreign records, invalid patches and oversize inputs are rejected. Distinct goal notes survive. | Moved events, protection mapping, provider limits, complete goal behavior and calendar visibility. |

### Why read-back alone is insufficient

The test starts with 42 days and weekly reporting. The two clients propose 21 days and monthly reporting. The test deliberately holds the second write until the first client has finished verification.

| Step | First writer | Second writer |
|---|---|---|
| 1 | Reads original settings | Reads the same original settings |
| 2 | Changes one field and sends its whole note | Builds a different whole note from the original |
| 3 | Reads back its desired result successfully | Still waiting |
| 4 | Its earlier confirmation remains visible | Replaces the note and also reads back success |

Exactly one requested field survives. Either browser can arrive first. Both read-backs can be correct at their own instant. The test asserts this loss for the unconditional simulator, **not** for a real Intervals.icu endpoint.

A second simulator atomically rejects writes based on an outdated revision with HTTP 412. After review and a fresh merge, both fields survive. The simulator tracks the version each browser read. No conditional header, server version behavior or conflict code is assumed to exist in the actual API.

**Decision** · Leave shared writes disabled. Verify the provider's supported usage, stable unique identity and conditional update behavior before enabling Q56/Q72. If the provider cannot supply those guarantees, review a different provider-backed storage model explicitly. Do not rely on retries or same-device locks to prevent cross-device loss.

## V1 regression inventory

Baseline commit `53117b5`. Browser tests used intercepted provider requests and synthetic fixtures. Screenshots are local artifacts, excluded from source control.

| Surface | Baseline to preserve |
|---|---|
| Navigation | Weekly Overview, Season, Activities, Fitness, Insights, Planning and Profile. Restore season, period, sport, activity details, search, type, sort and comparison selection. |
| Presentation | Alpine, Ocean, Iris and Ember with system, dark and light modes. Unit preferences, week start, weekly, fortnightly and monthly periods, configurable comparison days. |
| Reads | Athlete activities, wellness, events, power and pace curves, sensor streams and historical indexes. Overall fitness spans sports. |
| Writes | Authorized native season and planning records with preview, protection checks and read-back. Preserve linked plans and shared entries. |
| Export | Filtered activity rows include local time, sport type, movement, distance, elevation, load, power, HR and temperatures, plus pace for running. Season rows include bounds, counts, days, distance, seconds, climb, load and coverage. |
| Device state | V1 stores a personal key, settings, dashboard state and IndexedDB cache. Disconnect clears credentials and cached records. V2 must never import the key. |

Executed the twelve [V1 baseline commands](../../README.md#browser-checks) using direct files and a temporary Docker host. Eleven passed on the first run. Installed Chrome returned `in-incognito` at the installability assertion. The same unchanged PWA suite passed with bundled Chromium, including offline reload, reconnection and isolation of 22 shell files. Set NODE_PATH to the absolute v2/node_modules directory when running the V1 scripts from this checkout. Setting SHOTS to an existing directory captures the synthetic desktop and mobile references, including weekly.png, weekly-charts-mobile.png and pwa-offline.png.

## Build and verification record

- Windows, Node 22.14.0, npm 11.11.0, Playwright 1.66.1, Chromium 161.0.8219.4 and Firefox 162.0.1. No browser security relaxations or real profiles.
- Clean install from the lockfile. Local type checks, formatting, layer restrictions, negative boundary examples, fixture guards, domain tests, two production-mode builds and browser checks. A separate local static Docker smoke test used only the preview artifact. Temporary containers were stopped.
- The offline preview build contains a sample week and no provider adapters. The isolated test build uses reserved test hosts. The simulated HTTPS origins exercise browser behavior through Playwright routing, without an actual TLS deployment.
- Desktop and narrow layouts were checked at 1280 and 390 CSS pixels. Browser tests save local previews under v2/test-results. A narrow desktop viewport does not constitute a real phone test.
- The [CI workflow](../../.github/workflows/trainlog-v2.yml) is prepared for push and pull request events. No hosted Actions run is claimed.
