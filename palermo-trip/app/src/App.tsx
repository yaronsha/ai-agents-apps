import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyChoices, dayStatuses, defaultDate, publicTrip, tripDate, withPrivate, type LatLng } from "@trip/shared";
import { cachedPrivate, loadPrivate, loadState, localChoices, saveChoice, syncChoices } from "./api";
import { mergeChoices } from "./choices";
import type { Live } from "./live";
import { ChoiceContext, TripContext } from "./tripContext";
import { Today } from "./screens/Today";
import { MapView } from "./screens/MapView";
import { Alerts } from "./screens/Alerts";
import { Emergency } from "./screens/Emergency";
import { Settings } from "./screens/Settings";
import { DayPicker } from "./screens/DayPicker";
import { Icon } from "./icons";
import { daysBetween, shortDay } from "./format";

const TABS = [
  { id: "today", label: "היום" },
  { id: "map", label: "מפה" },
  { id: "alerts", label: "בלת\"מים" },
  { id: "sos", label: "חירום" },
  { id: "settings", label: "הגדרות" },
] as const;

/** Tabs that are about one day of the plan and share the day strip. */
const DAY_TABS: readonly string[] = ["today", "map", "alerts"];

/** "עוד 50 ימים" before the trip, "יום 3 מתוך 6" during it. */
function tripPhase(first: string, last: string, today: string): string {
  if (today < first) {
    const n = daysBetween(today, first);
    return n === 1 ? "מחר טסים" : `עוד ${n} ימים`;
  }
  if (today > last) return "הטיול הסתיים";
  return `יום ${daysBetween(first, today) + 1} מתוך ${daysBetween(first, last) + 1}`;
}
type Tab = (typeof TABS)[number]["id"];

/** A computer screen: side menu, the plan in the middle and the map always open beside it. */
const DESKTOP = "(min-width: 1100px)";
function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const on = () => setDesktop(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return desktop;
}

const tabFromHash = (): Tab => {
  const h = window.location.hash.slice(1);
  return (TABS.find((t) => t.id === h)?.id ?? "today") as Tab;
};

