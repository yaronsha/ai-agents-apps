import { afterEach, describe, expect, it, vi } from "vitest";
import { fromLocal } from "@trip/shared";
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

    const state = await runCheck(env, fromLocal("2027-05-26T12:00"));
    const ids = state.alerts.map((a) => a.id);

    expect(ids).toContain("weather:strbske-lake:rain");
    expect(ids.some((id) => id.includes("morskie-oko"))).toBe(false); // past days are not fetched
    expect(ids).toContain("quake:us7");
    expect(state.dayStatus["2027-05-26"]).toBe("red");
    expect(state.forecasts["strbske-lake"].maxRainProb).toBe(85);
    expect(log.pushes).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(kv.data.get("sent")!)).toContain("quake:us7#0");
  });

  it("asks Open-Meteo only for dates it allows, also just after local midnight", async () => {
    // Open-Meteo counts its 16 days from the UTC date; at 00:15 local time that is still the day
    // before, so today + 15 is refused with a 400 (seen live every night on the Thailand app).
    const env = await makeEnv(new FakeKV());
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));
    const now = fromLocal("2027-05-17T00:15");
    const state = await runCheck(env, now);
    const url = new URL(log.urls.find((u) => u.includes("api.open-meteo.com"))!);
    const utcLimit = new Date(now.getTime() + 15 * 86_400_000).toISOString().slice(0, 10);
    expect(url.searchParams.get("end_date")! <= utcLimit).toBe(true);
    expect(url.searchParams.get("end_date")).toBe("2027-05-31");
    expect(state.sources.weather.ok).toBe(true);
  });

  it("keeps an official warning through an hour when MeteoAlarm is down", async () => {
    const env = await makeEnv(new FakeKV());
    const base = stubFetch({ urls: [], pushes: 0 }, "2099-01-01");
    const entry = `<entry><cap:geocode><valueName>EMMA_ID</valueName><value>PL1217</value></cap:geocode><cap:areaDesc>Tatrzański</cap:areaDesc>
      <cap:event>Orange Wind warning</cap:event><cap:severity>Severe</cap:severity>
      <cap:onset>2027-05-24T06:00:00+02:00</cap:onset><cap:expires>2027-05-24T20:00:00+02:00</cap:expires></entry>`;
    let down = false;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes("feeds.meteoalarm.org")) return base(input, init);
      return down ? new Response("down", { status: 503 }) : new Response(`<feed xmlns="http://www.w3.org/2005/Atom">${url.endsWith("poland") ? entry : ""}</feed>`);
    });
    const id = "official:2027-05-24:wind:Severe";
    expect((await runCheck(env, fromLocal("2027-05-24T09:00"))).alerts.map((a) => a.id)).toContain(id);
    down = true;
    const later = await runCheck(env, fromLocal("2027-05-24T10:00"));
    expect(later.sources.official.ok).toBe(false);
    expect(later.alerts.map((a) => a.id)).toContain(id);
    expect((await runCheck(env, fromLocal("2027-05-24T20:00"))).alerts.map((a) => a.id)).not.toContain(id);
  });

  it("follows each country's travel advice on its own", async () => {
    const env = await makeEnv(new FakeKV());
    const base = stubFetch({ urls: [], pushes: 0 }, "2099-01-01");
    let slovakia = "2027-05-01T10:00:00Z";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.endsWith("/slovakia") || !url.includes("gov.uk")) return base(input, init);
      return new Response(JSON.stringify({ public_updated_at: slovakia, details: { change_description: "Trails closed near Poprad." } }));
    });
    await runCheck(env, fromLocal("2027-05-24T09:00"));
    slovakia = "2027-05-24T07:30:00Z";
    const state = await runCheck(env, fromLocal("2027-05-24T10:00"));
    expect(state.alerts.filter((a) => a.category === "advisory").map((a) => a.id)).toEqual(["advisory:SK:2027-05-24T07:30:00Z"]);
  });

  it("pushes a booking reminder months before the trip", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));
    await runCheck(env, fromLocal("2027-03-01T11:45"));
    expect(log.pushes).toBe(1);
    expect(JSON.parse(kv.data.get("sent")!)).toEqual(["reminder:r30-book#0"]);
  });

  it("does not push the same alert twice on the next run", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log));

    await runCheck(env, fromLocal("2027-05-26T12:00"));
    const first = log.pushes;
    await runCheck(env, fromLocal("2027-05-26T12:15"));
    expect(log.pushes).toBe(first);
  });

  it("keeps each source's last check when a later run skips it", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    vi.stubGlobal("fetch", stubFetch({ urls: [], pushes: 0 }));

    await runCheck(env, fromLocal("2027-05-26T12:00"));
    const state = await runCheck(env, fromLocal("2027-05-26T12:15"));
    expect(state.sources.advisory).toMatchObject({ ok: true, at: fromLocal("2027-05-26T12:00").toISOString() });
    expect(state.sources.weather.at).toBe(fromLocal("2027-05-26T12:00").toISOString());
    expect(state.sources.quakes.at).toBe(fromLocal("2027-05-26T12:15").toISOString());
  });

  it("sends the 20:00 briefing once", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    await kv.put("subs", JSON.stringify([await makeSubscription()]));
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log, "2099-01-01"));

    await runCheck(env, fromLocal("2027-05-25T20:00"));
    const after = log.pushes;
    await runCheck(env, fromLocal("2027-05-25T20:15"));
    expect(after).toBeGreaterThanOrEqual(1);
    expect(log.pushes).toBe(after);
    expect(JSON.parse(kv.data.get("sent")!)).toContain("digest:2027-05-25");
  });

  it("skips paid sources without keys and stays within the KV write budget", async () => {
    const kv = new FakeKV();
    const env = await makeEnv(kv);
    const log: FetchLog = { urls: [], pushes: 0 };
    vi.stubGlobal("fetch", stubFetch(log, "2099-01-01"));

    for (let m = 0; m < 24 * 60; m += 15) {
      const t = new Date(fromLocal("2027-05-27T00:00").getTime() + m * 60_000);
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
    await runCheck(env, fromLocal("2027-05-26T08:00"), { dryRun: true });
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
