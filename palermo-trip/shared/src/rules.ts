// Turns raw readings into alerts, and decides when each alert becomes a push.
// Pure functions: the worker feeds them data, the tests feed them fixtures.
import type { Choices, Day, DayStatus, Drive, Flight, Severity, Stop, StopForecast, Trip, TripAlert } from "./types";
import { addDays, addHours, deferPastQuiet, hhmm, localAt, tripDate, tripLocal } from "./time";
import { distanceKm, placeOf } from "./trip";
import { placeFacts } from "./place-facts";

export const RULES = {
  rainProbPct: 60,
  /** Over the whole stop: enough to soak someone walking a town for two hours. */
  rainMm: 3,
  thunderCode: 95,
  /** Gusts from here on make the salt pans, a sea front and above all Erice (750 m) unpleasant or unsafe. */
  gustKmh: 60,
  /** WMO codes for fog and rime fog. */
  fogCodes: [45, 48] as readonly number[],
  /** Palermo's evenings are 8 to 10 degrees, which everyone packs for; below this is news. */
  coldC: 6,
  pm25: 50,
  quakeMag: 4.5,
  quakeKm: 150,
  quakeMaxAgeHours: 3,
  trafficRatio: 1.3,
  flightDelayMin: 30,
  /** A push whose time passed more than this long ago is dropped instead of sent late. */
  staleHours: 2,
} as const;

export interface HourlyForecast {
  /** Italian local times, "YYYY-MM-DDTHH:mm". */
  time: string[];
  precipProb: Array<number | null>;
  precip: Array<number | null>;
  code: Array<number | null>;
  temp: Array<number | null>;
  gust?: Array<number | null>;
}

export interface HourlyAir {
  time: string[];
  pm25: Array<number | null>;
}

function hoursIn(stop: Pick<Stop, "start" | "end">, times: string[]): number[] {
  const from = stop.start.slice(0, 13);
  const to = stop.end;
  const idx: number[] = [];
  times.forEach((t, i) => {
    if (t.slice(0, 13) >= from && t <= to) idx.push(i);
  });
  return idx;
}

/**
 * "ב" or "ל" joined to a place's name: the part before a comma, and without the "ה" that the letter
 * swallows ("העיר העתיקה" gives "בעיר העתיקה"). Only the words below start with a definite article.
 */
export function withPrefix(letter: "ב" | "ל", nameHe: string): string {
  const name = nameHe.split(/[,:]/)[0];
  return letter + (/^ה(עיר|מקדש|מוזיאון|מלון|יעד)(\s|$)/.test(name) ? name.slice(1) : name);
}

const nums = (xs: Array<number | null | undefined>) => xs.filter((x): x is number => typeof x === "number");
const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
const min = (xs: number[]) => (xs.length ? Math.min(...xs) : null);

export function summarizeStop(stop: Stop, fc?: HourlyForecast, air?: HourlyAir): StopForecast {
  const idx = fc ? hoursIn(stop, fc.time) : [];
  const pick = (arr?: Array<number | null>) => nums(idx.map((i) => arr?.[i]));
  const airIdx = air ? hoursIn(stop, air.time) : [];
  const rain = pick(fc?.precip);
  return {
    stopId: stop.id,
    maxRainProb: max(pick(fc?.precipProb)),
    rainMm: rain.length ? Math.round(rain.reduce((a, b) => a + b, 0) * 10) / 10 : null,
    tempMin: min(pick(fc?.temp)),
    tempMax: max(pick(fc?.temp)),
    thunder: pick(fc?.code).some((c) => c >= RULES.thunderCode),
    pm25Max: max(nums(airIdx.map((i) => air?.pm25[i]))),
    gustMax: max(pick(fc?.gust)),
    fog: pick(fc?.code).some((c) => RULES.fogCodes.includes(c)),
  };
}

/**
 * A push 2 hours before the stop, moved out of quiet hours. The night before is covered by the
 * 20:00 briefing (these alerts are digest alerts), so there is no separate evening push. A push
 * that quiet hours would move past the day's first departure is dropped: by then they are on the road.
 */
export function warningPushes(day: Day, start: Date): string[] {
  const wanted = addHours(start, -2);
  const at = deferPastQuiet(wanted);
  const departAt = day.drives[0]?.departAt;
  if (at.getTime() !== wanted.getTime() && departAt && at.getTime() > tripLocal(departAt).getTime()) return [];
  return [at.toISOString()];
}

