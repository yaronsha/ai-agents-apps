// Local times are written as "YYYY-MM-DDTHH:mm" in Italian winter time (UTC+1; the whole trip is outside daylight saving).

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Stop extends LatLng {
  id: string;
  nameHe: string;
  nameEn: string;
  start: string;
  end: string;
  /** Weather can ruin it (trek, viewpoint, outdoor festival). */
  outdoor: boolean;
  /** High, exposed place where wind and fog matter (Erice, 750 m above the sea). */
  highland?: boolean;
  /** Street address. When set, navigation goes to the address, since some coordinates are approximate. */
  address?: string;
  noteHe?: string;
}

export type TravelMode = "walk" | "bus" | "train" | "taxi" | "minibus";

/** One leg of the way. Ids are a stop, "lodging:<id>" or a hub (HUBS in trip.ts: stations, meeting points). */
export interface Drive {
  id: string;
  fromId: string;
  toId: string;
  mode: TravelMode;
  /** Planned departure, local time. */
  departAt: string;
  /** Planned arrival, when the plan names one. */
  arriveAt?: string;
  noteHe?: string;
}

export interface Reminder {
  id: string;
  /** When to push the reminder, local time. */
  at: string;
  textHe: string;
}

/** The part of a day that differs between its alternative plans. */
export interface DayPlan {
  titleHe: string;
  stops: Stop[];
  drives: Drive[];
  reminders: Reminder[];
  /** Ready-made alternatives shown when something goes wrong that day. */
  planB: string[];
}

/** One of several full plans for the same day, chosen by the travellers in the app. */
export interface DayVariant extends DayPlan {
  id: string;
  /** Short name on the picker, "א׳ · יום בצ'פאלו". */
  labelHe: string;
  /** When to choose it. */
  whenHe: string;
}

export interface Day extends DayPlan {
  date: string;
  lodgingId: string | null;
  /** Alternative plans for the day; the fields above hold the chosen one (applyChoices in trip.ts). */
  variants?: DayVariant[];
  /** Id of the chosen variant. */
  variantId?: string;
}

/** Something to arrange before the trip. */
export interface PrepItem {
  id: string;
  /** When to push a reminder about it, local time. */
  at: string;
  titleHe: string;
  detailHe?: string;
  url?: string;
}

export interface Lodging extends LatLng {
  id: string;
  name: string;
  checkIn: string;
  checkOut: string;
  bookedVia?: string;
}

export interface Flight {
  id: string;
  /** IATA flight number such as "EY123"; tracking is off until it is filled in. */
  number: string | null;
  fromIata: string;
  toIata: string;
  /** Local departure time; null until known. */
  departLocal: string | null;
  /** UTC offset of the departure airport in hours, used to place departLocal in time. */
  departUtcOffset: number;
  labelHe: string;
}

export interface TripPrivate {
  lodgings: Lodging[];
  flights: Flight[];
}

/**
 * What the travellers decided in the app, shared by all their phones: a trip date maps to the chosen
 * variant's id, and "prep:<id>" maps to "done" once that preparation is ticked off.
 */
export type Choices = Record<string, string>;

export interface Trip {
  name: string;
  startDate: string;
  endDate: string;
  days: Day[];
  prep: PrepItem[];
  lodgings: Lodging[];
  flights: Flight[];
}

export type Severity = "urgent" | "warning" | "info";

export type AlertCategory =
  | "weather"
  | "air"
  | "cold"
  | "wind"
  | "official"
  | "quake"
  | "road"
  | "strike"
  | "flight"
  | "news"
  | "advisory"
  | "place"
  | "reminder";

export interface TripAlert {
  /** Stable id so the same event is never pushed twice. */
  id: string;
  category: AlertCategory;
  severity: Severity;
  /** The trip day it affects. */
  date: string;
  stopId?: string;
  titleHe: string;
  bodyHe: string;
  url?: string;
  /** UTC ISO times at which this alert should be pushed (empty = in-app only or evening digest). */
  pushAt: string[];
  /** Include in the 20:00 briefing of the evening before `date`. */
  digest: boolean;
}

export type DayStatus = "green" | "yellow" | "red";

/** Per-stop forecast summary shown in the app. */
export interface StopForecast {
  stopId: string;
  maxRainProb: number | null;
  rainMm: number | null;
  tempMin: number | null;
  tempMax: number | null;
  thunder: boolean;
  pm25Max: number | null;
  /** Strongest wind gust, km/h. */
  gustMax: number | null;
  fog: boolean;
}

export interface TripState {
  generatedAt: string;
  alerts: TripAlert[];
  dayStatus: Record<string, DayStatus>;
  forecasts: Record<string, StopForecast>;
  sources: Record<string, { ok: boolean; at: string; note?: string }>;
  choices: Choices;
}
