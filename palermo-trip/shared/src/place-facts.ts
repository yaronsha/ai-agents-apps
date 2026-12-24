// What can be known before going to each stop: hours, closed days, fees, how to pay, and local rules.
// Gathered on 2026-12-24 from the Palermo tourist office's sheet, the places' own pages where they could
// be opened, and travel listings. Sources often disagree; where they do, the text says so. The worker's place check (worker/src/places.ts) looks for changes to these
// facts and for closures, and turns them into alerts. Keyed like PLACES, so PLACE_ALIAS applies.
import { PLACE_ALIAS } from "./places";

export interface PlaceFacts {
  /** The place's own name for alert titles, where the stop's name also covers other plans. */
  nameHe?: string;
  /** Opening hours on the day we visit, as the sources give them. Close may be "24:00". */
  hours?: { open: string; close: string; lastEntry?: string };
  /** Hours as shown, when they need words ("12:30-14:30 ו-19:15-22:00"). Defaults to `hours`. */
  hoursHe?: string;
  /** Weekdays (0 = Sunday) on which the place, or the part named in `closedNoteHe`, is closed. */
  closedOn?: number[];
  /** What is closed on `closedOn`, as a sentence. */
  closedNoteHe?: string;
  feeHe?: string;
  payHe?: string;
  /** Main phone, international format, for the call button. */
  phone?: string;
  /** Anything else worth knowing ahead: booking, timing, local rules, recent closures. */
  notesHe?: string[];
  /** Official site or page with notices. Also handed to the daily web check. */
  officialUrls?: string[];
  /** False keeps the place out of the daily web check (the flight check already covers the airport). */
  watch?: boolean;
  /** YYYY-MM-DD the facts were gathered. */
  checked: string;
}

const CHECKED = "2026-12-24";

