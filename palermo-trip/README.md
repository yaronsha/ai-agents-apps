# Palermo Trip

אפליקציית טיול לפלרמו והסביבה (27.1–1.2.2027): מסלול יומי, שלוש אפשרויות ליום ראשון, מפה, בלת"מים עם תוכנית ב', התראות פוש ומסך חירום.

A trip companion PWA for four adults in Palermo, Erice, Monreale and Cefalù. It watches weather and wind, transport strikes, official weather warnings, earthquakes, the UK travel advisory, local news, drive times and flight status, and pushes a notification when something on the plan needs to change. Built from [`thailand-trip/`](../thailand-trip/) with the [playbook](../playbook/).

## What's inside

| Folder | What it is |
| --- | --- |
| `shared/` | The itinerary, the alert rules and time helpers, used by both sides. Tested with Vitest. |
| `worker/` | A Cloudflare Worker. A cron runs every 15 minutes, checks the sources, saves state in KV and sends Web Push. |
| `app/` | The PWA (React + Vite + Leaflet). Hebrew, RTL, works offline with the last known state. |
| `sim/` | Trip simulator: plays scenario days (gale in Erice, train strike, cancelled flight, quake, news) through the real worker on a fast clock and checks the alerts, pushes and screens. See [sim/README.md](sim/README.md). |

Screens: **היום** (today's timeline with forecast per stop and a green/yellow/red status; before the trip, the list of things to book), **מפה** (the day's route, hotel, hospitals, "where am I"), **בלת"מים** (active alerts, prepared Plan B, and "re-plan for me" with Claude or OpenAI), **חירום** (112, nearest hospitals, Italian phrases), **הגדרות** (server, push, what the app checks).

## What is different from the Thailand app

- **A day with options.** Sunday has three plans (`Day.variants` in `shared/src/itinerary.ts`). The travellers pick one on the Today screen, with the forecast next to each. The pick is saved on the server (`POST /api/choice`), so every phone and every alert follows it.
- **Preparations.** Bookings to make before the flight (`Trip.prep`) are pushed on their date until someone ticks them off, on any phone.
- **No driver.** Each leg says how it is done: on foot, by bus, train, taxi or with the tour. Live traffic is asked for only on taxi and bus legs.
- **Wind, strikes, official warnings** replace smoke season and the sea of clouds.

## Data sources

