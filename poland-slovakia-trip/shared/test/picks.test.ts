import { describe, expect, it } from "vitest";
import { PICKS, publicTrip } from "../src";

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

describe("suggestions from the plan document", () => {
  it("sit on a plan day, at a time on that day, with their own id", () => {
    const days = new Set(publicTrip.days.map((d) => d.date));
    expect(PICKS.filter((p) => !days.has(p.date) || !p.at.startsWith(p.date)).map((p) => p.id)).toEqual([]);
    expect(new Set(PICKS.map((p) => p.id)).size).toBe(PICKS.length);
  });

  it("are suggested on a day and at an hour the place is open", () => {
    const bad = PICKS.filter((p) => {
      const f = p.facts;
      const hm = p.at.slice(11);
      return f.closedOn?.includes(weekday(p.date)) || (f.hours && (hm < f.hours.open || hm >= f.hours.close));
    }).map((p) => p.id);
    expect(bad).toEqual([]);
  });

  it("keep the card line short enough for a phone", () => {
    expect(PICKS.filter((p) => p.teaserHe.length > 50).map((p) => p.id)).toEqual([]);
  });
});
