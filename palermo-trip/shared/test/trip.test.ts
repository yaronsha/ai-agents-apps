import { describe, expect, it } from "vitest";
import { addDays, allStops, applyChoices, dayOf, googleMapsDirections, HUBS, plannedStops, placeOf, publicTrip, validChoice } from "../src";
import { trip } from "../src/private";

const SUNDAY = "2027-01-31";
const plans = publicTrip.days.flatMap((d) => (d.variants ?? [d]).map((p) => ({ ...p, date: d.date })));

describe("the itinerary", () => {
  it("has one day for each date from start to end", () => {
    expect(publicTrip.days.map((d) => d.date)).toEqual(Array.from({ length: 6 }, (_, i) => addDays("2027-01-27", i)));
    expect(publicTrip.days.at(-1)!.date).toBe(publicTrip.endDate);
  });

  it("keeps stops in order, without overlaps, on their own day", () => {
    for (const p of plans) {
      p.stops.forEach((s, i) => {
        expect(s.start.slice(0, 10), s.id).toBe(p.date);
        expect(s.end > s.start, s.id).toBe(true);
        if (i) expect(s.start >= p.stops[i - 1].end, `${p.stops[i - 1].id} overlaps ${s.id}`).toBe(true);
      });
    }
  });

  it("gives every stop, drive and reminder an id of its own, since pushes and forecasts are kept by id", () => {
    const ids = plans.flatMap((p) => [...p.stops, ...p.drives, ...p.reminders].map((x) => x.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("knows both ends of every drive, and never arrives after the next stop starts", () => {
    for (const p of plans) {
      for (const d of p.drives) {
        expect(placeOf(trip, d.fromId), `${d.id} from`).toBeDefined();
        expect(placeOf(trip, d.toId), `${d.id} to`).toBeDefined();
        const to = p.stops.find((s) => s.id === d.toId);
        if (to && d.arriveAt) expect(d.arriveAt <= to.start, d.id).toBe(true);
      }
    }
  });

  it("stays within Sicily's west and north", () => {
    for (const s of [...publicTrip.days.flatMap(plannedStops), ...Object.values(HUBS)]) {
      expect(s.lat, s.nameHe).toBeGreaterThan(37.9);
      expect(s.lat, s.nameHe).toBeLessThan(38.2);
      expect(s.lng, s.nameHe).toBeGreaterThan(12.45);
      expect(s.lng, s.nameHe).toBeLessThan(14.05);
    }
  });
});

describe("choosing a plan", () => {
  it("starts with the document's recommendation", () => {
    expect(dayOf(publicTrip, SUNDAY)).toMatchObject({ variantId: "a", titleHe: publicTrip.days[4].variants![0].titleHe });
  });

  it("puts the chosen plan in place and leaves the other days alone", () => {
    const c = applyChoices(publicTrip, { [SUNDAY]: "c" });
    expect(allStops(c).map((s) => s.id)).toContain("gam");
    expect(allStops(c).map((s) => s.id)).not.toContain("cefalu-old-town");
    expect(c.days[1]).toBe(publicTrip.days[1]);
    // Choosing again starts from the variants, not from the last choice.
    expect(applyChoices(c, { [SUNDAY]: "a" })).toEqual(publicTrip);
  });

  it("falls back to the first plan on an unknown choice, which the server refuses anyway", () => {
    expect(dayOf(applyChoices(publicTrip, { [SUNDAY]: "z" }), SUNDAY)!.variantId).toBe("a");
    expect(validChoice(publicTrip, SUNDAY, "z")).toBe(false);
    expect(validChoice(publicTrip, SUNDAY, "b")).toBe(true);
    expect(validChoice(publicTrip, "2027-01-28", "a")).toBe(false);
    expect(validChoice(publicTrip, "prep:tour", "done")).toBe(true);
    expect(validChoice(publicTrip, "prep:nope", "done")).toBe(false);
  });
});

describe("directions", () => {
  it("go to the address when there is one, otherwise to the pin", () => {
    expect(googleMapsDirections({ lat: 1, lng: 2, address: "Via Roma 1, Palermo" })).toContain("destination=Via%20Roma%201%2C%20Palermo");
    expect(googleMapsDirections({ lat: 1, lng: 2 })).toContain("destination=1,2");
  });
});
