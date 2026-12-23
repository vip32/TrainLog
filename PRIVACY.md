# TrainLog privacy policy

TrainLog is an independent browser application maintained by [vip32](https://github.com/vip32) for reviewing cycling and running, tracking fitness and planning training. This policy covers the [TrainLog project](https://github.com/vip32/TrainLog). If you use a copy hosted by someone else, check that operator’s practices too.

## What TrainLog uses

TrainLog runs in your browser and communicates directly with [Intervals.icu](https://intervals.icu/). There is no TrainLog account database or training-data server. V2 checks the connected athlete ID to separate sessions, then reads activity summaries for the selected week and recent history. Both sign-in methods support history sync and per-activity details. OAuth calendar writes are optional. A personal key can also authorize calendar saves. TrainLog requires a separate approval for every proposed save. Unneeded profile fields are discarded. When you open a local file or run TrainLog on localhost, you can enter your own API key. Shared hosts accept OAuth only. The following also covers the existing V1 application.

- **Account and sport settings** identify the connected athlete and supply thresholds, zones and units for analysis.
- **Activities** provide dates, names, durations, distances, elevation, training load and available sensor measurements such as power, pace and heart rate. Historical sync can include detailed sensor streams.
- **Wellness and fitness** readings support fitness, fatigue, form and recovery views.
- **Calendar data** supplies seasons, workouts, events, phases and targets. If you grant calendar write access and confirm a change, TrainLog sends it to your Intervals.icu calendar. People who can view that calendar may see those entries.
- **Shared settings and goals** are stored as visible calendar notes dated 3 January 2000. Each approved save adds a revision with changed values, the athlete ID and change identifiers. Older revisions remain visible, including after a goal is archived. Keep private information out of goal and phase text. Notes can appear in shared calendars and exports.
- **Planning** can create, edit or permanently delete individual season starts, weekly targets and dated phase notes after approval. Suggested load adjustments are calculated in the browser and require approval to save. TrainLog reads notes to restore settings and goals on another device. Removing notes in the calendar may prevent recovery. Disconnecting or clearing the device cache leaves calendar entries in place.

For OAuth, you choose which requested permissions to grant on Intervals.icu. Activity read access is required. You can decline wellness, calendar and settings access and still sync activities. Your choices can affect existing TrainLog authorizations on other devices. Registration of the application alone does not grant access to your data. TrainLog currently charges no fee. Third-party services may have their own charges.

## Storage and sharing

V1 uses browser storage for preferences, cached training data and connection information, including its API key. In V2, activity data and credentials stay in memory by default. Sign-in temporarily uses session storage. Choose the options that suit each browser.

- **Remember me on this device** saves the OAuth access token, granted permissions and athlete ID encrypted in IndexedDB and enables training data caching. The browser stores a non-exportable encryption key alongside the encrypted sign-in. Scripts on the same origin can still use the key. TrainLog checks activity access online before reopening the cache.
- **Cache training data on this device** alone saves training data and sync progress. You must sign in again to reopen it. This choice never saves the token.
- **Remember this device** for a local API key saves the verified key and athlete ID in unencrypted local storage and enables training data caching.

Use these options only on trusted devices and hosts. Anyone with access to this browser profile and other applications on the same origin (including other pages at `vip32.github.io` on GitHub Pages) could use a saved sign-in or read your training data. The athlete-specific IndexedDB cache is unencrypted. It can contain activity summaries, dates, intervals, sensor streams, effort curves, wellness, events, seasons, selected settings and sync checkpoints. Once started, historical sync can refresh while the app is open. Tabs on the same origin can signal that an update is ready without sending credentials.

Saved browser data may remain until you clear it, disconnect or the browser evicts it. Each browser has a separate cache. TrainLog does not sell your training data, send it to advertisers, use it for AI model training or send it to an AI service. There is no automatic analytics or diagnostic reporting.

The static website host may receive ordinary web requests, including your IP address, requested paths and browser information. An OAuth callback can include a short-lived authorization code and state in the URL. The host may log requests under its own policies. Intervals.icu handles authorization, API requests and the records stored on its service under its [privacy policy](https://www.intervals.icu/privacy-policy/).

## Your controls and contact

- Revoke OAuth access in [Intervals.icu Settings → Apps](https://intervals.icu/settings/apps). For a personal API key, revoke or regenerate it in Intervals.icu developer settings.
- Disconnect TrainLog and clear the site’s browser data on each device to remove local copies. Revocation cannot instantly erase offline caches. Delete any downloaded CSV files separately.
- Clearing a browser leaves your original activities and saved calendar changes in Intervals.icu. Use your account there to review, correct or delete those records.

For privacy, access or deletion questions, [contact the maintainer through TrainLog issues](https://github.com/vip32/TrainLog/issues/new). Issues are public. Ask for a private follow-up before sharing personal details. Never post credentials, authorization links, health data or activity files.
