// Official weather warnings from the Polish (IMGW) and Slovak (SHMÚ) services, through MeteoAlarm's
// public Atom feeds. Free, no key. https://feeds.meteoalarm.org
import type { OfficialWarning } from "@trip/shared";
import { fetchWithTimeout } from "./http";

const FEEDS = ["poland", "slovakia"] as const;
const PAGE = "https://meteoalarm.org";

const text = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();

const tag = (entry: string, name: string) => text(entry.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "");

/** The warnings of one feed. An entry without a level, a place or times is skipped, not fatal. */
export function parseWarnings(xml: string): OfficialWarning[] {
  return [...xml.matchAll(/<entry[\s>]([\s\S]*?)<\/entry>/g)].flatMap(([, e]): OfficialWarning[] => {
    const severity = tag(e, "cap:severity");
    const onset = new Date(tag(e, "cap:onset") || tag(e, "cap:effective"));
    const expires = new Date(tag(e, "cap:expires"));
    if (severity !== "Moderate" && severity !== "Severe" && severity !== "Extreme") return [];
    if (Number.isNaN(+onset) || Number.isNaN(+expires)) return [];
    // <cap:geocode><valueName>EMMA_ID</valueName><value>PL1217</value></cap:geocode>
    const code = text(e.match(/EMMA_ID<\/valueName>\s*<value>([^<]+)</)?.[1] ?? "");
    const area = tag(e, "cap:areaDesc");
    if (!code && !area) return [];
    return [{ code, area, event: tag(e, "cap:event") || tag(e, "title"), severity, onset: onset.toISOString(), expires: expires.toISOString(), url: PAGE }];
  });
}

/** Warnings of both countries. Throws when either feed fails, so a silent gap never looks like calm weather. */
export async function fetchWarnings(): Promise<OfficialWarning[]> {
  const lists = await Promise.all(
    FEEDS.map(async (country) => {
      const res = await fetchWithTimeout(`https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${country}`);
      const xml = await res.text();
      if (!res.ok) throw new Error(`meteoalarm ${country} ${res.status}`);
      if (!/<feed[\s>]/.test(xml)) throw new Error(`meteoalarm ${country}: not a feed`);
      return parseWarnings(xml);
    }),
  );
  return lists.flat();
}
