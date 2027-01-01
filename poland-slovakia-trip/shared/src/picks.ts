// Restaurants and extra options the plan document names, each placed on the plan day and time it fits.
// They are suggestions shown beside the plan, not stops: nothing in the plan moves for them.
// Pins were checked on 2026-12-24 against Overture Maps; `approx` marks the ones not found there.
// The worker's place check also looks them up, on their day (worker/src/places.ts).
import type { LatLng } from "./types";
import type { PlaceFacts } from "./place-facts";

export type PickKind = "food" | "option";

export interface Pick extends LatLng {
  id: string;
  /** A place to eat, or something else to do that day. */
  kind: PickKind;
  nameHe: string;
  nameEn: string;
  /** Plan day it is suggested for. */
  date: string;
  /** Suggested time, local ("YYYY-MM-DDTHH:mm"). Sorts into the day's timeline. */
  at: string;
  /** One short line on the card. */
  teaserHe: string;
  /** A practical tip. */
  tipHe?: string;
  /** Where it is, relative to a stop on the plan. */
  walkHe: string;
  /** A known limit, shown in red on the card. */
  warnHe?: string;
  /** The pin is placed from the address, not checked on a map yet. */
  approx: boolean;
  facts: PlaceFacts;
}

const CHECKED = "2026-12-24";
/** For places we have no confirmed hours of; the web check still looks for a closure. */
const NO_FACTS: PlaceFacts = { checked: CHECKED };

const food = (
  id: string,
  at: string,
  nameHe: string,
  nameEn: string,
  lat: number,
  lng: number,
  teaserHe: string,
  walkHe: string,
  more: Partial<Pick> = {},
): Pick => ({ id: `pick-${id}`, kind: "food", nameHe, nameEn, date: at.slice(0, 10), at, lat, lng, teaserHe, walkHe, approx: false, facts: NO_FACTS, ...more });

