// The simulated outside world. Every request the worker makes to the internet lands here and is
// answered from recorded responses (fixtures/), changed by whatever the scenario has made happen
// by the simulated time. The worker's own code parses these exactly as it parses the real thing.
import { readFileSync } from "node:fs";
import { placeOf, plannedStops, publicTrip, withPrivate, type Trip, type TripPrivate } from "@trip/shared";
import type { Scenario, ScenarioEvent, WeatherPreset } from "./scenario";
import { tripLocal } from "./scenario";
import { FakePushService } from "./push";

const FIXTURES = new URL("../fixtures/", import.meta.url).pathname;
const fixture = <T>(name: string): T => JSON.parse(readFileSync(FIXTURES + name, "utf8")) as T;

export const simPrivate = JSON.parse(readFileSync(new URL("../trip-private.sim.json", import.meta.url), "utf8")) as TripPrivate;
export const simTrip: Trip = withPrivate(publicTrip, simPrivate);

interface Meta {
  recordedAt: string;
  origin: "seed" | "live";
  /** Per source: when it was recorded and whether it is a real response or built from the API docs. */
  sources: Record<string, { recordedAt: string; origin: "seed" | "live" }>;
}

type Hourly = Record<string, Array<number | string | null>> & { time: string[] };
interface MeteoLocation {
  latitude: number;
  longitude: number;
  hourly: Hourly;
  [k: string]: unknown;
}

const DAY = 86_400_000;
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};
const near = <T extends { lat: number; lng: number }>(list: T[], p: { lat: number; lng: number }) =>
  list.reduce((best, x) => (km(x, p) < km(best, p) ? x : best));

/**
 * A "calm" baseline takes the recorded week's temperatures and air as they are but removes
 * its rain and storms, so the only bad weather in a scenario is what the scenario adds. The
 * recordings come from whatever season `check:free --record` ran in; whatever weather that was should not leak into a
 * scenario's checks.
 */
const CALM: Record<string, (v: number) => number> = {
  weather_code: (v) => Math.min(v, 3),
  precipitation_probability: (v) => Math.min(v, 30),
  precipitation: () => 0,
  wind_gusts_10m: (v) => Math.min(v, 35),
};

const PRESETS: Record<WeatherPreset, Record<string, number>> = {
  storm: { weather_code: 95, precipitation_probability: 90, precipitation: 6, wind_gusts_10m: 85 },
  "heavy-rain": { weather_code: 65, precipitation_probability: 85, precipitation: 4 },
  gale: { wind_gusts_10m: 85 },
  fog: { weather_code: 45 },
  cold: { temperature_2m: 2 },
  dust: { pm2_5: 130 },
  clear: { weather_code: 1, precipitation_probability: 5, precipitation: 0, wind_gusts_10m: 20 },
};

export interface WorldLogEntry {
  at: Date;
  source: string;
  detail?: string;
}

export class World {
  now = new Date(0);
  readonly calls: WorldLogEntry[] = [];
  readonly unexpected: string[] = [];
  readonly push = new FakePushService(() => this.now);
  readonly meta = fixture<Meta>("meta.json");
  private forecast = fixture<MeteoLocation[]>("openmeteo-forecast.json");
  private air = fixture<MeteoLocation[]>("openmeteo-air.json");
  private quakes = fixture<{ features: Array<{ id: string; properties: { time: number }; [k: string]: unknown }> }>("usgs.json");
  private advisory = fixture<{ public_updated_at: string; details?: { change_description?: string }; [k: string]: unknown }>("fcdo.json");
  private routes = fixture<Record<string, { routes?: Array<{ duration: string; staticDuration: string }> }>>("routes.json");
  private flights = fixture<Record<string, Array<Record<string, any>>>>("aerodatabox.json");
  private stops = simTrip.days.flatMap(plannedStops);

  constructor(
    private scenario: Scenario,
    private opts: { realClaudeKey?: string } = {},
  ) {}

