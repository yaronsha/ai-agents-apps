import { describe, expect, it } from "vitest";
import {
  advisoryAlert,
  coldAlerts,
  dayOf,
  dayStatuses,
  deferPastQuiet,
  duePushes,
  eveningDigest,
  flightAlerts,
  fogAlerts,
  localIso,
  officialAlerts,
  quakeAlerts,
  reminderAlerts,
  routeAlert,
  summarizeStop,
  fromLocal,
  warningPushes,
  weatherAlerts,
  windAlerts,
  type HourlyForecast,
  type OfficialWarning,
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
    lowCloud: col(fill.lowCloud),
    gust: col(fill.gust),
  };
}

describe("time", () => {
  it("moves a 23:00 push to 06:00 the next morning", () => {
    expect(deferPastQuiet(fromLocal("2027-05-24T23:00")).toISOString()).toBe(fromLocal("2027-05-25T06:00").toISOString());
  });
  it("moves a 04:00 push to 06:00 the same morning", () => {
    expect(deferPastQuiet(fromLocal("2027-05-25T04:00")).toISOString()).toBe(fromLocal("2027-05-25T06:00").toISOString());
  });
  it("leaves daytime alone", () => {
    expect(deferPastQuiet(fromLocal("2027-05-25T14:00")).toISOString()).toBe(fromLocal("2027-05-25T14:00").toISOString());
  });
});

describe("the trip's clock", () => {
  it("follows daylight saving instead of a fixed offset", () => {
    expect(fromLocal("2027-05-22T13:50").toISOString()).toBe("2027-05-22T11:50:00.000Z"); // UTC+2
    expect(fromLocal("2027-03-01T11:45").toISOString()).toBe("2027-03-01T10:45:00.000Z"); // UTC+1, a booking reminder
    // Both sides of the changes of 28 March and 31 October 2027.
    expect(fromLocal("2027-03-28T01:59").toISOString()).toBe("2027-03-28T00:59:00.000Z");
    expect(fromLocal("2027-03-28T03:00").toISOString()).toBe("2027-03-28T01:00:00.000Z");
    expect(fromLocal("2027-10-31T12:00").toISOString()).toBe("2027-10-31T11:00:00.000Z");
  });
  it("reads a moment back as the same local time", () => {
    for (const t of ["2027-01-10T00:00", "2027-03-28T03:00", "2027-05-26T23:45", "2027-10-31T12:00"]) expect(localIso(fromLocal(t))).toBe(t);
  });
});

describe("weather", () => {
  const day = dayOf(trip, "2027-05-26")!;
  const lake = day.stops.find((s) => s.id === "strbske-lake")!;

  it("warns about heavy rain at an outdoor stop 2 hours before (the evening briefing covers the night before)", () => {
    const fc = hourly("2027-05-26", { precipProb: 80, precip: 3 });
    const summary = summarizeStop(lake, fc);
    const alerts = weatherAlerts(day, { [lake.id]: summary });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe("warning");
    expect(alerts[0].digest).toBe(true);
    expect(alerts[0].pushAt).toEqual([fromLocal("2027-05-26T15:30").toISOString()]);
  });

  it("stays quiet for light drizzle", () => {
    const fc = hourly("2027-05-26", { precipProb: 80, precip: 0.5 });
    expect(weatherAlerts(day, { [lake.id]: summarizeStop(lake, fc) })).toHaveLength(0);
  });

  it("always warns about thunderstorms", () => {
    const fc = hourly("2027-05-26", { code: 95 });
    const [storm] = weatherAlerts(day, { [lake.id]: summarizeStop(lake, fc) });
    expect(storm.id).toContain("storm");
    expect(storm.titleHe).toBe(`סופת רעמים צפויה ב${lake.nameHe}`);
  });

  it("moves a pre-dawn warning out of quiet hours when the cars have not left yet", () => {
    const late = { ...dayOf(trip, "2027-05-31")!, drives: [{ id: "x", fromId: "a", toId: "b", departAt: "2027-05-31T07:00" }] };
    expect(warningPushes(late, fromLocal("2027-05-31T06:30"))).toEqual([fromLocal("2027-05-31T06:00").toISOString()]);
  });

  it("skips a deferred warning that would land after departure", () => {
    const early = { ...dayOf(trip, "2027-05-31")!, drives: [{ id: "x", fromId: "a", toId: "b", departAt: "2027-05-31T03:30" }] };
    expect(warningPushes(early, fromLocal("2027-05-31T06:00"))).toEqual([]);
  });
});

