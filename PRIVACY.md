# TrainLog privacy policy

TrainLog is an independent browser application maintained by [vip32](https://github.com/vip32) for reviewing cycling and running, tracking fitness and planning training. This policy covers the [TrainLog project](https://github.com/vip32/TrainLog). If you use a copy hosted by someone else, check that operator’s practices too.

## What TrainLog uses

TrainLog runs in your browser and communicates directly with [Intervals.icu](https://intervals.icu/). There is no TrainLog account database or training-data server. V2 reads weekly activities. When you open a local file or run TrainLog on localhost, you can enter your own API key. Shared hosts accept OAuth only, once enabled. The following also covers the existing V1 application.

- **Account and sport settings** identify the connected athlete and supply thresholds, zones and units for analysis.
- **Activities** provide dates, names, durations, distances, elevation, training load and available sensor measurements such as power, pace and heart rate. Historical sync can include detailed sensor streams.
- **Wellness and fitness** readings support fitness, fatigue, form and recovery views.
- **Calendar data** supplies seasons, workouts, events, phases and targets. If you grant calendar write access and confirm a change, TrainLog sends it to your Intervals.icu calendar. People who can view that calendar may see those entries.

For OAuth, you choose which requested permissions to grant on Intervals.icu. Features that require permissions you decline may be unavailable. Registration of the application alone does not grant access to your data. TrainLog currently charges no fee. Third-party services may have their own charges.

## Storage and sharing

The connected application uses browser storage on your device for preferences, cached training data and connection information. V1 stores its API key in browser local storage. V2 keeps your API key in memory unless you select Remember this device. That choice saves the verified key unencrypted in local storage. OAuth access tokens stay in memory and sign-in temporarily uses session storage. V2 currently keeps weekly activity results in memory for either method. Anyone with access to your browser profile may be able to read saved information.

Saved browser data may remain until you clear it, disconnect or the browser evicts it. Each browser has a separate cache. TrainLog does not sell your training data, send it to advertisers, use it for AI model training or send it to an AI service. There is no automatic analytics or diagnostic reporting.

The static website host may receive ordinary web requests, including your IP address, requested paths and browser information. An OAuth callback can include a short-lived authorization code and state in the URL. The host may log requests under its own policies. Intervals.icu handles authorization, API requests and the records stored on its service under its [privacy policy](https://www.intervals.icu/privacy-policy/).

## Your controls and contact

- Revoke OAuth access in [Intervals.icu Settings → Apps](https://intervals.icu/settings/apps). For a personal API key, revoke or regenerate it in Intervals.icu developer settings.
- Disconnect TrainLog and clear the site’s browser data on each device to remove local copies. Revocation cannot instantly erase offline caches. Delete any downloaded CSV files separately.
- Clearing a browser leaves your original activities and saved calendar changes in Intervals.icu. Use your account there to review, correct or delete those records.

For privacy, access or deletion questions, [contact the maintainer through TrainLog issues](https://github.com/vip32/TrainLog/issues/new). Issues are public. Ask for a private follow-up before sharing personal details. Never post credentials, authorization links, health data or activity files.
