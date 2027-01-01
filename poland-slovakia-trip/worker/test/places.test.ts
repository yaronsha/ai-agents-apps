import { afterEach, describe, expect, it, vi } from "vitest";
import { fromLocal } from "@trip/shared";
import { checkPlaces } from "../src/ai";
import { DAILY_CAPS, runCheck } from "../src/engine";
import { placeCheckDates, PLACES_PER_CALL, placeTargets } from "../src/places";
import { FakeKV, makeEnv, stubFetch, trip, type FetchLog } from "./fakes";

afterEach(() => vi.unstubAllGlobals());

const REAL = "https://spectator.sme.sk/bachledka-closed";

/** A Claude answer that searched once (finding REAL) and then answered `items` as JSON. */
function claudeAnswer(items: unknown[], stop_reason = "end_turn") {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-haiku-4-5",
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    content: [
      { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "Bachledka closed" } },
      { type: "web_search_tool_result", tool_use_id: "srvtoolu_1", content: [{ type: "web_search_result", url: REAL, title: "t", encrypted_content: "", page_age: null }] },
      ...(stop_reason === "pause_turn" ? [] : [{ type: "text", text: `Here is what I found:\n${JSON.stringify({ items })}` }]),
    ],
  };
}

const finding = (url: string) => ({ stopId: "bachledka", date: "2027-05-26", severity: "urgent", titleHe: "רכבל בחלדקה סגור", bodyHe: "לפי Spectator.", url });

function stubClaude(answers: unknown[], seen: Array<Record<string, unknown>>, rest = stubFetch({ urls: [], pushes: 0 })) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    if (new URL(req.url).host !== "api.anthropic.com") return rest(input, init);
    seen.push((await req.json()) as Record<string, unknown>);
    return new Response(JSON.stringify(answers[Math.min(seen.length - 1, answers.length - 1)]), { headers: { "Content-Type": "application/json" } });
  };
}

describe("place check schedule", () => {
  it("looks at today's and tomorrow's stops at 06:00 and 14:00 during the trip", () => {
    expect(placeCheckDates(trip, fromLocal("2027-05-25T06:00"))).toEqual(["2027-05-25", "2027-05-26"]);
    expect(placeCheckDates(trip, fromLocal("2027-05-25T14:10"))).toEqual(["2027-05-25", "2027-05-26"]);
    expect(placeCheckDates(trip, fromLocal("2027-05-25T14:30"))).toEqual([]);
    expect(placeCheckDates(trip, fromLocal("2027-05-25T10:00"))).toEqual([]);
  });

  it("looks at every stop once a week before the trip", () => {
    expect(placeCheckDates(trip, fromLocal("2027-04-19T06:00"))).toHaveLength(trip.days.length); // a Monday
    expect(placeCheckDates(trip, fromLocal("2027-04-20T06:00"))).toEqual([]);
  });

  it("repeats a failed weekly check the next morning instead of a week later", () => {
    expect(placeCheckDates(trip, fromLocal("2027-05-18T06:00"), true)).toHaveLength(trip.days.length); // a Tuesday
    expect(placeCheckDates(trip, fromLocal("2027-05-18T09:00"), true)).toEqual([]);
    expect(placeCheckDates(trip, fromLocal("2027-05-18T06:00"))).toEqual([]);
  });

  it("starts the weekly check only a few weeks before the trip", () => {
    expect(placeCheckDates(trip, fromLocal("2027-01-04T06:00"))).toEqual([]); // a Monday
  });

  it("also checks the plan's suggestions, on their day", () => {
    const targets = placeTargets(trip, ["2027-05-25"]);
    expect(targets.find((t) => t.stopId === "pick-termy")).toMatchObject({ start: "2027-05-25T16:00", end: "2027-05-25T17:00" });
  });

  it("fits every stop into the daily cap of the weekly check", () => {
    const all = placeTargets(trip, trip.days.map((d) => d.date));
    expect(all.length).toBeLessThanOrEqual(DAILY_CAPS.places * PLACES_PER_CALL);
  });

  it("skips the airport, which the flight check covers", () => {
    const ids = placeTargets(trip, ["2027-05-22"]).map((t) => t.stopId);
    expect(ids).toContain("pick-vincitore");
    expect(ids).not.toContain("cnx-arrive");
  });
});

