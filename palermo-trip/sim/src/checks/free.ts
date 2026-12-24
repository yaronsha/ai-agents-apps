// npm run check:free [-- --record] [-- --skip-places]
//
// Local, by-hand check of the free (no key) sources the worker reads. Each source goes through the
// worker's own fetch and parse code (format), its values are checked for plausibility
// (correctness), and where a keyless independent source exists the two are compared
// (reliability).
// --record also saves the answers as the simulator's recordings (fixtures/*.json, meta.json).
// --skip-places skips the OpenStreetMap comparison of every stop and hospital (~1 minute).
import { readFileSync, writeFileSync } from "node:fs";
import { addDays, distanceKm, KNOWN_STRIKES, plannedStops, tripDate, type HourlyForecast, type Quake } from "@trip/shared";
import { fetchAir, fetchForecasts } from "../../../worker/src/sources/openmeteo";
import { fetchQuakes } from "../../../worker/src/sources/usgs";
import { FCDO_PAGE, fetchAdvisory } from "../../../worker/src/sources/fcdo";
import { fetchNews } from "../../../worker/src/sources/news";
import { fetchStrikes, STRIKES_FEED } from "../../../worker/src/sources/strikes";
import { fetchWarnings } from "../../../worker/src/sources/meteoalarm";
import { simTrip } from "../world";
import { FLAG_KM, verifyPlaces } from "../places";
import { Report, expect, flag, recordBodies, sleep, warnUnless } from "./common";

const RECORD = flag("record");
const FIXTURES = new URL("../../fixtures/", import.meta.url).pathname;
const UA = "palermo-trip-check github.com/yaronsha/ai-agents-apps";
const HOUR = 3_600_000;
const save = (name: string, body: unknown) =>
  writeFileSync(name, (Array.isArray(body) ? `[\n${body.map((x) => JSON.stringify(x)).join(",\n")}\n]` : JSON.stringify(body, null, 1)) + "\n");

const bodies = recordBodies();
const report = new Report("Live check: free sources");
const meta = JSON.parse(readFileSync(FIXTURES + "meta.json", "utf8"));
const now = new Date();
const today = tripDate(now);
const recorded = (key: string, file: string, body: unknown) => {
  if (!RECORD) return;
  save(FIXTURES + file, body);
  meta.sources[key] = { recordedAt: now.toISOString(), origin: "live" };
};
const skipAfter = (source: string, ...levels: Array<"correctness" | "reliability">) =>
  levels.forEach((l) => report.skip(source, l, "format check failed"));

async function getText(url: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const res = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(20_000) });
  return { status: res.status, text: await res.text() };
}

const stops = simTrip.days.flatMap(plannedStops);
const unique = stops.filter((s, i) => stops.findIndex((t) => t.lat === s.lat && t.lng === s.lng) === i);
const nearestStop = (p: { lat: number; lng: number }) => unique.reduce((a, b) => (distanceKm(a, p) <= distanceKm(b, p) ? a : b));
const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : "-");