describe("fog and wind in the mountains", () => {
  const day = dayOf(trip, "2027-05-26")!;
  const walk = day.stops.find((s) => s.id === "bachledka")!;
  const lake = day.stops.find((s) => s.id === "strbske-lake")!;

  it("warns at a viewpoint in fog or under low cloud, and only there", () => {
    for (const fill of [{ code: 45 }, { lowCloud: 95 }]) {
      const fc = hourly("2027-05-26", fill);
      const alerts = fogAlerts(day, { [walk.id]: summarizeStop(walk, fc), [lake.id]: summarizeStop(lake, fc) });
      expect(alerts.map((a) => a.id)).toEqual(["fog:bachledka"]);
      expect(alerts[0].pushAt).toEqual([fromLocal("2027-05-26T08:30").toISOString()]);
    }
  });

  it("stays quiet when the fog lifts before most of the visit", () => {
    const fc = hourly("2027-05-26", {});
    fc.code = fc.time.map((t) => (t.slice(11, 13) <= "10" ? 45 : 1));
    expect(fogAlerts(day, { [walk.id]: summarizeStop(walk, fc) })).toEqual([]);
  });

  it("warns about strong gusts only where a cable car is needed", () => {
    const fc = hourly("2027-05-26", { gust: 72 });
    const alerts = windAlerts(day, { [walk.id]: summarizeStop(walk, fc), [lake.id]: summarizeStop(lake, fc) });
    expect(alerts.map((a) => a.id)).toEqual(["wind:bachledka"]);
    expect(alerts[0].titleHe).toContain("72");
    expect(windAlerts(day, { [walk.id]: summarizeStop(walk, hourly("2027-05-26", { gust: 40 })) })).toEqual([]);
  });
});

describe("official weather warnings", () => {
  const now = fromLocal("2027-05-25T09:00");
  const w = (over: Partial<OfficialWarning>): OfficialWarning => ({
    code: "PL1217",
    area: "Małopolskie Province Tatrzański County",
    event: "Orange Thunderstorm warning",
    severity: "Severe",
    onset: fromLocal("2027-05-25T13:00").toISOString(),
    expires: fromLocal("2027-05-25T20:00").toISOString(),
    url: "https://meteoalarm.org",
    ...over,
  });

  it("pushes an orange warning for today's district at once", () => {
    const [a, ...rest] = officialAlerts(trip, [w({})], now);
    expect(rest).toEqual([]);
    expect(a).toMatchObject({ id: "official:2027-05-25:thunder:Severe", severity: "urgent", pushAt: [now.toISOString()] });
    expect(a.titleHe).toContain("כתומה");
    expect(a.bodyHe).toContain("25.05 13:00");
  });

  it("keeps a yellow warning, and one further ahead, for the briefing", () => {
    expect(officialAlerts(trip, [w({ severity: "Moderate" })], now)[0]).toMatchObject({ severity: "info", pushAt: [], digest: true });
    const later = { onset: fromLocal("2027-05-28T10:00").toISOString(), expires: fromLocal("2027-05-28T18:00").toISOString(), code: "SK706", area: "Poprad" };
    expect(officialAlerts(trip, [w(later)], now)[0]).toMatchObject({ date: "2027-05-28", severity: "warning", pushAt: [] });
  });

  it("ignores other districts, nights and warnings that are over", () => {
    expect(officialAlerts(trip, [w({ code: "PL1465", area: "Warszawa" })], now)).toEqual([]);
    expect(officialAlerts(trip, [w({ onset: fromLocal("2027-05-25T23:00").toISOString(), expires: fromLocal("2027-05-26T04:00").toISOString() })], now)).toEqual([]);
    expect(officialAlerts(trip, [w({ onset: fromLocal("2027-05-25T06:00").toISOString(), expires: fromLocal("2027-05-25T08:00").toISOString() })], now)).toEqual([]);
  });

  it("raises one alert per day and hazard, at the highest level", () => {
    const both = [w({ severity: "Moderate" }), w({}), w({ severity: "Moderate", event: "Yellow Wind warning" })];
    expect(officialAlerts(trip, both, now).map((a) => a.id)).toEqual(["official:2027-05-25:thunder:Severe", "official:2027-05-25:wind:Moderate"]);
  });
});

describe("cold", () => {
  const day = dayOf(trip, "2027-05-28")!;
  const lift = day.stops.find((s) => s.id === "skalnate-pleso")!;
  it("warns about a cold highland stop", () => {
    const [alert] = coldAlerts(day, { [lift.id]: summarizeStop(lift, hourly("2027-05-28", { temp: 3 })) });
    expect(alert.id).toBe("cold:skalnate-pleso");
  });
  it("stays quiet when the highland stop is warm", () => {
    expect(coldAlerts(day, { [lift.id]: summarizeStop(lift, hourly("2027-05-28", { temp: 20 })) })).toEqual([]);
  });
});

