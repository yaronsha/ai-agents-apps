// Transport strikes. Italian law makes unions announce them at least ten days ahead, so they can be
// planned around: the worker reads the transport ministry's list (worker/src/sources/strikes.ts), and
// the ones already known when the app was built are listed here, so they show even if the list is down.
import type { Flight, Trip, TripAlert } from "./types";
import { addDays, deferPastQuiet, hhmm, tripDate, tripLocal } from "./time";

export type StrikeMode = "train" | "bus" | "air" | "all";

export interface Strike {
  date: string;
  mode: StrikeMode;
  /** Local "HH:mm" hours, when it is not the whole day. */
  from?: string;
  to?: string;
  /** Who is striking, as the source says it. */
  whoHe: string;
  url: string;
}

/** Checked on 2026-12-24 on avvisoscioperi.it, Telepass and missionline, which agree. */
export const KNOWN_STRIKES: Strike[] = [
  { date: "2027-01-29", mode: "train", from: "09:01", to: "17:00", whoHe: "עובדי הרכבות האזוריות בסיציליה", url: "https://www.avvisoscioperi.it" },
];

const MODE_HE: Record<StrikeMode, string> = { train: "שביתת רכבות", bus: "שביתת תחבורה עירונית", air: "שביתה בתעופה", all: "שביתה כללית" };
const PLAN_HE: Record<StrikeMode, string> = {
  train: "לבדוק ב-Trenitalia אילו רכבות יוצאות בכל זאת. אם אין, לעבור לתוכנית בלי רכבת.",
  bus: "לתכנן מונית במקום האוטובוס.",
  air: "לבדוק עם חברת התעופה שהטיסה יוצאת.",
  all: "לבדוק מראש רכבות, אוטובוסים ואתרים.",
};

/** One entry per day and mode; the first one wins, so pass the live list before KNOWN_STRIKES. */
export function mergeStrikes(...lists: Strike[][]): Strike[] {
  const seen = new Set<string>();
  return lists.flat().filter((s) => {
    const key = `${s.date}:${s.mode}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

function hits(trip: Trip, s: Strike): boolean {
  const day = trip.days.find((d) => d.date === s.date);
  if (!day) return false;
  if (s.mode === "all") return true;
  const flies = (f: Flight) => f.departLocal?.slice(0, 10) === s.date;
  if (s.mode === "air") return trip.flights.some(flies) || day.stops.some((x) => x.id.startsWith("pmo-"));
  const during = (at: string) => (!s.from || hhmm(at) >= s.from) && (!s.to || hhmm(at) <= s.to);
  return day.drives.some((d) => d.mode === s.mode && (during(d.departAt) || Boolean(d.arriveAt && during(d.arriveAt))));
}

/** A strike on a trip day: a warning with a push the day before when the plan depends on it, otherwise a note. */
export function strikeAlerts(trip: Trip, strikes: Strike[], now: Date): TripAlert[] {
  const today = tripDate(now);
  return strikes
    .filter((s) => s.date >= today && trip.days.some((d) => d.date === s.date))
    .map((s) => {
      const affects = hits(trip, s);
      const hours = s.from && s.to ? `בין ${s.from} ל-${s.to}` : "כל היום";
      const dayBefore = tripLocal(`${addDays(s.date, -1)}T10:00`);
      // Found late: push at once (outside quiet hours). The id stays the same, so it is sent once.
      const pushAt = deferPastQuiet(now > dayBefore ? now : dayBefore).toISOString();
      return {
        id: `strike:${s.date}:${s.mode}${affects ? "" : ":fyi"}`,
        category: "strike" as const,
        severity: affects ? ("warning" as const) : ("info" as const),
        date: s.date,
        titleHe: `${MODE_HE[s.mode]} ${hours}`,
        bodyHe: `${s.whoHe}. ${affects ? PLAN_HE[s.mode] : "התוכנית של היום לא תלויה בזה, אבל לא להחליף אליה ימים בלי לבדוק."}`,
        url: s.url,
        pushAt: affects ? [pushAt] : [],
        digest: true,
      };
    });
}
