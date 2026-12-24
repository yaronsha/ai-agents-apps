import { afterEach, describe, expect, it, vi } from "vitest";
import { tripLocal } from "@trip/shared";
import { runCheck } from "../src/engine";
import worker from "../src/index";
import { FakeKV, makeEnv, makeSubscription, stubFetch, type FetchLog } from "./fakes";

afterEach(() => vi.unstubAllGlobals());

describe("engine", () => {
  it("raises rain and quake alerts on a trip day and pushes the quake at once", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));

    const state = await runCheck(env, tripLocal("2027-01-30T12:00"));
    const ids = state.alerts.map((a) => a.id);

    expect(ids).toContain("weather:salt-pans:rain");
    expect(ids.some((id) => id.includes("vucciria"))).toBe(false); // past days are not fetched
    expect(ids).toContain("quake:us7");
    expect(state.dayStatus["2027-01-30"]).toBe("red");
    expect(state.forecasts["salt-pans"].maxRainProb).toBe(85);
    expect(log.pushes).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(kv.data.get("sent")!)).toContain("quake:us7#0");
  });

  it("asks Open-Meteo only for dates it allows, also just after midnight in Italy", async () => {
    // Open-Meteo counts its 16 days from the UTC date; at 00:15 in Italy that is still the day before.
    const env = await makeEnv(new FakeKV());
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));
    const state = await runCheck(env, tripLocal("2027-01-14T00:15"));
    const url = new URL(log.urls.find((u) => u.includes("api.open-meteo.com"))!);
    expect(url.searchParams.get("start_date")).toBe("2027-01-27");
    expect(url.searchParams.get("end_date")).toBe("2027-01-28");
    expect(url.searchParams.get("timezone")).toBe("Europe/Rome");
    expect(state.sources.weather.ok).toBe(true);
  });

  it("follows the chosen Sunday plan, and forecasts all three", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    vi.stubGlobal("fetch", stubFetch({ urls: [], pushes: 0 }, "2027-01-31"));
    const before = await runCheck(env, tripLocal("2027-01-30T08:00"));
    expect(before.alerts.map((a) => a.id)).toContain("weather:cefalu-coffee:rain");

    const post = (value: string) =>
      worker.fetch(new Request("https://w/api/choice", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify({ key: "2027-01-31", value }) }), env);
    expect((await post("nope")).status).toBe(400);
    expect(await (await post("c")).json()).toEqual({ choices: { "2027-01-31": "c" } });
    // The app sees the choice before the next check.
    const shown = (await (await worker.fetch(new Request("https://w/api/state", { headers: { "X-Trip-Token": "secret" } }), env)).json()) as { choices: unknown };
    expect(shown.choices).toEqual({ "2027-01-31": "c" });

    const after = await runCheck(env, tripLocal("2027-01-30T08:15"));
    expect(after.alerts.some((a) => a.stopId?.startsWith("cefalu"))).toBe(false);
    expect(after.alerts.map((a) => a.id)).toContain("reminder:r31c-lunch");
    expect(after.forecasts["cefalu-old-town"]).toBeDefined();
    expect(after.forecasts["gam"]).toBeDefined();
  });

  it("keeps the last strikes and official warnings when a later check fails", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    const base = stubFetch({ urls: [], pushes: 0 }, "2099-01-01");
    let down = false;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const host = new URL(String(input instanceof Request ? input.url : input)).host;
      if (host !== "scioperi.mit.gov.it") return base(input, init);
      if (down) return new Response("down", { status: 503 });
      return new Response("<rss><channel><item><title>Sciopero ferroviario nazionale 31 gennaio 2027</title></item></channel></rss>");
    });
    await runCheck(env, tripLocal("2027-01-29T08:00"));
    down = true;
    const state = await runCheck(env, tripLocal("2027-01-29T16:00"));
    expect(state.sources.strikes.ok).toBe(false);
    expect(state.alerts.map((a) => a.id)).toContain("strike:2027-01-31:train");
  });

  it("does not push the same alert twice on the next run", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));

    await runCheck(env, tripLocal("2027-01-30T12:00"));
    const first = log.pushes;
    await runCheck(env, tripLocal("2027-01-30T12:15"));
    expect(log.pushes).toBe(first);
  });

  it("keeps each source's last check when a later run skips it", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    vi.stubGlobal("fetch", stubFetch({ urls: [], pushes: 0 }));

    await runCheck(env, tripLocal("2027-01-30T12:00"));
    const state = await runCheck(env, tripLocal("2027-01-30T12:15"));
    expect(state.sources.advisory).toMatchObject({ ok: true, at: tripLocal("2027-01-30T12:00").toISOString() });
    expect(state.sources.weather.at).toBe(tripLocal("2027-01-30T12:00").toISOString());
    expect(state.sources.quakes.at).toBe(tripLocal("2027-01-30T12:15").toISOString());
  });

  it("sends the 20:00 briefing once", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log, "2099-01-01"));

    await runCheck(env, tripLocal("2027-01-29T20:00"));
    const after = log.pushes;
    await runCheck(env, tripLocal("2027-01-29T20:15"));
    expect(after).toBeGreaterThanOrEqual(1);
    expect(log.pushes).toBe(after);
    expect(JSON.parse(kv.data.get("sent")!)).toContain("digest:2027-01-29");
  });

  it("skips paid sources without keys and stays within the KV write budget", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log, "2099-01-01"));

    for (let m = 0; m < 24 * 60; m += 15) {
      const t = new Date(tripLocal("2027-01-31T00:00").getTime() + m * 60_000);
      await runCheck(env, t);
    }
    expect(log.urls.some((u) => u.includes("googleapis") || u.includes("rapidapi"))).toBe(false);
    expect(kv.writes).toBeLessThan(1000);
  });

  it("previews another moment without saving, pushing or calling paid sources", async () => {
    const kv = new FakeKV();
    const env = { ...(await makeEnv(kv)), ANTHROPIC_API_KEY: "k", GOOGLE_MAPS_KEY: "k", RAPIDAPI_KEY: "k" };
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));
    await runCheck(env, tripLocal("2027-01-30T08:00"), { dryRun: true });
    expect(kv.writes).toBe(0);
    expect(log.urls.some((u) => u.includes("googleapis") || u.includes("rapidapi") || u.includes("anthropic"))).toBe(false);
  });
});

