# Phase 7 · Calendar changes and cross-device recovery

## Status

TrainLog V2 supports reviewed calendar additions over the existing REST connection. The [single-note experiment](phase-1-results.md) still loses edits under concurrency. Its replace operation is excluded from production. The application stores each approved preference or goal patch in its own calendar note. This revises Q56 and Q59 without relying on a server lock. No V1 importer, local master copy, background writer or additional backend is required.

The [provider API](https://intervals.icu/api/v1/docs) documents event creation with an explicit UID upsert option. The single-event update contract has no documented conditional version check. The [calendar integration guide](https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624) identifies the calendar write permission. Review the [API terms](https://www.intervals.icu/api-terms/) and [privacy policy](../../PRIVACY.md). Provider approval for this specific note format has not been independently confirmed.

## Approval and visibility

- OAuth starts read-only. Opt in at sign-in or under Account → Settings → Shared settings. An upgrade requests CALENDAR:WRITE in place of CALENDAR:READ, retains device choices and checks the callback athlete. The provider may change scopes on other devices. Personal keys stay limited to local deployments. The server determines whether a grant or key can write.
- Changes take effect in the dashboard link. Only reviewed settings go to the calendar. No credentials, device consent, active dates, page routes or cache controls go into preference notes. A fresh device reads remote defaults. Explicit navigation remains independent.
- Goals have stable random identifiers, sport, objective, priority, optional numeric baseline and target with units, deadline and race link. Edits write only changed fields. Archive hides a goal and preserves prior values. A calendar reader or exported calendar can expose every revision. Leave confidential information out of free text.
- Each approved settings or goal save adds a visible NOTE on 3 January 2000, outside most training periods. Each note includes the athlete ID, version marker, random operation ID, selected values and immediate predecessor IDs. Each write is bounded to 4,096 encoded bytes. The browser discovers notes including moved entries across 1900–2100. A missing read grant, failure, broken chain, foreign ownership, protected record or malformed revision blocks affected saves. A missing note cannot be reconstructed if the provider lost it and every reference to it.

## Concurrency

1. [Reconstruct each field](../../v2/src/application/shared.ts) from authorized notes. Keep every revision that no later revision explicitly supersedes. A field's current versions form the basis of its preview. Ignore calendar order and client clocks.
2. Freeze the proposed fields and their predecessors in the review dialog. Approval is necessary even after granting calendar permission. Before sending, read the calendar again without a cache. Refuse a stale selection. Other fields can change independently.
3. [Create one entry](../../v2/src/infrastructure/calendarWriter.ts) with a new UID and upsert disabled. Check the returned ID or operation identity against a separate fresh list. Compare owner, relevant values and dates. Treat missing evidence as unconfirmed. Stop after an unresolved operation. Never retry a POST automatically or silently roll back earlier rows.
4. If two devices change different fields after both read the same state, the two notes coexist. Different simultaneous values of one field remain a visible conflict. Review the desired value against all competing versions to resolve it. A read-back verifies the point in time of that read. A later overlapping save can still introduce a conflict.

## Planning

The [Planning page](../../v2/src/features/Planning.tsx) creates native SEASON_START and weekly TARGET events and dated phase notes. Season starts change the prior season's boundary across sports. A phase has an optional objective and easy heart rate target. Its last visible date becomes an exclusive end date at the provider. Weekly averages are multiplied by the number of weeks. [Distribution](../../v2/src/domain/allocation.ts) supports even, progressive, build and recovery, and custom weights with cumulative rounding. Existing weeks, unavailable time, disallowed sports and overlapping phases constrain proposals. Skipped or deselected entries do not redistribute their share.

Protected, shared and linked plan entries are never overwritten. Use the native calendar to edit or delete existing native records. Distinct creates cannot provide server-enforced uniqueness of a calendar date. A competing season start, phase or weekly target can still be created between validation and read-back. TrainLog reports an observed overlap and stops the batch. Reconcile duplicates in the provider before resuming.

Review shows scheduled versus actual duration, matching activities, heart rate zone coverage, recorded unavailable days and the all-sport recovery assessment. Proposal changes stay in memory until approval. Workout-step adherence, automatic adaptation and AI remain outside this release.

## Evidence and remaining checks

- Run `npm run check` in `v2` with locked dependencies and Playwright installed. [Domain tests](../../v2/tests/sharing.test.ts) exercise concurrent first saves, reversed read order, stale fields, explicit conflict resolution, removal, protected and foreign notes, missing parents, ambiguous responses, interrupted batches, native duplicate races, availability and rounding.
- [Chromium and Firefox fixtures](../../v2/tests/authentication.mjs) intercept provider traffic. A synthetic PC creates settings, a goal, a season, a phase and two selected targets. A separate narrow browser recovers records, upgrades read-only access and edits another field. Competing stale theme approval must send no additional POST. Cancelling review must send none.
- Only synthetic calendars were used. A live isolated account is still needed to verify provider normalization, owner and creator IDs, date visibility, CORS, grant upgrades and native duplicate behavior. Do not use a production training calendar for experiments.
- If an outcome is uncertain, refresh and check the actual calendar before proposing another change. To disable new additions, decline calendar write scope or roll back the static build. Rolling back leaves approved calendar records intact. Disconnecting only removes local access and cached data.
