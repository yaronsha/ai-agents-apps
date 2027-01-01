// The Italian transport ministry's strike list, as RSS: the last 20 or so announcements. Free, no key.
// The reader does not count on any field: it looks for dates, sectors and places anywhere in an item's
// text, and skips what it can't place. Only the dates of the announcement itself are cut out by name.
// `npm run check:free` shows what it makes of the live feed.
import type { Strike, StrikeMode } from "@trip/shared";
import { fetchWithTimeout } from "./http";
import { decode, tag } from "./rss";

export const STRIKES_PAGE = "https://scioperi.mit.gov.it/scioperi";
export const STRIKES_FEED = "https://scioperi.mit.gov.it/feed";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const DATE = new RegExp(`(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})|(\\d{1,2})°? (${MONTHS.join("|")}) (\\d{4})`, "gi");
const pad = (n: string | number) => String(n).padStart(2, "0");

/** Every date in the text, as YYYY-MM-DD, in order. */
export function datesIn(text: string): string[] {
  return [...text.matchAll(DATE)].map((m) =>
    m[1] ? `${m[1]}-${m[2]}-${m[3]}` : m[4] ? `${m[6]}-${pad(m[5])}-${pad(m[4])}` : `${m[9]}-${pad(MONTHS.indexOf(m[8].toLowerCase()) + 1)}-${pad(m[7])}`,
  );
}

const SECTORS: Array<[StrikeMode, RegExp, string]> = [
  ["all", /sciopero generale|plurisettoriale/i, "שביתה כללית או רב-ענפית"],
  ["train", /ferroviar|treni\b|trenitalia|\brfi\b/i, "עובדי הרכבות"],
  ["air", /\baere[oi]\b|aeroport|assistenza al volo|\benav\b/i, "עובדי התעופה"],
  ["bus", /trasporto pubblico|\btpl\b|\bamat\b|autoferrotranv/i, "עובדי התחבורה העירונית"],
];

const REGIONS =
  /abruzzo|basilicata|calabria|campania|emilia|friuli|lazio|liguria|lombardia|marche|molise|piemonte|puglia|sardegna|toscana|trentino|umbria|aosta|veneto/i;
/** Ours, or the whole country's: anything that names only other regions is somebody else's strike. */
const nearUs = (text: string) => /sicilia|palermo|trapani|nazionale/i.test(text) || !REGIONS.test(text);
/** A city bus strike counts only in Palermo or across the country: there are dozens a month elsewhere. */
const busNearUs = (text: string) => /sicilia|palermo|nazionale/i.test(text);

export function parseStrikes(xml: string, from: string, to: string): Strike[] {
  const out: Strike[] = [];
  for (const [, item] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
    // The publication date is not the strike's date.
    const text = decode(item.replace(/<pubDate>[\s\S]*?<\/pubDate>/g, "").replace(/<(link|guid)[^>]*>[\s\S]*?<\/\1>/g, "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    // When the strike was announced and when the ministry heard of it: during the trip these could pass for strike days.
    const plan = text.replace(/Data (?:proclamazione|e ora ricezione):\s*[\d/.-]+/gi, "");
    if (/revocat|annullat/i.test(text) || !nearUs(text)) continue;
    const sector = SECTORS.find(([mode, re]) => re.test(text) && (mode !== "bus" || busNearUs(text)));
    const dates = datesIn(plan).filter((d) => d >= from && d <= to);
    if (!sector || !dates.length) continue;
    const hours = text.match(/(?:dalle|ore)\s*(?:ore\s*)?(\d{1,2})[.:](\d{2})\s*(?:alle|-|–)\s*(?:ore\s*)?(\d{1,2})[.:](\d{2})/i);
    const link = tag(item, "link");
    for (const date of new Set(dates)) {
      out.push({
        date,
        mode: sector[0],
        ...(hours ? { from: `${pad(hours[1])}:${hours[2]}`, to: `${pad(hours[3])}:${hours[4]}` } : {}),
        whoHe: `${sector[2]}${/nazionale/i.test(text) ? ", בכל איטליה" : ""}, לפי משרד התחבורה האיטלקי`,
        url: /^https?:\/\//.test(link) ? link : STRIKES_PAGE,
      });
    }
  }
  return out;
}

/** Strikes that touch trains, planes or Palermo's buses between two trip dates. */
export async function fetchStrikes(from: string, to: string): Promise<Strike[]> {
  const res = await fetchWithTimeout(STRIKES_FEED, { headers: { "User-Agent": "Mozilla/5.0 (palermo-trip)" } });
  const xml = await res.text();
  if (!res.ok) throw new Error(`scioperi.mit.gov.it ${res.status}`);
  if (!/<rss[\s>]/.test(xml)) throw new Error("scioperi.mit.gov.it: not RSS");
  return parseStrikes(xml, from, to);
}
