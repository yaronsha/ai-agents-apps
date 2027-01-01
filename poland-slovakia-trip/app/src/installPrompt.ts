import { useEffect, useState, useSyncExternalStore } from "react";

/** Chrome's install event; not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** After "not now", the install button stays away this long. */
export const INSTALL_SNOOZE_MS = 24 * 60 * 60_000;
/** Chrome's offer normally comes within a second or two; after this the button explains the menu instead. */
const OFFER_WAIT_MS = 4000;
const DISMISS_KEY = "trip.installPromptDismissedAt";
const INSTALLED_KEY = "trip.installed";

/** "prompt": one tap opens Chrome's install dialog. "manual": the button explains the browser menu. */
export type InstallMode = "prompt" | "manual" | null;

export const isAndroid = (ua: string) => /Android/i.test(ua);

/** What the install button should do, or null when there is nothing to install or it is already installed. */
export function installMode(o: {
  android: boolean;
  /** Running as the installed app, not in a browser tab. */
  standalone: boolean;
  /** Chrome reports the app as installed on this phone. */
  installed: boolean;
  /** The app was installed from, or opened on, this phone before. It may have been removed since. */
  installedBefore: boolean;
  /** Chrome offers to install; it never does while the app is installed. */
  offered: boolean;
  /** Chrome had its chance to offer. */
  waited: boolean;
  dismissedAt: number | null;
  now: number;
}): InstallMode {
  if (!o.android || o.standalone || o.installed) return null;
  if (o.dismissedAt !== null && o.now - o.dismissedAt < INSTALL_SNOOZE_MS) return null;
  if (o.offered) return "prompt";
  return o.waited && !o.installedBefore ? "manual" : null;
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: nothing is remembered */
  }
};

const android = typeof window !== "undefined" && isAndroid(navigator.userAgent);
const standalone = android && !window.matchMedia("(display-mode: browser)").matches;
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let waited = false;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

// Chrome fires its event once, early, often before React has drawn anything, so it is caught here
// when the module loads.
if (android) {
  // The installed app shares its storage with the browser, so a later visit in a tab knows about it.
  if (standalone) write(INSTALLED_KEY, "1");
  window.addEventListener("beforeinstallprompt", (e) => {
    // Keep Chrome's own mini-infobar away; the button offers it instead.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    write(INSTALLED_KEY, "1");
    notify();
  });
  setTimeout(() => {
    waited = true;
    notify();
  }, OFFER_WAIT_MS);
}

/** Asks Chrome directly; it answers for this app because the manifest lists itself in related_applications. */
async function checkInstalled() {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  try {
    if (!(await nav.getInstalledRelatedApps?.())?.length) return;
    installed = true;
    notify();
  } catch {
    /* not supported here; the other signs decide */
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** What the install button should do now, plus its two actions. */
export function useInstallPrompt() {
  useSyncExternalStore(subscribe, () => version);
  const [dismissedAt, setDismissedAt] = useState(() => Number(read(DISMISS_KEY)) || null);
  useEffect(() => {
    if (android) checkInstalled();
  }, []);

  const mode = installMode({
    android,
    standalone,
    installed,
    installedBefore: read(INSTALLED_KEY) !== null,
    offered: deferred !== null,
    waited,
    dismissedAt,
    now: Date.now(),
  });

  const dismiss = () => {
    write(DISMISS_KEY, String(Date.now()));
    setDismissedAt(Date.now());
  };

  const install = async () => {
    const e = deferred;
    if (!e) return;
    try {
      await e.prompt();
      const { outcome } = await e.userChoice;
      // Installing takes a few seconds; don't fall back to the menu steps meanwhile.
      if (outcome === "accepted") installed = true;
    } catch {
      /* Chrome refused to show the dialog; the button explains the menu instead */
    }
    // Chrome allows prompt() once per event, and may send a new event after a cancel.
    if (deferred === e) deferred = null;
    notify();
  };

  return { mode, install, dismiss };
}
