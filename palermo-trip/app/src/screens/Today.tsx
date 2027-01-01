import { useState } from "react";
import { dayOrDefault, googleMapsDirections, hhmm, placeInfo, placeOf, RULES, tripDate, type Day, type Drive, type LatLng, type Lodging, type Reminder, type Stop, type StopForecast, type TravelMode } from "@trip/shared";
import { useChoices, useTrip } from "../tripContext";
import type { Live } from "../live";
import { ago, dayLabel, shortDay, statusText } from "../format";
import { errorText } from "../api";
import { Icon, type IconName } from "../icons";
import { useInstallPrompt } from "../installPrompt";
import { InstallPrompt } from "./InstallPrompt";
import { PushPrompt } from "./PushPrompt";
import { LodgingSheet, PlanBSheet, StopSheet } from "./Sheets";

function Forecast({ f }: { f?: StopForecast }) {
  if (!f || f.tempMax === null) return null;
  const rain = f.maxRainProb ?? 0;
  return (
    <span className={`forecast ${f.thunder || rain >= 60 ? "wet" : ""}`}>
      {f.thunder ? "⛈ " : rain >= 40 ? "🌧 " : "☀ "}
      {Math.round(f.tempMin ?? f.tempMax)}°–{Math.round(f.tempMax)}°{rain > 0 ? ` · ${rain}%` : ""}
      {f.gustMax !== null && f.gustMax >= 40 ? ` · רוח ${Math.round(f.gustMax)} קמ"ש` : ""}
      {f.pm25Max !== null && f.pm25Max > 50 ? ` · PM2.5 ${Math.round(f.pm25Max)}` : ""}
    </span>
  );
}

function StopRow({ stop, f, open }: { stop: Stop; f?: StopForecast; open: () => void }) {
  const info = placeInfo(stop.id);
  return (
    <li className="tl-row">
      <time className="time">{hhmm(stop.start)}</time>
      <div className="tl-body">
        <button className="stop-name" onClick={open}>
          {stop.nameHe}
          <Icon name="chevron" size={16} />
        </button>
        {info && <div className="stop-teaser">{info.teaserHe}</div>}
        <div className="stop-meta">
          <Forecast f={f} />
          <a className="nav-link" href={googleMapsDirections(stop)} target="_blank" rel="noreferrer">
            <Icon name="nav" size={14} />
            ניווט
          </a>
        </div>
        {stop.noteHe && <div className="note">{stop.noteHe}</div>}
      </div>
    </li>
  );
}

const MODES: Record<TravelMode, { icon: IconName; he: string }> = {
  walk: { icon: "walk", he: "הליכה" },
  bus: { icon: "bus", he: "אוטובוס" },
  train: { icon: "train", he: "רכבת" },
  taxi: { icon: "van", he: "מונית" },
  minibus: { icon: "van", he: "מיניבוס" },
};

function DriveRow({ drive, to }: { drive: Drive; to?: string }) {
  const mode = MODES[drive.mode];
  return (
    <li className="tl-row drive">
      <time className="time">{hhmm(drive.departAt)}</time>
      <div className="tl-body">
        <Icon name={mode.icon} size={16} />
        <span>
          {mode.he} {to ? `אל ${to}` : "למלון"}
          {drive.arriveAt && (
            <>
              , מגיעים ב-<bdi>{hhmm(drive.arriveAt)}</bdi>
            </>
          )}
          {drive.noteHe && <span className="drive-note">{drive.noteHe}</span>}
        </span>
      </div>
    </li>
  );
}

/** The worst weather over a plan's outdoor stops, in a few words. */
export function planForecast(stops: Stop[], forecasts: Record<string, StopForecast> | undefined): { text: string; bad: boolean } | null {
  const fs = stops.filter((s) => s.outdoor).flatMap((s) => forecasts?.[s.id] ?? []);
  const temps = fs.flatMap((f) => (f.tempMax === null ? [] : [f.tempMax]));
  if (!temps.length) return null;
  const rain = Math.max(...fs.map((f) => f.maxRainProb ?? 0));
  const gust = Math.max(...fs.map((f) => f.gustMax ?? 0));
  const thunder = fs.some((f) => f.thunder);
  const parts = [`${Math.round(Math.max(...temps))}°`, thunder ? "סופת רעמים" : `גשם ${rain}%`, ...(gust >= 40 ? [`רוח ${Math.round(gust)} קמ"ש`] : [])];
  return { text: parts.join(" · "), bad: thunder || rain >= RULES.rainProbPct || gust >= RULES.gustKmh };
}

