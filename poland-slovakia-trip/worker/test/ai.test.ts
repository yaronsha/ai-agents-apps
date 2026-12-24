import { afterEach, describe, expect, it, vi } from "vitest";
import { aiProvider, checkPlaces, replan, translateAdvisory, triageNews } from "../src/ai";
import { placeTargets } from "../src/places";
import { DAILY_CAPS } from "../src/engine";
import worker from "../src/index";
import { FakeKV, makeEnv, trip } from "./fakes";

afterEach(() => vi.unstubAllGlobals());

/** Answers OpenAI's Responses API with `text`, recording what was asked. */
function stubOpenAI(text: string, seen: Array<{ url: string; body: Record<string, unknown> }>, extra: Record<string, unknown> = {}) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    seen.push({ url: req.url, body: (await req.json()) as Record<string, unknown> });
    const body = {
      id: "resp_1",
      object: "response",
      created_at: 0,
      status: "completed",
      model: "stub",
      output: [{ type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }],
      ...extra,
    };
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  };
}

const day = trip.days[3].date;
const articles = [
  { url: "https://a/1", title: "Accident closes the S7 near Zakopane", domain: "a", seendate: "" },
  { url: "https://a/2", title: "Football results", domain: "a", seendate: "" },
];

describe("ai provider", () => {
  it("picks the configured provider only when its key is set", async () => {
    const env = await makeEnv(new FakeKV());
    expect(aiProvider(env)).toBe(null);
    expect(aiProvider({ ...env, ANTHROPIC_API_KEY: "k" })).toBe("claude");
    expect(aiProvider({ ...env, AI_PROVIDER: "openai", ANTHROPIC_API_KEY: "k" })).toBe(null);
    expect(aiProvider({ ...env, AI_PROVIDER: "openai", OPENAI_API_KEY: "k" })).toBe("openai");
    expect(aiProvider({ ...env, AI_PROVIDER: "OpenAI", OPENAI_API_KEY: "k" })).toBe("openai");
  });

  it("triages news with OpenAI when configured", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const answer = {
      items: [
        { index: 0, relevant: true, severity: "urgent", affectedDate: day, titleHe: "כביש S7 חסום", bodyHe: "תאונה." },
        { index: 1, relevant: false, severity: "info", affectedDate: "", titleHe: "", bodyHe: "" },
      ],
    };
    vi.stubGlobal("fetch", stubOpenAI(JSON.stringify(answer), seen));
    const items = await triageNews(env, trip, day, articles);
    expect(items).toEqual([{ url: "https://a/1", date: day, severity: "urgent", titleHe: "כביש S7 חסום", bodyHe: "תאונה." }]);
    expect(seen[0].url).toBe("https://api.openai.com/v1/responses");
    expect(seen[0].body.model).toBe("gpt-6-luna");
    expect(seen[0].body.reasoning).toEqual({ effort: "low" });
  });

  it("checks places with OpenAI's web search when configured, and drops made-up links", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const item = { stopId: "bachledka", date: "2027-05-26", severity: "warning", titleHe: "שעות חדשות", bodyHe: "לפי הפארק.", url: "https://park.example/news" };
    const cited = { ...item, url: "https://www.news.example/closed?id=7" };
    const madeUp = { ...item, severity: "urgent", url: "https://www.tvpworld.com/made-up" };
    const text = JSON.stringify({ items: [item, cited, madeUp, { ...item, stopId: "not-on-the-plan" }] });
    const output = [
      { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "bachledka", sources: [{ type: "url", url: "https://park.example/news/" }] } },
      {
        type: "message",
        id: "msg_1",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [{ type: "url_citation", url: "https://news.example/closed?id=7&utm_source=openai", title: "", start_index: 0, end_index: 0 }] }],
      },
    ];
    vi.stubGlobal("fetch", stubOpenAI(text, seen, { output }));
    const items = await checkPlaces(env, "2027-05-25", placeTargets(trip, ["2027-05-26"]));
    expect(items).toEqual([item, cited]);
    expect(seen[0].body.tools).toEqual([{ type: "web_search" }]);
    expect(seen[0].body.include).toEqual(["web_search_call.action.sources"]);
  });

  it("ignores web search sources that have no link, such as OpenAI's live data feeds", async () => {
    // Seen live on the Thailand app: a search listed { type: "api", name: "oai-weather" } next to pages,
    // and cleaning up its missing url threw "Cannot read properties of undefined (reading 'replace')".
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const item = { stopId: "bachledka", date: "2027-05-26", severity: "warning", titleHe: "שעות חדשות", bodyHe: "לפי הפארק.", url: "https://park.example/news" };
    const text = JSON.stringify({ items: [item] });
    const sources = [{ type: "api", name: "oai-weather" }, { type: "url", url: "https://park.example/news" }];
    const output = [
      { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "bachledka", sources } },
      { type: "web_search_call", id: "ws_2", status: "completed", action: { type: "open_page", url: null } },
      { type: "message", id: "msg_1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] },
    ];
    vi.stubGlobal("fetch", stubOpenAI(text, [], { output }));
    expect(await checkPlaces(env, "2027-05-25", placeTargets(trip, ["2027-05-26"]))).toEqual([item]);
  });

  it("reports a triage answer cut off by the token cap clearly", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    vi.stubGlobal("fetch", stubOpenAI('{"items":[{"index":0,', [], { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }));
    await expect(triageNews(env, trip, day, articles)).rejects.toThrow("OpenAI triage incomplete: max_output_tokens");
  });

  it("tells the app when the AI provider is out of credits", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ error: { type: "insufficient_quota", code: "insufficient_quota", message: "You exceeded your current quota" } }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const res = await worker.fetch(
      new Request("https://w/api/replan", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify({ date: day }) }),
      env,
    );
    expect(res.status).toBe(502);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await res.json()).toEqual({ error: "נגמרה המכסה או הקרדיט אצל ספק ה־AI" });
  }, 20_000); // the SDK retries a 429 twice with backoff first

  it("re-plans with OpenAI through the http api", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", stubOpenAI("לצאת ב־8:00 במקום 9:00.", seen));
    const res = await worker.fetch(
      new Request("https://w/api/replan", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify({ date: day, problem: "גשם" }) }),
      env,
    );
    expect(await res.json()).toEqual({ text: "לצאת ב־8:00 במקום 9:00." });
    expect(seen[0].body.model).toBe("gpt-6.1-terra");
    expect(String(seen[0].body.input)).toContain("מה קרה: גשם");
  });

  it("caps re-plans per day and counts failed ones too", async () => {
    const kv = new FakeKV();
    const env = { ...(await makeEnv(kv)), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", stubOpenAI("תוכנית", seen));
    const ask = () =>
      worker.fetch(new Request("https://w/api/replan", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify({ date: day }) }), env);
    for (let i = 0; i < DAILY_CAPS.replan; i++) expect((await ask()).status).toBe(200);
    const res = await ask();
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: string }).error).toContain("מכסה היומית");
    expect(seen).toHaveLength(DAILY_CAPS.replan);
  });

  it("answers 400, not 500, to a body that isn't JSON", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const res = await worker.fetch(new Request("https://w/api/replan", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: "{oops" }), env);
    expect(res.status).toBe(400);
  });

  it("says when OpenAI is chosen but has no key", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", ANTHROPIC_API_KEY: "k" };
    const res = await worker.fetch(
      new Request("https://w/api/replan", { method: "POST", headers: { "X-Trip-Token": "secret" }, body: JSON.stringify({ date: day }) }),
      env,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "אין מפתח OpenAI בשרת" });
  });

  it("returns the refusal note when OpenAI answers with no text", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    vi.stubGlobal("fetch", stubOpenAI("", []));
    expect(await replan(env, trip, day, [], "")).toContain("לא הצלחתי");
  });

  it("translates a travel advice change with OpenAI's triage model", async () => {
    const env = { ...(await makeEnv(new FakeKV())), AI_PROVIDER: "openai", OPENAI_API_KEY: "k" };
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", stubOpenAI(" לא לנסוע ליד הגבול. ", seen));
    expect(await translateAdvisory(env, "Avoid the border.")).toBe("לא לנסוע ליד הגבול.");
    expect(seen[0].body.model).toBe("gpt-6-luna");
    expect(seen[0].body.input).toBe("Avoid the border.");
  });
});