export const PICKS: Pick[] = [
  food("borzanka", "2027-05-22T19:15", "קרצ'מה או בוז'נקה", "Karcma u Borzanka, Nowy Targ", 49.48104, 20.04428, "מסעדת הרים מסורתית", "כ-1 ק\"מ מהכיכר", { facts: { notesHe: ["טלפון: ‎+48 18 264 10 87."], checked: CHECKED } }),
  food("vincitore", "2027-05-22T19:20", "וינצ'יטורה", "Vincitore, Nowy Targ", 49.48158, 20.02994, "מסעדה איטלקית", "על הכיכר", { facts: { notesHe: ["טלפון: ‎+48 515 104 508."], checked: CHECKED } }),
  food("foodie", "2027-05-22T19:25", "פודי", "Foodie, Nowy Targ", 49.46598, 20.03261, "מסעדה נוספת בעיר", "כ-2 ק\"מ דרומית לכיכר, ברכב"),
  food("drukarnia", "2027-05-24T18:30", "דרוקרניה סמאקו כריסטינה", "Drukarnia Smaku Cristina, Zakopane", 49.2924, 19.95353, "ארוחת ערב אחרי מורסקי אוקו", "כמה דקות הליכה מקרופובקי", { facts: { notesHe: ["טלפון: ‎+48 662 833 833."], checked: CHECKED } }),
  {
    id: "pick-strazyska",
    kind: "option",
    nameHe: "עמק סטרונז'יסקה ומפל סיקלביצה",
    nameEn: "Dolina Strążyska and Siklawica waterfall",
    date: "2027-05-25",
    at: "2027-05-25T10:05",
    teaserHe: "במקום גובאלובקה, כשאין ראות",
    tipHe: "כ-2 ק\"מ לכל כיוון, עלייה מתונה לאורך נחל עד קרחת יער, ועוד כ-15 דקות למפל.",
    walkHe: "הכניסה לעמק בקצה הדרומי של זקופנה, כמה דקות נסיעה",
    lat: 49.27877,
    lng: 19.93865,
    approx: false,
    facts: { feeHe: "כניסה לפארק הלאומי בתשלום קטן.", officialUrls: ["https://tpn.gov.pl"], checked: CHECKED },
  },
  {
    id: "pick-termy",
    kind: "option",
    nameHe: "מרחצאות חוחולובסקי",
    nameEn: "Chochołowskie Termy",
    date: "2027-05-25",
    at: "2027-05-25T16:00",
    teaserHe: "בריכות חמות, טוב במיוחד ליום גשום",
    tipHe: "כרטיס ל-3 שעות. לקחת בגד ים, מגבת וכפכפים.",
    walkHe: "כ-20 דקות נסיעה מזקופנה, חניה חינם",
    lat: 49.35191,
    lng: 19.82392,
    approx: false,
    facts: {
      hours: { open: "09:00", close: "22:00" },
      feeHe: "כ-90-100 זלוטי ל-3 שעות, לפי מסמך התוכנית.",
      notesHe: ["טלפון: ‎+48 781 300 301.", "השעות לפי מדריך מ-2023."],
      officialUrls: ["https://chocholowskietermy.pl"],
      checked: CHECKED,
    },
  },
  {
    id: "pick-belianska",
    kind: "option",
    nameHe: "מערת בליאנסקה",
    nameEn: "Belianska Cave",
    date: "2027-05-26",
    at: "2027-05-26T12:30",
    teaserHe: "מערת נטיפים, במקום בחלדקה כשיש ערפל",
    tipHe: "1,370 מ' הליכה, כ-860 מדרגות, 70 דקות. בפנים 5-6 מעלות.",
    walkHe: "כ-10 דקות נסיעה מבחלדקה. מתאימה גם ליום שישי אם הרכבל סגור",
    warnHe: "סיורים רק ב-09:30, 11:00, 12:30 ו-14:00, והעלייה מהחניון לוקחת זמן.",
    lat: 49.2286,
    lng: 20.3166,
    approx: false,
    facts: {
      hours: { open: "09:30", close: "15:30", lastEntry: "14:00" },
      hoursHe: "ב-15-31 במאי סיורים ב-09:30, 11:00, 12:30 ו-14:00",
      closedOn: [1],
      closedNoteHe: "סגורה בימי שני.",
      feeHe: "15 אירו, מגיל 60: ‏14 אירו.",
      payHe: "להביא מזומן באירו.",
      officialUrls: ["https://www.ssj.sk"],
      checked: CHECKED,
    },
  },
  food("furkotka", "2027-05-26T19:00", "קפה פורקוטקה", "Café Furkotka, Štrbské Pleso", 49.11824, 20.06276, "בית קפה ומסעדה ליד האגם", "במרכז שטרבסקה פלסו"),
  food("kamzik", "2027-05-26T19:05", "קוליבה קמז'יק", "Koliba Kamzík, Štrbské Pleso", 49.1193, 20.063, "מסעדת עץ סלובקית", "בשטרבסקה פלסו", { approx: true, warnHe: "לא נמצאה במפה. לברר שהיא קיימת ופתוחה." }),
  food("planeta", "2027-05-27T13:15", "פלנטה", "Planéta, Levoča", 49.025, 20.58747, "צהריים בלבוצ'ה", "ליד הכיכר"),
  food("prezo", "2027-05-27T17:05", "פרזו", "PREZO, Poprad", 49.04948, 20.29214, "בפופרד, בדרך חזרה", "ברחוב Dlhé Hony, כ-10 דקות נסיעה מספישסקה סובוטה"),
  food("amalia", "2027-05-29T19:30", "אמליה", "Amalia, Kraków", 50.06251, 19.93822, "מסעדה ליד הכיכר", "כמה דקות הליכה מהכיכר", { tipHe: "ערב שבת בסוף שבוע ארוך, להזמין מקום." }),
  food("butcher", "2027-05-29T19:35", "בוצ'ר גריל", "The Butcher Grill, Kraków", 50.05996, 19.93746, "מסעדת בשרים", "כמה דקות הליכה דרומית לכיכר", { tipHe: "ערב שבת בסוף שבוע ארוך, להזמין מקום." }),
  {
    id: "pick-flea",
    kind: "option",
    nameHe: "שוק הפשפשים בהאלה טארגובה",
    nameEn: "Unitarg Hala Targowa flea market, Kraków",
    date: "2027-05-30",
    at: "2027-05-30T08:00",
    teaserHe: "שוק פשפשים של יום ראשון בבוקר",
    walkHe: "כ-15 דקות הליכה מזרחית לכיכר",
    warnHe: "במסמך התוכנית לא כתוב באיזה שוק מדובר, זה השוק הגדול של יום ראשון. מתאים רק אם הכניסה לאושוויץ אחר הצהריים.",
    lat: 50.05819,
    lng: 19.94883,
    approx: false,
    facts: NO_FACTS,
  },
  food("placnowy", "2027-05-30T19:00", "פלאץ נובי 1", "Plac Nowy 1, Kraków", 50.05147, 19.94539, "מסעדה בכיכר של קז'ימייז'", "ברובע היהודי"),
  food("awiw", "2027-05-31T12:00", "אביב", "Awiw, Kraków", 50.05255, 19.94828, "מסעדה ישראלית", "ברחוב שרוקה"),
  food("klezmer", "2027-05-31T12:05", "קלזמר הויז", "Klezmer-Hois, Kraków", 50.05312, 19.94814, "מטבח יהודי בבית ישן", "בקצה רחוב שרוקה"),
  food("garnish", "2027-05-31T19:30", "גארניש", "Garnish, Kraków", 50.05328, 19.94444, "ארוחת ערב אחרונה", "בקז'ימייז'", { tipHe: "להזמין מקום מראש." }),
  food("zazie", "2027-05-31T19:35", "זאזי ביסטרו", "ZAZIE Bistro, Kraków", 50.05128, 19.9469, "ביסטרו צרפתי", "בקז'ימייז'", { tipHe: "להזמין מקום מראש." }),
];

export const picksFor = (date: string): Pick[] => PICKS.filter((p) => p.date === date);