export function weatherAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  const out: TripAlert[] = [];
  for (const stop of day.stops) {
    const s = summaries[stop.id];
    if (!stop.outdoor || !s) continue;
    const wet = (s.maxRainProb ?? 0) >= RULES.rainProbPct && (s.rainMm ?? 0) >= RULES.rainMm;
    if (!s.thunder && !wet) continue;
    const what = s.thunder ? "סופת רעמים צפויה" : `גשם (${s.maxRainProb}%, כ-${s.rainMm} מ"מ) צפוי`;
    out.push({
      id: `weather:${stop.id}:${s.thunder ? "storm" : "rain"}`,
      category: "weather",
      severity: "warning",
      date: day.date,
      stopId: stop.id,
      titleHe: `${what} ${withPrefix("ב", stop.nameHe)}`,
      // The day's Plan B lines are about particular stops; quoting the first one would send
      // the wrong place's advice. The alerts screen lists them all.
      bodyHe: `בין ${hhmm(stop.start)} ל-${hhmm(stop.end)}.${day.planB.length ? " תוכניות ב' ליום במסך הבלת\"מים." : ""}`,
      pushAt: warningPushes(day, tripLocal(stop.start)),
      digest: true,
    });
  }
  return out;
}

/** Strong gusts at outdoor stops, and fog where the view is the point of going (highland stops). */
export function windAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  const out: TripAlert[] = [];
  for (const stop of day.stops) {
    const s = summaries[stop.id];
    if (!stop.outdoor || !s) continue;
    if ((s.gustMax ?? 0) >= RULES.gustKmh) {
      out.push({
        id: `wind:${stop.id}`,
        category: "wind",
        severity: "warning",
        date: day.date,
        stopId: stop.id,
        titleHe: `רוח חזקה ${withPrefix("ב", stop.nameHe)}, משבים עד ${Math.round(s.gustMax!)} קמ"ש`,
        bodyHe: "מעיל אטום לרוח, ולהתרחק משפת הים וממרפסות פתוחות.",
        pushAt: warningPushes(day, tripLocal(stop.start)),
        digest: true,
      });
    }
    if (stop.highland && s.fog) {
      out.push({
        id: `fog:${stop.id}`,
        category: "weather",
        severity: "info",
        date: day.date,
        stopId: stop.id,
        titleHe: `ערפל צפוי ${withPrefix("ב", stop.nameHe)}`,
        bodyHe: "הנוף עלול להיות מוסתר והאבנים חלקלקות. הסמטאות והקונדיטוריות שוות גם ככה.",
        pushAt: [],
        digest: true,
      });
    }
  }
  return out;
}

export function coldAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  return day.stops
    .filter((s) => s.outdoor && (summaries[s.id]?.tempMin ?? 99) < RULES.coldC)
    .map((s) => ({
      id: `cold:${s.id}`,
      category: "cold" as const,
      severity: "info" as const,
      date: day.date,
      stopId: s.id,
      titleHe: `קר ${withPrefix("ב", s.nameHe)}: עד ${Math.round(summaries[s.id].tempMin!)} מעלות`,
      bodyHe: "להוסיף שכבה, כובע וצעיף.",
      pushAt: [],
      digest: true,
    }));
}

export function airAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  return day.stops
    .filter((s) => (summaries[s.id]?.pm25Max ?? 0) > RULES.pm25)
    .map((s) => ({
      id: `air:${s.id}`,
      category: "air" as const,
      severity: "info" as const,
      date: day.date,
      stopId: s.id,
      titleHe: `איכות אוויר ירודה ${withPrefix("ב", s.nameHe)}`,
      bodyHe: `PM2.5 עד ${Math.round(summaries[s.id].pm25Max!)} מק"ג/מ"ק. כדאי מסכה, ופחות מאמץ בחוץ.`,
      pushAt: [],
      digest: true,
    }));
}

export interface Quake {
  id: string;
  mag: number;
  lat: number;
  lng: number;
  timeMs: number;
  place: string;
  url: string;
}

