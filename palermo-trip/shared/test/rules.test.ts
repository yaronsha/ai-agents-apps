import { describe, expect, it } from "vitest";
import {
  advisoryAlert,
  applyChoices,
  coldAlerts,
  dayOf,
  dayStatuses,
  deferPastQuiet,
  duePushes,
  eveningDigest,
  flightAlerts,
  KNOWN_STRIKES,
  mergeStrikes,
  officialAlerts,
  prepAlerts,
  quakeAlerts,
  reminderAlerts,
  routeAlert,
  strikeAlerts,
  summarizeStop,
  tripLocal,
  warningPushes,
  weatherAlerts,
  windAlerts,
  withPrefix,
  type HourlyForecast,
  type Strike,
  type TripAlert,
} from "../src";
import { trip } from "../src/private";

function hourly(date: string, fill: Partial<Record<keyof Omit<HourlyForecast, "time">, number>>): HourlyForecast {
  const time = Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, "0")}:00`);
  const col = (v: number | undefined) => time.map(() => v ?? 0);
  return {
    time,
    precipProb: col(fill.precipProb),
    precip: col(fill.precip),
    code: col(fill.code),
    temp: col(fill.temp ?? 20),
    gust: col(fill.gust),
  };
}

describe("time", () => {
  it("moves a 23:00 push to 06:00 the next morning", () => {
    expect(deferPastQuiet(tripLocal("2027-01-28T23:00")).toISOString()).toBe(tripLocal("2027-01-29T06:00").toISOString());
  });
  it("moves a 04:00 push to 06:00 the same morning", () => {
    expect(deferPastQuiet(tripLocal("2027-01-29T04:00")).toISOString()).toBe(tripLocal("2027-01-29T06:00").toISOString());
  });
  it("leaves daytime alone", () => {
    expect(deferPastQuiet(tripLocal("2027-01-29T14:00")).toISOString()).toBe(tripLocal("2027-01-29T14:00").toISOString());
  });
});

describe("weather", () => {
  const day = dayOf(trip, "2027-01-30")!;
  const sunset = day.stops.find((s) => s.id === "salt-pans")!;

  it("warns about heavy rain at an outdoor stop 2 hours before (the evening briefing covers the night before)", () => {
    const fc = hourly("2027-01-30", { precipProb: 80, precip: 3 });
    const summary = summarizeStop(sunset, fc);
    const alerts = weatherAlerts(day, { [sunset.id]: summary });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe("warning");
    expect(alerts[0].digest).toBe(true);
    expect(alerts[0].pushAt).toEqual([tripLocal("2027-01-30T12:30").toISOString()]);
  });

  it("stays quiet for light drizzle", () => {
    const fc = hourly("2027-01-30", { precipProb: 80, precip: 0.5 });
    expect(weatherAlerts(day, { [sunset.id]: summarizeStop(sunset, fc) })).toHaveLength(0);
  });

  it("always warns about thunderstorms", () => {
    const fc = hourly("2027-01-30", { code: 95 });
    const [storm] = weatherAlerts(day, { [sunset.id]: summarizeStop(sunset, fc) });
    expect(storm.id).toContain("storm");
    expect(storm.titleHe).toBe(`סופת רעמים צפויה במלחות טרפאני וטחנות הרוח`);
  });

  it("moves a pre-dawn warning out of quiet hours when they have not left yet", () => {
    const late = { ...dayOf(trip, "2027-02-01")!, drives: [{ id: "x", mode: "taxi" as const, fromId: "a", toId: "b", departAt: "2027-02-01T07:00" }] };
    expect(warningPushes(late, tripLocal("2027-02-01T06:30"))).toEqual([tripLocal("2027-02-01T06:00").toISOString()]);
  });

  it("skips a deferred warning that would land after departure", () => {
    const early = { ...dayOf(trip, "2027-02-01")!, drives: [{ id: "x", mode: "taxi" as const, fromId: "a", toId: "b", departAt: "2027-02-01T03:30" }] };
    expect(warningPushes(early, tripLocal("2027-02-01T06:00"))).toEqual([]);
  });
});

describe("wind and fog", () => {
  const day = dayOf(trip, "2027-01-30")!;
  const erice = day.stops.find((s) => s.id === "erice")!;
  const alerts = (fill: Parameters<typeof hourly>[1]) => windAlerts(day, { erice: summarizeStop(erice, hourly("2027-01-30", fill)) });
  it("warns about a gale 2 hours before", () => {
    const [a] = alerts({ gust: 75 });
    expect(a).toMatchObject({ id: "wind:erice", severity: "warning", pushAt: [tripLocal("2027-01-30T09:45").toISOString()] });
    expect(a.titleHe).toBe("רוח חזקה באריצ'ה, משבים עד 75 קמ\"ש");
  });
  it("mentions fog on the hill without a push", () => {
    expect(alerts({ code: 45 })).toMatchObject([{ id: "fog:erice", severity: "info", pushAt: [] }]);
  });
  it("stays quiet in an ordinary breeze", () => {
    expect(alerts({ gust: 40 })).toEqual([]);
  });
});

describe("withPrefix", () => {
  it("joins the letter to a short, grammatical name", () => {
    expect(withPrefix("ב", "אריצ'ה, עיירת אבן על ההר")).toBe("באריצ'ה");
    expect(withPrefix("ב", "העיר העתיקה של צ'פאלו, הקתדרלה והלבטויו")).toBe("בעיר העתיקה של צ'פאלו");
    expect(withPrefix("ל", "שדה התעופה של פלרמו")).toBe("לשדה התעופה של פלרמו");
  });
});

describe("cold", () => {
  const day = dayOf(trip, "2027-01-30")!;
  const erice = day.stops.find((s) => s.id === "erice")!;
  const at = (temp: number) => coldAlerts(day, { erice: summarizeStop(erice, hourly("2027-01-30", { temp })) });
  it("warns below 6 degrees, not at Erice's usual 8", () => {
    expect(at(3)[0].id).toBe("cold:erice");
    expect(at(8)).toEqual([]);
  });
});

describe("strikes", () => {
  const strike = { date: "2027-01-31", mode: "train" as const, from: "09:01", to: "17:00", whoHe: "x", url: "https://e" };
  const at = (now: string, t = trip, s: Strike = strike) => strikeAlerts(t, [s], tripLocal(now))[0];
  it("warns with one push the day before when the day goes by train", () => {
    expect(at("2027-01-20T12:00")).toMatchObject({ id: "strike:2027-01-31:train", severity: "warning", pushAt: [tripLocal("2027-01-30T10:00").toISOString()] });
  });
  it("pushes at once when found late, but not at night", () => {
    expect(at("2027-01-30T13:00").pushAt).toEqual([tripLocal("2027-01-30T13:00").toISOString()]);
    expect(at("2027-01-30T23:00").pushAt).toEqual([tripLocal("2027-01-31T06:00").toISOString()]);
  });
  it("is only a note for a day without trains, or outside the train's hours", () => {
    expect(at("2027-01-20T12:00", applyChoices(trip, { "2027-01-31": "c" }))).toMatchObject({ severity: "info", pushAt: [] });
    expect(at("2027-01-20T12:00", trip, { ...strike, from: "21:00", to: "23:59" }).severity).toBe("info");
    expect(at("2027-01-20T12:00", trip, KNOWN_STRIKES[0])).toMatchObject({ date: "2027-01-29", severity: "info" });
  });
  it("keeps the live entry over the bundled one", () => {
    expect(mergeStrikes([{ ...KNOWN_STRIKES[0], to: "18:00" }], KNOWN_STRIKES)).toMatchObject([{ to: "18:00" }]);
  });
});

describe("official warnings", () => {
  const w = { from: "2027-01-29", to: "2027-01-30", level: "orange" as const, kind: "wind", kindHe: "רוח חזקה", area: "Sicilia" };
  it("covers each trip day, and pushes only a strong one for today or tomorrow", () => {
    const a = officialAlerts(trip, [w, w], tripLocal("2027-01-28T12:00"));
    expect(a.map((x) => [x.id, x.pushAt.length])).toEqual([["official:wind:2027-01-29:orange", 1], ["official:wind:2027-01-30:orange", 0]]);
    expect(officialAlerts(trip, [{ ...w, level: "yellow" }], tripLocal("2027-01-28T12:00"))[0]).toMatchObject({ severity: "warning", pushAt: [] });
  });
});

describe("quakes", () => {
  const now = tripLocal("2027-01-30T12:00");
  const base = { id: "us1", lat: 38.4, lng: 12.9, timeMs: now.getTime() - 600_000, place: "Tyrrhenian Sea", url: "https://example.com" };
  it("pushes at once for a strong quake near today's stops", () => {
    const alerts = quakeAlerts(trip, [{ ...base, mag: 5 }], now);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe("urgent");
  });
  it("ignores small or distant quakes, and a day with no stops", () => {
    expect(quakeAlerts(trip, [{ ...base, mag: 4.2 }], now)).toHaveLength(0);
    expect(quakeAlerts(trip, [{ ...base, mag: 6, lat: 37.5, lng: 21 }], now)).toHaveLength(0);
    const flying = tripLocal("2027-01-27T12:00");
    expect(quakeAlerts(trip, [{ ...base, mag: 6, timeMs: flying.getTime() }], flying)).toHaveLength(0);
  });
});

describe("roads and flights", () => {
  const now = tripLocal("2027-01-29T07:00");
  const drive = dayOf(trip, "2027-01-29")!.drives[0];
  it("tells you to leave earlier when traffic is 30% slower", () => {
    const a = routeAlert(trip, drive, "2027-01-29", { durationSec: 4 * 3600 * 1.5, staticSec: 4 * 3600 }, now)!;
    expect(a.titleHe).toContain("120");
  });
  it("is silent in normal traffic", () => {
    expect(routeAlert(trip, drive, "2027-01-29", { durationSec: 3700, staticSec: 3600 }, now)).toBeNull();
  });
  it("flags a cancelled flight and a gate change", () => {
    const flight = { id: "ret", number: "XX000", fromIata: "PMO", toIata: "TLV", departLocal: "2027-02-01T16:00", departUtcOffset: 1, labelHe: "x" };
    expect(flightAlerts(flight, { status: "Canceled", delayMin: 0 }, undefined, now)[0].id).toContain("cancel");
    expect(flightAlerts(flight, { status: "Expected", delayMin: 0, gate: "B2" }, "A1", now)[0].id).toContain("gate");
  });
});

describe("push scheduling", () => {
  const alert: TripAlert = {
    id: "x", category: "weather", severity: "warning", date: "2027-01-30", titleHe: "", bodyHe: "",
    pushAt: [tripLocal("2027-01-29T20:00").toISOString(), tripLocal("2027-01-30T12:30").toISOString()], digest: true,
  };
  it("sends each push once", () => {
    const now = tripLocal("2027-01-29T20:05");
    expect(duePushes([alert], now, new Set()).map((p) => p.key)).toEqual(["x#0"]);
    expect(duePushes([alert], now, new Set(["x#0"]))).toHaveLength(0);
  });
  it("drops a push that is more than 2 hours late", () => {
    expect(duePushes([alert], tripLocal("2027-01-30T09:00"), new Set())).toHaveLength(0);
  });
  it("turns reminders into pushes at their time", () => {
    const r = reminderAlerts(trip).find((a) => a.id === "reminder:r28-sunday")!;
    expect(r.pushAt[0]).toBe(tripLocal("2027-01-28T18:00").toISOString());
  });
  it("colours a day red for urgent alerts and ignores reminders", () => {
    const s = dayStatuses(trip, [...reminderAlerts(trip), { ...alert, severity: "urgent" }]);
    expect(s["2027-01-30"]).toBe("red");
    expect(s["2027-01-28"]).toBe("green");
  });
  it("builds the evening digest for tomorrow", () => {
    const d = eveningDigest(trip, [alert], {}, tripLocal("2027-01-29T20:00"))!;
    expect(d.title).toContain("אריצ'ה");
    expect(d.body).toContain("08:00");
  });
});

describe("advisoryAlert", () => {
  const change = { updatedAt: "2027-01-28T03:05:00Z", description: "Updated information on volcanic activity in Sicily.", url: "https://www.gov.uk/foreign-travel-advice/italy" };
  const now = new Date("2027-01-28T03:10:00Z");

  it("shows the Hebrew translation when there is one", () => {
    const a = advisoryAlert(change, now, "עדכון על פעילות געשית בסיציליה.");
    expect(a.bodyHe).toBe("עדכון על פעילות געשית בסיציליה.");
    expect(a.severity).toBe("urgent");
  });

  it("falls back to the English note", () => {
    expect(advisoryAlert(change, now).bodyHe).toBe(change.description);
    expect(advisoryAlert(change, now, "").bodyHe).toBe(change.description);
  });
});

describe("preparations", () => {
  it("are pushed on their date until they are ticked off", () => {
    const all = prepAlerts(trip, {});
    expect(all).toHaveLength(trip.prep.length);
    expect(prepAlerts(trip, { "prep:tour": "done" }).map((a) => a.id)).toEqual(all.map((a) => a.id).filter((id) => id !== "prep:tour"));
  });
});