export function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [date, setDate] = useState(() => defaultDate(publicTrip, new Date()));
  // The private file rarely changes; a new trip object would make every screen (and the map) rebuild.
  const [initialPriv] = useState(cachedPrivate);
  const privJson = useRef(JSON.stringify(initialPriv));
  const [base, setBase] = useState(() => withPrivate(publicTrip, initialPriv));
  const [server, setServer] = useState<Live>({ state: null, offline: false, loading: true });
  const [local, setLocal] = useState(localChoices);

  // Coming back to the app and tapping refresh can overlap; only the newest request may write.
  const lastRefresh = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++lastRefresh.current;
    setServer((l) => ({ ...l, loading: true }));
    await syncChoices();
    const [r, priv] = await Promise.all([loadState(), loadPrivate()]);
    if (id !== lastRefresh.current) return;
    setServer({ ...r, loading: false });
    setLocal(localChoices());
    const json = priv && JSON.stringify(priv);
    if (json && json !== privJson.current) {
      privJson.current = json;
      setBase(withPrivate(publicTrip, priv));
    }
  }, []);

  // Rebuilt only when a choice really changes: a new trip object makes the map redraw.
  const choicesKey = JSON.stringify(mergeChoices(server.state?.choices ?? {}, local, Date.now()));
  const trip = useMemo(() => applyChoices(base, JSON.parse(choicesKey)), [base, choicesKey]);
  const choose = useCallback(async (key: string, value: string) => {
    const sent = saveChoice(key, value);
    setLocal(localChoices());
    await sent;
    setLocal(localChoices());
  }, []);
  const choosing = useMemo(() => ({ choices: JSON.parse(choicesKey), choose }), [choicesKey, choose]);

  // The server's alerts follow a new choice with its next check; until then, leave out alerts about
  // stops of the plan that was not chosen.
  const live = useMemo<Live>(() => {
    if (!server.state) return server;
    const ids = new Set(trip.days.flatMap((d) => d.stops.map((s) => s.id)));
    const alerts = server.state.alerts.filter((a) => !a.stopId || ids.has(a.stopId));
    return { ...server, state: { ...server.state, alerts, dayStatus: dayStatuses(trip, alerts) } };
  }, [server, trip]);

  useEffect(() => {
    refresh();
    const onHash = () => setTab(tabFromHash());
    const onVisible = () => document.visibilityState === "visible" && refresh();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const desktop = useDesktop();
  // On a computer the map is always on screen, so there is no map tab: a link to it opens the plan.
  const shown: Tab = desktop && tab === "map" ? "today" : tab;
  const [mapFocus, setMapFocus] = useState<LatLng | null>(null);

  const go = (t: Tab) => {
    window.location.hash = t;
    setTab(t);
  };
  const openMap = (at: LatLng) => (desktop ? setMapFocus({ lat: at.lat, lng: at.lng }) : go("map"));
  /** The alerts screen, scrolled to the "ask for a new plan" box. */
  const openReplan = () => {
    go("alerts");
    requestAnimationFrame(() => {
      document.getElementById("replan-problem")?.scrollIntoView({ block: "center" });
    });
  };
  const first = publicTrip.days[0].date;
  const last = publicTrip.days[publicTrip.days.length - 1].date;
  const activeCount = live.state?.alerts.filter((a) => a.category !== "reminder" && a.date >= tripDate(new Date())).length ?? 0;
  const dayTab = DAY_TABS.includes(shown);

  const head = (
    <header className="app-head">
      <div>
        <div className="app-title">פלרמו והסביבה</div>
        <div className="app-sub">
          {shortDay(first)}–{shortDay(last)}.{last.slice(0, 4)} · {daysBetween(first, last)} לילות
        </div>
      </div>
      <span className="phase">{tripPhase(first, last, tripDate(new Date()))}</span>
    </header>
  );
  const nav = (
    <nav className={desktop ? "sidenav" : "tabbar"} aria-label="מסכים">
      {TABS.filter((t) => !desktop || t.id !== "map").map((t) => (
        <button key={t.id} className={shown === t.id ? "active" : ""} aria-current={shown === t.id ? "page" : undefined} onClick={() => go(t.id)}>
          <span className="tab-icon">
            <Icon name={t.id} size={22} />
            {t.id === "alerts" && activeCount > 0 && (
              <span className="count">
                {activeCount}
                <span className="sr-only"> התראות פעילות</span>
              </span>
            )}
          </span>
          {t.label}
        </button>
      ))}
    </nav>
  );
  const screen = (
    <main className={`screen ${shown === "map" ? "screen-map" : ""}`}>
      {shown === "today" && (
        <Today date={date} live={live} refresh={refresh} openAlerts={() => go("alerts")} openMap={openMap} openReplan={openReplan} />
      )}
      {shown === "map" && <MapView date={date} setDate={setDate} live={live} openAlerts={() => go("alerts")} />}
      {shown === "alerts" && <Alerts date={date} live={live} refresh={refresh} />}
      {shown === "sos" && <Emergency date={date} />}
      {shown === "settings" && <Settings live={live} refresh={refresh} />}
    </main>
  );
  const dayPicker = dayTab && <DayPicker date={date} setDate={setDate} status={live.state?.dayStatus} />;

  return (
    <TripContext.Provider value={trip}>
    <ChoiceContext.Provider value={choosing}>
      {desktop ? (
        <div className={`shell desktop ${dayTab ? "" : "no-strip"}`}>
          <aside className="side">
            {head}
            {nav}
          </aside>
          {dayPicker}
          {screen}
          <div className="dock-map">
            <MapView date={date} setDate={setDate} live={live} openAlerts={() => go("alerts")} docked flyTo={mapFocus} />
          </div>
        </div>
      ) : (
        <div className="shell">
          {head}
          {dayPicker}
          {screen}
          {nav}
        </div>
      )}
      </ChoiceContext.Provider>
    </TripContext.Provider>
  );
}
