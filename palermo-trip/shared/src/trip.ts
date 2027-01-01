import type { Choices, Day, LatLng, Stop, Trip } from "./types";
import { addDays, tripDate } from "./time";

export function dayOf(trip: Trip, date: string): Day | undefined {
  return trip.days.find((d) => d.date === date);
}

export interface Hub extends LatLng {
  nameHe: string;
  address: string;
}

/** Stations and meeting points: ends of a leg that are not stops to visit. */
export const HUBS: Record<string, Hub> = {
  centrale: { nameHe: "תחנת פלרמו צ'נטרלה", lat: 38.11, lng: 13.36694, address: "Palermo Centrale, Piazza Giulio Cesare, Palermo" },
  "cefalu-station": { nameHe: "תחנת הרכבת של צ'פאלו", lat: 38.0353, lng: 14.019, address: "Stazione di Cefalù, Cefalù" },
  "piazza-indipendenza": { nameHe: "תחנת האוטובוס בפיאצה אינדיפנדנצה", lat: 38.1107, lng: 13.3509, address: "Piazza Indipendenza, Palermo" },
  "monreale-bus": { nameHe: "תחנת האוטובוס במונריאלה", lat: 38.0816, lng: 13.2915, address: "Piazza Vittorio Emanuele, Monreale" },
  "tour-meeting": { nameHe: "נקודת המפגש של הסיור, ליד תיאטרו מאסימו", lat: 38.1199, lng: 13.3565, address: "Piazza Giuseppe Verdi 59, Palermo" },
};

/** Resolves a stop id, a hub id or "lodging:<id>" to coordinates. */
export function placeOf(trip: Trip, id: string): (LatLng & { nameHe: string; address?: string }) | undefined {
  if (HUBS[id]) return HUBS[id];
  if (id.startsWith("lodging:")) {
    const l = trip.lodgings.find((x) => x.id === id.slice("lodging:".length));
    return l && { lat: l.lat, lng: l.lng, nameHe: l.name };
  }
  for (const day of trip.days) {
    const s = plannedStops(day).find((x) => x.id === id);
    if (s) return s;
  }
  return undefined;
}

export function allStops(trip: Trip): Array<Stop & { date: string }> {
  return trip.days.flatMap((d) => d.stops.map((s) => ({ ...s, date: d.date })));
}

/** Every stop the day may include: all its variants' stops, or just its stops when it has none. */
export function plannedStops(day: Day): Stop[] {
  return day.variants ? day.variants.flatMap((v) => v.stops) : day.stops;
}

/** The trip with each day's chosen variant in place (the first one until somebody chooses). */
export function applyChoices(trip: Trip, choices: Choices = {}): Trip {
  return {
    ...trip,
    days: trip.days.map((d) => {
      if (!d.variants?.length) return d;
      const v = d.variants.find((x) => x.id === choices[d.date]) ?? d.variants[0];
      return { ...d, variantId: v.id, titleHe: v.titleHe, stops: v.stops, drives: v.drives, reminders: v.reminders, planB: v.planB };
    }),
  };
}

/** Whether `value` is something the travellers can choose for `key` ("" clears a tick). */
export function validChoice(trip: Trip, key: string, value: string): boolean {
  if (key.startsWith("prep:")) return trip.prep.some((p) => `prep:${p.id}` === key) && (value === "done" || value === "");
  return Boolean(trip.days.find((d) => d.date === key)?.variants?.some((v) => v.id === value));
}

/** The trip day to show by default: today during the trip, otherwise the first or last day. */
export function defaultDate(trip: Trip, now: Date): string {
  const today = tripDate(now);
  const first = trip.days[0].date;
  const last = trip.days[trip.days.length - 1].date;
  if (today < first) return first;
  if (today > last) return last;
  return today;
}

/** The day for `date`, or the day the app opens on when `date` is not part of the trip, so a screen never gets undefined. */
export function dayOrDefault(trip: Trip, date: string, now = new Date()): Day {
  return dayOf(trip, date) ?? dayOf(trip, defaultDate(trip, now)) ?? trip.days[0];
}

/** Days from `now` that the engine watches closely (today and tomorrow, Italian time). */
export function watchedDates(now: Date): string[] {
  const today = tripDate(now);
  return [today, addDays(today, 1)];
}

const EARTH_KM = 6371;
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** To the street address when there is one: Google finds it better than our approximate pins. */
export function googleMapsDirections(p: LatLng & { address?: string }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.address ? encodeURIComponent(p.address) : `${p.lat},${p.lng}`}`;
}
