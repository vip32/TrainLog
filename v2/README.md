# TrainLog V2

One browser application serves local files, Docker and GitHub Pages. All sign-in methods use the same read-only weekly dashboard. [V1](../README.md) remains available separately during migration. Calendar writes, historical sync and a persistent training cache are still pending in V2.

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

## Sign in

On a local file or private loopback host, enter a personal key from [Developer Settings](https://intervals.icu/settings) and choose **Connect**. Regenerate any exposed key. Keep it out of source, build settings, URLs and chat. A key may grant wider privileges than this read-only app uses.

Reloading forgets the key by default. **Remember this device** saves the verified key unencrypted in browser storage. Storage support on local files depends on browser policy. If storage or requests are blocked, use the loopback host. **Disconnect** removes the remembered key on this origin. V1 settings stay separate.

OAuth approval is pending. Until approval the shared page offers a local download. Shared hosting uses OAuth only under the [API terms](https://www.intervals.icu/api-terms/). After approval, set `TRAINLOG_OAUTH_APPROVED=true` for the same build command and verify [Gate A](../docs/v2/feasibility.md#gate-a-standalone-html-and-oauth) before release. Client 2747 uses the exact registered callbacks, S256 PKCE and activity read access. OAuth tokens remain in memory. On registered loopback addresses both options appear after approval. Disconnect before switching methods. Local key access continues to work after approval.

The dashboard loads the current Monday–Sunday week. Navigate weeks or refresh manually. Missing training load stays unknown and partial data is labelled.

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
