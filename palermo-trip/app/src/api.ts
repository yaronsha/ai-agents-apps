import type { TripPrivate, TripState } from "@trip/shared";
import { stillLocal, type LocalChoices } from "./choices";
import { parseTripState, toTripState } from "./tripState";

const KEYS = {
  api: "trip.devApiUrl",
  token: "trip.token",
  state: "trip.lastState",
  private: "trip.private",
  choices: "trip.choices",
  pushPromptDismissed: "trip.pushPromptDismissedAt",
  /** Endpoint of the push subscription the server confirmed, so a half-done signup doesn't count. */
  pushEndpoint: "trip.pushEndpoint",
};

/** The cron saves state at least hourly; older than this means something stopped. */
const STALE_MS = 90 * 60_000;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: settings just won't stick */
  }
}

export const settings = {
  /** Empty means this site's own /api. Only the simulator points it elsewhere. */
  apiUrl: () => (read(KEYS.api) || "").replace(/\/$/, ""),
  token: () => read(KEYS.token) || "",
  setToken: (v: string) => write(KEYS.token, v.trim() || null),
  pushPromptDismissedAt: () => Number(read(KEYS.pushPromptDismissed)) || null,
  dismissPushPrompt: () => write(KEYS.pushPromptDismissed, String(Date.now())),
};

const SIGN_IN_KEY = "trip.signInAt";

/**
 * When the Cloudflare Access sign-in runs out, /api answers with a redirect to the login page,
 * which fetch cannot follow. Open /api/login as a page instead (at most once a minute, so a
 * broken setup can't loop); Access signs in and sends the browser back to the app.
 */
function signInAgain(): never {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(SIGN_IN_KEY) ?? 0);
    sessionStorage.setItem(SIGN_IN_KEY, String(Date.now()));
  } catch {
    /* no session storage: still try once */
  }
  if (Date.now() - last > 60_000) window.location.assign("/api/login");
  throw new Error("צריך להתחבר מחדש");
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = settings.token();
  const res = await fetch(`${settings.apiUrl()}${path}`, {
    ...init,
    redirect: "manual",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Trip-Token": token } : {}), ...(init?.headers ?? {}) },
  });
  if (res.type === "opaqueredirect") signInAgain();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `שגיאת שרת ${res.status}`);
  return body as T;
}

/**
 * A failed fetch is a TypeError whose message is the browser's own English ("Failed to fetch",
 * Safari's "Load failed"); say it in Hebrew. Errors the server sent are Hebrew already.
 */
export function errorText(err: unknown): string {
  if (err instanceof TypeError) return navigator.onLine === false ? "אין חיבור לאינטרנט." : "אין חיבור לשרת.";
  return (err as Error).message;
}

/** Live state from the worker; falls back to the last copy saved on the phone when offline. */
export async function loadState(): Promise<{ state: TripState | null; offline: boolean; stale: boolean; error?: string }> {
  try {
    const state = toTripState(await call<unknown>("/api/state"));
    if (!state) throw new Error("תשובה לא תקינה מהשרת");
    // Two refreshes can overlap; a slower, older answer must not replace a newer saved copy.
    const saved = parseTripState(read(KEYS.state));
    if (!saved || saved.generatedAt <= state.generatedAt) write(KEYS.state, JSON.stringify(state));
    return { state, offline: false, stale: Date.now() - Date.parse(state.generatedAt) > STALE_MS };
  } catch (err) {
    return { state: parseTripState(read(KEYS.state)), offline: true, stale: true, error: errorText(err) };
  }
}

/**
 * Hotels and flights are not in the app bundle; the worker sends them only to a signed-in
 * allowed email (or the access code), and the phone keeps a copy for offline use.
 */
export async function loadPrivate(): Promise<TripPrivate | null> {
  try {
    const priv = await call<TripPrivate>("/api/trip-private");
    write(KEYS.private, JSON.stringify(priv));
    return priv;
  } catch {
    return null;
  }
}

export function cachedPrivate(): TripPrivate | null {
  const saved = read(KEYS.private);
  try {
    return saved ? (JSON.parse(saved) as TripPrivate) : null;
  } catch {
    return null;
  }
}

export function localChoices(): LocalChoices {
  try {
    const saved = JSON.parse(read(KEYS.choices) ?? "{}") as LocalChoices;
    return Object.fromEntries(Object.entries(saved).filter(([, c]) => stillLocal(c, Date.now())));
  } catch {
    return {};
  }
}

const putChoice = (key: string, c: LocalChoices[string]) => write(KEYS.choices, JSON.stringify({ ...localChoices(), [key]: c }));

/** Keeps the choice on the phone first, then sends it. Throws when the server did not get it. */
export async function saveChoice(key: string, value: string): Promise<void> {
  const at = Date.now();
  putChoice(key, { value, at, synced: false });
  await call("/api/choice", { method: "POST", body: JSON.stringify({ key, value }) });
  // Someone may have tapped again meanwhile; that newer choice has its own request.
  if (localChoices()[key]?.at === at) putChoice(key, { value, at: Date.now(), synced: true });
}

/** Sends again what was chosen without a connection. */
export async function syncChoices(): Promise<void> {
  for (const [key, c] of Object.entries(localChoices())) if (!c.synced) await saveChoice(key, c.value).catch(() => {});
}

export const replan = (date: string, problem: string) =>
  call<{ text: string }>("/api/replan", { method: "POST", body: JSON.stringify({ date, problem }) });

export const testPush = () => call<{ sent: number }>("/api/test-push", { method: "POST" });

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** iPadOS Safari reports a Mac user agent; a touch screen gives it away. */
function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function pushSupport(): "ok" | "no-sw" | "ios-not-installed" | "unsupported" {
  if (!("serviceWorker" in navigator)) return "no-sw";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
  if (!("PushManager" in window)) return isIOS() && !standalone ? "ios-not-installed" : "unsupported";
  return "ok";
}

export interface ServerConfig {
  vapidPublicKey: string;
  /** "access": Cloudflare sign-in; "token": the shared access code (before Access is set up). */
  auth?: "access" | "token";
  /** Paid sources and whether the server has their key; missing on older servers. */
  configured?: Partial<Record<string, boolean>>;
}

export const serverConfig = () => call<ServerConfig>("/api/config");

export async function enablePush(): Promise<number> {
  // Ask first, while still inside the tap: iOS drops the user gesture after a network round trip.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("לא אושרו התראות בדפדפן");
  const { vapidPublicKey } = await serverConfig();
  if (!vapidPublicKey) throw new Error("לשרת אין מפתח VAPID");
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) }));
  const res = await call<{ devices: number }>("/api/subscribe", { method: "POST", body: JSON.stringify(sub.toJSON()) });
  write(KEYS.pushEndpoint, sub.endpoint);
  return res.devices;
}

/** True only when this device has a subscription and the server confirmed it. */
export async function pushEnabled(): Promise<boolean> {
  if (pushSupport() !== "ok") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return Boolean(sub && sub.endpoint === read(KEYS.pushEndpoint));
}
