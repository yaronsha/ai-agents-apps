import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchNews } from "../src/sources/news";

const now = new Date("2027-01-28T03:00:00Z");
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
      // Bing's links go through a click counter.
      "www.bing.com/news": () =>
        new Response(
          rss([
            { title: "Allerta meteo &#8211; Trapani", link: "http://www.bing.com/news/apiclick.aspx?ref=FexRss&tid=1&url=https%3a%2f%2fwww.ansa.it%2fsicilia%2f1&c=1", at: "2027-01-28T02:00:00Z" },
            { title: "Vecchia notizia", link: "https://www.ansa.it/old", at: "2027-01-24T01:00:00Z" },
          ]),
        ),
      // The busy local feed keeps only headlines about closures, weather, transport and safety.
      "www.palermotoday.it": () =>
        new Response(
          rss([
            { title: "Via Roma chiusa al traffico sabato", link: "https://www.palermotoday.it/1", at: "2027-01-28T00:30:00Z" },
            { title: "Il ristorante stellato apre a Mondello", link: "https://www.palermotoday.it/2", at: "2027-01-28T00:40:00Z" },
          ]),
        ),
    });
    const news = await fetchNews(now);
    expect(news.articles.map((a) => [a.title, a.url, a.domain])).toEqual([
      ["Allerta meteo – Trapani", "https://www.ansa.it/sicilia/1", "ansa.it"],
      ["Via Roma chiusa al traffico sabato", "https://www.palermotoday.it/1", "palermotoday.it"],
    ]);
    expect(news.ok).toEqual(["bing-it", "bing-strikes", "bing-en", "palermotoday"]);
    expect(news.failed.map((f) => f.split(":")[0])).toEqual(["google-news"]);
  });

  it("lets every source into the first places, however busy another feed is", async () => {
    const busy = Array.from({ length: 30 }, (_, i) => ({ title: `Traffico ${i}`, link: `https://www.palermotoday.it/${i}`, at: "2027-01-28T02:30:00Z" }));
    stub({
      "www.palermotoday.it": () => new Response(rss(busy)),
      "www.bing.com/news": () => new Response(rss([{ title: "Erice cable car shut", link: "https://example.com/b", at: "2027-01-27T05:00:00Z" }])),
    });
    const titles = (await fetchNews(now)).articles.map((a) => a.title);
    expect(titles.indexOf("Erice cable car shut")).toBeLessThan(2);
    expect(titles).toHaveLength(31);
  });

  it("fails only when no source answers", async () => {
    stub({});
    await expect(fetchNews(now)).rejects.toThrow(/bing-it: Error: www.bing.com 503.*google-news/);
  });

  it("does not count a page that isn't a feed as an answer", async () => {
    stub({ "www.bing.com": () => new Response("<html>captcha</html>") });
    await expect(fetchNews(now)).rejects.toThrow("not RSS");
  });
});

describe("rss reader", () => {
  it("skips a broken item instead of dropping the feed, and decodes hex entities", async () => {
    const { parseRss } = await import("../src/sources/rss");
    const xml = `<rss><channel>
      <item><title>Bad &#99999999; item</title><link>https://a.example/1</link><source url="not a url">x</source></item>
      <item><title>Road closed &#x2013; Erice</title><link>https://a.example/2</link></item>
    </channel></rss>`;
    expect(parseRss(xml, "a.example").map((a) => a.title)).toEqual(["Road closed – Erice"]);
  });
});

describe("news triage prompt", () => {
  it("lists the events already reported and asks the model to weigh the source", async () => {
    const { triagePrompt, TRIAGE_SYSTEM } = await import("../src/prompts");
    const { trip } = await import("@trip/shared/private");
    const text = triagePrompt(trip, "2027-01-28", [{ url: "https://x/1", title: "Water cut in Kalsa", domain: "unknown.example", seendate: "" }], ["הפסקת מים"]);
    expect(text).toContain("Already reported:\n- הפסקת מים");
    expect(text).toContain("[unknown.example, ] Water cut in Kalsa");
    expect(TRIAGE_SYSTEM).toMatch(/established news outlet or an official body/);
  });
});