  /** Scenario events that have happened by now, in order. */
  private happened<K extends string>(key: K): Array<Extract<ScenarioEvent, Record<K, unknown>>> {
    return this.scenario.events.filter((e) => key in e && tripLocal(e.at) <= this.now) as never;
  }

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const rss = (items: Array<{ title: string; url: string; at: Date; description?: string }>) =>
      new Response(
        `<?xml version="1.0"?><rss version="2.0"><channel>${items
          .map((a) => `<item><title>${esc(a.title)}</title><link>${esc(a.url)}</link><description>${esc(a.description ?? "")}</description><pubDate>${a.at.toUTCString()}</pubDate></item>`)
          .join("")}</channel></rss>`,
        { headers: { "Content-Type": "application/rss+xml" } },
      );
    const log = (source: string, detail?: string) => this.calls.push({ at: this.now, source, detail });

    switch (url.host) {
      case "api.open-meteo.com":
        log("weather");
        return json(this.meteo(url, this.forecast));
      case "air-quality-api.open-meteo.com":
        log("air");
        return json(this.meteo(url, this.air));
      case "earthquake.usgs.gov":
        log("quakes");
        return json(this.quakeFeed());
      case "www.gov.uk":
        log("advisory");
        return json(this.advisoryPage());
      // The news check reads RSS feeds; the scenario's headlines come from Bing's Italian search, and
      // every other feed answers with nothing new.
      case "www.bing.com":
        if (url.searchParams.get("setmkt") === "it-IT" && !url.searchParams.get("q")?.startsWith("sciopero")) {
          log("news");
          return rss(this.articles());
        }
        return rss([]);
      case "www.palermotoday.it":
      case "news.google.com":
        return rss([]);
      case "scioperi.mit.gov.it":
        log("strikes");
        return rss(
          this.happened("strike").map((e) => ({ title: e.strike.title, description: e.strike.description, url: "https://scioperi.mit.gov.it/mit2/public/scioperi", at: tripLocal(e.at) })),
        );
      case "feeds.meteoalarm.org":
        log("official");
        return json({ warnings: this.happened("official").map((e) => warning(e.official)) });
      case "routes.googleapis.com": {
        const body = (await req.json()) as { origin: Waypoint; destination: Waypoint };
        const { id, reply } = this.route(body);
        log("routes", id);
        return json(reply);
      }
      case "aerodatabox.p.rapidapi.com": {
        const [, , , number, date] = url.pathname.split("/");
        log("flights", number);
        const list = this.flight(decodeURIComponent(number), date);
        return list ? json(list) : new Response(null, { status: 204 });
      }
      case "api.anthropic.com":
        log("claude", this.opts.realClaudeKey ? "real" : "simulated");
        return this.claude(req);
      case "push.sim":
        return this.push.receive(req);
    }
    this.unexpected.push(`${req.method} ${url.origin}${url.pathname}`);
    return json({ error: `the simulator has no answer for ${url.host}` }, 502);
  }

  // Open-Meteo: the recorded hours of the nearest recorded place, laid onto the requested dates.
  private meteo(url: URL, recorded: MeteoLocation[]) {
    const lats = url.searchParams.get("latitude")!.split(",").map(Number);
    const lngs = url.searchParams.get("longitude")!.split(",").map(Number);
    const start = url.searchParams.get("start_date")!;
    const end = url.searchParams.get("end_date")!;
    const vars = url.searchParams.get("hourly")!.split(",");
    const recordedDays = recorded[0].hourly.time.length / 24;
    const out = lats.map((lat, i) => {
      const p = { lat, lng: lngs[i] };
      const src = near(recorded.map((r) => ({ ...r, lat: r.latitude, lng: r.longitude })), p);
      const here = new Set(this.stops.filter((s) => km(s, p) < 0.1).map((s) => s.id));
      const hourly: Hourly = { time: [] };
      for (const v of vars) hourly[v] = [];
      for (let d = Date.parse(`${start}T00:00:00Z`), n = 0; d <= Date.parse(`${end}T00:00:00Z`); d += DAY, n++) {
        const date = new Date(d).toISOString().slice(0, 10);
        const day = Math.round((d - Date.parse(`${publicTrip.startDate}T00:00:00Z`)) / DAY);
        const from = (((day % recordedDays) + recordedDays) % recordedDays) * 24;
        for (let h = 0; h < 24; h++) {
          const time = `${date}T${String(h).padStart(2, "0")}:00`;
          hourly.time.push(time);
          for (const v of vars) {
            const raw = (src.hourly[v]?.[from + h] as number | null) ?? null;
            const calm = this.scenario.baseline !== "recorded" && CALM[v];
            hourly[v].push(raw !== null && calm ? calm(raw) : raw);
          }
          // What the scenario has done to this stop's forecast so far.
          for (const e of this.happened("weather")) {
            if (!e.weather.stops.some((id) => here.has(id)) || time < e.weather.from.slice(0, 13) || time >= e.weather.to) continue;
            for (const [k, val] of Object.entries(PRESETS[e.weather.preset])) {
              if (!vars.includes(k)) continue;
              const arr = hourly[k];
              arr[arr.length - 1] = k === "temperature_2m" ? Math.min(Number(arr[arr.length - 1] ?? val), val) : val;
            }
          }
        }
      }
      return { latitude: src.latitude, longitude: src.longitude, timezone: "Europe/Rome", hourly };
    });
    return out.length === 1 ? out[0] : out;
  }

  // USGS: the recorded quakes keep their age relative to now; scenario quakes appear at their time.
  private quakeFeed() {
    const recordedAt = Date.parse(this.meta.sources.usgs.recordedAt);
    const base = this.quakes.features.map((f) => ({ ...f, properties: { ...f.properties, time: this.now.getTime() - (recordedAt - f.properties.time) } }));
    const extra = this.happened("quake")
      .filter((e) => this.now.getTime() - tripLocal(e.at).getTime() < DAY)
      .map((e, i) => {
        const stop = this.stops.find((s) => s.id === e.quake.nearStop)!;
        const lng = stop.lng + e.quake.km / (111.32 * Math.cos((stop.lat * Math.PI) / 180));
        return {
          type: "Feature",
          id: `sim${i}${e.at.replace(/\D/g, "")}`,
          properties: { mag: e.quake.mag, place: e.quake.place, time: tripLocal(e.at).getTime(), url: "https://earthquake.usgs.gov/earthquakes/eventpage/sim" },
          geometry: { type: "Point", coordinates: [lng, stop.lat, 10] },
        };
      });
    return { ...this.quakes, features: [...extra, ...base] };
  }

  private advisoryPage() {
    const last = this.happened("advisory").at(-1);
    if (!last) return this.advisory;
    return {
      ...this.advisory,
      public_updated_at: tripLocal(last.at).toISOString(),
      details: { ...this.advisory.details, change_description: last.advisory.description },
    };
  }

  private articles() {
    const ago = (h: number) => new Date(this.now.getTime() - h * 3_600_000);
    const noise = ["Palermo calcio, la probabile formazione", "Cefalù, inaugurata la mostra di ceramiche"].map((title, i) => ({ title, url: `https://www.example-news.com/${i}`, at: ago(3) }));
    const fresh = this.happened("news")
      .filter((e) => this.now.getTime() - tripLocal(e.at).getTime() < DAY)
      .map((e) => ({ title: e.news.title, url: `https://${e.news.domain}/sim/${encodeURIComponent(e.news.title.toLowerCase().replace(/\W+/g, "-"))}`, at: tripLocal(e.at) }));
    return [...fresh, ...noise];
  }

  private route(body: { origin: Waypoint; destination: Waypoint }) {
    const from = latLng(body.origin);
    const to = latLng(body.destination);
    const drive = simTrip.days
      .flatMap((d) => d.drives)
      .find((dr) => {
        const a = placeOf(simTrip, dr.fromId);
        const b = placeOf(simTrip, dr.toId);
        return a && b && km(a, from) < 0.05 && km(b, to) < 0.05;
      });
    if (!drive) return { id: "unknown", reply: { routes: [{ duration: `${Math.round(km(from, to) * 80)}s`, staticDuration: `${Math.round(km(from, to) * 80)}s` }] } };
    const base = this.routes[drive.id] ?? { routes: [] };
    const traffic = this.happened("traffic").filter((e) => e.traffic.drive === drive.id).at(-1)?.traffic;
    if (traffic?.closed) return { id: drive.id, reply: {} };
    const r = base.routes?.[0];
    if (!r || !traffic?.slowerPct) return { id: drive.id, reply: base };
    const stat = Number(r.staticDuration.replace("s", ""));
    return { id: drive.id, reply: { routes: [{ ...r, duration: `${Math.round(stat * (1 + traffic.slowerPct / 100))}s` }] } };
  }

  private flight(number: string, date: string) {
    const flight = simPrivate.flights.find((f) => f.number === number);
    const recorded = flight && this.flights[flight.id];
    if (!flight || !recorded || flight.departLocal?.slice(0, 10) !== date) return null;
    const change = Object.assign({}, ...this.happened("flight").filter((e) => e.flight.flight === flight.id).map((e) => e.flight)) as {
      status?: string;
      delayMin?: number;
      gate?: string;
    };
    return recorded.map((f) => {
      const dep = { ...f.departure };
      if (change.delayMin) {
        const sched = Date.parse(String(dep.scheduledTime.utc).replace(" ", "T").replace(/Z?$/, "Z"));
        const revised = new Date(sched + change.delayMin * 60_000).toISOString();
        dep.revisedTime = { utc: `${revised.slice(0, 10)} ${revised.slice(11, 16)}Z`, local: dep.scheduledTime.local };
      }
      if (change.gate) dep.gate = change.gate;
      return { ...f, status: change.status ?? f.status, departure: dep };
    });
  }

  // Claude news triage: the scenario says what each of its headlines means; everything else is noise.
  private async claude(req: Request): Promise<Response> {
    if (this.opts.realClaudeKey) {
      const headers = new Headers(req.headers);
      headers.set("x-api-key", this.opts.realClaudeKey);
      return fetch("https://api.anthropic.com" + new URL(req.url).pathname, { method: req.method, headers, body: await req.text() });
    }
    const body = (await req.json()) as { model: string; system?: string; messages: Array<{ content: string }> };
    const prompt = body.messages[0].content;
    // Travel advice translation: the scenario's Hebrew text for that change note.
    if (body.system?.includes("travel advice")) {
      const adv = this.scenario.events.flatMap((e) => ("advisory" in e ? [e.advisory] : [])).find((a) => a.description === prompt);
      return this.claudeText(body.model, adv?.descriptionHe ?? `(תרגום מדומה) ${prompt}`, prompt.length);
    }
    const headlines = [...prompt.matchAll(/^(\d+)\. \[[^\]]*\] (.*)$/gm)].map((m) => ({ index: Number(m[1]), title: m[2] }));
    const news = this.scenario.events.flatMap((e) => ("news" in e ? [e.news] : []));
    const items = headlines.map(({ index, title }) => {
      const t = news.find((n) => n.title === title)?.triage;
      return t
        ? { index, relevant: true, ...t }
        : { index, relevant: false, severity: "info", affectedDate: "", titleHe: "", bodyHe: "" };
    });
    return this.claudeText(body.model, JSON.stringify({ items }), prompt.length, 40 * items.length);
  }

  private claudeText(model: string, text: string, promptChars: number, outputTokens = Math.ceil(text.length / 4)): Response {
    return new Response(
      JSON.stringify({
        id: `msg_sim_${this.calls.length}`,
        type: "message",
        role: "assistant",
        model,
        content: [{ type: "text", text }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: Math.ceil(promptChars / 4), output_tokens: outputTokens },
      }),
      { headers: { "Content-Type": "application/json", "request-id": "req_sim" } },
    );
  }
}

type Waypoint = { location: { latLng: { latitude: number; longitude: number } } };
const latLng = (w: Waypoint) => ({ lat: w.location.latLng.latitude, lng: w.location.latLng.longitude });

/** One CAP alert as MeteoAlarm's JSON gives it, by its documented fields (not a recording). */
function warning(w: { event: string; level: string; area: string; from: string; to: string }) {
  return {
    alert: {
      msgType: "Alert",
      info: [
        {
          language: "en",
          event: w.event,
          onset: tripLocal(w.from).toISOString(),
          expires: tripLocal(w.to).toISOString(),
          area: [{ areaDesc: w.area }],
          parameter: [{ valueName: "awareness_level", value: `3; ${w.level}; Severe` }],
        },
      ],
    },
  };
}
