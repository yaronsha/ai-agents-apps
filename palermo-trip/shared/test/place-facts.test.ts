import { describe, expect, it } from "vitest";
import { applyChoices, PLACE_FACTS, placeAlerts, placeNoticeAlerts, PLACES, plannedStops, publicTrip, tripLocal } from "../src";

describe("place facts", () => {
  it("only describe places that have a place card", () => {
    expect(Object.keys(PLACE_FACTS).filter((id) => !PLACES[id])).toEqual([]);
  });

  it("write hours as HH:MM with the opening first", () => {
    const bad = Object.entries(PLACE_FACTS).filter(([, f]) => {
      const h = f.hours;
      if (!h) return false;
      const ok = (t?: string) => t === undefined || /^\d\d:\d\d$/.test(t);
      return !ok(h.open) || !ok(h.close) || !ok(h.lastEntry) || h.open >= h.close || (h.lastEntry !== undefined && h.lastEntry > h.close);
    });
    expect(bad.map(([id]) => id)).toEqual([]);
  });

  it("write phones the way a phone dials them from anywhere", () => {
    const phones = Object.values(PLACE_FACTS).flatMap((f) => f.phone ?? []);
    expect(phones.length).toBeGreaterThan(10);
    expect(phones.filter((p) => !/^\+39\d{8,11}$/.test(p))).toEqual([]);
  });

  it("keep official links absolute", () => {
    const urls = Object.values(PLACE_FACTS).flatMap((f) => f.officialUrls ?? []);
    expect(urls.filter((u) => !/^https:\/\//.test(u))).toEqual([]);
  });
});

describe("placeAlerts", () => {
  it("finds nothing closed on the plan, whichever Sunday is chosen", () => {
    for (const v of ["a", "b", "c"]) expect(placeAlerts(applyChoices(publicTrip, { "2027-01-31": v }))).toEqual([]);
  });

  const moved = (stopId: string, date: string, start: string, end: string) => {
    const stop = publicTrip.days.flatMap(plannedStops).find((s) => s.id === stopId)!;
    const day = { ...publicTrip.days[1], date, stops: [{ ...stop, start: `${date}T${start}`, end: `${date}T${end}` }] };
    return placeAlerts({ ...publicTrip, days: [day] });
  };

  it("flags a stop on a weekday its place is closed, as info in the briefing", () => {
    expect(moved("calessino", "2027-01-31", "13:00", "14:00")).toMatchObject([{ id: "place:calessino:closed", category: "place", severity: "info", digest: true, pushAt: [] }]);
  });

  it("flags a visit before opening, after the last entry and past closing", () => {
    expect(moved("rinascente", "2027-01-28", "09:30", "10:15")[0].id).toBe("place:rinascente:early");
    expect(moved("teatro-massimo", "2027-01-28", "17:30", "18:00")[0].id).toBe("place:teatro-massimo:late");
    expect(moved("monreale", "2027-01-29", "12:00", "13:30")[0].id).toBe("place:monreale:closing");
  });
});

describe("placeNoticeAlerts", () => {
  const notice = { stopId: "monreale", date: "2027-01-29", severity: "urgent" as const, titleHe: "סגור", bodyHe: "סגור", url: "https://news.example/1" };

  it("pushes an urgent finding for today or tomorrow at once", () => {
    const now = tripLocal("2027-01-28T14:00");
    expect(placeNoticeAlerts([notice], now)[0]).toMatchObject({ id: "site:monreale:https://news.example/1", severity: "urgent", pushAt: [now.toISOString()], digest: false });
  });

  it("keeps an urgent finding further ahead as a warning in the briefing", () => {
    expect(placeNoticeAlerts([notice], tripLocal("2027-01-24T06:00"))[0]).toMatchObject({ severity: "warning", pushAt: [], digest: true });
  });
});
