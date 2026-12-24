import { describe, expect, it } from "vitest";
import { allStops, PLACE_ALIAS, PLACE_FACTS, placeAlerts, placeNoticeAlerts, PLACES, publicTrip, fromLocal } from "../src";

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

  it("keep official links absolute", () => {
    const urls = Object.values(PLACE_FACTS).flatMap((f) => f.officialUrls ?? []);
    expect(urls.filter((u) => !/^https:\/\//.test(u))).toEqual([]);
  });
});

describe("placeAlerts", () => {
  const alerts = placeAlerts(publicTrip);
  const byId = (id: string) => alerts.find((a) => a.id === id);

  it("flags a visit planned before the place opens", () => {
    // The plan document says 09:30; the city guide says Remuh opens at 10:00.
    expect(byId("place:remuh:early")).toMatchObject({ date: "2027-05-31", category: "place", severity: "info", digest: true, pushAt: [] });
  });

  it("flags a stop on the weekday its place is closed", () => {
    // The ice cave is closed on Mondays; the plan visits on a Thursday.
    expect(byId("place:dobsinska:closed")).toBeUndefined();
    const monday = { ...publicTrip, days: publicTrip.days.map((d) => (d.stops.some((s) => s.id === "dobsinska") ? { ...d, date: "2027-05-24" } : d)) };
    expect(placeAlerts(monday).find((a) => a.id === "place:dobsinska:closed")?.bodyHe).toContain("שני");
  });

  it("leaves visits inside the opening hours alone", () => {
    expect(byId("place:kezmarok:late")).toBeUndefined();
    expect(alerts.filter((a) => a.stopId === "bachledka")).toEqual([]);
  });

  it("never colors a day: known facts are info only", () => {
    expect(alerts.every((a) => a.severity === "info")).toBe(true);
    const stops = new Set(allStops(publicTrip).map((s) => s.id));
    expect(alerts.every((a) => stops.has(a.stopId!) || stops.has(PLACE_ALIAS[a.stopId!]))).toBe(true);
  });
});

describe("placeNoticeAlerts", () => {
  const notice = { stopId: "bachledka", date: "2027-05-26", severity: "urgent" as const, titleHe: "סגור", bodyHe: "סגור", url: "https://news.example/1" };

  it("pushes an urgent finding for today or tomorrow at once", () => {
    const now = fromLocal("2027-05-25T14:00");
    expect(placeNoticeAlerts([notice], now)[0]).toMatchObject({ id: "site:bachledka:https://news.example/1", severity: "urgent", pushAt: [now.toISOString()], digest: false });
  });

  it("keeps an urgent finding further ahead as a warning in the briefing", () => {
    expect(placeNoticeAlerts([notice], fromLocal("2027-05-20T06:00"))[0]).toMatchObject({ severity: "warning", pushAt: [], digest: true });
  });
});
