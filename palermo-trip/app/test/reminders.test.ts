import { describe, expect, it } from "vitest";
import { publicTrip, type Reminder, type Stop } from "@trip/shared";
import { eveningReminders, remindersBefore } from "../src/screens/Today";

const stop = (id: string, start: string) => ({ id, start }) as Stop;
const rem = (id: string, at: string) => ({ id, at, textHe: id }) as Reminder;

describe("where reminders show without push", () => {
  it("shows every reminder in the trip exactly once: in a stop sheet or as an evening row", () => {
    for (const day of [...publicTrip.days, ...publicTrip.days.flatMap((d) => (d.variants ?? []).map((v) => ({ ...v, date: `${d.date} ${v.id}` })))]) {
      const shown = [...day.stops.flatMap((s) => remindersBefore(day.stops, day.reminders, s)), ...eveningReminders(day.stops, day.reminders)];
      expect(shown.map((r) => r.id).sort(), day.date).toEqual(day.reminders.map((r) => r.id).sort());
    }
  });

  it("keeps the reminders of a day with no stops as rows", () => {
    const ids = publicTrip.days.flatMap((d) => eveningReminders(d.stops, d.reminders).map((r) => r.id));
    expect(ids).toEqual(expect.arrayContaining(["r27-hotel", "r27-offline"]));
  });

  it("counts a reminder after the last stop's start as evening, even while the stop is still on", () => {
    const stops = [stop("a", "2027-01-31T09:30"), stop("b", "2027-01-31T19:30")];
    const day = [rem("before-b", "2027-01-31T19:00"), rem("at-b", "2027-01-31T19:30"), rem("late", "2027-01-31T21:00")];
    expect(eveningReminders(stops, day).map((r) => r.id)).toEqual(["late"]);
    expect(remindersBefore(stops, day, stops[1]).map((r) => r.id)).toEqual(["before-b", "at-b"]);
  });

  it("treats every reminder as evening on a day with no stops", () => {
    expect(eveningReminders([], [rem("x", "2027-02-01T21:00")]).map((r) => r.id)).toEqual(["x"]);
  });
});
