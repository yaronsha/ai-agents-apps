// What the travellers choose in the app (Sunday's plan, ticked-off preparations), shared through the
// server. A tap shows at once and is kept on the phone until the server has it, so it works offline.
import type { Choices } from "@trip/shared";

export interface LocalChoice {
  value: string;
  at: number;
  synced: boolean;
}
export type LocalChoices = Record<string, LocalChoice>;

/** The server's storage can take a minute to show a write everywhere; the phone's own copy wins until then. */
const FRESH_MS = 2 * 60_000;
/** An unsent choice older than this no longer overrides what someone else chose since. */
const KEEP_MS = 24 * 3_600_000;

export const stillLocal = (c: LocalChoice, now: number) => (c.synced ? now - c.at < FRESH_MS : now - c.at < KEEP_MS);

export function mergeChoices(server: Choices, local: LocalChoices, now: number): Choices {
  const out = { ...server };
  for (const [key, c] of Object.entries(local)) {
    if (!stillLocal(c, now)) continue;
    if (c.value) out[key] = c.value;
    else delete out[key];
  }
  return out;
}