| Source | Used for | Cost |
| --- | --- | --- |
| Open-Meteo forecast + air quality | Rain, storms, wind gusts, fog, cold, PM2.5 (Saharan dust) | Free |
| MeteoAlarm (Italy's civil protection) | Official yellow, orange and red warnings for western and northern Sicily | Free |
| Ministry of Transport strike list (`scioperi.mit.gov.it`) | Train, city transport, air and general strikes on trip days | Free |
| USGS earthquakes | M4.5+ within 150 km | Free |
| GOV.UK FCDO Italy advice | Advisory changes | Free |
| Bing News RSS (Italian, strikes, English), PalermoToday, Google News | News about the route, screened by Claude or OpenAI | Free (the model is paid) |
| Google Routes API | Traffic-aware drive time in the 3 h before each taxi or bus leg | Paid, optional |
| AeroDataBox (RapidAPI) | Delays, gate changes, cancellations | Paid, optional |
| Claude API or OpenAI API | News triage, the place check and "re-plan for me" (pick one with `AI_PROVIDER`) | Paid, optional |
| Web search (Claude or OpenAI tool) | Place check: closures, hours and fee changes at the stops | About $0.01 a search, optional |

Every paid source is optional; without its key the app simply skips it. Daily caps in `worker/src/engine.ts` (`DAILY_CAPS`: 40 route calls, 60 flight calls, 60 news-triage calls, 8 place-check calls, 20 re-plans) stop a bug from running up a bill.

**Not yet seen live:** the strike list and MeteoAlarm readers were written without access to the real feeds, so they accept several shapes and skip what they can't read. Run `npm run check:free` once from a normal network before relying on them, and compare with the sites. Strikes known when the app was written are bundled in `shared/src/strikes.ts`.

## Privacy

This repository is public, so hotel names and flight numbers are not committed. They live in `shared/src/trip-private.json`, which is git-ignored. `npm install` copies `trip-private.example.json` to it if it is missing; replace it with your real file. Set `number` on each flight to turn on flight tracking.

Only the worker bundles this file (through `@trip/shared/private`). The app is built from the itinerary alone and fetches hotels and flights from `GET /api/trip-private`, which, like `/api/state`, needs a signed-in allowed email (see [Who can open the app](#4-who-can-open-the-app)) or, before that is set up, the access code. Never import `@trip/shared/private` from `app/`.

## Setup

Requires Node 20+ and a free Cloudflare account.

```bash
cd palermo-trip
npm install
npm test
```

### 1. Worker

```bash
cd worker
npx wrangler login
npx wrangler kv namespace create palermo-trip-TRIP_KV   # put the printed id in wrangler.toml
npm run vapid                                # prints a public key and a private JWK
```

Put the public key in `VAPID_PUBLIC_KEY` in `wrangler.toml`, then set the secrets:

```bash
npx wrangler secret put APP_TOKEN            # any shared code; you type it into the app once
npx wrangler secret put VAPID_PRIVATE_JWK    # the JSON line from npm run vapid
npx wrangler secret put VAPID_CONTACT        # optional, mailto:you@example.com (a secret so it stays out of git)
npx wrangler secret put ANTHROPIC_API_KEY    # optional, when AI_PROVIDER = "claude"
npx wrangler secret put OPENAI_API_KEY       # optional, when AI_PROVIDER = "openai"
npx wrangler secret put GOOGLE_MAPS_KEY      # optional, Routes API enabled
npx wrangler secret put RAPIDAPI_KEY         # optional, subscribed to AeroDataBox
npx wrangler secret put HEARTBEAT_URL        # optional, a healthchecks.io ping URL: emails when the cron stops
npm run deploy
```

For local development put the same values in `worker/.dev.vars` and run `npm run dev:worker` from `palermo-trip/`.

### 2. App

The app is a Cloudflare Pages project (`app/wrangler.toml`). It calls `/api/*` on its own address, and the Pages Function in `app/functions/api/` hands those calls to the worker through a service binding, so the app and the API share one address and one sign-in. Build with `npm run build -w app`, then deploy from `app/` with `npx wrangler pages deploy`. Locally, `npm run dev` proxies `/api` to the worker on port 8787.

Open the site, go to **הגדרות** and tap **הפעלת התראות**, then **שליחת התראה בדיקה**. Until Cloudflare Access is set up, the settings screen also asks for the `APP_TOKEN`.

**iPhone:** Web Push works only after adding the site to the home screen (Share → Add to Home Screen) and opening it from there.

### 3. Automatic deploy from main

`docs/workflows/` holds two GitHub workflows that the owner copies to `.github/workflows/` in the GitHub UI: `palermo-trip-ci.yml` (type-check, tests, lint and the simulator on every pull request and push to `main`) and `palermo-trip-deploy.yml`, which starts after that CI passes on `main`. The deploy writes the real trip file, type-checks and tests again, builds the app, then deploys the worker and the Pages project `palermo-trip-app`. A red CI deploys nothing. It can also be run by hand from the Actions tab, on `main` only. Until `worker/wrangler.toml` has a real KV id and VAPID key, the deploy stops with a message.

Repository secrets it needs (Settings → Secrets and variables → Actions). The two Cloudflare ones are shared with the Thailand app; the trip file has its own name so neither app deploys the other's hotels:

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | A Cloudflare API token with Workers Scripts: Edit, Workers KV Storage: Edit and Cloudflare Pages: Edit |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account id |
| `PALERMO_TRIP_PRIVATE_JSON` | The full contents of `shared/src/trip-private.json` |

Worker secrets (`APP_TOKEN`, `VAPID_PRIVATE_JWK`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and the optional keys) stay in Cloudflare; a deploy keeps them.

### Rolling back

The service worker takes over as soon as a new version loads (`skipWaiting`), so a deploy reaches every phone at once. If one breaks something, roll back first and fix after:

- **Worker:** `cd worker && npx wrangler deployments list`, then `npx wrangler rollback <version-id>` (with no id it goes back one version). Or in the dashboard: **Workers → palermo-trip → Deployments**, pick a version, **Rollback**. Secrets and KV data are not touched.
- **App:** **Workers & Pages → palermo-trip-app → Deployments**, open an earlier production deployment, **⋯ → Rollback to this deployment**. Phones pick it up on their next load.
- Then revert the commit on `main`, so the next deploy does not bring the problem back.

**During the trip (27.1–1.2)** merge only fixes to `main`: every merge deploys to every phone within minutes, with no way to test it there first. Keep other changes on their branches until after the trip.

### 4. Who can open the app

Cloudflare Access (Zero Trust, free up to 50 users) puts a sign-in page in front of the app: Google, or a one-time code sent by email. Only emails on the allow list get in. The list lives only in the Zero Trust dashboard, never in this repository.

1. **Zero Trust → Settings → Authentication → Login methods:** add Google (or keep "One-time PIN" alone, which needs no setup).
2. **Zero Trust → Access → Applications → Add → Self-hosted:** domain `palermo-trip-app.pages.dev`, session duration 1 month. Add a policy: Action *Allow*, Include *Emails* (or an email *List* from **My Team → Lists**). Then also add `*.palermo-trip-app.pages.dev` so preview deployments are covered.
3. From the application's **Overview**, copy the *Application Audience (AUD) Tag*; the team domain (`<team>.cloudflareaccess.com`) is shown under **Settings** as *Team domain*.
4. **Workers → palermo-trip → Settings → Variables and Secrets:** add both as type *Secret*: `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`. From then on the worker answers `/api` only for requests signed by Access, and the access code stops working.

To add someone, add their email to the policy or list; it works at once. To remove someone, delete the email and revoke their session in **Access → Users**. The worker has no `workers.dev` address (`workers_dev = false`): the only way in is through the app's address and its sign-in. Cron runs inside Cloudflare and needs no sign-in.

## Checks

- **Offline, on GitHub:** once it is added (see [Automatic deploy](#3-automatic-deploy-from-main)), `palermo-trip-ci.yml` runs `npm run typecheck`, `npm test`, `npm run lint` and `npm run sim -- --browser` on every pull request and push to `main`. None of it calls a real source or a paid API.
- **The same, locally:** `npm run check` runs type-check, tests, lint (ESLint on `worker/` and `shared/`, plus the privacy rule on `app/`) and the simulator.
- **Live, only by hand on your machine:** copy `.env.example` to `.env` and fill in the keys, then `npm run check:free` (free sources: format, plausible values, and a second independent source for each) and `npm run check:paid` (Routes, AeroDataBox, OpenAI or Claude; prints the calls and their cost and asks first). Details in [sim/README.md](sim/README.md#offline-in-ci-live-only-by-hand).

## How alerts work

- Weather alerts go out the evening before and 2 hours before the stop. A strike that touches the day's plan goes out at 10:00 the day before. Quakes, advisory changes, urgent news and flight changes go out at once.
- Quiet hours are 22:00–06:00 Italian time; non-urgent pushes wait until morning. A briefing about tomorrow goes out at 20:00.
- Each push is sent once. A push more than 2 hours late is dropped.
- Thresholds are in `shared/src/rules.ts` (`RULES`).
- Places: `shared/src/place-facts.ts` holds what can be known ahead about each stop (hours, closed days, fees, how to pay), gathered from travel guides and news. The place card shows it, and a stop planned on a closed day or outside opening hours gets an info alert in the evening briefing. The place check (`worker/src/places.ts`) searches the web for changes: once a week (Monday 06:00) for every stop before the trip, and at 06:00 and 14:00 for today's and tomorrow's stops during it, at most 5 stops and 10 searches per AI call. A finding counts only if its link came from the search; urgent ones (closed or cancelled today or tomorrow) are pushed at once.

## Notes

- Some coordinates are approximate, so navigation opens Google Maps with the street address when there is one.
- Check the Israeli embassy and emergency numbers in `shared/src/emergency.ts` before you go.
- `AI_PROVIDER` in `wrangler.toml` picks who runs news triage and re-plan: `"claude"` (default) or `"openai"`. Both use the same prompts. The models are set next to it (`CLAUDE_TRIAGE_MODEL`, `CLAUDE_REPLAN_MODEL`, `OPENAI_TRIAGE_MODEL`, `OPENAI_REPLAN_MODEL`). Claude re-plan uses server-side fallback, so it still answers if the main model is busy.
