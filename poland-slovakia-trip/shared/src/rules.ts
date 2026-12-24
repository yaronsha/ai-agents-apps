// Turns raw readings into alerts, and decides when each alert becomes a push.
// Pure functions: the worker feeds them data, the tests feed them fixtures.
import type { Day, DayStatus, Drive, Flight, Severity, Stop, StopForecast, Trip, TripAlert } from "./types";
import { addDays, addHours, deferPastQuiet, hhmm, localAt, localDate, localIso, fromLocal } from "./time";
import { COUNTRY_HE, ROUTE_AREAS, type Country } from "./config";
import { distanceKm, placeOf } from "./trip";
import { placeFacts } from "./place-facts";

export const RULES = {
  rainProbPct: 70,
  rainMm: 5,
  thunderCode: 95,
  coldC: 8,
  /** Gusts at which the Tatra cable cars tend to stop, km/h. A rule of thumb: the operators publish no figure. */
  gustKmh: 60,
  /** Low cloud (below 3 km, so around the peaks) from which a viewpoint sees little, percent. */
  lowCloudPct: 85,
  pm25: 50,
  quakeMag: 5,
  quakeKm: 300,
  quakeMaxAgeHours: 3,
  trafficRatio: 1.3,
  flightDelayMin: 30,
  /** A push whose time passed more than this long ago is dropped instead of sent late. */
  staleHours: 2,
} as const;

export interface HourlyForecast {
  /** Local times, "YYYY-MM-DDTHH:mm". */
  time: string[];
  precipProb: Array<number | null>;
  precip: Array<number | null>;
  code: Array<number | null>;
  temp: Array<number | null>;
  lowCloud?: Array<number | null>;
  /** Wind gusts, km/h. */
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

const nums = (xs: Array<number | null | undefined>) => xs.filter((x): x is number => typeof x === "number");
const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
const min = (xs: number[]) => (xs.length ? Math.min(...xs) : null);

export function summarizeStop(stop: Stop, fc?: HourlyForecast, air?: HourlyAir): StopForecast {
  const idx = fc ? hoursIn(stop, fc.time) : [];
  const pick = (arr?: Array<number | null>) => nums(idx.map((i) => arr?.[i]));
  const airIdx = air ? hoursIn(stop, air.time) : [];
  const rain = pick(fc?.precip);
  const foggy = idx.filter((i) => fc?.code[i] === 45 || fc?.code[i] === 48 || (fc?.lowCloud?.[i] ?? 0) >= RULES.lowCloudPct);
  const gust = max(pick(fc?.gust));
  return {
    stopId: stop.id,
    maxRainProb: max(pick(fc?.precipProb)),
    rainMm: rain.length ? Math.round(rain.reduce((a, b) => a + b, 0) * 10) / 10 : null,
    tempMin: min(pick(fc?.temp)),
    tempMax: max(pick(fc?.temp)),
    thunder: pick(fc?.code).some((c) => c >= RULES.thunderCode),
    fog: idx.length > 0 && foggy.length * 2 >= idx.length,
    gustMax: gust === null ? null : Math.round(gust),
    pm25Max: max(nums(airIdx.map((i) => air?.pm25[i]))),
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
  if (at.getTime() !== wanted.getTime() && departAt && at.getTime() > fromLocal(departAt).getTime()) return [];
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
      titleHe: `${what} ב${stop.nameHe}`,
      // The day's Plan B lines are about particular stops; quoting the first one could send
      // the wrong stop's advice. The alerts screen lists them all.
      bodyHe: `בין ${hhmm(stop.start)} ל-${hhmm(stop.end)}.${day.planB.length ? " תוכניות ב' ליום במסך הבלת\"מים." : ""}`,
      pushAt: warningPushes(day, fromLocal(stop.start)),
      digest: true,
    });
  }
  return out;
}

export function coldAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  return day.stops
    .filter((s) => s.highland && (summaries[s.id]?.tempMin ?? 99) < RULES.coldC)
    .map((s) => ({
      id: `cold:${s.id}`,
      category: "cold" as const,
      severity: "info" as const,
      date: day.date,
      stopId: s.id,
      titleHe: `קר ב${s.nameHe}: עד ${Math.round(summaries[s.id].tempMin!)} מעלות`,
      bodyHe: "לקחת סווטשרט או מעיל.",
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
      titleHe: `איכות אוויר ירודה ב${s.nameHe}`,
      bodyHe: `PM2.5 עד ${Math.round(summaries[s.id].pm25Max!)} מק"ג/מ"ק. כדאי מסכה, ופחות מאמץ בחוץ.`,
      pushAt: [],
      digest: true,
    }));
}

