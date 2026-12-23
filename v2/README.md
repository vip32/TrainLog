# TrainLog V2

One browser application serves local files, Docker and GitHub Pages. All sign-in methods use the same dashboard. [V1](../README.md) remains available separately during migration. Both sign-in methods support full-history synchronization. Calendar saves are optional. See the [Phase 7 results and limitations](../docs/v2/phase-7-results.md).

## Build and run

Use Node 22.14 or newer and npm in `v2/`.

```sh
npm ci
npm run build
```

- **Standalone** — Open `dist/TrainLog.html` directly. It embeds the same scripts and styles used by the hosted page.
- **Docker** — Run `docker compose up -d` and open [TrainLog on loopback](http://127.0.0.1:8765/). Run `docker compose down` to stop it. The container serves only `dist/`. V1 uses a separate port.
- **Static hosting** — Serve only the contents of `dist/` at the registered address. Keep the download alongside `index.html`, `app.css` and `app.js`. Never publish the repository root or test outputs.
- **Development** — Run `npm run dev` and open [localhost](http://localhost:5173/).

## GitHub Pages

The [TrainLog V2 workflow](../.github/workflows/trainlog-v2.yml) verifies pull requests. Changes to V2 or its workflow on `main` publish the tested `v2/dist/` artifact to [TrainLog](https://vip32.github.io/TrainLog/). To deploy again, use **Actions → TrainLog V2 → Run workflow** on `main`. Use GitHub Actions as the repository's Pages source. The repository variable `TRAINLOG_OAUTH_APPROVED` enables hosted OAuth when set to `true`. To suspend hosted sign-in, set it to `false` and run the workflow again. Never set an athlete key in the workflow.

## Sign in

On a local file or private loopback host, enter a personal key from [Developer Settings](https://intervals.icu/settings) and choose **Connect**. Regenerate any exposed key. Keep it out of source, build settings, URLs and chat. A key may grant wider privileges than this app uses.

Reloading forgets the key by default. **Remember this device** saves the verified key and athlete ID in local storage after a successful read and enables an athlete-specific Dexie cache in IndexedDB. These records are unencrypted. Use a trusted browser only. Only the current key and owner format can restore a session. Storage support on local files depends on browser policy. If storage or requests are blocked, use the loopback host. **Disconnect** removes the V2 key and its activity cache on this origin. V1 settings stay separate.

On [GitHub Pages](https://vip32.github.io/TrainLog/), choose **Connect with Intervals.icu**. Client `2747` uses S256 PKCE. For full history, allow read access to activities, wellness, calendar and settings. Only `ACTIVITY:READ` is required. Declining optional access skips the corresponding requests. The [provider](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759?page=2) applies the latest permission choices across tokens for the same app and athlete, including other devices. Shared hosting uses OAuth only under the [API terms](https://www.intervals.icu/api-terms/).

To enable saves, select **Allow calendar saves** before sign-in or under **Account → Settings → Shared settings**. Approve calendar access at the provider. The upgrade keeps the existing device consent and checks the athlete identity. You can continue with read access alone. A local personal key uses its own permissions. Do not disconnect just to enable writes, as disconnecting clears the training cache.

Select **Remember me on this device** before connecting to keep both OAuth access and training data across reloads and restarts. On startup TrainLog checks activity access online before opening your data. A paused sync stays paused until you choose **Resume**. If the date or index changed, TrainLog checks coverage again and reuses valid details and streams. Disconnect removes the local sign-in and cache.

Select **Cache training data on this device** alone to sign in again each time while retaining the cache. With both options off, closing or reloading the tab discards its session. Each browser needs its own sign-in. Use a trusted device and host. Other apps on the same origin (`vip32.github.io` on Pages) can use a saved sign-in and read the unencrypted training cache.

To test both methods locally, set `TRAINLOG_OAUTH_APPROVED=true` in the environment before starting Vite or building. Use a registered callback such as `http://localhost:5173/` and disconnect before switching methods. The live account test checklist is in [Gate A](../docs/v2/feasibility.md#gate-a-standalone-html-and-oauth).

Overview starts on the current Monday–Sunday week. Choose Weekly, Fortnight or Monthly under **Account → Settings → Training period**. Use the banner to move between periods or select the calendar icon to enter a date. Activities opens the same period as a searchable, sortable list. Settings includes enabled sports, training period, first day of week, comparison days, independent distance and elevation units, temperature, theme, appearance and automatic refresh. The address retains these choices on reload. Use **Review settings** to select changes and **Approve and save** to share them. Explicit choices in a link can override saved defaults. Use **Use saved settings** to restore the calendar values.

Use **Account → Settings → Overview cards** to show, hide or reorder the six sections. Keep the link to restore this arrangement. **Inspect diagnostics** previews a small JSON report before download. This excludes credentials, activity names, identifiers and personal measurements. CSV exports contain personal data and stay on the device until you share them.

In **Activities**, choose a discipline and filter by recorded power, heart rate, missing load or indoor activity. Export CSV uses the visible sort and filters. Select an activity for the quick view, then **Open full analysis** for a reloadable link. This link includes an activity ID and date. It requires a signed-in account with access to that activity. Use the timeline sliders to inspect power and heart rate together. A current FTP comparison leaves recorded thresholds and zones unchanged.

Open the **Account** icon at the top right for **Profile**, **Planning** and **Settings**. Profile requests the connected athlete’s basic details and sport thresholds with settings read access. Personal details such as name and location stay in memory while the page is open. The training cache can retain sport thresholds.

Use the header selector beside Sport to choose a calendar year or a training season. It opens the period containing the last day of that range, or today for a current range. Open **Season** for totals over the whole range and choose a comparison there. Weekly, Fortnight and Monthly Trend groups also drive the totals table. Select a bar or period to inspect individual activities. Without calendar access, calendar years are still available.

**Insights** groups Review, Endurance, Intensity, Recovery and Performance. Review includes small trend charts for fitness, comparable aerobic efforts, easy zone share and fatigue. Select a chart to open the corresponding detail tab. Fitness, fatigue and form use daily values. The easy zone trend uses the selected period and up to five earlier periods within the comparison window. In **Account → Settings → Comparison period**, choose 7, 30, 42, 90, 180 or 365 days. The default is 42 days. The Fitness chart has an independent range. Performance uses cycling power or running speed. Select Running for running benchmarks. Choose the previous full period, calendar or season to date, or all recorded history. All time includes the selected period and can request older activity summaries on demand. Other comparisons stop before that period. Select an effort to open the corresponding activity. Recovery always includes all sports.

**Overview → See evidence** opens **Insights → Recovery**. The all-sport assessment always refers to today, even when viewing a past period. Open **Load evidence** for the contributing activities or **Show combined assessment** for check-in, sleep, resting heart rate and zone coverage. A suggested load range appears only when the evidence checks pass. These are experimental planning rules. No training changes are scheduled.

Use **Endurance** to inspect included and excluded activities and **Intensity** to compare native or grouped zones. Select a custom easy-time target or **Observe only**. See the [calculation rules and test evidence](../docs/v2/phase-3-6-results.md) for missing data, cutoffs and limitations.

**Planning** shows native targets, optional phases, workouts and target progress. Native weeks stay Monday–Sunday. Partial weeks show an estimate and count only activities on the targeted dates in the matching sport. Use **Preview a plan** to stage weekly targets and an optional phase. Choose even, progressive, build and recovery, or manual weights. Review each proposed record and deselect unwanted weeks. Existing targets and overlapping phases are skipped. Create native season starts under **Seasons**.

Use **Edit** beside a personal phase, weekly target or season to review changes or permanent deletion. Check the dates, attached text and affected season boundaries. Protected records, unrecognised notes and unverifiable revisions stay read-only. Avoid editing the same event on two devices simultaneously. After an uncertain save, refresh and check the calendar first.

**Training adherence** compares scheduled and recorded volume, links, shortfalls, easy intensity and rest or availability limits. **Next week** uses current evidence even while you browse an older period. Review a new or revised Monday load target when evidence is sufficient. It leaves scheduled workouts, distance and time untouched. See [methods and remaining live checks](../docs/v2/phase-7-results.md).

**Goals** supports creation, revision and archival. Each save for settings or a goal adds a separate note on **3 January 2000**. The notes are visible to calendar readers and may be exported. Do not delete the revision history or include secrets. A simultaneous edit to the same field needs review. Refresh and inspect the calendar before making another change after an uncertain result. Nothing is retried automatically.

Fitness uses daily wellness readings across all sports. Select a range from 7 to 365 days and an end date. Inspect a day with the chart, keyboard or day controls to see its activities and change in fatigue. Form uses unrounded fitness minus fatigue. Missing readings leave gaps. Refreshing this view uses a separate window in the device cache so it cannot overwrite a full historical wellness sync.

Open an activity from the list or Fitness to inspect intervals, zones, power and heart rate where recorded. The list uses optional interval previews from activity summaries. Only the detail view requests individual sensor data during dashboard browsing. For cycling, the drift comparison needs a steady middle hour with at least 270 seconds of paired readings in each five-minute block.

The V2 build embeds the original [cycling and running artwork](../peaks.svg) from the repository root. Keep that file alongside the V2 source when building. The packaged app needs no separate artwork download.

Training coverage shows load across all sports alongside the filtered totals. Coverage compares recorded zone time to moving time. The Z1–Z2 share uses measured time only. Cycling power excludes overlapping sweet spot time. Use the slider under longer charts to inspect a day by touch or keyboard.

TrainLog checks recent history in the background. Choose Off, 1, 5 or 10 minutes for automatic refresh. This choice stays in the link. The status shows the last check and whether data is cached on the device or in this tab. A failed or partial refresh preserves the last complete result. Clearing browser data never deletes records at the provider.

## History sync

Sign in on the hosted app or connect with a personal key in the [local download](https://vip32.github.io/TrainLog/TrainLog.html). Open **History sync**, select a cache profile and choose **Sync all**. The first import is opt-in. The dashboard remains usable during sync. Use **Complete** for all available details and streams. Keep this tab open unless you opted into device caching.

| Cache profile | Data requested |
|---|---|
| Minimal | Latest 90 days. Clears older cached activities and stored sensor data at start |
| Balanced (default) | All summaries plus recent power and heart rate streams for 90 days |
| Complete | All summaries, per-activity details, intervals and available power and heart rate streams |
| Custom | Activities from a chosen year with optional details and streams |

Every profile includes authorized wellness, calendar, season, sport, display settings and effort data. The local size estimate counts serialized training payloads and coverage records. It excludes browser overhead. Use the date picker to inspect a past week, fortnight or month. Select an activity name to load details on demand. **Free space** clears details, streams and curves. **Disconnect** removes the local connection and cache. The history panel reports how many activities have a positive power or pace effort. Short curves with a declared axis keep missing trailing values as gaps. For remembered sessions, the app checks estimated storage pressure and removes reconstructable data when needed. It protects the recent 90 days and never changes remote records to reclaim space.

A sync checks the activity index from the profile start (1900 for all history) through today. It retrieves calendar years newest first, including previously cached years with no remaining activities. Each complete year, its coverage, dependent invalidations and the checkpoint commit together. Restricted activities returned as empty placeholders are counted and skipped. Affected years retain unconfirmed records and stay marked incomplete. Other inconsistent activity ranges stop the job. Missing or inaccessible optional resources are listed separately. Calendar events extend through the next two calendar years and season markers through 2100.

**Pause** remains in effect until **Resume**. Interrupted jobs recheck the index and restart if it changed. Remembered tabs use Web Locks where available to share one job. Leave a tab open to run it. After a successful import, the next day’s check reuses unchanged sensor data and verifies older years against the index, re-reading them at least every seven days while active. Use **Resync all** to force a fresh read of every selected resource after remote edits. Each browser rebuilds its own cache from the provider.

## Verification

```sh
npx playwright install chromium firefox
npm run check
```

The [workflow](../.github/workflows/trainlog-v2.yml) installs browser dependencies in CI. The checks run formatting, lint, dependency boundaries, unit tests, the production build and isolated Chromium and Firefox tests. Requests use intercepted synthetic responses. All fixtures stay under `test-results/`.

| Command | Purpose |
|---|---|
| `npm run format` | Apply formatting and safe fixes |
| `npm run lint` | Check formatting and lint |
| `npm run check:layers` | Verify import rules, cycles, direct browser access and fixtures |
| `npm test` | Run unit and synthetic note tests |
| `npm run build` | Type-check and create the single release under `dist/` |
| `npm run build:fixtures` | Build a synthetic dashboard, an isolated experiment and the opposite OAuth approval state for testing |
| `npm run test:browser` | Check the release and test fixtures after building both |
| `npm run build:lab` then `node tests/browser.mjs --gates-only` | Run only the synthetic OAuth and competing calendar update experiments |

A green race test means the dangerous interleaving was **reproduced**. It does not certify remote writes. See the [Phase 1 results](../docs/v2/phase-1-results.md) and [remaining live checks](../docs/v2/feasibility.md).
