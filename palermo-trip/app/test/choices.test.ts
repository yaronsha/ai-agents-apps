import { describe, expect, it } from "vitest";
import { publicTrip, type StopForecast } from "@trip/shared";
import { mergeChoices } from "../src/choices";
import { planForecast } from "../src/screens/Today";

const now = 1_000_000_000;
const min = 60_000;

describe("mergeChoices", () => {
  it("shows a fresh tap over the server's older copy, then trusts the server", () => {
    const local = { "2027-01-31": { value: "c", at: now, synced: true } };
    expect(mergeChoices({ "2027-01-31": "a" }, local, now + min)).toEqual({ "2027-01-31": "c" });
    expect(mergeChoices({ "2027-01-31": "b" }, local, now + 5 * min)).toEqual({ "2027-01-31": "b" });
  });

  it("keeps an unsent choice for a day, not forever", () => {
    const local = { "prep:tour": { value: "done", at: now, synced: false } };
    expect(mergeChoices({}, local, now + 60 * min)).toEqual({ "prep:tour": "done" });
    expect(mergeChoices({}, local, now + 25 * 60 * min)).toEqual({});
  });

  it("clears a tick", () => {
    expect(mergeChoices({ "prep:tour": "done" }, { "prep:tour": { value: "", at: now, synced: true } }, now)).toEqual({});
  });
});

describe("planForecast", () => {
  const [a, , c] = publicTrip.days.find((d) => d.variants)!.variants!;
  const f = (over: Partial<StopForecast>): StopForecast => ({ stopId: "", maxRainProb: 10, rainMm: 0, tempMin: 9, tempMax: 14, thunder: false, pm25Max: null, gustMax: 20, fog: false, ...over });

  it("sums up the worst of a plan's outdoor stops", () => {
    expect(planForecast(a.stops, { "cefalu-old-town": f({}), "cefalu-coffee": f({ maxRainProb: 80, gustMax: 65 }), "cefalu-lunch": f({ thunder: true }) })).toEqual({ text: '14° · גשם 80% · רוח 65 קמ"ש', bad: true });
    expect(planForecast(c.stops, { "ballaro-c": f({}) })).toEqual({ text: "14° · גשם 10%", bad: false });
  });

  it("says nothing before there is a forecast", () => {
    expect(planForecast(a.stops, undefined)).toBeNull();
  });
});
