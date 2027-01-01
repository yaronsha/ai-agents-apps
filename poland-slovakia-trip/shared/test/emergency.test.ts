import { describe, expect, it } from "vitest";
import { dayOf, emergencyNumbers, hospitals, hospitalsByDistance, publicTrip } from "../src";

describe("hospitalsByDistance", () => {
  it("puts the Zakopane hospital first when the phone is in Zakopane", () => {
    const list = hospitalsByDistance({ lat: 49.2925, lng: 19.9554 });
    expect(list[0].name).toBe("Szpital Powiatowy, Zakopane");
    expect(list[0].km).toBeLessThan(2);
  });

  it("puts the Poprad hospital first when the phone is in Spišská Sobota", () => {
    expect(hospitalsByDistance({ lat: 49.0658, lng: 20.3159 })[0].area).toBe("פופרד");
  });

  it("sorts nearest first and keeps every hospital", () => {
    const list = hospitalsByDistance({ lat: 50.06, lng: 19.94 });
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

describe("emergency numbers", () => {
  it("start with 112, which works in both countries", () => {
    expect(emergencyNumbers[0]).toMatchObject({ phone: "112" });
    expect(emergencyNumbers[0].country).toBeUndefined();
  });

  it("dial hospitals in international format, so a roaming phone gets through", () => {
    expect(hospitals.filter((h) => h.phone && !/^\+(48|421)\d{9}$/.test(h.phone)).map((h) => h.name)).toEqual([]);
  });
});
