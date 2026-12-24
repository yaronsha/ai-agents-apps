// Google News RSS search: free, no key. It often refuses Cloudflare's addresses, so it only adds to
// the feeds in news.ts and never carries the check alone.
import { fetchWithTimeout } from "./http";
import { parseRss, type Article } from "./rss";

const PLACES = '(Zakopane OR Tatra OR Poprad OR Krakow OR Wieliczka OR "Morskie Oko" OR Zakopianka)';
const TROUBLE = "(closed OR closure OR flood OR landslide OR accident OR cancelled OR evacuation OR storm OR strike OR border OR avalanche)";

/** Headlines from the past `days` days (Google's `when:` operator), newest first. */
export async function fetchGoogleNews(days = 1): Promise<Article[]> {
  const q = encodeURIComponent(`${PLACES} ${TROUBLE} when:${days}d`);
  const res = await fetchWithTimeout(`https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`, {
    headers: { "User-Agent": "Mozilla/5.0 (trip-app)" },
  });
  const xml = await res.text();
  if (!res.ok) throw new Error(`news.google.com ${res.status}`);
  if (!xml.includes("<rss")) throw new Error(`news.google.com: not RSS: ${xml.slice(0, 120).trim()}`);
  // Google appends " - Source Name" to every title.
  return parseRss(xml, "news.google.com").map((a) => ({ ...a, title: a.title.replace(/ - [^-]+$/, "") }));
}