/** A tap saves for every phone; a failed save stays on this one and says so. */
function useChoose() {
  const { choices, choose } = useChoices();
  const [error, setError] = useState<string | null>(null);
  const pick = (key: string, value: string) => {
    setError(null);
    choose(key, value).catch((e) => setError(`${errorText(e)} הבחירה נשמרה רק בטלפון הזה, ותישלח כשיהיה חיבור.`));
  };
  return { choices, pick, error };
}

/** The day's alternative plans, each with its weather, to choose between. */
function PlanPicker({ day, forecasts }: { day: Day; forecasts?: Record<string, StopForecast> }) {
  const { pick, error } = useChoose();
  if (!day.variants) return null;
  return (
    <section className="plans" aria-label="בחירת תוכנית ליום הזה">
      {day.variants.map((v) => {
        const f = planForecast(v.stops, forecasts);
        const chosen = v.id === day.variantId;
        return (
          <button key={v.id} className="plan-choice" aria-pressed={chosen} onClick={() => !chosen && pick(day.date, v.id)}>
            <span className="plan-mark">{chosen && <Icon name="check" size={14} />}</span>
            <span className="plan-text">
              <strong>{v.labelHe}</strong>
              <span className="muted">{v.whenHe}</span>
              {f && <span className={`forecast ${f.bad ? "wet" : ""}`}>{f.text}</span>}
            </span>
          </button>
        );
      })}
      {error ? <p className="error">{error}</p> : <p className="muted plans-note">הבחירה מתעדכנת בכל הטלפונים.</p>}
    </section>
  );
}