// ---- Weather ----
const WEATHER = "weather (Open-Meteo)";
let forecasts: Record<string, HourlyForecast> = {};
if (
  await report.check(WEATHER, "format", async () => {
    forecasts = await fetchForecasts(unique, today, addDays(today, 6));
    const first = forecasts[unique[0].id];
    expect(first && first.time.length === 7 * 24, "7 days of hourly forecast per place");
    expect(first.temp.some((t) => typeof t === "number"), "numeric temperatures");
    recorded("weather", "openmeteo-forecast.json", bodies.get("api.open-meteo.com"));
    return `${unique.length} places × 7 days`;
  })
) {
  await report.check(WEATHER, "correctness", async () => {
    const bad: string[] = [];
    let lo = Infinity, hi = -Infinity;
    for (const s of unique) {
      const fc = forecasts[s.id];
      if (!fc) { bad.push(`${s.id}: missing`); continue; }
      if (fc.time.length !== 168) bad.push(`${s.id}: ${fc.time.length} hours`);
      const temps = fc.temp.filter((t): t is number => typeof t === "number");
      if (!temps.length) bad.push(`${s.id}: all temperatures null`);
      if (!fc.precip.some((p) => typeof p === "number")) bad.push(`${s.id}: all precipitation null`);
      temps.forEach((t) => ((lo = Math.min(lo, t)), (hi = Math.max(hi, t))));
      if (temps.some((t) => t < -10 || t > 45)) bad.push(`${s.id}: temperature outside -10–45 °C`);
      if (fc.precip.some((p) => typeof p === "number" && p < 0)) bad.push(`${s.id}: negative precipitation`);
    }
    expect(!bad.length, bad.slice(0, 5).join("; "));
    return `temperatures ${fmt(lo)}–${fmt(hi)} °C across ${unique.length} places, precipitation ≥ 0, 168 hours each`;
  });

  await report.check(WEATHER, "reliability", async () => {
    // MET Norway (yr.no) is an independent model; compare the next 24 hours at three stops.
    const refs = [
      { name: "Palermo", lat: 38.1157, lng: 13.3614 },
      { name: "Erice", lat: 38.037, lng: 12.5873 },
      { name: "Cefalù", lat: 38.0397, lng: 14.0239 },
    ];
    const notes: string[] = [];
    let worst = 0;
    const rainDisagree: string[] = [];
    for (const ref of refs) {
      const stop = nearestStop(ref);
      const fc = forecasts[stop.id];
      const { status, text } = await getText(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${stop.lat.toFixed(4)}&lon=${stop.lng.toFixed(4)}`);
      if (status !== 200) throw new Error(`api.met.no ${status}: ${text.slice(0, 120)}`);
      const met = JSON.parse(text) as {
        properties: { timeseries: Array<{ time: string; data: { instant: { details: { air_temperature: number } }; next_1_hours?: { details: { precipitation_amount: number } } } }> };
      };
      const metAt = new Map(met.properties.timeseries.map((t) => [Date.parse(t.time), t.data]));
      const diffs: number[] = [];
      let omRain = 0, metRain = 0;
      fc.time.forEach((t, i) => {
        const ms = Date.parse(`${t}:00+01:00`);
        if (ms < now.getTime() || ms > now.getTime() + 24 * HOUR) return;
        const m = metAt.get(ms);
        if (!m) return;
        if (typeof fc.temp[i] === "number") diffs.push(Math.abs(fc.temp[i]! - m.instant.details.air_temperature));
        omRain += fc.precip[i] ?? 0;
        metRain += m.next_1_hours?.details.precipitation_amount ?? 0;
      });
      expect(diffs.length >= 12, `${ref.name}: only ${diffs.length} matching hours with MET Norway`);
      const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      worst = Math.max(worst, mean);
      // Loosely: one says clearly wet (≥ 2 mm), the other clearly dry (< 0.5 mm).
      if ((omRain >= 2 && metRain < 0.5) || (metRain >= 2 && omRain < 0.5)) rainDisagree.push(`${ref.name} (Open-Meteo ${fmt(omRain)} mm, MET ${fmt(metRain)} mm)`);
      notes.push(`${ref.name} (${stop.id}): mean |Δt| ${fmt(mean)} °C over ${diffs.length} h, rain 24h ${fmt(omRain)} vs ${fmt(metRain)} mm`);
      await sleep(500);
    }
    const note = `vs MET Norway: ${notes.join("; ")}`;
    expect(worst <= 6, `temperatures disagree by more than 6 °C. ${note}`);
    warnUnless(worst <= 3, `temperatures disagree by more than 3 °C. ${note}`);
    warnUnless(!rainDisagree.length, `rain yes/no disagrees at ${rainDisagree.join(", ")}. ${note}`);
    return note;
  });
} else skipAfter(WEATHER, "correctness", "reliability");

// ---- Air quality ----
const AIR = "air quality (Open-Meteo)";
let air: Awaited<ReturnType<typeof fetchAir>> = {};
if (
  await report.check(AIR, "format", async () => {
    air = await fetchAir(unique, today, addDays(today, 4));
    expect(air[unique[0].id]?.pm25.some((v) => typeof v === "number"), "numeric PM2.5");
    recorded("air", "openmeteo-air.json", bodies.get("air-quality-api.open-meteo.com"));
    return `${unique.length} places × 5 days`;
  })
) {
  await report.check(AIR, "correctness", async () => {
    const bad: string[] = [];
    let hi = 0;
    for (const s of unique) {
      const v = (air[s.id]?.pm25 ?? []).filter((x): x is number => typeof x === "number");
      if (!v.length) bad.push(`${s.id}: all PM2.5 null`);
      if (v.some((x) => x < 0 || x > 1000)) bad.push(`${s.id}: PM2.5 outside 0–1000`);
      hi = Math.max(hi, ...v);
    }
    expect(!bad.length, bad.slice(0, 5).join("; "));
    return `PM2.5 within 0–1000 at every place, highest ${fmt(hi)} µg/m³`;
  });
  report.skip(AIR, "reliability", "no keyless independent source: OpenAQ v3 needs a key, WAQI's demo token is not for real use");
} else skipAfter(AIR, "correctness", "reliability");

// ---- Earthquakes ----
const QUAKES = "earthquakes (USGS)";
let quakes: Quake[] = [];
let feedGenerated = now.getTime();
if (
  await report.check(QUAKES, "format", async () => {
    quakes = await fetchQuakes();
    expect(quakes.every((q) => Number.isFinite(q.mag) && Number.isFinite(q.lat) && Number.isFinite(q.timeMs)), "magnitude, position and time on every quake");
    const body = bodies.get("earthquake.usgs.gov") as { metadata?: { generated?: number } };
    feedGenerated = body?.metadata?.generated ?? feedGenerated;
    recorded("usgs", "usgs.json", body);
    return `${quakes.length} M4.5+ quakes in the past day`;
  })
) {
  await report.check(QUAKES, "correctness", async () => {
    const bad = quakes.filter(
      (q) =>
        !Number.isFinite(q.mag) || q.mag < 4.4 || q.mag > 10 ||
        Math.abs(q.lat) > 90 || Math.abs(q.lng) > 180 ||
        q.timeMs > feedGenerated + 60_000 || q.timeMs < feedGenerated - 25 * HOUR,
    );
    expect(!bad.length, `implausible: ${bad.slice(0, 3).map((q) => `${q.id} M${q.mag} ${q.lat},${q.lng} ${new Date(q.timeMs).toISOString()}`).join("; ")}`);
    const age = (now.getTime() - feedGenerated) / 60_000;
    warnUnless(age < 30, `feed generated ${fmt(age, 0)} min ago`);
    return `magnitudes 4.5–10, valid positions, all within the feed's 24 h; feed ${fmt(age, 0)} min old`;
  });

  await report.check(QUAKES, "reliability", async () => {
    const start = new Date(now.getTime() - 24 * HOUR).toISOString().slice(0, 19);
    const { status, text } = await getText(`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minmag=4.5&starttime=${start}&limit=200`);
    if (status !== 200 && status !== 204) throw new Error(`seismicportal.eu ${status}: ${text.slice(0, 120)}`);
    const emsc = status === 204 ? [] : (JSON.parse(text) as { features: Array<{ properties: { time: string; mag: number; lat: number; lon: number; flynn_region: string } }> }).features.map((f) => ({
      timeMs: Date.parse(f.properties.time), mag: f.properties.mag, lat: f.properties.lat, lng: f.properties.lon, place: f.properties.flynn_region,
    }));
    const match = (q: { timeMs: number; lat: number; lng: number }) =>
      emsc.find((e) => Math.abs(e.timeMs - q.timeMs) <= 2 * 60_000 && distanceKm(e, q) <= 100);
    // Stay clear of the window's edge, where the two feeds' 24 hours do not line up.
    const big = quakes.filter((q) => q.mag >= 5 && q.timeMs > now.getTime() - 23 * HOUR);
    const pairs = big.map((q) => ({ q, e: match(q) }));
    const matched = pairs.filter((p) => p.e);
    const magOff = matched.filter((p) => Math.abs(p.q.mag - p.e!.mag) > 0.5);
    const maxDiff = Math.max(0, ...matched.map((p) => Math.abs(p.q.mag - p.e!.mag)));
    const nearUs = (p: { lat: number; lng: number }) => unique.some((s) => distanceKm(s, p) <= 300);
    const regional = [
      ...quakes.filter(nearUs).map((q) => `USGS M${q.mag} ${q.place} ${new Date(q.timeMs).toISOString().slice(0, 16)}Z${match(q) ? "" : " (not in EMSC)"}`),
      ...emsc.filter((e) => nearUs(e) && !quakes.some((q) => Math.abs(e.timeMs - q.timeMs) <= 2 * 60_000 && distanceKm(e, q) <= 100))
        .map((e) => `EMSC only M${e.mag} ${e.place} ${new Date(e.timeMs).toISOString().slice(0, 16)}Z`),
    ];
    const note =
      `EMSC has ${emsc.length} M4.5+; of ${big.length} USGS M5+ quakes EMSC has ${matched.length}, max mag diff ${fmt(maxDiff)}` +
      (pairs.length > matched.length ? `; missing: ${pairs.filter((p) => !p.e).map((p) => `M${p.q.mag} ${p.q.place}`).join(", ")}` : "") +
      `. Within 300 km of the route: ${regional.length ? regional.join("; ") : "none"}`;
    warnUnless(!magOff.length, `magnitudes differ by more than 0.5: ${magOff.map((p) => `${p.q.place} USGS ${p.q.mag} vs EMSC ${p.e!.mag}`).join(", ")}. ${note}`);
    warnUnless(matched.length >= Math.ceil(big.length * 0.8), `EMSC lacks some USGS M5+ quakes. ${note}`);
    return note;
  });
} else skipAfter(QUAKES, "correctness", "reliability");

// ---- UK travel advice ----
const FCDO = "travel advice (GOV.UK)";
let advisory: Awaited<ReturnType<typeof fetchAdvisory>> | undefined;
let page: Record<string, unknown> = {};
if (
  await report.check(FCDO, "format", async () => {
    advisory = await fetchAdvisory();
    expect(!Number.isNaN(Date.parse(advisory.updatedAt)), "public_updated_at");
    page = bodies.get("www.gov.uk") as Record<string, unknown>;
    // The full page is large; keep the fields the worker reads plus a few for orientation.
    const { base_path, content_id, document_type, locale, title, description, public_updated_at } = page as Record<string, string>;
    const details = page.details as { change_description?: string };
    recorded("fcdo", "fcdo.json", { base_path, content_id, document_type, locale, title, description, public_updated_at, details: { change_description: details?.change_description } });
    return `updated ${advisory.updatedAt}: ${advisory.description.slice(0, 80)}`;
  })
) {
  await report.check(FCDO, "correctness", async () => {
    expect(page.base_path === "/foreign-travel-advice/italy", `base_path is ${String(page.base_path)}`);
    expect(Date.parse(advisory!.updatedAt) <= now.getTime() + 60_000, `public_updated_at ${advisory!.updatedAt} is in the future`);
    return `base_path ${page.base_path}, updated ${advisory!.updatedAt}`;
  });
  await report.check(FCDO, "reliability", async () => {
    const { status, text } = await getText(FCDO_PAGE);
    expect(status === 200, `${FCDO_PAGE} answered ${status}`);
    expect(/Italy/.test(text), `${FCDO_PAGE} does not mention Italy`);
    const days = (now.getTime() - Date.parse(advisory!.updatedAt)) / (24 * HOUR);
    const note = `the public page answers and mentions Italy; last update ${fmt(days, 0)} days ago`;
    warnUnless(days <= 120, `stale: ${note}`);
    return note;
  });
} else skipAfter(FCDO, "correctness", "reliability");

// ---- News ----
const NEWS = "news (all feeds)";
await report.check(NEWS, "format", async () => {
  const news = await fetchNews(now);
  const newest = Math.max(...news.articles.map((a) => Date.parse(a.seendate)).filter(Number.isFinite));
  const note = `${news.articles.length} headlines from ${news.ok.join(", ")}; newest ${fmt((now.getTime() - newest) / HOUR)} h old`;
  warnUnless(!news.failed.length, `${note}. Not answering: ${news.failed.join("; ")}`);
  return note;
});

// ---- Strikes ----
const STRIKES = "strikes (MIT)";
await report.check(STRIKES, "format", async () => {
  const strikes = await fetchStrikes(today, addDays(today, 60));
  // The feed's fields were unknown when the reader was written: an empty list deserves a look.
  warnUnless(strikes.length, `the feed answered but nothing in it was read as a strike in the next 60 days. Open ${STRIKES_FEED} and compare`);
  return strikes.map((x) => `${x.date} ${x.mode}${x.from ? ` ${x.from}-${x.to}` : ""}`).join(", ");
});
await report.check(STRIKES, "reliability", async () => {
  // Known from three other sites; the ministry's list holds only the last 30 or so announcements.
  const live = await fetchStrikes(KNOWN_STRIKES[0].date, KNOWN_STRIKES[0].date);
  warnUnless(live.some((x) => x.mode === KNOWN_STRIKES[0].mode), `the known strike of ${KNOWN_STRIKES[0].date} is not in the feed (it may have dropped off the list, or been cancelled)`);
  return `the known strike of ${KNOWN_STRIKES[0].date} is in the feed`;
});

// ---- Official warnings ----
await report.check("official warnings (MeteoAlarm)", "format", async () => {
  const warnings = await fetchWarnings();
  return warnings.length ? warnings.map((w) => `${w.from} ${w.level} ${w.kind}, ${w.area}`).join("; ") : "the feed answered; no yellow or worse warning for western or northern Sicily now";
});

// ---- Coordinates ----
const PLACES = "coordinates (OSM Nominatim)";
const FAIL_KM = 2;
if (flag("skip-places")) report.skip(PLACES, "reliability", "--skip-places");
else
  await report.check(PLACES, "reliability", async () => {
    process.stdout.write("Comparing stops and hospitals with OpenStreetMap (~1 min) ");
    const results = await verifyPlaces(() => process.stdout.write("."));
    console.log();
    const found = results.filter((r) => r.km !== undefined).sort((a, b) => b.km! - a.km!);
    const missing = results.filter((r) => r.km === undefined).map((r) => r.id);
    const worst = found.slice(0, 3).map((r) => `${r.id} ${fmt(r.km!, 2)} km`).join(", ");
    const note = `${found.length} places compared, ${missing.length} not found on OSM${missing.length ? ` (${missing.join(", ")})` : ""}; farthest: ${worst}`;
    // OSM is a cross-check, not the truth (several pins are approximate; navigation uses the address): a few
    // hundred metres is usually the size of the place, so only a far miss fails.
    const list = (rs: typeof found) => rs.map((r) => `${r.id} ${fmt(r.km!, 2)} km`).join(", ");
    const far = found.filter((r) => r.km! > FAIL_KM);
    const near = found.filter((r) => r.km! > FLAG_KM && r.km! <= FAIL_KM);
    expect(!far.length, `${far.length} place(s) more than ${FAIL_KM} km from OSM: ${list(far)}. Check both points on a map (OSM may have matched another place). ${note}`);
    warnUnless(!near.length, `${near.length} place(s) ${FLAG_KM}-${FAIL_KM} km from OSM: ${list(near)}. ${note}`);
    return note;
  });

if (RECORD) {
  meta.recordedAt = now.toISOString();
  meta.origin = "live";
  save(FIXTURES + "meta.json", meta);
}

const code = report.finish("live-free.md");

if (RECORD) console.log("Recordings updated in sim/fixtures/.");
process.exit(code);