describe("http api", () => {
  it("rejects pushes, state and private trip data without the access code", async () => {
    const env = await makeEnv(new FakeKV());
    const res = await worker.fetch(new Request("https://w/api/test-push", { method: "POST" }), env);
    expect(res.status).toBe(401);
    expect((await worker.fetch(new Request("https://w/api/state"), env)).status).toBe(401);
    expect((await worker.fetch(new Request("https://w/api/trip-private"), env)).status).toBe(401);
  });

  it("says which paid sources have a key, without the keys", async () => {
    const env = { ...(await makeEnv(new FakeKV())), GOOGLE_MAPS_KEY: "k" };
    const body = await (await worker.fetch(new Request("https://w/api/config"), env)).text();
    expect(JSON.parse(body).configured).toMatchObject({ routes: true, flights: false });
    expect(body).not.toContain('"k"');
  });

  it("serves hotels and flights only with the access code", async () => {
    const env = await makeEnv(new FakeKV());
    const res = await worker.fetch(new Request("https://w/api/trip-private", { headers: { "X-Trip-Token": "secret" } }), env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { lodgings: unknown[] }).lodgings.length).toBeGreaterThan(0);
  });

  it("stores a push subscription once per device", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    const sub = await makeSubscription();
    const req = () => new Request("https://w/api/subscribe", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify(sub) });
    await worker.fetch(req(), env);
    const res = await worker.fetch(req(), env);
    expect(((await res.json()) as { devices: number }).devices).toBe(1);
  });
});
