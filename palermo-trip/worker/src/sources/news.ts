// The news check's sources: Bing News search in Italian and in English, Palermo's own news site, and
// Google News when it answers. Bing's feeds answered Cloudflare's addresses every time in the Thailand
// app; PalermoToday's feed is not confirmed from Cloudflare yet, and shows in the settings if it is down.
import { fetchGoogleNews } from "./googlenews";
import { fetchWithTimeout } from "./http";
import { parseRss, type Article } from "./rss";

interface Feed {
  name: string;
  url: string;
  /** A busy local feed is cut down to headlines about closures, weather, transport and safety. */
  onlyTrouble?: boolean;
}

const bing = (q: string, market: string) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=RSS&setmkt=${market}&qft=${encodeURIComponent('sortbydate="1"')}`;

export const FEEDS: Feed[] = [
  // Bing News search, newest first, in Italian and in English.
  { name: "bing-it", url: bing("Palermo OR Cefalù OR Trapani OR Erice", "it-IT") },
  { name: "bing-strikes", url: bing("sciopero Sicilia treni OR aerei OR AMAT", "it-IT") },
  { name: "bing-en", url: bing("Palermo OR Sicily", "en-US") },
  // PalermoToday: Italian, everything that happens in and around the city, about 50 items a day.
  { name: "palermotoday", url: "https://www.palermotoday.it/rss", onlyTrouble: true },
];

/** In a busy local feed, only headlines that could touch a visitor's plans are worth an AI model's time. */
const TROUBLE =
  /scioper|chius|chiud|maltempo|allerta|tempest|vento|alluvion|allagament|frana|incendio|terremot|scossa|treni|ferrov|trenitalia|autobus|\bamat\b|\btram\b|aeroport|punta raisi|\bvoli?\b|corteo|manifestazion|traffico|viabilit|evacua|a29|a19|a20/i;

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
  const res = await fetchWithTimeout(feed.url, { headers: { "User-Agent": "Mozilla/5.0 (palermo-trip)" } });
  const xml = await res.text();
  if (!res.ok) throw new Error(`${host} ${res.status}`);
  if (!/<rss[\s>]/.test(xml)) throw new Error(`${host}: not RSS`);
  const items = parseRss(xml, host.replace(/^www\./, "")).map(unwrapBing);
  return feed.onlyTrouble ? items.filter((a) => TROUBLE.test(a.title)) : items;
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
