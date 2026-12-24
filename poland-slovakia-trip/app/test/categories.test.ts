import { describe, expect, it } from "vitest";
import type { TripAlert } from "@trip/shared";
import { CATEGORY_HE, GROUPS, worstOf } from "../src/categories";

const alert = (id: string, category: TripAlert["category"], severity: TripAlert["severity"]): TripAlert => ({
  id,
  category,
  severity,
  date: "2027-05-24",
  titleHe: id,
  bodyHe: "",
  pushAt: [],
  digest: true,
});

describe("worstOf", () => {
  it("shows an info alert rather than all clear", () => {
    expect(worstOf([alert("air:rynek", "air", "info")], ["air"])?.id).toBe("air:rynek");
  });

  it("prefers the most severe alert of the group", () => {
    const alerts = [alert("cold:x", "cold", "info"), alert("weather:x", "weather", "warning"), alert("air:y", "air", "urgent")];
    expect(worstOf(alerts, ["weather", "cold", "fog"])?.id).toBe("weather:x");
  });

  it("rolls every alert category except reminders up into exactly one tile", () => {
    const shown = GROUPS.flatMap((g) => g.categories);
    expect([...shown].sort()).toEqual(Object.keys(CATEGORY_HE).filter((c) => c !== "reminder").sort());
  });

  it("is all clear without alerts in the group", () => {
    expect(worstOf([alert("air:y", "air", "urgent")], ["road", "flight"])).toBeUndefined();
  });
});