export function quakeAlerts(trip: Trip, quakes: Quake[], now: Date): TripAlert[] {
  const today = tripDate(now);
  const day = trip.days.find((d) => d.date === today);
  if (!day) return [];
  const points = [...day.stops, ...(day.lodgingId ? [placeOf(trip, `lodging:${day.lodgingId}`)!] : [])].filter(Boolean);
  return quakes
    .filter((q) => q.mag >= RULES.quakeMag && now.getTime() - q.timeMs <= RULES.quakeMaxAgeHours * 3_600_000)
    .flatMap((q) => {
      const km = Math.min(...points.map((p) => distanceKm(p, q)));
      if (km > RULES.quakeKm) return [];
      return [
        {
          id: `quake:${q.id}`,
          category: "quake" as const,
          severity: "urgent" as const,
          date: today,
          titleHe: `רעידת אדמה בעוצמה ${q.mag.toFixed(1)}, כ-${Math.round(km)} ק"מ מכם`,
          bodyHe: `${q.place}. להתרחק ממבנים פגועים ומהחוף, לבדוק שכולם בסדר, ולעקוב אחרי הודעות מקומיות.`,
          url: q.url,
          pushAt: [now.toISOString()],
          digest: false,
        },
      ];
    });
}

export type RouteReading = { durationSec: number; staticSec: number } | { noRoute: true };

export function routeAlert(trip: Trip, drive: Drive, date: string, reading: RouteReading, now: Date): TripAlert | null {
  const to = placeOf(trip, drive.toId);
  const toName = to?.nameHe ?? "היעד";
  if ("noRoute" in reading) {
    return {
      id: `road:${drive.id}:noroute`,
      category: "road",
      severity: "urgent",
      date,
      titleHe: `לא נמצא מסלול נסיעה ${withPrefix("ל", toName)}`,
      bodyHe: "ייתכן שהכביש חסום. כדאי לבדוק במפות או עם הנהג לפני היציאה.",
      pushAt: [now.toISOString()],
      digest: false,
    };
  }
  const ratio = reading.durationSec / reading.staticSec;
  if (ratio < RULES.trafficRatio) return null;
  const extraMin = Math.round((reading.durationSec - reading.staticSec) / 60 / 5) * 5;
  return {
    id: `road:${drive.id}:slow`,
    category: "road",
    severity: "urgent",
    date,
    titleHe: `הנסיעה ${withPrefix("ל", toName)} ארוכה מהרגיל בכ-${extraMin} דקות`,
    bodyHe: `כדאי לצאת כ-${extraMin} דקות לפני ${hhmm(drive.departAt)}.`,
    pushAt: [now.toISOString()],
    digest: false,
  };
}

export interface FlightStatus {
  status: string;
  delayMin: number;
  gate?: string;
}

export function flightAlerts(flight: Flight, status: FlightStatus, previousGate: string | undefined, now: Date): TripAlert[] {
  if (!flight.departLocal) return [];
  const date = tripDate(localAt(flight.departLocal, flight.departUtcOffset));
  const base = { category: "flight" as const, severity: "urgent" as const, date, pushAt: [now.toISOString()], digest: false };
  const out: TripAlert[] = [];
  if (/cancel/i.test(status.status)) {
    out.push({ ...base, id: `flight:${flight.id}:cancel`, titleHe: `הטיסה ${flight.labelHe} בוטלה`, bodyHe: "לפנות לחברת התעופה ולחברת הביטוח, ולשמור קבלות על לינה ואוכל." });
  } else if (status.delayMin >= RULES.flightDelayMin) {
    const bucket = Math.floor(status.delayMin / 30) * 30;
    out.push({ ...base, id: `flight:${flight.id}:delay${bucket}`, titleHe: `הטיסה ${flight.labelHe} מתעכבת בכ-${status.delayMin} דקות`, bodyHe: "לבדוק שוב את שעת היציאה לשדה או את ההסעה שמחכה." });
  }
  if (status.gate && previousGate && status.gate !== previousGate) {
    out.push({ ...base, id: `flight:${flight.id}:gate:${status.gate}`, titleHe: `שער חדש לטיסה ${flight.labelHe}: ${status.gate}`, bodyHe: `במקום ${previousGate}.` });
  }
  return out;
}

const ROUTE_AREAS = /\bsicil|palermo|trapani|\berice\b|cefal|segesta|monreale|\betna\b/i;

/** `descriptionHe` is the change note in Hebrew when the AI model translated it; otherwise the English original is shown. */
export function advisoryAlert(change: { updatedAt: string; description: string; url: string }, now: Date, descriptionHe?: string): TripAlert {
  const onRoute = ROUTE_AREAS.test(change.description);
  return {
    id: `advisory:${change.updatedAt}`,
    category: "advisory",
    severity: onRoute ? "urgent" : "info",
    date: tripDate(now),
    titleHe: onRoute ? "שינוי באזהרת המסע שנוגע לאזור הטיול" : "עדכון באזהרת המסע הבריטית לאיטליה",
    bodyHe: descriptionHe || change.description,
    url: change.url,
    pushAt: onRoute ? [now.toISOString()] : [],
    digest: !onRoute,
  };
}

