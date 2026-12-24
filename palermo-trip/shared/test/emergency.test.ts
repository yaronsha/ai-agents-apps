import { describe, expect, it } from "vitest";
import { dayOf, hospitals, hospitalsByDistance, publicTrip } from "../src";

describe("hospitalsByDistance", () => {
  it("puts the local hospital first in Cefalù and in Erice", () => {
    expect(hospitalsByDistance({ lat: 38.0397, lng: 14.0239 })[0].area).toBe("צ'פאלו");
    expect(hospitalsByDistance({ lat: 38.037, lng: 12.5873 })[0].area).toBe("טרפאני");
  });

  it("sorts nearest first and keeps every hospital", () => {
    const list = hospitalsByDistance({ lat: 38.117, lng: 13.361 });
    const kms = list.map((h) => h.km);
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
    expect(list).toHaveLength(hospitals.length);
  });

  it("falls back to the day's first stop the same way", () => {
    const day = publicTrip.days.find((d) => d.stops.length > 0)!;
    const first = dayOf(publicTrip, day.date)!.stops[0];
    const list = hospitalsByDistance(first);
    expect(list[0].km).toBe(Math.min(...list.map((h) => h.km)));
  });
});
