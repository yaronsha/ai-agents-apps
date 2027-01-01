import { TRIP_TZ } from "./config";

const HOUR = 3_600_000;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TRIP_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Date -> the wall clock where the trip is, as "YYYY-MM-DDTHH:mm". */
export function localIso(d: Date): string {
  const p = Object.fromEntries(clock.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * "2027-05-23T09:00" on the trip's clock -> Date. The offset comes from the time zone itself, so
 * times on both sides of a daylight-saving change are right. A time the spring change skips lands
 * an hour later, as phones do it.
 */
export function fromLocal(local: string): Date {
  const asUtc = Date.parse(`${local}:00Z`);
  if (Number.isNaN(asUtc)) return new Date(NaN);
  const offsetAt = (t: number) => Date.parse(`${localIso(new Date(t))}:00Z`) - t;
  const first = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(first));
}

/** Local time at an arbitrary UTC offset -> Date. */
export function localAt(local: string, utcOffsetHours: number): Date {
  const sign = utcOffsetHours >= 0 ? "+" : "-";
  const hh = String(Math.abs(utcOffsetHours)).padStart(2, "0");
  return new Date(`${local}:00${sign}${hh}:00`);
}

/** Date -> parts of the wall clock where the trip is. */
export function localParts(d: Date): { date: string; hour: number; minute: number } {
  const iso = localIso(d);
  return { date: iso.slice(0, 10), hour: Number(iso.slice(11, 13)), minute: Number(iso.slice(14, 16)) };
}

export function localDate(d: Date): string {
  return localIso(d).slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addHours(d: Date, hours: number): Date {
  return new Date(d.getTime() + hours * HOUR);
}

/** "HH:mm" of a local time string. */
export function hhmm(local: string): string {
  return local.slice(11, 16);
}

export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 6;
export const DIGEST_HOUR = 20;

export function isQuietHour(d: Date): boolean {
  const { hour } = localParts(d);
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

/** Moves a time that falls in quiet hours to 06:00 local time of the following morning. */
export function deferPastQuiet(d: Date): Date {
  if (!isQuietHour(d)) return d;
  const { date, hour } = localParts(d);
  const morningDate = hour >= QUIET_START_HOUR ? addDays(date, 1) : date;
  return fromLocal(`${morningDate}T0${QUIET_END_HOUR}:00`);
}

/** 20:00 local time on the evening before `date`. */
export function eveningBefore(date: string): Date {
  return fromLocal(`${addDays(date, -1)}T${DIGEST_HOUR}:00`);
}
