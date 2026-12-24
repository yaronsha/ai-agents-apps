# Trip simulator

סימולציה של ימי טיול: העולם החיצוני משתנה לפי תרחיש (סופה, שביתה, טיסה מבוטלת, חדשות), ה-worker האמיתי רץ עליו בשעון מואץ, ובודקים שההתראה הגיעה למסך ושנשלח פוש.

The worker's code is not mocked. The real `worker/src` bundle runs in workerd (Cloudflare's runtime, through Miniflare) and its cron handler is called once per 15 simulated minutes. Only the outside world is simulated: every `fetch` the worker makes lands in `src/world.ts`, which answers from recorded responses in `fixtures/`, changed by whatever the scenario has made happen by that moment. Pushes go to a fake push service that decrypts them like a phone would.

```bash
npm run sim                          # every scenario, a few seconds each
npm run sim -- train-strike          # one scenario
npm run sim -- --browser             # also open the real app in Chromium (see below)
npm run sim -- storm-erice --serve        # keep the worker running at :8787 afterwards (access code: sim-token)
npm run sim -- --real-claude         # real Claude news triage instead of the scenario's answers (needs ANTHROPIC_API_KEY)
```

Each run prints the day as the travellers would live it and writes `reports/<scenario>.md`:

```
11:00  ◆ world   ...
11:00  ▲ alert   [warning] רוח חזקה באריצ'ה ...  (wind:erice, 2027-01-30)
09:45  🔔 push    רוח חזקה באריצ'ה ...
```

followed by the scenario's checks. The command fails if any check fails.

## Scenarios

| File | Day | What happens |
| --- | --- | --- |
| `storm-erice` | 29–30.1 | Gale in Erice and at the salt pans, with an official orange warning; a warning for the island's east is ignored |
| `sunday-rain-switch` | 30–31.1 | Rain over Cefalù; the travellers switch from plan A to plan C, and the alerts follow |
| `train-strike` | 29–31.1 | Friday's known strike is a note; a new rail strike for Sunday is a warning with one push |
| `flight-home` | 1.2 | Gate change, slow road, 90-minute delay, cancellation |
| `quake-and-news` | 28.1 | M4.9 quake (a far one is ignored), UK advice changes, the Teatro Massimo is closed |
| `before-the-trip` | 3.1 | Preparations are pushed on their date, except the one already ticked off |

A scenario is a JSON file in `scenarios/`: a time window, `events` (what the world does and when) and `expect` (what the app must do). The event and check types are documented in `src/scenario.ts`. Times are Italian local time. Stop and drive ids come from `shared/src/itinerary.ts`; flight ids from `trip-private.sim.json`.

```json
{ "at": "2027-01-29T11:00", "weather": { "stops": ["erice", "salt-pans"], "from": "2027-01-30T09:00", "to": "2027-01-30T18:00", "preset": "gale" } }
{ "at": "2027-01-30T20:30", "choice": { "key": "2027-01-31", "value": "c" } }
{ "at": "2027-02-01T11:10", "traffic": { "drive": "d01-airport", "closed": true } }
{ "at": "2027-02-01T13:30", "flight": { "flight": "ret", "status": "Canceled" } }
{ "at": "2027-01-28T09:20", "quake": { "mag": 4.9, "nearStop": "teatro-massimo", "km": 60, "place": "Tyrrhenian Sea" } }
{ "at": "2027-01-28T10:05", "advisory": { "description": "..." } }
```

`strike`, `official` (a MeteoAlarm warning) and `news` events work the same way; see `src/scenario.ts`.

Weather presets: `storm`, `heavy-rain`, `cold`, `smoke`, `clear`.

By default a scenario runs on a calm baseline: the recorded temperatures, clouds and air, without the recorded rain and storms, so only the scenario's own events trigger weather warnings. `"baseline": "recorded"` plays the recorded week as it was.

## In the browser

`--browser` builds the app (production build, service worker included), opens it in headless Chromium at phone size with the clock set to the end of the scenario, and checks that the scenario's `screen` texts are on the alerts screen. Then it hands every push the worker sent to the app's service worker, the way the phone's push service would, and checks each one became a notification. Screenshots of the alerts and today screens go to `reports/`. The browser may reach only the app and the simulated worker; every other host (map tiles included) is blocked.

## Offline in CI, live only by hand

Everything above is offline: the worker's requests are answered from `fixtures/`, the browser check blocks outside hosts, and the unit tests block `fetch`. The CI workflow in `docs/workflows/` runs it (type-check, `npm test`, `npm run sim -- --browser`) on every pull request and push to `main`. No workflow calls a real source.

Checks against the real sources run only on your machine, from `palermo-trip/`:

```bash
npm run check:free                   # free sources, no keys
npm run check:free -- --record       # the same, and save the answers as the new fixtures
npm run check:paid                   # paid sources with a key in .env; shows the calls and cost, asks first
npm run check:live                   # both
```

Keys go in `palermo-trip/.env` (git-ignored; copy `.env.example`). A paid source without its key is skipped. Each source is checked on three levels: **format** (the worker's own fetch and parse code accepts the answer), **correctness** (plausible values: ranges, recency, known statuses) and **reliability** (an independent second source agrees, for example USGS against EMSC and Open-Meteo against MET Norway, or the AI flags planted headlines with a known answer). Results go to `reports/live-free.md` and `reports/live-paid.md`.

`fixtures/` holds one response per source, in that API's exact format. `fixtures/meta.json` says for each source whether it is a real recording (`live`) or a starter file (`seed`, written by `src/seed.ts` from the API documentation with typical late-January values). `--record` rewrites the free sources' fixtures; weather is recorded for the coming week at every stop and replayed onto the trip days. Commit the new fixtures yourself after `npm run sim` passes on them.

The simulator uses `trip-private.sim.json`, made-up hotels and flight numbers, never the real private file.

## Notes

- Miniflare 4 is used for its stable API. Its own workerd is older than the worker's `compatibility_date`, so `package.json` overrides it with the workerd that wrangler uses.
- The only change the simulator needed in the worker is that the cron handler uses the cron's `scheduledTime` instead of the clock, which is the same thing in production.
