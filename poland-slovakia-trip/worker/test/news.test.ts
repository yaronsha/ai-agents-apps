import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchNews } from "../src/sources/news";

const now = new Date("2027-05-24T03:00:00Z");
const rss = (items: Array<{ title: string; link: string; at: string; source?: string }>) =>
  `<?xml version="1.0"?><rss version="2.0"><channel>${items
    .map(
      (i) =>
        `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link><pubDate>${new Date(i.at).toUTCString()}</pubDate>${i.source ? `<source url="${i.source}">x</source>` : ""}</item>`,
    )
    .join("")}</channel></rss>`;

function stub(byHost: Record<string, () => Response>) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    const path = u.host + u.pathname;
    const hit = Object.entries(byHost).find(([k]) => path.startsWith(k));
    return hit ? hit[1]() : new Response("down", { status: 503 });
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("news sources", () => {
  it("merges the feeds that answer, taking turns, and names the ones that didn't", async () => {
    stub({
      "www.radiokrakow.pl/rss": () =>
        new Response(
          rss([
            { title: "Zakopianka zablokowana po wypadku", link: "https://www.radiokrakow.pl/a", at: "2027-05-24T01:00:00Z" },
            { title: "Remont ulicy w Katowicach", link: "https://www.radiokrakow.pl/off-route", at: "2027-05-24T01:30:00Z" },
            { title: "Zakopane, stara sprawa", link: "https://www.radiokrakow.pl/old", at: "2027-05-20T01:00:00Z" },
          ]),
        ),
      // Bing's links go through a click counter.
      "www.bing.com/news": () =>
        new Response(
          rss([
            {
              title: "Tatra storms &#8211; trails cut",
              link: "http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&tid=1&url=https%3a%2f%2fwww.tvpworld.com%2fnews%2f1&c=1",
              at: "2027-05-24T02:00:00Z",
            },
          ]),
        ),
      // A feed about a whole country keeps only items that name a place on the route.
      "www.teraz.sk": () =>
        new Response(
          rss([
            { title: "Pri Poprade uzavreli cestu", link: "https://www.teraz.sk/1", at: "2027-05-24T00:30:00Z" },
            { title: "V Bratislave otvorili most", link: "https://www.teraz.sk/2", at: "2027-05-24T00:40:00Z" },
          ]),
        ),
    });
    const news = await fetchNews(now);
    expect(news.articles.map((a) => [a.title, a.url, a.domain])).toEqual([
      ["Zakopianka zablokowana po wypadku", "https://www.radiokrakow.pl/a", "radiokrakow.pl"],
      ["Pri Poprade uzavreli cestu", "https://www.teraz.sk/1", "teraz.sk"],
      ["Tatra storms – trails cut", "https://www.tvpworld.com/news/1", "tvpworld.com"],
    ]);
    expect(news.ok).toEqual(["radio-krakow", "teraz-regiony", "bing-en", "bing-pl", "bing-sk"]);
    expect(news.failed.map((f) => f.split(":")[0])).toEqual(["google-news"]);
  });

  it("lets every source into the first places, however busy another feed is", async () => {
    const busy = Array.from({ length: 30 }, (_, i) => ({ title: `Kraków ${i}`, link: `https://www.radiokrakow.pl/${i}`, at: "2027-05-24T02:30:00Z" }));
    stub({
      "www.radiokrakow.pl": () => new Response(rss(busy)),
      "www.teraz.sk": () =>
        new Response(rss([{ title: "Ždiar: lanovka stojí", link: "https://www.teraz.sk/b", at: "2027-05-23T05:00:00Z" }])),
    });
    const titles = (await fetchNews(now)).articles.map((a) => a.title);
    expect(titles.indexOf("Ždiar: lanovka stojí")).toBeLessThan(2);
    expect(titles).toHaveLength(31);
  });

  it("fails only when no source answers", async () => {
    stub({});
    await expect(fetchNews(now)).rejects.toThrow(/radio-krakow: Error: www\.radiokrakow\.pl 503.*google-news/);
  });

  it("does not count a page that isn't a feed as an answer", async () => {
    stub({ "www.radiokrakow.pl": () => new Response("<html>captcha</html>") });
    await expect(fetchNews(now)).rejects.toThrow("not RSS");
  });
});

describe("rss reader", () => {
  it("skips a broken item instead of dropping the feed, and decodes hex entities", async () => {
    const { parseRss } = await import("../src/sources/rss");
    const xml = `<rss><channel>
      <item><title>Bad &#99999999; item</title><link>https://a.example/1</link><source url="not a url">x</source></item>
      <item><title>Road closed &#x2013; Ždiar</title><link>https://a.example/2</link></item>
    </channel></rss>`;
    expect(parseRss(xml, "a.example").map((a) => a.title)).toEqual(["Road closed – Ždiar"]);
  });
});

describe("news triage prompt", () => {
  it("lists the events already reported and asks the model to weigh the source", async () => {
    const { triagePrompt, TRIAGE_SYSTEM } = await import("../src/prompts");
    const { trip } = await import("@trip/shared/private");
    const text = triagePrompt(trip, "2027-05-24", [{ url: "https://x/1", title: "Poprad water cut", domain: "unknown.example", seendate: "" }], ["מים בפופרד"]);
    expect(text).toContain("Already reported:\n- מים בפופרד");
    expect(text).toContain("[unknown.example, ] Poprad water cut");
    expect(TRIAGE_SYSTEM).toMatch(/established news outlet or an official body/);
  });
});

describe("official warnings feed", () => {
  it("reads MeteoAlarm's entries and skips one without a level or times", async () => {
    const { parseWarnings } = await import("../src/sources/meteoalarm");
    const entry = (severity: string, expires: string) => `<entry><title>Orange Wind Warning issued for Slovakia - Poprad</title>
      <cap:areaDesc>Poprad</cap:areaDesc><cap:event>Orange Wind warning</cap:event><cap:severity>${severity}</cap:severity>
      <cap:onset>2027-05-28T08:00:00+02:00</cap:onset><cap:expires>${expires}</cap:expires>
      <cap:geocode><valueName>EMMA_ID</valueName><value>SK706</value></cap:geocode></entry>`;
    const xml = `<feed>${entry("Severe", "2027-05-28T18:00:00+02:00")}${entry("Minor", "2027-05-28T18:00:00+02:00")}${entry("Severe", "soon")}</feed>`;
    expect(parseWarnings(xml)).toEqual([
      { code: "SK706", area: "Poprad", event: "Orange Wind warning", severity: "Severe", onset: "2027-05-28T06:00:00.000Z", expires: "2027-05-28T16:00:00.000Z", url: "https://meteoalarm.org" },
    ]);
  });
});