export interface NewsItem {
  url: string;
  date: string;
  severity: "urgent" | "warning" | "info";
  titleHe: string;
  bodyHe: string;
}

export function newsAlerts(items: NewsItem[], now: Date): TripAlert[] {
  const today = tripDate(now);
  return items.map((n) => {
    const soon = n.date === today || n.date === addDays(today, 1);
    const urgent = n.severity === "urgent" && soon;
    return {
      id: `news:${n.url}`,
      category: "news" as const,
      severity: urgent ? ("urgent" as const) : n.severity === "info" ? ("info" as const) : ("warning" as const),
      date: n.date,
      titleHe: n.titleHe,
      bodyHe: n.bodyHe,
      url: n.url,
      pushAt: urgent ? [now.toISOString()] : [],
      digest: !urgent,
    };
  });
}

const WEEKDAY_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

/**
 * What the bundled place facts already say about the plan: a stop on a day its place (or part of it)
 * is closed, and a visit planned outside its opening hours. Known weeks ahead, so they are info alerts
 * in the evening briefing, not pushes. The facts come from travel guides, and the text says so.
 */
export function placeAlerts(trip: Trip): TripAlert[] {
  const out: TripAlert[] = [];
  for (const day of trip.days) {
    const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
    for (const stop of day.stops) {
      const facts = placeFacts(stop.id);
      if (!facts) continue;
      const name = facts.nameHe ?? stop.nameHe;
      const alert = (kind: string, titleHe: string, bodyHe: string) =>
        out.push({ id: `place:${stop.id}:${kind}`, category: "place", severity: "info", date: day.date, stopId: stop.id, titleHe, bodyHe, pushAt: [], digest: true });
      if (facts.closedOn?.includes(weekday)) {
        alert("closed", `${name}: יום ${WEEKDAY_HE[weekday]}`, facts.closedNoteHe ?? `לפי מדריכי טיולים המקום סגור בימי ${WEEKDAY_HE[weekday]}.`);
      }
      const h = facts.hours;
      if (!h) continue;
      const start = hhmm(stop.start);
      const end = hhmm(stop.end);
      const shown = facts.hoursHe ?? `${h.open}-${h.close}`;
      if (start < h.open) {
        alert("early", `${name} נפתח רק ב-${h.open}`, `בתוכנית מגיעים ב-${start}. שעות הפתיחה לפי מדריכי טיולים: ${shown}.`);
      } else if (start >= (h.lastEntry ?? h.close)) {
        const last = h.lastEntry ? `הכניסה האחרונה ב-${h.lastEntry}` : `המקום נסגר ב-${h.close}`;
        alert("late", `מגיעים ל${name} אחרי השעה`, `בתוכנית מגיעים ב-${start}, ולפי מדריכי טיולים ${last}.`);
      } else if (end > h.close) {
        alert("closing", `${name} נסגר לפני סוף הביקור`, `הביקור מתוכנן עד ${end}. שעות הפתיחה לפי מדריכי טיולים: ${shown}.`);
      }
    }
  }
  return out;
}

/** A change found on the web about a stop on the plan (worker/src/places.ts). */
export interface PlaceNotice {
  stopId: string;
  date: string;
  severity: Severity;
  titleHe: string;
  bodyHe: string;
  url: string;
}

export function placeNoticeAlerts(items: PlaceNotice[], now: Date): TripAlert[] {
  const today = tripDate(now);
  return items.map((n) => {
    const urgent = n.severity === "urgent" && (n.date === today || n.date === addDays(today, 1));
    return {
      id: `site:${n.stopId}:${n.url}`,
      category: "place" as const,
      severity: urgent ? ("urgent" as const) : n.severity === "info" ? ("info" as const) : ("warning" as const),
      date: n.date,
      stopId: n.stopId,
      titleHe: n.titleHe,
      bodyHe: n.bodyHe,
      url: n.url,
      pushAt: urgent ? [now.toISOString()] : [],
      digest: !urgent,
    };
  });
}

export function reminderAlerts(trip: Trip): TripAlert[] {
  return trip.days.flatMap((d) =>
    d.reminders.map((r) => ({
      id: `reminder:${r.id}`,
      category: "reminder" as const,
      severity: "info" as const,
      date: d.date,
      titleHe: "תזכורת",
      bodyHe: r.textHe,
      pushAt: [tripLocal(r.at).toISOString()],
      digest: false,
    })),
  );
}