/**
 * A viewpoint in fog or low cloud. The plan swaps such a stop for something indoors or lower down,
 * so this is a warning with the day's Plan B, sent early enough to change the day.
 */
export function fogAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  return day.stops
    .filter((s) => s.view && summaries[s.id]?.fog)
    .map((s) => ({
      id: `fog:${s.id}`,
      category: "fog" as const,
      severity: "warning" as const,
      date: day.date,
      stopId: s.id,
      titleHe: `ערפל או עננות נמוכה ב${s.nameHe}`,
      bodyHe: `כנראה לא יראו את הנוף. כדאי לבדוק מצלמה חיה לפני היציאה.${day.planB.length ? " תוכניות ב' ליום במסך הבלת\"מים." : ""}`,
      pushAt: warningPushes(day, fromLocal(s.start)),
      digest: true,
    }));
}

/** Strong gusts at a stop that is reached by cable car. */
export function windAlerts(day: Day, summaries: Record<string, StopForecast>): TripAlert[] {
  return day.stops
    .filter((s) => s.lift && (summaries[s.id]?.gustMax ?? 0) >= RULES.gustKmh)
    .map((s) => ({
      id: `wind:${s.id}`,
      category: "wind" as const,
      severity: "warning" as const,
      date: day.date,
      stopId: s.id,
      titleHe: `רוח חזקה ב${s.nameHe}: משבים עד ${summaries[s.id].gustMax} קמ"ש`,
      bodyHe: "רכבלים נעצרים ברוח חזקה. לבדוק באתר הרכבל שהוא פועל לפני שיוצאים.",
      pushAt: warningPushes(day, fromLocal(s.start)),
      digest: true,
    }));
}

/** One official warning from the national weather service, as MeteoAlarm publishes it. */
export interface OfficialWarning {
  /** EMMA code ("PL1217") and district name ("Poprad"), either of which a day may list. */
  code: string;
  area: string;
  /** English event text, e.g. "Orange Thunderstorm warning". */
  event: string;
  severity: "Moderate" | "Severe" | "Extreme";
  /** UTC ISO times. */
  onset: string;
  expires: string;
  url: string;
}

const HAZARDS: Array<[RegExp, string, string]> = [
  [/snow|\bice/i, "snow", "שלג או קרח"],
  [/thunder|storm/i, "thunder", "סופות רעמים"],
  [/wind/i, "wind", "רוח חזקה"],
  [/fog/i, "fog", "ערפל"],
  [/flood/i, "flood", "שיטפונות"],
  [/rain/i, "rain", "גשם חזק"],
  [/avalanche/i, "avalanche", "מפולות שלג"],
  [/fire/i, "fire", "שריפות יער"],
  [/high.?temp|heat/i, "heat", "חום כבד"],
  [/low.?temp|cold|frost/i, "frost", "קור"],
];

const LEVEL = {
  Moderate: { he: "צהובה", rank: 1 },
  Severe: { he: "כתומה", rank: 2 },
  Extreme: { he: "אדומה", rank: 3 },
} as const;

/**
 * Official warnings that cover one of a day's districts between 06:00 and 22:00. One alert per day
 * and hazard, at the highest level: neighbouring districts get the same warning separately. Orange
 * and red ones for today or tomorrow are pushed at once; yellow is common in the mountains and
 * waits for the briefing.
 */