describe("checkPlaces with Claude", () => {
  const targets = placeTargets(trip, ["2027-05-26"]);

  it("keeps findings whose link the search returned and drops made-up links", async () => {
    const env = { ...(await makeEnv(new FakeKV())), ANTHROPIC_API_KEY: "k" };
    const seen: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", stubClaude([claudeAnswer([finding(REAL), finding("https://made.up/page")])], seen));
    const items = await checkPlaces(env, "2027-05-25", targets);
    expect(items).toEqual([{ ...finding(REAL), severity: "urgent" }]);
    expect(seen[0].tools).toEqual([{ type: "web_search_20250305", name: "web_search", max_uses: 2 * targets.length }]);
    expect(String((seen[0].messages as Array<{ content: string }>)[0].content)).toContain("stopId bachledka");
  });

  it("carries on a search turn that paused", async () => {
    const env = { ...(await makeEnv(new FakeKV())), ANTHROPIC_API_KEY: "k" };
    const seen: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", stubClaude([claudeAnswer([], "pause_turn"), claudeAnswer([finding(REAL)])], seen));
    expect(await checkPlaces(env, "2027-05-25", targets)).toHaveLength(1);
    expect((seen[1].messages as unknown[]).length).toBe(2);
  });

  it("fails clearly when the answer has no JSON", async () => {
    const env = { ...(await makeEnv(new FakeKV())), ANTHROPIC_API_KEY: "k" };
    const answer = { ...claudeAnswer([]), content: [{ type: "text", text: "Sorry." }] };
    vi.stubGlobal("fetch", stubClaude([answer], []));
    await expect(checkPlaces(env, "2027-05-25", targets)).rejects.toThrow(/no JSON/);
  });
});

describe("place check in the cron run", () => {
  it("turns a finding into an alert, keeps it, and replaces it when the stop is checked again", async () => {
    const kv = new FakeKV();
    const env = { ...(await makeEnv(kv)), ANTHROPIC_API_KEY: "k" };
    const log: FetchLog = { urls: [], pushes: 0 };
    const seen: Array<Record<string, unknown>> = [];
    const placeCalls = () => seen.filter((b) => String(b.system).includes("You check places")).length;
    vi.stubGlobal("fetch", stubClaude([claudeAnswer([finding(REAL)])], seen, stubFetch(log)));

    const state = await runCheck(env, fromLocal("2027-05-25T14:00"));
    const alert = state.alerts.find((a) => a.id === `site:bachledka:${REAL}`);
    expect(alert).toMatchObject({ category: "place", severity: "urgent", date: "2027-05-26" });
    expect(state.sources.places.ok).toBe(true);
    const calls = placeCalls();
    expect(calls).toBeGreaterThan(0);

    // Between checks the finding stays, with no new searches.
    const later = await runCheck(env, fromLocal("2027-05-25T16:00"));
    expect(later.alerts.some((a) => a.id === alert!.id)).toBe(true);
    expect(placeCalls()).toBe(calls);

    // The next check finds the place open again: the old finding goes.
    vi.stubGlobal("fetch", stubClaude([claudeAnswer([])], seen, stubFetch(log)));
    const next = await runCheck(env, fromLocal("2027-05-26T06:00"));
    expect(next.alerts.some((a) => a.id === alert!.id)).toBe(false);
  });

  it("runs the weekly check's searches at the same time, and keeps what the others found when one fails", async () => {
    const kv = new FakeKV();
    const env = { ...(await makeEnv(kv)), ANTHROPIC_API_KEY: "k" };
    const rest = stubFetch({ urls: [], pushes: 0 });
    let inFlight = 0;
    let most = 0;
    let calls = 0;
    let failedOne = false;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const req = new Request(input, init);
      if (new URL(req.url).host !== "api.anthropic.com") return rest(input, init);
      const body = (await req.json()) as { system: string; messages: Array<{ content: string }> };
      if (!body.system.includes("You check places")) return new Response("{}", { status: 500 });
      calls++;
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
      const hasBachledka = body.messages[0].content.includes("stopId bachledka:");
      if (!hasBachledka && !failedOne && (failedOne = true)) return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "down" } }), { status: 500 });
      return new Response(JSON.stringify(claudeAnswer(hasBachledka ? [finding(REAL)] : [])), { headers: { "Content-Type": "application/json" } });
    });

    // A Monday before the trip: every stop is checked, in several batches.
    const state = await runCheck(env, fromLocal("2027-05-17T06:00"));
    expect(calls).toBeGreaterThan(1);
    expect(most).toBe(calls);
    expect(state.sources.places.ok).toBe(false);
    expect(state.alerts.some((a) => a.id === `site:bachledka:${REAL}`)).toBe(true);
    const saved = JSON.parse((await kv.get("places:items")) ?? "[]") as Array<{ stopId: string }>;
    expect(saved.map((n) => n.stopId)).toEqual(["bachledka"]);
  });

  it("shows the bundled facts without any AI key", async () => {
    const env = await makeEnv(new FakeKV());
    vi.stubGlobal("fetch", stubFetch({ urls: [], pushes: 0 }));
    const state = await runCheck(env, fromLocal("2027-05-25T06:00"));
    expect(state.alerts.some((a) => a.id === "place:remuh:early")).toBe(true);
    expect(state.sources.places).toBeUndefined();
  });
});
