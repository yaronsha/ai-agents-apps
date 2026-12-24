// MeteoAlarm: the official weather warnings of Italy (CAP alerts as JSON). Free, no key.
// https://feeds.meteoalarm.org. Fields may be missing, so everything is read defensively.
import { tripDate, type OfficialWarning } from "@trip/shared";
import { getJson } from "./http";

const URL_IT = "https://feeds.meteoalarm.org/api/v1/warnings/feeds-italy";

interface Info {
  language?: string;
  event?: string;
  onset?: string;
  effective?: string;
  expires?: string;
  area?: Array<{ areaDesc?: string }>;
  parameter?: Array<{ valueName?: string; value?: string }>;
}
interface Feed {
  warnings?: Array<{ alert?: { msgType?: string; info?: Info[] } }>;
}

const KINDS: Array<[string, RegExp, string]> = [
  ["thunder", /thunder|temporal/i, "סופות רעמים"],
  ["coast", /coast|sea|mare/i, "ים סוער וגלים בחוף"],
  ["wind", /wind|vento/i, "רוח חזקה"],
  ["snow", /snow|ice|neve|ghiaccio/i, "שלג או קרח"],
  ["flood", /flood|idrauli|idrogeo/i, "הצפות"],
  ["rain", /rain|pioggia/i, "גשם כבד"],
  ["fog", /fog|nebbia/i, "ערפל"],
  ["cold", /low.temp|cold/i, "קור"],
  ["heat", /high.temp|heat/i, "חום"],
];

/** Sicily's west and north, where the plan is; warnings for the island's east are left out. */
const ours = (area: string) => /sicil|palermo|trapani/i.test(area) && !(/orient|\beast/i.test(area) && !/occident|\bwest/i.test(area));

function levelOf(i: Info): OfficialWarning["level"] | null {
  const text = `${i.parameter?.find((p) => p.valueName === "awareness_level")?.value ?? ""} ${i.event ?? ""}`.toLowerCase();
  return (["red", "orange", "yellow"] as const).find((l) => text.includes(l)) ?? null;
}

export function parseWarnings(feed: Feed): OfficialWarning[] {
  const out: OfficialWarning[] = [];
  for (const { alert } of feed.warnings ?? []) {
    if (!alert || alert.msgType === "Cancel") continue;
    // The same warning comes once per language; the ids built from it are the same, so any will do.
    for (const info of alert.info ?? []) {
      const level = levelOf(info);
      const start = new Date(info.onset ?? info.effective ?? "");
      const end = new Date(info.expires ?? "");
      const area = info.area?.map((a) => a.areaDesc ?? "").find(ours);
      if (!level || !area || Number.isNaN(+start) || Number.isNaN(+end)) continue;
      const type = `${info.parameter?.find((p) => p.valueName === "awareness_type")?.value ?? ""} ${info.event ?? ""}`;
      const [kind, , kindHe] = KINDS.find(([, re]) => re.test(type)) ?? ["other", /./, "מזג אוויר קשה"];
      // A warning that ends at midnight does not cover the day that starts then.
      out.push({ from: tripDate(start), to: tripDate(new Date(end.getTime() - 60_000)), level, kind, kindHe, area });
    }
  }
  return out;
}

export async function fetchWarnings(): Promise<OfficialWarning[]> {
  const feed = await getJson<Feed>(URL_IT);
  if (!Array.isArray(feed.warnings)) throw new Error("feeds.meteoalarm.org: no warnings list");
  return parseWarnings(feed);
}
