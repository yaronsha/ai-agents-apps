# Trip simulator

סימולציה של ימי טיול: העולם החיצוני משתנה לפי תרחיש (סופה, ערפל, רוח, כביש חסום, טיסה מבוטלת), ה-worker האמיתי רץ עליו בשעון מואץ, ובודקים שההתראה הגיעה למסך ושנשלח פוש.

The worker's code is not mocked. The real `worker/src` bundle runs in workerd (Cloudflare's runtime, through Miniflare) and its cron handler is called once per 15 simulated minutes. Only the outside world is simulated: every `fetch` the worker makes lands in `src/world.ts`, which answers from recorded responses in `fixtures/`, changed by whatever the scenario has made happen by that moment. Pushes go to a fake push service that decrypts them like a phone would.

```bash
npm run sim                          # every scenario, a few seconds each
npm run sim -- road-to-krakow           # one scenario
npm run sim -- --browser             # also open the real app in Chromium (see below)
npm run sim -- storm-morskie-oko --serve  # keep the worker running at :8787 afterwards (access code: sim-token)
npm run sim -- --real-claude         # real Claude news triage instead of the scenario's answers (needs ANTHROPIC_API_KEY)
```

Each run prints the day as the travellers would live it and writes `reports/<scenario>.md`:

```
08:05  ◆ world  forecast for morskie-oko 11:00-15:00: storm
09:00  ▲ alert  [warning] סופת רעמים צפויה באגם מורסקי אוקו  (weather:morskie-oko:storm, 2027-05-24)
09:30  🔔 push   סופת רעמים צפויה באגם מורסקי אוקו | בין 11:30 ל-13:00. תוכניות ב' ליום במסך הבלת"מים.
```

followed by the scenario's checks. The command fails if any check fails.

## Scenarios

| File | Day | What happens |
| --- | --- | --- |
| `rain-scare-raft` | 23.5 | Heavy rain forecast for the raft trip that clears before its push is due: no push |
| `storm-morskie-oko` | 24.5 | The forecast turns to thunderstorms at the lake for the middle of the day |
| `fog-bachledka` | 25–26.5 | The forecast turns to fog over the treetop walk the afternoon before |
| `quake-and-advisory` | 27.5 | M5.2 quake near the ice cave (a small one and a far one are ignored), UK advice changes for both countries |
| `wind-cable-car` | 28.5 | 85 km/h gusts at Skalnaté Pleso and an orange wind warning for Poprad district |
| `road-to-krakow` | 29.5 | Traffic, an accident on the Zakopianka, then no route at all, before a timed ticket at the salt mine |
| `flight-home` | 31.5–1.6 | Gate change, 90-minute delay, cancellation of the flight home |

A scenario is a JSON file in `scenarios/`: a time window, `events` (what the world does and when) and `expect` (what the app must do). The event and check types are documented in `src/scenario.ts`. Times are local time in Poland and Slovakia. Stop and drive ids come from `shared/src/itinerary.ts`; flight ids from `trip-private.sim.json`.

```json
{ "at": "2027-05-24T08:05", "weather": { "stops": ["morskie-oko"], "from": "2027-05-24T10:00", "to": "2027-05-24T15:00", "preset": "storm" } }
{ "at": "2027-05-29T07:40", "traffic": { "drive": "d29-wieliczka", "closed": true } }
{ "at": "2027-06-01T11:40", "flight": { "flight": "ret", "status": "Canceled" } }
{ "at": "2027-05-27T09:20", "quake": { "mag": 5.2, "nearStop": "dobsinska", "km": 90, "place": "Slovakia" } }
{ "at": "2027-05-29T06:40", "news": { "title": "...", "domain": "radiokrakow.pl", "triage": { "severity": "urgent", "affectedDate": "2027-05-29", "titleHe": "...", "bodyHe": "..." } } }
```

Weather presets: `storm`, `heavy-rain`, `cold`, `fog`, `wind`, `smoke`, `clear`.

By default a scenario runs on a calm baseline: the recorded temperatures, clouds and air, without the recorded rain and storms, so only the scenario's own events trigger weather warnings. `"baseline": "recorded"` plays the recorded week as it was.

## In the browser

`--browser` builds the app (production build, service worker included), opens it in headless Chromium at phone size with the clock set to the end of the scenario, and checks that the scenario's `screen` texts are on the alerts screen. Then it hands every push the worker sent to the app's service worker, the way the phone's push service would, and checks each one became a notification. Screenshots of the alerts and today screens go to `reports/`. The browser may reach only the app and the simulated worker; every other host (map tiles included) is blocked.

## Offline in CI, live only by hand

Everything above is offline: the worker's requests are answered from `fixtures/`, the browser check blocks outside hosts, and the unit tests block `fetch`. `.github/workflows/poland-slovakia-trip-ci.yml` runs it (type-check, `npm test`, `npm run sim -- --browser`) on every pull request and push to `main`. No workflow calls a real source.

Checks against the real sources run only on your machine, from `poland-slovakia-trip/`:

```bash
npm run check:free                   # free sources, no keys
npm run check:free -- --record       # the same, and save the answers as the new fixtures
npm run check:paid                   # paid sources with a key in .env; shows the calls and cost, asks first
npm run check:live                   # both
```

Keys go in `poland-slovakia-trip/.env` (git-ignored; copy `.env.example`). A paid source without its key is skipped. Each source is checked on three levels: **format** (the worker's own fetch and parse code accepts the answer), **correctness** (plausible values: ranges, recency, known statuses) and **reliability** (an independent second source agrees, for example USGS against EMSC and Open-Meteo against MET Norway, or the AI flags planted headlines with a known answer). Results go to `reports/live-free.md` and `reports/live-paid.md`.

`fixtures/` holds one response per source, in that API's exact format. `fixtures/meta.json` says for each source whether it is a real recording (`live`) or a starter file (`seed`, written by `src/seed.ts` from the API documentation with typical late-May values). `--record` rewrites the free sources' fixtures; weather is recorded for the coming week at every stop and replayed onto the trip days. Commit the new fixtures yourself after `npm run sim` passes on them.

The simulator uses `trip-private.sim.json`, made-up hotels and flight numbers, never the real private file.

## Notes

- Miniflare 4 is used for its stable API. Its own workerd is older than the worker's `compatibility_date`, so `package.json` overrides it with the workerd that wrangler uses.
- The only change the simulator needed in the worker is that the cron handler uses the cron's `scheduledTime` instead of the clock, which is the same thing in production.