export function officialAlerts(trip: Trip, warnings: OfficialWarning[], now: Date): TripAlert[] {
  const today = localDate(now);
  const out: TripAlert[] = [];
  for (const day of trip.days) {
    if (day.date < today) continue;
    const from = fromLocal(`${day.date}T06:00`).getTime();
    const to = fromLocal(`${day.date}T22:00`).getTime();
    const worst = new Map<string, { w: OfficialWarning; he: string }>();
    for (const w of warnings) {
      if (!day.areas.some((a) => a === w.code || a === w.area)) continue;
      if (!(Date.parse(w.onset) < to && Date.parse(w.expires) > from) || Date.parse(w.expires) <= now.getTime()) continue;
      const [, key, he] = HAZARDS.find(([re]) => re.test(w.event)) ?? [null, w.event.toLowerCase(), w.event];
      const had = worst.get(key);
      if (!had || LEVEL[w.severity].rank > LEVEL[had.w.severity].rank) worst.set(key, { w, he });
    }
    for (const [key, { w, he }] of worst) {
      const strong = LEVEL[w.severity].rank >= 2;
      const soon = day.date <= addDays(today, 1);
      const urgent = strong && soon;
      const span = (iso: string) => localIso(new Date(iso)).slice(5).replace(/^(\d\d)-(\d\d)T/, "$2.$1 ");
      out.push({
        id: `official:${day.date}:${key}:${w.severity}`,
        category: "official",
        severity: urgent ? "urgent" : strong ? "warning" : "info",
        date: day.date,
        titleHe: `אזהרה ${LEVEL[w.severity].he} של השירות המטאורולוגי: ${he}`,
        bodyHe: `באזור ${w.area}, מ-${span(w.onset)} עד ${span(w.expires)}.${strong ? " לשקול לשנות את התוכנית בחוץ ובהרים." : ""}`,
        url: w.url,
        pushAt: urgent ? [now.toISOString()] : [],
        digest: !urgent,
      });
    }
  }
  return out;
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
  const today = localDate(now);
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
          bodyHe: `${q.place}. להתרחק ממבנים פגועים וממדרונות, לבדוק שכולם בסדר, ולעקוב אחרי הודעות מקומיות.`,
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
      titleHe: `לא נמצא מסלול נסיעה ל${toName}`,
      bodyHe: "ייתכן שהכביש חסום. כדאי לבדוק ב-Google Maps או ב-Waze לפני היציאה.",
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
    titleHe: `הנסיעה ל${toName} ארוכה מהרגיל בכ-${extraMin} דקות`,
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
  const date = localDate(localAt(flight.departLocal, flight.departUtcOffset));
  const base = { category: "flight" as const, severity: "urgent" as const, date, pushAt: [now.toISOString()], digest: false };
  const out: TripAlert[] = [];
  if (/cancel/i.test(status.status)) {
    out.push({ ...base, id: `flight:${flight.id}:cancel`, titleHe: `הטיסה ${flight.labelHe} בוטלה`, bodyHe: "לפנות לחברת התעופה ולחברת הביטוח. בטיסה מהאיחוד האירופי מגיע שינוי טיסה או החזר." });
  } else if (status.delayMin >= RULES.flightDelayMin) {
    const bucket = Math.floor(status.delayMin / 30) * 30;
    out.push({ ...base, id: `flight:${flight.id}:delay${bucket}`, titleHe: `הטיסה ${flight.labelHe} מתעכבת בכ-${status.delayMin} דקות`, bodyHe: "לעדכן את מי שמחכה לכם: השכרת הרכב, המלון או ההסעה." });
  }
  if (status.gate && previousGate && status.gate !== previousGate) {
    out.push({ ...base, id: `flight:${flight.id}:gate:${status.gate}`, titleHe: `שער חדש לטיסה ${flight.labelHe}: ${status.gate}`, bodyHe: `במקום ${previousGate}.` });
  }
  return out;
}

/** `descriptionHe` is the change note in Hebrew when the AI model translated it; otherwise the English original is shown. */
export function advisoryAlert(change: { country: Country; updatedAt: string; description: string; url: string }, now: Date, descriptionHe?: string): TripAlert {
  const onRoute = ROUTE_AREAS.test(change.description);
  return {
    id: `advisory:${change.country}:${change.updatedAt}`,
    category: "advisory",
    severity: onRoute ? "urgent" : "info",
    date: localDate(now),
    titleHe: onRoute ? "שינוי באזהרת המסע שנוגע לאזור הטיול" : `עדכון באזהרת המסע הבריטית ל${COUNTRY_HE[change.country]}`,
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
  const today = localDate(now);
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
  const today = localDate(now);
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
      pushAt: [fromLocal(r.at).toISOString()],
      digest: false,
    })),
  );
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
  const tomorrow = addDays(localDate(now), 1);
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
