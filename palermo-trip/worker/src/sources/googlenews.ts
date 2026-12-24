// Google News RSS search: free, no key. It refuses Cloudflare's addresses most of the time (503),
// so it only adds to the feeds in news.ts.
import { fetchWithTimeout } from "./http";
import { parseRss, type Article } from "./rss";

const PLACES = '(Palermo OR Cefalù OR Trapani OR Erice OR Monreale)';
const TROUBLE = "(sciopero OR chiuso OR chiusura OR maltempo OR allerta OR treni OR aeroporto OR incidente OR terremoto OR evacuazione)";

/** Headlines from the past `days` days (Google's `when:` operator), newest first. */
export async function fetchGoogleNews(days = 1): Promise<Article[]> {
  const q = encodeURIComponent(`${PLACES} ${TROUBLE} when:${days}d`);
  const res = await fetchWithTimeout(`https://news.google.com/rss/search?q=${q}&hl=it&gl=IT&ceid=IT:it`, {
    headers: { "User-Agent": "Mozilla/5.0 (palermo-trip)" },
  });
  const xml = await res.text();
  if (!res.ok) throw new Error(`news.google.com ${res.status}`);
  if (!xml.includes("<rss")) throw new Error(`news.google.com: not RSS: ${xml.slice(0, 120).trim()}`);
  // Google appends " - Source Name" to every title.
  return parseRss(xml, "news.google.com").map((a) => ({ ...a, title: a.title.replace(/ - [^-]+$/, "") }));
}
