// The news check's sources. Local outlets' own feeds and Bing News search carry it, because they
// answer Cloudflare's addresses; Google News often refuses them (503) and only adds its search when
// it does answer. Learned on the Thailand trip app, where GDELT never answered at all.
import { ROUTE_AREAS } from "@trip/shared";
import { fetchGoogleNews } from "./googlenews";
import { fetchWithTimeout } from "./http";
import { parseRss, type Article } from "./rss";

interface Feed {
  name: string;
  url: string;
  /** A feed about a whole region or country is cut down to items that name a place on the route. */
  wholeCountry?: boolean;
}

const bing = (q: string, market: string) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=RSS&setmkt=${market}&qft=${encodeURIComponent('sortbydate="1"')}`;

export const FEEDS: Feed[] = [
  // Radio Kraków: Polish, the regional public radio, several items a day from Kraków and Podhale.
  { name: "radio-krakow", url: "https://www.radiokrakow.pl/rss", wholeCountry: true },
  // TERAZ.sk, the Slovak news agency's site: its regions desk covers all of Slovakia.
  { name: "teraz-regiony", url: "https://www.teraz.sk/rss/regiony.rss", wholeCountry: true },
  // Bing News search, newest first, in English, Polish and Slovak.
  { name: "bing-en", url: bing('Zakopane OR "Tatra Mountains" OR Krakow OR "High Tatras"', "en-US") },
  { name: "bing-pl", url: bing('Zakopane OR Tatry OR "Morskie Oko" OR Zakopianka OR Wieliczka', "pl-PL") },
  { name: "bing-sk", url: bing('"Vysoké Tatry" OR "Štrbské Pleso" OR Poprad OR Kežmarok OR Ždiar', "sk-SK") },
];

/** How far back a feed item may be; older items were dealt with by earlier runs, or are stale. */
const MAX_AGE_MS = 48 * 3_600_000;

/** Bing's feed links go through a click counter; the article's own link is in its url parameter. */
function unwrapBing(a: Article): Article {
  try {
    const u = new URL(a.url);
    const real = u.hostname.endsWith("bing.com") ? u.searchParams.get("url") : null;
    return real && /^https?:\/\//.test(real) ? { ...a, url: real, domain: new URL(real).hostname.replace(/^www\./, "") } : a;
  } catch {
    return a;
  }
}

async function fetchFeed(feed: Feed): Promise<Article[]> {
  const host = new URL(feed.url).host;
  const res = await fetchWithTimeout(feed.url, { headers: { "User-Agent": "Mozilla/5.0 (trip-app)" } });
  const xml = await res.text();
  if (!res.ok) throw new Error(`${host} ${res.status}`);
  if (!/<rss[\s>]/.test(xml)) throw new Error(`${host}: not RSS`);
  const items = parseRss(xml, host.replace(/^www\./, "")).map(unwrapBing);
  return feed.wholeCountry ? items.filter((a) => ROUTE_AREAS.test(a.title)) : items;
}

export interface NewsFetch {
  articles: Article[];
  /** The sources that answered, and why each other one didn't. */
  ok: string[];
  failed: string[];
}

/** Headlines from every source at once, taking turns between sources, one copy per link. Throws only when none answered. */
export async function fetchNews(now: Date): Promise<NewsFetch> {
  const sources: Array<[string, () => Promise<Article[]>]> = [
    ...FEEDS.map((f): [string, () => Promise<Article[]>] => [f.name, () => fetchFeed(f)]),
    ["google-news", () => fetchGoogleNews(1)],
  ];
  const results = await Promise.allSettled(sources.map(([, run]) => run()));
  const ok: string[] = [];
  const failed: string[] = [];
  const lists: Article[][] = [];
  results.forEach((r, i) => {
    const name = sources[i][0];
    if (r.status === "rejected") return void failed.push(`${name}: ${String(r.reason)}`);
    ok.push(name);
    lists.push(r.value.filter((a) => !(now.getTime() - Date.parse(a.seendate) > MAX_AGE_MS)));
  });
  if (!ok.length) throw new Error(failed.join("; "));
  // One from each source in turn, newest first within each, so a busy feed can't push a quieter
  // one's headlines past the cap on how many go to the AI model in one run.
  const byUrl = new Map<string, Article>();
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (l[i] && !byUrl.has(l[i].url)) byUrl.set(l[i].url, l[i]);
  }
  const articles = [...byUrl.values()];
  return { articles, ok, failed };
}