/** What to arrange before the flight, ticked off together. */
function PrepCard() {
  const trip = useTrip();
  const { choices, pick, error } = useChoose();
  const done = (id: string) => choices[`prep:${id}`] === "done";
  return (
    <section className="card prep">
      <h2>
        לפני הטיסה{" "}
        <span className="muted">
          {trip.prep.filter((p) => done(p.id)).length} מתוך {trip.prep.length}
        </span>
      </h2>
      {trip.prep.map((p) => (
        <label key={p.id} className={`prep-row ${done(p.id) ? "done" : ""}`}>
          <input type="checkbox" checked={done(p.id)} onChange={(e) => pick(`prep:${p.id}`, e.target.checked ? "done" : "")} />
          <span>
            <strong>{p.titleHe}</strong>
            {!done(p.id) && (
              <span className="muted">
                עד {shortDay(p.at.slice(0, 10))}
                {p.detailHe && `. ${p.detailHe}`}
              </span>
            )}
          </span>
        </label>
      ))}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** Where we sleep, as the last row of the day. */
function LodgingRow({ lodging, open }: { lodging: Lodging; open: () => void }) {
  return (
    <li className="tl-row drive stay">
      <span className="time">לילה</span>
      <div className="tl-body">
        <Icon name="bed" size={16} />
        <button className="stop-name" onClick={open}>
          <span>
            <span className="sr-only">לינה: </span>
            {lodging.name}
          </span>
          <Icon name="chevron" size={16} />
        </button>
      </div>
    </li>
  );
}

/** An evening reminder: after the day's last stop, so no stop sheet carries it. */
function ReminderRow({ reminder }: { reminder: Reminder }) {
  return (
    <li className="tl-row drive reminder">
      <time className="time">{hhmm(reminder.at)}</time>
      <div className="tl-body">
        <Icon name="alerts" size={16} />
        <span>
          <span className="sr-only">תזכורת: </span>
          {reminder.textHe}
        </span>
      </div>
    </li>
  );
}

/** The day's reminders that fall after the previous stop starts and no later than this one. */
export function remindersBefore(stops: Stop[], reminders: Reminder[], stop: Stop): Reminder[] {
  const prev = stops.filter((s) => s.start < stop.start).at(-1)?.start ?? "";
  return reminders.filter((r) => r.at > prev && r.at <= stop.start);
}

/** Reminders after the day's last stop starts: no stop sheet shows them. */
export function eveningReminders(stops: Stop[], reminders: Reminder[]): Reminder[] {
  const last = stops.reduce((m, s) => (s.start > m ? s.start : m), "");
  return reminders.filter((r) => r.at > last);
}

type Open = { kind: "stop"; stop: Stop } | { kind: "lodging"; lodging: Lodging } | { kind: "planB" } | null;

export function Today({
  date,
  live,
  refresh,
  openAlerts,
  openMap,
  openReplan,
}: {
  date: string;
  live: Live;
  refresh: () => void;
  openAlerts: () => void;
  /** Shows the place on the map (the map tab on a phone; the map beside the plan on a computer). */
  openMap: (at: LatLng) => void;
  openReplan: () => void;
}) {
  const trip = useTrip();
  const installCard = useInstallPrompt();
  const [open, setOpen] = useState<Open>(null);
  const day = dayOrDefault(trip, date);
  const status = live.state?.dayStatus[date];
  const lodging = day.lodgingId ? trip.lodgings.find((l) => l.id === day.lodgingId) : undefined;
  const dayAlerts = live.state?.alerts.filter((a) => a.date === date && a.category !== "reminder") ?? [];
  const dayNumber = trip.days.findIndex((d) => d.date === date) + 1;
  // On a day with something to watch, Plan B moves up under the status bar; otherwise it is a quiet link.
  const troubled = status === "yellow" || status === "red";
  const close = () => setOpen(null);
  const evening = eveningReminders(day.stops, day.reminders);
  const showOnMap = (at: LatLng) => () => {
    close();
    openMap(at);
  };

  // Stops and drives in the order they happen (local time strings sort as text); a drive
  // that leaves when a stop starts goes first.
  const rows = [
    ...day.drives.map((d) => ({ at: d.departAt, el: <DriveRow key={d.id} drive={d} to={placeOf(trip, d.toId)?.nameHe} /> })),
    ...day.stops.map((s) => ({
      at: s.start,
      el: <StopRow key={s.id} stop={s} f={live.state?.forecasts[s.id]} open={() => setOpen({ kind: "stop", stop: s })} />,
    })),
    ...evening.map((r) => ({ at: r.at, el: <ReminderRow key={r.id} reminder={r} /> })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <>
      <InstallPrompt {...installCard} />
      <header className="day-head">
        <div className="eyebrow">
          יום {dayNumber} · {dayLabel(date)}
        </div>
        <h1>{day.titleHe}</h1>
      </header>

      <button className={`statusbar ${status ?? "none"}`} onClick={openAlerts}>
        <span className="status-main">
          <i className="status-dot" />
          <strong>{status ? statusText[status] : live.loading ? "בודק..." : "אין נתונים חיים"}</strong>
        </span>
        <span>{dayAlerts.length ? `${dayAlerts.length} התראות ›` : live.state ? `עודכן ${ago(live.state.generatedAt)}` : ""}</span>
      </button>
      {troubled && day.planB.length > 0 && (
        <button className={`planb-cta ${status}`} onClick={() => setOpen({ kind: "planB" })}>
          <span>תוכנית ב' מוכנה {date === tripDate(new Date()) ? "להיום" : `ל-${shortDay(date)}`}</span>
          <Icon name="chevron" size={18} />
        </button>
      )}
      {(live.offline || live.stale) && (
        <button className="offline" onClick={refresh}>
          {live.offline ? `מוצג מידע שמור. ${live.error ?? ""}` : "המידע מהשרת לא התעדכן לאחרונה."} עודכן {live.state ? ago(live.state.generatedAt) : "אף פעם"} · לחצו לרענון
        </button>
      )}
      {/* One card at a time: install first, then push (better asked from the installed app). */}
      {!installCard.mode && <PushPrompt />}

      {day.date === trip.days[0].date && tripDate(new Date()) <= trip.startDate && <PrepCard />}

      <h2 className="section-title">{day.variants ? "שלוש תוכניות ליום הזה" : "התוכנית"}</h2>
      <PlanPicker day={day} forecasts={live.state?.forecasts} />
      <ol className="timeline">
        {rows.map((r) => r.el)}
        {lodging && day.stops.length > 0 && <LodgingRow lodging={lodging} open={() => setOpen({ kind: "lodging", lodging })} />}
      </ol>

      {!troubled && day.planB.length > 0 && (
        <button className="link planb-link" onClick={() => setOpen({ kind: "planB" })}>
          תוכנית ב' ליום הזה
        </button>
      )}

      {open?.kind === "stop" && (
        <StopSheet stop={open.stop} date={date} reminders={remindersBefore(day.stops, day.reminders, open.stop)} onClose={close} onMap={showOnMap(open.stop)} />
      )}
      {open?.kind === "lodging" && <LodgingSheet lodging={open.lodging} reminders={evening} onClose={close} onMap={showOnMap(open.lodging)} />}
      {open?.kind === "planB" && <PlanBSheet date={date} planB={day.planB} onClose={close} onReplan={openReplan} />}
    </>
  );
}
