# TrainLog

## TrainLog V2 design

[TrainLog V2](v2/README.md) has one application for local files, Docker and GitHub Pages. Visit [TrainLog on GitHub Pages](https://vip32.github.io/TrainLog/) to sign in with OAuth or download the local app. Both hosted OAuth and local API-key sessions support the multisport dashboard with Weekly, Fortnight and Monthly views and full history sync. See [Phase 1 results](docs/v2/phase-1-results.md) for the browser checks and the cross-device settings race. See the [dashboard and training guidance results](docs/v2/phase-3-6-results.md) for V1 comparisons and current limits. [Calendar saves](docs/v2/phase-7-results.md) are optional and require review.

The [architecture specification](docs/v2/architecture.md) records all 106 decisions. The [phased implementation plan](docs/v2/implementation-plan.md) covers migration, verification and rollback. The [feasibility checks](docs/v2/feasibility.md) track both sign-in methods and shared configuration across devices.

## Current application (V1)

TrainLog is a static, browser-only dashboard for cycling and running. The browser calls the [Intervals.icu REST API](https://intervals.icu/api/v1/docs/swagger-ui/index.html#/Activities/listActivities) directly over HTTPS. The app has no application server, database, build step or external JavaScript dependencies.

## Connect a browser

1. Open [TrainLog locally](http://127.0.0.1:8764/#profile) when the static container is running. Alternatively, open `index.html` or double-click `Start TrainLog.cmd` on Windows.
2. Generate a personal API key under Developer Settings in [Intervals.icu settings](https://intervals.icu/settings). Use a new key if a previous one was exposed.
3. In Profile, enter your key. Choose your display name, distance and speed units, elevation units, temperature units, training period, start of week and theme. Select **Connect & save**. The first successful activity request verifies the key and loads the selected season.
4. To change units, open the profile icon and select **Save changes**. Leave the key field blank to keep your current key. To replace it, enter a valid new key before saving.

**Use a trusted browser and a dedicated origin.** The key is stored as plain text in browser local storage. Anyone who can access that browser profile or execute scripts on the same origin could read it. The app sends it only in the HTTPS Authorization header to Intervals.icu. Never include a key in a URL, source file, image, Docker environment or support message. Planning needs calendar write access to save changes. Connecting or viewing the dashboard only reads data.

Select **Remove key and disconnect** to forget the saved key and clear training data from memory and IndexedDB. Preferences remain. To revoke the key itself, use Intervals.icu settings. Downloaded CSV files remain on your device.

[Browser storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) is specific to the browser profile, scheme, hostname and port. Enter the key separately on each device or new address. Storage for a directly opened file varies by browser. Use a stable hosted address for daily use.

## Install TrainLog

Open [Profile](http://127.0.0.1:8764/#profile) on the computer running the container and choose **Install TrainLog**. On a phone, use your private HTTPS address. The button opens the browser’s installation prompt when available and shows instructions otherwise. In Safari on iPhone or iPad, use **Share → Add to Home Screen**. [Installation requires HTTPS or a local loopback address](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable). Opening `index.html` directly still works as a regular dashboard.

After the first online visit, the service worker caches the static interface and icons. It skips API requests and credentials. TrainLog keeps training data separately in IndexedDB. You can reopen saved views offline. The app checks for updates on reconnection. Calendar changes require a live connection. TrainLog does not queue edits or refresh while closed.

## Local data and sync

TrainLog saves retrieved data automatically on this device. Use **Profile → Offline data → Clear saved data** to clear local records without deleting the API key or changing anything on your account. Returning to the dashboard downloads the data it needs again. Replacing the key or disconnecting also clears saved records. Use a trusted browser profile. Local data is readable by someone with access to that profile and can be evicted by the browser.

- Activities and wellness readings are grouped by local date, including days with no records. Fitness, Overview, Insights, Season and Activities reuse covered dates across sports, pages and reloads. New date ranges are downloaded as needed.
- The most recent seven days use the auto-refresh interval. Older dates are rechecked when requested after 24 hours. Successful reads replace complete days so removed activities disappear too. Failed requests leave the last saved copy intact. **Refresh** checks the full selected range immediately.
- Calendar views, season markers, power and pace curves, all-time summaries and requested streams are reused for matching queries. Calendar saves always perform live conflict checks and verification. Reconnect for previously unseen dates or detail views.
- The browser stores data you open or request, including the optional history download below. There is no sync server or background uploader.

### Download history

In **Profile → Offline data**, select **Sync all**. Keep the tab open. TrainLog looks up the earliest available activity across sports and downloads activities by year, including charts and zone times. Earlier years appear in the year picker. The sync also retrieves wellness, seasons, calendar entries and cycling power and running pace curves for the durations and distances that TrainLog uses. Only data available to your API key can be downloaded.

After the first successful download the button becomes **Resync all**. Use it after editing older rides. Each run checks the activity index and reads the dates containing saved or remote activities in each year, even when those dates were recently cached. TrainLog compares activity IDs and the fields used by the dashboard, including name, date, type, distance, training load, chart data and zone times. Profile reports activities added, updated or removed compared with the local copy. Edits already picked up by auto-refresh will not be counted again. Use the header refresh button for a single displayed season.

**Include sensor streams** is optional. It requests time, power and heart rate for activities that changed or have no saved stream. If only raw samples changed and all the stored activity fields stayed the same, select **Re-download even unchanged streams** to fetch every stream again. This can take many requests and considerably more storage. Original FIT and TCX files are excluded. History sync sends read requests sequentially and spaces them out. There are no calendar changes.

The progress bar counts completed batches, including one per activity when downloading streams. **Pause** retains finished batches. **Resume sync** rechecks the activity index and reuses saved data. If a request fails, retry when connectivity or service access returns. Unavailable streams are reported separately.

Profile shows the number of saved activities, wellness days and activity streams. The size estimate counts UTF-8 bytes for the account’s IndexedDB keys and serialized records. It excludes browser overhead, compression, the API key and the cached app files.

## Sports

Choose **Cycling** or **Running** in the header. The selection applies to Overview, Season, both sides of Comparison, Activities and exports. Switching uses the season data already in the tab. Fitness always shows all sports and their recorded activities.

Both sports start enabled. Under **Profile → Sports**, enable at least one, then save. Disabling the current sport selects the remaining one. These preferences control the dashboard and leave the underlying activities intact.

Running includes standard, trail and virtual runs. When a regular run has the indoor flag, it appears under Indoor. Running tables and details show average moving pace per kilometre or mile. Pace uses moving time divided by distance, falling back to recorded average speed if needed. Running activity exports include pace in seconds per selected distance unit.

## Training periods and Insights

Choose **Profile → Preferences → Training period**. Weekly is the default. Biweekly groups consecutive 14-day blocks, starting on your chosen weekday and anchored to the week containing 4 January 2026. Monthly uses calendar months. Periods stop at the selected range boundaries. Within a training season, a week or two-week block can span New Year. Changing the setting keeps the selected date in view and leaves the calendar unchanged.

[Overview](http://127.0.0.1:8764/#weekly) adds a training review below the four totals. Choose **View insights** or open [Insights](http://127.0.0.1:8764/#insights). Both views share your selected sport, period, season and units. The browser remembers the last analysis tab and the sensor selected for each sport.

In **Profile → Preferences → Comparison period**, choose 7 to 365 whole days before the selected training period. The default is 42 days. The info icon explains how the setting applies to both sports. Fitness and fatigue retain their separate time constants.

- **Training review** compares completed activities with calendar targets for time, load and distance. A marker shows planned workouts when every scheduled workout supplies the metric. Without a target, TrainLog uses a complete plan total or scales the historical daily average to the length of the selected period. Weekly targets count toward the period containing their Monday. Partial coverage is labelled for each metric. Workout matches use the recorded event ID.
- **Endurance** compares the latest eligible activity with matches in the comparison period. It requires at least 30 minutes, the same activity type and setting, a duration within 25% and average heart rate within 5 bpm. It compares average cycling power or running speed. The chart displays up to five previous matches. Whole-activity comparisons and reported decoupling can reflect terrain, conditions or different workouts.
- **Analyse steady hour** is optional on qualifying rides of at least one hour. It reads only time, watts and heart rate for the selected ride and up to five previous matches. The middle hour must have at least 90% coverage per five minutes and each five-minute average power must be within 10% of the hour average. Drift is the percentage change in average HR from the first half to the second. Results are descriptive and depend on similar riding conditions.
- **Intensity** uses recorded zone seconds from heart rate, cycling power or running pace. It excludes missing sensor data and overlapping Sweet Spot time. The percentages use recorded time only. Z5+ includes all numbered zones from 5 upward. Labels are conventional and may differ from custom zone definitions.
- **Performance** compares recorded efforts with your best in the chosen comparison period (**42 days** by default), the previous full week, two-week block or month, the calendar year (**YTD**) or native training season (**STD**) up to the start of the selected period, or your complete available history through today (**All time**). All time includes the selected period and later results. It loads on demand and reuses stored curves. Unrecorded efforts and inaccessible activities cannot contribute. Hover over or focus any effort value or chart point to see the date of the linked activity. The chart and table share the selection, which persists across refreshes. Click a value to open the corresponding activity. A dash means no effort was recorded for that duration or distance.
- **Recovery** shows overall fitness, fatigue and form, weekend load, and averages for sleep, resting HR, HRV and reported fatigue with coverage counts. Fitness uses all sports. The activity breakdown covers cycling and running only. Recovery and intensity comparisons use the comparison period.

### Optional calendar information

Weekly TARGET entries supply the selected sport's goals. WORKOUT entries supply planned totals. PLAN and NOTE entries may label a phase. TrainLog looks for common phase names such as Base or Build, or an explicit line like `Phase: Base 2`. Other plan names are displayed as context. The calendar request includes a 366-day lookback for longer blocks.

For optional easy-time goals, put a line such as `HR Z1-Z2: 80%`, `Power Z1-Z2: 75%` or `Pace Z1-Z2: 70%` in an applicable calendar note, target or plan. These are example values and a TrainLog convention. If weekly goals differ or only some weeks have a goal, Insights shows the recorded distribution without applying one percentage to the entire period. Sport-specific events apply only to the matching sport.

### Interpreting load guidance

The suggestion is a conservative rule of thumb. It is not a readiness test. Incomplete periods and clipped year boundaries are labelled. The final day gives a provisional review. Missing activity loads, failed requests or missing wellness snapshots prevent a progression suggestion. A taper or recovery block stays light. Form of −30 or lower or a latest fatigue check-in of 4 or higher favours recovery. A small increase is considered only after a completed period with at least two activities in the selected sport, non-negative form, stable or rising fitness and stable or falling fatigue. Sleep, HRV and resting pulse provide context and do not determine the suggestion.

### Read-only data access

`analysis.js` calculates the metrics. `insights.js` loads wellness and calendar events for the selected period and its comparison range, and requests activity power or pace curves on opening Performance. The activity summary includes zone times, decoupling and workout IDs. Near New Year a short extra request supplies the preceding comparison period. Raw streams are requested only for the optional steady-hour check. The browser saves successful reads in IndexedDB.

## Planning

Open [Planning](http://127.0.0.1:8764/#planning) and choose Cycling or Running. The page shows 12 weeks, six two-week blocks or three months independently of the season selector. Use the date picker or jump back to the current period. The browser remembers the window. Plans live in the connected calendar.

- **Set totals** is available for a biweekly or monthly period without targets. Preview how the time, load and distance will be divided across its Mondays. The split preserves totals and leaves zone overrides intact. When any week has a target, edit weeks individually to preserve existing plans.
- **Add phase** creates a dated block such as Base, Build or Recovery. Enter the first and last day, including both. Optional default hours, minutes, training load and distance can fill weeks whose Monday falls in that phase. Existing targets are skipped. Changing phase dates or defaults leaves saved weekly targets in place.
- **Set targets** works with or without a phase. Enter one or more goals, repeat for up to 52 weeks, or copy a week. Use **Edit** on a single week for exceptions. Calendar targets run Monday through Sunday. Overview and Insights associate a target with the dashboard week containing its Monday.
- **Time in Z1–Z2** is the desired percentage of recorded zone time. Set separate goals for heart rate and either cycling power or running pace. A weekly goal takes priority over the corresponding phase goal.
- **Preview changes** lists the entries to add or update and any weeks skipped. **Save to calendar** checks for conflicting changes, sends entries one at a time, and reads each one back. A failed operation stops the batch. Refresh and check previously saved entries before retrying. There is no automatic rollback.

The browser uses the [calendar REST API](https://intervals.icu/api/v1/docs) with POST for creation and PUT for individual updates. Weekly time, load and distance use native TARGET entries for Ride or Run, with time in seconds and distance in metres. Dated NOTE entries carry phase names, defaults, sport and zone goals. The calendar end date is exclusive. Shared phases, linked plans and protected entries are view only. Only native season markers can be deleted in TrainLog. Individual workout scheduling is outside the editor.

### Future AI assistance

An agent can eventually draft or revise a plan using the same structured inputs as the editor. Route suggestions through `PlanDraft.preview` in `plan.js` and the existing user review and confirmation flow in `planning.js`. Keep credentials and calendar requests in the browser's API client. This version has no AI calls.

## Seasons and activities

**Planning → Seasons** lists native `SEASON_START` calendar entries shared across sports, including future seasons. Add a name, first day and optional description. Expand **All seasons** to view, edit or remove a marker. Each season extends up to the day before the next start. The final season stays open. Editing or removing a marker can change adjacent ranges. Existing activities, phases, workouts and targets keep their dates.

TrainLog reads markers from 1900 through 2100. Preview each change before saving. The app checks for concurrent edits, writes to the calendar and verifies the result against a fresh list. If verification fails, refresh before retrying. The browser stores selection IDs and preferences. The calendar remains the source for season definitions. If seasons cannot load, calendar years are still available.

Use the info button on **Distance**, **Moving time**, **Elevation gain** or **Training load** to see how the total was calculated and how many activities contributed. Overview also explains the comparison with the previous period.

The info buttons beside the Overview trend, **Trend**, **Types** and **Comparison** explain how to read each chart using the selected metric and period.

In the Overview activity list and **Activities**, the Chart column shows the ride’s recorded interval profile. Narrow layouts place it under the activity name. Block width represents relative duration, height shows intensity as a percentage of the relevant threshold, and colour indicates the zone. The dashed line marks 100%. The Chart header sorts by the highest interval intensity.

Open an activity and hover over or tap the larger chart to inspect individual intervals. Use the arrow keys, Home and End with the chart focused. A dash in the list means the activity has no usable chart. The app reads the compact `skyline_chart_bytes` field in the existing season request and does not infer a profile from averages or download individual ride files.

Select a column heading to sort, then select it again to reverse the order. The arrow shows the current direction. Missing readings stay at the bottom in either direction. Overview, Activities, each Season grouping each remember their own sorting. Activity exports follow the displayed order. The season export keeps periods in chronological order.

The browser saves your current page, season, comparison year and metric, trend settings and Overview chart range under `velolog-state`. It remembers the selected period, activity search and type separately for each sport and year. An open activity can be restored by its ID after reloading. A link specifying a page or year overrides the saved default. Refresh reloads activities while retaining selections. Disconnecting removes this state along with the key. Theme and unit preferences remain available.

- The header selector offers calendar years and training seasons that have started. It applies to Overview, Season, Activities and Insights. The first visit uses your device’s current year. Hosted URLs can include a year, for example [2025](http://127.0.0.1:8764/?year=2025#season) or [2026](http://127.0.0.1:8764/?year=2026#season).
- Season starts with the training period. Its separate **Weekly**, **Biweekly** and **Monthly** switch controls Trend, the list below it and the season CSV. A bar or row opens the matching period in Overview. With a different grouping selected in Season, it opens the filtered Activities list instead.
- Overview initially opens on the latest active period for the selected sport. Choose **Start of week** in Profile to use any weekday. Monday is the default. The calendar button with today’s date jumps to the current period, even from another season. Week 1 contains January 4. Weeks are clipped to the selected date range. Each activity uses its recorded local start date. Overlapping activities can inflate totals.
- On Season, choose another calendar year or training season. Use the arrows to swap the two. Two calendar years compare through matching calendar dates. Comparisons involving a training season use equal elapsed days from each start, capped at the shorter available range. Focus a point for cumulative totals. Missing measurements or unavailable activity details can suppress percentage changes.
- The Activities page supports search, activity filtering and details. Temperature uses the recorded average when available. Weather temperature is labelled separately when used as a fallback. Activity and season CSVs follow the selected units. Times in CSV files are in seconds.
- Types and Activities group Zwift and other virtual rides under **Virtual**. **Road** includes generic outdoor cycling records. Intervals.icu activity names and original types stay intact in the activity CSV.
- **Profile → Preferences → Auto-refresh** checks for activity changes every 1, 5 (default) or 10 minutes. Choose **Off** to use manual refresh only. The interval is saved in this browser. Checks pause in hidden tabs, offline, in dialogs, in Profile and in Planning. Overdue checks resume when you return.
- TrainLog checks recent activity days and replaces their saved details. Season also checks the comparison range. Overview, Insights and Fitness check for updated recovery or fitness readings. A change updates the visible dashboard and shows **New data loaded** for three seconds. Unchanged checks leave the page in place. Use manual refresh for calendar edits or changes limited to detailed streams.
- Manual refresh checks the displayed seasons again. No ride files are read or stored. The browser saves a CSV only when you request an export.

## Fitness

Select the info icon beside **Training load** for a guide to the chart lines and form zones. Each of the four cards has its own info button explaining the metric for the last day of the range.

Open [Fitness](http://127.0.0.1:8764/#fitness) to view daily fitness and fatigue across all sports. The initial range covers the last 30 days. Presets end today and work independently of the season picker. Use **Custom** or the calendar button for specific start and end dates.

The cards show the final day of the range. Hover over the chart to inspect another day. Click or tap to pin a date. With the chart focused, use the arrow keys to move by a day, Home for the first day and End or Escape to return to the last day. TrainLog saves the range and pinned date in this browser.

Dots on the fatigue line mark days with activities across all sports. A hollow dot below the line chart marks a day with activities but no fatigue reading. Hover or tap to see each activity’s start time, type, distance, moving time and training load. The tooltip also shows the daily total and the change in fatigue from the previous day when available. Tap the pinned date again or press Escape to dismiss it.

Select any activity in the tooltip to open its details. Closing the popup keeps the day pinned so you can open another activity from the same day. With the chart focused, use the arrow keys to select a day, Tab to reach an activity and Enter to open it.

Fitness shares saved activity days with Activities and loads missing dates on demand. The wellness request includes the preceding day to calculate the first change. Missing loads are excluded and partial totals are labelled. The fatigue change is for the whole day and cannot isolate a single ride’s contribution.

The browser requests `id,ctl,atl,restingHR,hrv,sleepSecs,fatigue` from `GET https://intervals.icu/api/v1/athlete/0/wellness` for the chosen dates. The blue line shows fitness (CTL) and the purple line shows fatigue (ATL). TrainLog subtracts ATL from CTL before rounding to calculate form. The lower chart uses absolute form bands with boundaries at −30, −10, +5 and +20. Missing readings appear as gaps. Refresh requests the selected range again.

## Data flow

`intervals.js` requests selected fields from `GET https://intervals.icu/api/v1/athlete/0/activities` with local date bounds. The [personal API key](https://forum.intervals.icu/t/api-access-to-intervals-icu/609/1) identifies the athlete. A new year needs one request. The client keeps Ride, VirtualRide, GravelRide, MountainBikeRide, TrackRide, Cyclocross, Run, TrailRun and VirtualRun, removes duplicate IDs and sorts by local start time. The API can return incomplete entries, including restricted Strava activities. TrainLog excludes unusable entries and reports their count.

`app.js` handles navigation, profile storage, conversions, charts and CSV export. Missing measurements stay blank. The app excludes moving times over 24 hours or more than 5 seconds longer than elapsed time.

In **Profile → Preferences**, preview Alpine (the original green), Ocean, Iris or Ember and select **Save changes**. Each palette supports Light, Dark and System. System follows the operating system by default. The sun or moon button in the header switches between Light and Dark immediately and keeps your palette.

## Static hosting with Docker

Copy this directory to the target, then run these commands from the directory.

```sh
docker compose up -d --build
docker compose ps
```

The [unprivileged Nginx image](https://github.com/nginx/docker-nginx-unprivileged) serves the static assets on container port 8080. Docker selects the native platform when building on the target, including Linux ARM64. The Compose file binds only to `127.0.0.1:8764` on the host. Set `TRAINLOG_PORT` to change the host port. No key, database, data volume or API proxy is required.

For remote use, put a trusted HTTPS reverse proxy on a dedicated hostname in front of this loopback address. If your reverse proxy runs in Docker, connect it to the same Docker network and target `trainlog:8080` instead. Keep the site private. Hash routes work without server-side rewrites. The browser needs direct outbound access to Intervals.icu.

Run `docker compose up -d --build` after edits. Use `docker compose down` to stop the local service. Browser storage persists across container rebuilds at the same origin.

## Browser checks

The calculation tests use Node.js. The browser tests use Playwright and Chromium and intercept all training API requests with synthetic credentials and fixtures. They do not access your saved browser profile or account.

```sh
node tests/analysis.cjs
node tests/planning.cjs
node tests/planning-ui.cjs
node tests/seasons.cjs
node tests/auto-refresh.cjs
node tests/insights.cjs
node tests/smoke.cjs
node tests/insights.cjs http://127.0.0.1:8764/
node tests/smoke.cjs http://127.0.0.1:8764/
node tests/pwa.cjs http://127.0.0.1:8764/
node tests/sync.cjs http://127.0.0.1:8764/
node tests/history.cjs http://127.0.0.1:8764/
```

Set `CHROMIUM_PATH` if you need to use a specific Chromium executable.
