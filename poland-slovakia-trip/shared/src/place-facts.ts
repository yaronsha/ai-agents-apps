// What can be known before going to each stop: hours, closed days, fees, how to pay, and local rules.
// Gathered on 2026-12-24 from the official pages where they could be opened, otherwise from guides.
// Most 2027 prices and summer hours were not published yet, so the text names the year it is about.
// The worker's place check (worker/src/places.ts) looks for changes to these facts and for closures,
// and turns them into alerts. Keyed like PLACES, so PLACE_ALIAS applies.
import { PLACE_ALIAS } from "./places";

export interface PlaceFacts {
  /** The place's own name for alert titles, where the stop's name also covers other plans. */
  nameHe?: string;
  /** Opening hours in local time, as the guides give them. */
  hours?: { open: string; close: string; lastEntry?: string };
  /** Hours as shown, when they need words ("הקופות 08:30-17:00, השיט האחרון יוצא קודם"). Defaults to `hours`. */
  hoursHe?: string;
  /** Weekdays (0 = Sunday) on which the place, or the part named in `closedNoteHe`, is closed. */
  closedOn?: number[];
  /** What is closed on `closedOn`, as a sentence. */
  closedNoteHe?: string;
  feeHe?: string;
  payHe?: string;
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
const PL_PAY = "כרטיס אשראי מתקבל כמעט בכל מקום בפולין.";
const LIFT_NOTE = "ברוח חזקה הרכבל נעצר. לבדוק באתר בבוקר.";

export const PLACE_FACTS: Record<string, PlaceFacts> = {
  "krk-arrive": {
    hoursHe: "פתוח 24 שעות",
    notesHe: [
      "בכניסה לאיחוד האירופי פועלת מערכת EES: טביעות אצבע ותמונה, ולפעמים תור ארוך.",
      "אישור ETIAS עדיין לא נדרש. לפי הנציבות הוא יתחיל ב-2027, לבדוק לפני הטיסה.",
      "ביום ראשון 23/5 רוב הסופרים והקניונים בפולין סגורים. לקנות מים וחטיפים כבר היום.",
    ],
    officialUrls: ["https://krakowairport.pl"],
    watch: false,
    checked: CHECKED,
  },
  "niedzica-dam": {
    hoursHe: "המעבר על הסכר פתוח תמיד",
    feeHe: "חינם. הכניסה לטירה בתשלום ולא בתוכנית.",
    checked: CHECKED,
  },
  "dunajec-raft": {
    nameHe: "שיט הדונאייץ",
    hours: { open: "08:30", close: "17:00" },
    hoursHe: "הקופות במאי 08:30-17:00",
    feeHe: "ב-2026: 111 זלוטי לאדם. האוטובוס חזרה כ-21 זלוטי נוספים.",
    payHe: "כרטיס ומזומן.",
    notesHe: [
      "אין הזמנה מראש לבודדים: רפסודה יוצאת כשיש בה 11 נוסעים בערך.",
      "אין שיט בחג Corpus Christi, ‏27/5. ביום ראשון 23/5 יש.",
      "אחרי גשם חזק, כשהמים גבוהים, השיט נעצר. לבדוק באתר בבוקר.",
    ],
    officialUrls: ["https://www.flisacy.pl"],
    checked: CHECKED,
  },
  palenica: {
    nameHe: "חניון פלניצה",
    feeHe: "חניה כ-55 זלוטי, מחיר משתנה. אוטובוס חשמלי: 69 זלוטי למעלה ו-58 למטה, ומגיל 65 עם תעודה 51.90 ו-46.40.",
    payHe: "רק באינטרנט מראש, או בנקודת הפארק ברחוב Chałubińskiego 44 בזקופנה.",
    notesHe: [
      "ביטול והחזר רק עד 12:00 ביום שלפני. אין שינוי תאריך: מבטלים וקונים מחדש.",
      "אין החזר בגלל מזג אוויר.",
      "החניון לפי מספר רישוי. את המספר מעדכנים אחרי איסוף הרכבים, גם זה עד 12:00 ביום שלפני.",
      "טלפון האוטובוס: ‎+48 885 989 427.",
    ],
    officialUrls: ["https://tpn.gov.pl"],
    checked: CHECKED,
  },
  "morskie-oko": {
    hoursHe: "הפארק פתוח משעות האור",
    feeHe: "כניסה לפארק הלאומי בתשלום קטן, אם אינה כלולה בכרטיס החניה.",
    notesHe: ["לבדוק את הודעות הפארק על מצב השביל בבוקר."],
    officialUrls: ["https://tpn.gov.pl"],
    checked: CHECKED,
  },
  gubalowka: {
    nameHe: "רכבל גובאלובקה",
    feeHe: "במאי 2027 (עונה נמוכה): 49 זלוטי הלוך ושוב בקופה, 44 באינטרנט. מגיל 65: ‏39 ו-35.",
    payHe: PL_PAY,
    officialUrls: ["https://www.pkl.pl"],
    checked: CHECKED,
  },
  bachledka: {
    nameHe: "בחלדקה",
    hours: { open: "09:00", close: "16:00", lastEntry: "14:45" },
    hoursHe: "האתר מציג 09:00-14:00 וגם 09:00-16:00, בלי לומר באיזו עונה. הכרטיס האחרון 75 דקות לפני הסגירה",
    feeHe: "שביל ורכבל: 30 אירו, 29 באינטרנט. מגיל 65: ‏24 ו-23. חניה 6 אירו.",
    payHe: "כרטיס ומזומן, גם בחניון.",
    notesHe: [LIFT_NOTE],
    officialUrls: ["https://bachledka.sk/en/opening-hours", "https://chodnikkorunamistromov.sk/en/"],
    checked: CHECKED,
  },
  dobsinska: {
    nameHe: "מערת הקרח דובשינה",
    hours: { open: "09:30", close: "15:00", lastEntry: "14:00" },
    hoursHe: "ב-15-31 במאי סיורים ב-09:30, 11:00, 12:30 ו-14:00",
    closedOn: [1],
    closedNoteHe: "המערה סגורה בימי שני.",
    feeHe: "14 אירו, מגיל 60: ‏13 אירו.",
    payHe: "להביא מזומן באירו.",
    notesHe: ["אין הזמנה מראש, לכן כדאי להגיע מוקדם."],
    officialUrls: ["https://www.ssj.sk/en/jaskyna/4-dobsinska-ice-cave"],
    checked: CHECKED,
  },
  levoca: {
    nameHe: "כנסיית יעקב הקדוש",
    hoursHe: "סיורים בימי שני עד שבת ב-09:00, 11:00, 13:00 ו-15:00. לפי רשימה אחרת כל שעה",
    payHe: "כרטיס או מזומן, בלשכת התיירות בלבד.",
    notesHe: ["ב-27/5 חל Corpus Christi. בזמן תפילה אין סיורים, אז לברר בלשכת התיירות כשמגיעים."],
    officialUrls: ["https://www.chramsvjakuba.sk"],
    checked: CHECKED,
  },
  "skalnate-pleso": {
    nameHe: "הרכבל לסקלנטה פלסו",
    hours: { open: "08:30", close: "16:00" },
    hoursHe: "בשנים קודמות 08:30-16:00 בערך. התאריכים של 2027 עוד לא פורסמו",
    feeHe: "כ-30 אירו הלוך ושוב, לפי מסמך התוכנית.",
    notesHe: ["כל שנה הרכבל נסגר לתחזוקה במאי. ב-2026 הוא נפתח שוב ב-23/5, וב-2025 ב-24/5.", LIFT_NOTE],
    officialUrls: ["https://www.vt.sk", "https://www.lanovky.sk/sk/stredisko/tatranska-lomnica"],
    checked: CHECKED,
  },
  kezmarok: {
    nameHe: "טירת קז'מרוק",
    hours: { open: "09:00", close: "17:00", lastEntry: "16:30" },
    feeHe: "כ-10 אירו, לפי מסמך התוכנית.",
    officialUrls: ["https://www.kezmarok.com"],
    checked: CHECKED,
  },
  wieliczka: {
    nameHe: "מכרה המלח",
    feeHe: "ב-2027 סיור בשפה זרה: 159 זלוטי בעונה נמוכה ו-179 בגבוהה. מגיל 65 עם תעודה: 131 או 151. חניה כ-40 זלוטי ליום.",
    payHe: "להזמין באינטרנט לשעה קבועה.",
    notesHe: ["ברחובות מסביב מנסים לכוון נהגים לחניונים פרטיים. להמשיך עד החניון הרשמי."],
    officialUrls: ["https://www.wieliczka-saltmine.com"],
    checked: CHECKED,
  },
  "car-return": {
    nameHe: "Europcar במרכז קרקוב",
    hoursHe: "המקורות חלוקים על יום שבת: 09:00-17:00, או 09:00-14:00, או סגור. לאשר בטלפון ‎+48 12 374 56 96",
    officialUrls: ["https://www.europcar.com.pl"],
    checked: CHECKED,
  },
  wawel: {
    nameHe: "ואוול",
    hoursHe: "החצרות פתוחות עד הערב. התערוכות והקתדרלה נסגרות אחר הצהריים",
    feeHe: "הכניסה לחצרות חינם.",
    officialUrls: ["https://wawel.krakow.pl"],
    checked: CHECKED,
  },
  auschwitz: {
    nameHe: "אתר אושוויץ-בירקנאו",
    hours: { open: "07:30", close: "20:00", lastEntry: "18:00" },
    hoursHe: "במאי כניסה 07:30-18:00",
    feeHe: "סיור מאורגן מקרקוב כ-275 זלוטי, לפי מסמך התוכנית.",
    notesHe: [
      "כרטיסים רק באינטרנט. ההזמנה נפתחת 90 יום מראש ב-12:00, כלומר ב-1/3/2027 ליום הזה.",
      "להגיע 30 דקות לפני, עם תעודה מזהה. תיק עד 35x25x15 ס\"מ.",
    ],
    officialUrls: ["https://visit.auschwitz.org", "https://www.auschwitz.org/en/visiting/"],
    checked: CHECKED,
  },
  remuh: {
    nameHe: "בית הכנסת רמ\"א",
    hours: { open: "10:00", close: "16:00" },
    hoursHe: "לפי מדריך העיר 10:00-16:00. במסמך התוכנית כתוב שנפתח ב-09:00 בימי שני",
    closedOn: [6],
    closedNoteHe: "סגור בשבת.",
    feeHe: "כ-15-20 זלוטי.",
    payHe: "מזומן.",
    checked: CHECKED,
  },
  "galeria-krakowska": {
    hoursHe: "בימי חול עד הערב. ביום ראשון 30/5 סגור",
    officialUrls: ["https://galeriakrakowska.pl"],
    checked: CHECKED,
  },
};

export function placeFacts(stopId: string): PlaceFacts | undefined {
  return PLACE_FACTS[PLACE_ALIAS[stopId] ?? stopId];
}