export const PLACE_FACTS: Record<string, PlaceFacts> = {
  "pmo-arrive": {
    hoursHe: "פתוח 24 שעות",
    payHe: "מונית במחיר קבוע לפי אזור, כ-39 עד 50 € למרכז לפי התעריפון. לסכם מראש.",
    notesHe: ["אוטובוס Prestia e Comandè לעיר כל 30 דקות, כ-50 דקות. האחרון בלילה בערך ב-01:05."],
    watch: false,
    checked: CHECKED,
  },
  "via-roma": { checked: CHECKED, watch: false },
  rinascente: {
    hours: { open: "10:00", close: "20:00" },
    hoursHe: "חמישי 10:00-20:00",
    checked: CHECKED,
  },
  belmonte: { hoursHe: "רוב החנויות נפתחות בין 9:30 ל-10:00", checked: CHECKED, watch: false },
  "teatro-massimo": {
    hours: { open: "09:30", close: "18:00", lastEntry: "17:20" },
    feeHe: "14 € למבוגר",
    phone: "+390916053267",
    officialUrls: ["https://www.teatromassimo.it"],
    checked: CHECKED,
  },
  "capo-market": {
    hoursHe: "בערך 07:00-20:00, ביום רביעי וראשון עד 13:00",
    payHe: "מזומן, בשטרות קטנים.",
    checked: CHECKED,
  },
  rosanero: {
    hours: { open: "13:00", close: "15:30" },
    hoursHe: "צהריים שני עד שבת 13:00-15:30, ערב חמישי עד שבת",
    closedOn: [0],
    phone: "+390912511234",
    checked: CHECKED,
  },
  vucciria: { hoursHe: "מתמלא אחרי 19:00", payHe: "מזומן בדוכנים.", watch: false, checked: CHECKED },
  "mangia-bevi": {
    hours: { open: "20:00", close: "23:00" },
    hoursHe: "שלישי עד ראשון 13:00-15:00 ו-20:00-23:00",
    closedOn: [1],
    phone: "+390915073943",
    checked: CHECKED,
  },
  monreale: {
    nameHe: "קתדרלת מונריאלה",
    hours: { open: "09:00", close: "12:45" },
    hoursHe: "קתדרלה שני עד שבת 09:00-12:45, ושוב אחרי הצהריים מ-14:00 או 14:30. קלויסטר 09:00-19:00, כניסה אחרונה 18:30",
    feeHe: "הכניסה לקתדרלה חינם לפי לשכת התיירות. קלויסטר 8 €",
    phone: "+390916404413",
    notesHe: ["ביום ראשון בבוקר הקתדרלה סגורה לתיירים."],
    checked: CHECKED,
  },
  "palazzo-normanni": {
    nameHe: "ארמון הנורמנים",
    hours: { open: "08:30", close: "16:30" },
    hoursHe: "שני עד שבת 08:30-16:30, ראשון עד 12:30",
    closedOn: [2, 3],
    closedNoteHe: "הדירות המלכותיות סגורות בימי שלישי ורביעי, כשהפרלמנט מתכנס.",
    feeHe: "19 € ביום שישי, 15.50 € מעל גיל 65",
    phone: "+390917055611",
    officialUrls: ["https://www.federicosecondo.org"],
    checked: CHECKED,
  },
  ballaro: {
    nameHe: "שוק בלארו",
    hoursHe: "בערך 07:00-14:00. דוכני אוכל נשארים מאוחר יותר",
    payHe: "מזומן, בשטרות קטנים.",
    checked: CHECKED,
  },
  calessino: {
    hours: { open: "09:00", close: "17:00" },
    hoursHe: "בימי חול בערך 09:00-17:00",
    closedOn: [0],
    phone: "+393249566811",
    checked: CHECKED,
  },
  "quattro-canti": { watch: false, checked: CHECKED },
  buatta: {
    hours: { open: "12:00", close: "24:00" },
    hoursHe: "כל יום 12:00-24:00",
    phone: "+39091322378",
    notesHe: ["להזמין מקום לערב שישי."],
    checked: CHECKED,
  },
  segesta: {
    hours: { open: "09:00", close: "17:00", lastEntry: "15:30" },
    hoursHe: "בחורף 09:00-17:00, הקופה נסגרת ב-15:30",
    feeHe: "12-14 € (המקורות חלוקים), עם שאטל לתיאטרון כ-16.50 €",
    notesHe: ["לא כלול במחיר הסיור, משלמים בקופה."],
    checked: CHECKED,
  },
  erice: {
    notesHe: ["הרכבל מטרפאני היה סגור לתחזוקה, פתיחה מתוכננת ב-24.12.2026. הסיור עולה בכביש, אז זה לא משנה."],
    checked: CHECKED,
  },
  "osteria-venere": {
    hours: { open: "12:30", close: "22:00" },
    hoursHe: "12:30-14:30 ו-19:15-22:00",
    closedOn: [3],
    phone: "+390923869362",
    notesHe: ["המטבח סוגר ב-14:30. אם הסיור מגיע לאריצ'ה אחרי המלחות, לתאם מראש עם המסעדה."],
    checked: CHECKED,
  },
  "salt-pans": { checked: CHECKED },
  "osteria-norma": {
    hours: { open: "12:00", close: "24:00" },
    hoursHe: "כל יום 12:00-24:00",
    phone: "+390918394285",
    notesHe: ["להזמין מקום לערב שבת."],
    checked: CHECKED,
  },
  "cefalu-old-town": {
    feeHe: "הלבטויו חינם",
    checked: CHECKED,
  },
  "cefalu-lunch": {
    nameHe: "Chez Hugo",
    hours: { open: "10:30", close: "23:00" },
    hoursHe: "כל יום 10:30-23:00 לפי Tripadvisor",
    phone: "+393393543594",
    notesHe: ["אם אין מענה, ב-Tripadvisor מופיע מספר אחר: ‎+39 0921 998040.", "חלק מהמסעדות בצ'פאלו סגורות בינואר, לכן חשוב להתקשר מראש."],
    checked: CHECKED,
  },
  "cefalu-coffee": { watch: false, checked: CHECKED },
  ilardo: {
    hours: { open: "11:00", close: "24:00" },
    hoursHe: "ראשון מ-11:00 ועד הלילה",
    closedOn: [1],
    phone: "+390919295616",
    checked: CHECKED,
  },
  "piazza-bellini": {
    hoursHe: "סן קטלדו 09:00-13:30 ו-14:00-17:00. סנטה קתרינה 09:00-17:00, כניסה אחרונה 16:15. מרטורנה בראשון רק 13:00-18:00",
    feeHe: "סן קטלדו 2.50 €, סנטה קתרינה 3 €, מרטורנה 4 €",
    phone: "+393701632162",
    checked: CHECKED,
  },
  focacceria: {
    hours: { open: "11:00", close: "23:00" },
    phone: "+39091320264",
    notesHe: ["להזמין מקום לצהריים של יום ראשון."],
    checked: CHECKED,
  },
  gam: {
    hours: { open: "09:30", close: "18:30" },
    feeHe: "10 €",
    phone: "+393355453277",
    checked: CHECKED,
  },
  "dinner-galleria": {
    nameHe: "La Galleria",
    hours: { open: "18:00", close: "23:00" },
    hoursHe: "שלישי עד שבת 12:30-15:00 ו-18:00-23:00, ראשון 13:00-15:00 ו-18:00-23:00",
    closedOn: [1],
    phone: "+390912515037",
    checked: CHECKED,
  },
  "segreti-chiostro": {
    hours: { open: "10:00", close: "17:30" },
    phone: "+393275882302",
    checked: CHECKED,
  },
  "ke-palle": {
    hours: { open: "10:00", close: "23:00" },
    phone: "+390916112009",
    checked: CHECKED,
  },
};

export function placeFacts(stopId: string): PlaceFacts | undefined {
  return PLACE_FACTS[PLACE_ALIAS[stopId] ?? stopId];
}