describe("quakes", () => {
  const now = fromLocal("2027-05-26T12:00");
  const base = { id: "us1", lat: 49.0, lng: 20.9, timeMs: now.getTime() - 600_000, place: "Slovakia", url: "https://example.com" };
  it("pushes at once for a strong quake near today's stops", () => {
    const alerts = quakeAlerts(trip, [{ ...base, mag: 5.2 }], now);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe("urgent");
  });
  it("ignores small or distant quakes", () => {
    expect(quakeAlerts(trip, [{ ...base, mag: 4.6 }], now)).toHaveLength(0);
    expect(quakeAlerts(trip, [{ ...base, mag: 6, lat: 5, lng: 95 }], now)).toHaveLength(0);
  });
});

describe("roads and flights", () => {
  const now = fromLocal("2027-05-25T07:00");
  const drive = dayOf(trip, "2027-05-29")!.drives[0];
  it("tells you to leave earlier when traffic is 30% slower", () => {
    const a = routeAlert(trip, drive, "2027-05-25", { durationSec: 4 * 3600 * 1.5, staticSec: 4 * 3600 }, now)!;
    expect(a.titleHe).toContain("120");
  });
  it("is silent in normal traffic", () => {
    expect(routeAlert(trip, drive, "2027-05-25", { durationSec: 3700, staticSec: 3600 }, now)).toBeNull();
  });
  it("flags a cancelled flight and a gate change", () => {
    const flight = { id: "ret", number: "XX000", fromIata: "KRK", toIata: "TLV", departLocal: "2027-06-01T15:10", departUtcOffset: 2, labelHe: "x" };
    expect(flightAlerts(flight, { status: "Canceled", delayMin: 0 }, undefined, now)[0].id).toContain("cancel");
    expect(flightAlerts(flight, { status: "Expected", delayMin: 0, gate: "B2" }, "A1", now)[0].id).toContain("gate");
  });
});

describe("push scheduling", () => {
  const alert: TripAlert = {
    id: "x", category: "weather", severity: "warning", date: "2027-05-26", titleHe: "", bodyHe: "",
    pushAt: [fromLocal("2027-05-25T20:00").toISOString(), fromLocal("2027-05-26T15:30").toISOString()], digest: true,
  };
  it("sends each push once", () => {
    const now = fromLocal("2027-05-25T20:05");
    expect(duePushes([alert], now, new Set()).map((p) => p.key)).toEqual(["x#0"]);
    expect(duePushes([alert], now, new Set(["x#0"]))).toHaveLength(0);
  });
  it("drops a push that is more than 2 hours late", () => {
    expect(duePushes([alert], fromLocal("2027-05-26T09:00"), new Set())).toHaveLength(0);
  });
  it("turns reminders into pushes at their time", () => {
    const r = reminderAlerts(trip).find((a) => a.id === "reminder:r24-tickets")!;
    expect(r.pushAt[0]).toBe(fromLocal("2027-05-24T08:00").toISOString());
  });
  it("colours a day red for urgent alerts and ignores reminders", () => {
    const s = dayStatuses(trip, [...reminderAlerts(trip), { ...alert, severity: "urgent" }]);
    expect(s["2027-05-26"]).toBe("red");
    expect(s["2027-05-24"]).toBe("green");
  });
  it("builds the evening digest for tomorrow", () => {
    const d = eveningDigest(trip, [alert], {}, fromLocal("2027-05-25T20:00"))!;
    expect(d.title).toContain("לסלובקיה");
    expect(d.body).toContain("09:30");
  });
});

describe("advisoryAlert", () => {
  const change = { country: "SK" as const, updatedAt: "2027-05-28T07:05:00Z", description: "Trails closed in the High Tatras near Poprad.", url: "https://www.gov.uk/foreign-travel-advice/slovakia" };
  const now = new Date("2027-05-28T07:10:00Z");

  it("shows the Hebrew translation when there is one", () => {
    const a = advisoryAlert(change, now, "שבילים סגורים בטטרה הגבוהה ליד Poprad.");
    expect(a.bodyHe).toBe("שבילים סגורים בטטרה הגבוהה ליד Poprad.");
    expect(a.severity).toBe("urgent");
  });

  it("falls back to the English note", () => {
    expect(advisoryAlert(change, now).bodyHe).toBe(change.description);
    expect(advisoryAlert(change, now, "").bodyHe).toBe(change.description);
  });
});