/** Pushes about what to arrange before the trip, without the items already ticked off. */
export function prepAlerts(trip: Trip, choices: Choices): TripAlert[] {
  return trip.prep
    .filter((p) => choices[`prep:${p.id}`] !== "done")
    .map((p) => ({
      id: `prep:${p.id}`,
      category: "reminder" as const,
      severity: "info" as const,
      date: p.at.slice(0, 10),
      titleHe: `לפני הטיסה: ${p.titleHe}`,
      bodyHe: [p.detailHe, "כבר עשיתם? לסמן באפליקציה."].filter(Boolean).join(" "),
      url: p.url,
      pushAt: [tripLocal(p.at).toISOString()],
      digest: false,
    }));
}

/** An official weather warning (Italian civil protection and air force, through MeteoAlarm). */
export interface OfficialWarning {
  /** First and last trip-local dates it covers. */
  from: string;
  to: string;
  level: "yellow" | "orange" | "red";
  /** What it warns about, in Hebrew. */
  kindHe: string;
  kind: string;
  area: string;
}

const LEVEL_HE = { yellow: "צהובה", orange: "כתומה", red: "אדומה" } as const;

export function officialAlerts(trip: Trip, warnings: OfficialWarning[], now: Date): TripAlert[] {
  const today = tripDate(now);
  const byId = new Map<string, TripAlert>();
  for (const w of warnings) {
    for (const day of trip.days) {
      if (day.date < today || day.date < w.from || day.date > w.to) continue;
      const strong = w.level !== "yellow";
      const id = `official:${w.kind}:${day.date}:${w.level}`;
      byId.set(id, {
        id,
        category: "official",
        severity: strong ? "urgent" : "warning",
        date: day.date,
        titleHe: `אזהרה ${LEVEL_HE[w.level]} רשמית: ${w.kindHe}`,
        bodyHe: `באזור ${w.area}. ${strong ? "כדאי לדחות תוכניות בחוץ, ולעקוב אחרי הודעות מקומיות." : "אפשר לצאת, עם תשומת לב."}`,
        url: "https://meteoalarm.org/en/live/region/IT",
        // Tomorrow's strong warning is pushed when it appears; the rest waits for the evening briefing.
        pushAt: strong && day.date <= addDays(today, 1) ? [deferPastQuiet(now).toISOString()] : [],
        digest: true,
      });
    }
  }
  return [...byId.values()];
}

export function dayStatuses(trip: Trip, alerts: TripAlert[]): Record<string, DayStatus> {
  const out: Record<string, DayStatus> = {};
  for (const d of trip.days) {
    const mine = alerts.filter((a) => a.date === d.date && a.category !== "reminder");
    out[d.date] = mine.some((a) => a.severity === "urgent") ? "red" : mine.some((a) => a.severity === "warning") ? "yellow" : "green";
  }
  return out;
}

export interface DuePush {
  key: string;
  alert: TripAlert;
}

/** Pushes that are due now and were not sent yet. Late pushes older than RULES.staleHours are dropped. */
export function duePushes(alerts: TripAlert[], now: Date, sent: Set<string>): DuePush[] {
  const out: DuePush[] = [];
  for (const alert of alerts) {
    alert.pushAt.forEach((iso, i) => {
      const key = `${alert.id}#${i}`;
      const at = new Date(iso).getTime();
      const age = now.getTime() - at;
      if (sent.has(key) || age < 0 || age > RULES.staleHours * 3_600_000) return;
      out.push({ key, alert });
    });
  }
  return out;
}

/** The 20:00 briefing about tomorrow. */
export function eveningDigest(trip: Trip, alerts: TripAlert[], summaries: Record<string, StopForecast>, now: Date): { title: string; body: string } | null {
  const tomorrow = addDays(tripDate(now), 1);
  const day = trip.days.find((d) => d.date === tomorrow);
  if (!day) return null;
  const first = day.drives[0]?.departAt ?? day.stops[0]?.start;
  const temps = nums(day.stops.flatMap((s) => [summaries[s.id]?.tempMin, summaries[s.id]?.tempMax]));
  const lines = [
    first ? `יציאה ב-${hhmm(first)}.` : "",
    temps.length ? `טמפרטורות ${Math.round(Math.min(...temps))}-${Math.round(Math.max(...temps))} מעלות.` : "",
    ...alerts.filter((a) => a.date === tomorrow && a.digest).map((a) => `• ${a.titleHe}`),
  ].filter(Boolean);
  return { title: `מחר: ${day.titleHe}`, body: lines.join("\n") || "אין שינויים מהתוכנית." };
}
