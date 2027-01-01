// Built from the trip document (Google Drive, read on 2026-12-24). Opening hours and most coordinates
// were checked on the web the same day; a stop with an `address` is navigated by it, because some pins
// are approximate. `npm run verify:places` compares the pins with OpenStreetMap.
import { applyChoices } from "./trip";
import type { Day, DayVariant, Stop, Trip, TripPrivate } from "./types";

const HOTEL = "lodging:palermo";

const SUNDAY = "2027-01-31";
const at = (hhmm: string) => `${SUNDAY}T${hhmm}`;

/** Sunday's dinner is the same place in all three plans, at slightly different times. */
const sundayDinner = (id: string, start: string): Stop => ({
  id,
  nameHe: "ארוחת ערב: La Galleria",
  nameEn: "Osteria La Galleria",
  lat: 38.115118,
  lng: 13.356478,
  address: "Osteria La Galleria, Salita Ramirez 2, Palermo",
  start: at(start),
  end: at("22:00"),
  outdoor: false,
  noteHe: "מאחורי הקתדרלה. 22-32 € לאדם.",
});

const CHECK_TRAINS = "השעה עוד לא מאומתת. לבדוק ב-Trenitalia ביום הנסיעה.";

const sunday: DayVariant[] = [
  {
    id: "a",
    labelHe: "א׳ · יום מלא בצ'פאלו",
    whenHe: "כשמזג האוויר טוב. זו התוכנית המומלצת.",
    titleHe: "יום בצ'פאלו: עיר עתיקה, ים וצהריים ארוכים",
    stops: [
      { id: "cefalu-old-town", nameHe: "העיר העתיקה של צ'פאלו, הקתדרלה והלבטויו", nameEn: "Cefalù old town, cathedral and Lavatoio", lat: 38.03972, lng: 14.02389, address: "Duomo di Cefalù, Piazza del Duomo, Cefalù", start: at("10:30"), end: at("13:00"), outdoor: true, noteHe: "קורסו רוג'רו, מכבסת האבן מימי הביניים, כיכר הקתדרלה ושער פורטה פסקרה אל הים." },
      { id: "cefalu-lunch", nameHe: "צהריים מול הים: Chez Hugo", nameEn: "Chez Hugo, Cefalù", lat: 38.0398, lng: 14.0212, address: "Chez Hugo, Via Seminario 27, Cefalù", start: at("13:00"), end: at("14:45"), outdoor: false, noteHe: "20-30 € לאדם, להזמין מקום מראש. חלופה: Capriccio Siciliano ברחוב Umberto I 22, טלפון ‎+39 0921 420550." },
      { id: "cefalu-coffee", nameHe: "קפה וקנולי לפני הרכבת", nameEn: "Corso Ruggero, Cefalù", lat: 38.0385, lng: 14.0227, address: "Corso Ruggero, Cefalù", start: at("14:45"), end: at("15:45"), outdoor: true, noteHe: "מהעיר העתיקה לתחנה כ-10 עד 15 דקות הליכה." },
      sundayDinner("dinner-galleria-a", "20:00"),
    ],
    drives: [
      { id: "d31a-station", fromId: HOTEL, toId: "centrale", mode: "walk", departAt: at("09:10") },
      { id: "d31a-out", fromId: "centrale", toId: "cefalu-station", mode: "train", departAt: at("09:42"), arriveAt: at("10:28"), noteHe: `7.40 € לאדם. ${CHECK_TRAINS} עוד יציאות: 08:48, 10:42.` },
      { id: "d31a-back", fromId: "cefalu-station", toId: "centrale", mode: "train", departAt: at("16:08"), arriveAt: at("16:58"), noteHe: `${CHECK_TRAINS} אחריה: 17:23.` },
    ],
    reminders: [
      { id: "r31a-tickets", at: at("08:30"), textHe: "הרכבת לצ'פאלו ב-09:42 מפלרמו צ'נטרלה. לקנות כרטיסים באפליקציית Trenitalia ולבדוק שהשעה לא השתנתה." },
      { id: "r31a-back", at: at("15:30"), textHe: "הרכבת חזרה ב-16:08. לצאת לתחנה עד 15:45." },
    ],
    planB: [
      "גשם או רוח חזקה: לעבור באפליקציה לתוכנית ג׳, יום גשום בפלרמו.",
      "עייפים: לעבור לתוכנית ב׳ ולחזור ברכבת של 15:23.",
      "הרכבת בוטלה: לקחת את היציאה הבאה, ואם אין, לעבור לתוכנית ג׳ בפלרמו.",
      "Chez Hugo מלא או סגור: Capriccio Siciliano, ברחוב Umberto I 22.",
    ],
  },
  {
    id: "b",
    labelHe: "ב׳ · צ'פאלו וערב בפלרמו",
    whenHe: "כשרוצים לחזור מוקדם ולטייל בפלרמו לפני הערב.",
    titleHe: "בוקר בצ'פאלו, אחר הצהריים וגלידה בפלרמו",
    stops: [
      { id: "cefalu-old-town-b", nameHe: "העיר העתיקה של צ'פאלו, הקתדרלה והלבטויו", nameEn: "Cefalù old town, cathedral and Lavatoio", lat: 38.03972, lng: 14.02389, address: "Duomo di Cefalù, Piazza del Duomo, Cefalù", start: at("10:30"), end: at("12:45"), outdoor: true, noteHe: "קורסו רוג'רו, מכבסת האבן מימי הביניים, כיכר הקתדרלה ושער פורטה פסקרה אל הים." },
      { id: "cefalu-lunch-b", nameHe: "צהריים מול הים: Chez Hugo", nameEn: "Chez Hugo, Cefalù", lat: 38.0398, lng: 14.0212, address: "Chez Hugo, Via Seminario 27, Cefalù", start: at("12:45"), end: at("14:15"), outdoor: false, noteHe: "להזמין מקום מראש. חלופה: Capriccio Siciliano ברחוב Umberto I 22, טלפון ‎+39 0921 420550." },
      { id: "passeggiata", nameHe: "שיטוט בוויה מקוודה ובקורסו ויטוריו", nameEn: "Via Maqueda and Quattro Canti", lat: 38.1157, lng: 13.3614, address: "Quattro Canti, Palermo", start: at("16:25"), end: at("17:15"), outdoor: true, noteHe: "שעת הטיול של ימי ראשון, כשהרחובות מלאים במקומיים." },
      { id: "ilardo", nameHe: "גלידה ב-Ilardo", nameEn: "Antica Gelateria Ilardo", lat: 38.117127, lng: 13.372859, address: "Gelateria Ilardo, Foro Italico Umberto I 12, Palermo", start: at("17:15"), end: at("18:00"), outdoor: true, noteHe: "על טיילת פורו איטליקו. חלופה: Brioscià." },
      sundayDinner("dinner-galleria-b", "20:15"),
    ],
    drives: [
      { id: "d31b-station", fromId: HOTEL, toId: "centrale", mode: "walk", departAt: at("09:10") },
      { id: "d31b-out", fromId: "centrale", toId: "cefalu-station", mode: "train", departAt: at("09:42"), arriveAt: at("10:28"), noteHe: `7.40 € לאדם. ${CHECK_TRAINS} עוד יציאות: 08:48, 10:42.` },
      { id: "d31b-back", fromId: "cefalu-station", toId: "centrale", mode: "train", departAt: at("15:23"), arriveAt: at("16:12"), noteHe: `${CHECK_TRAINS} אחריה: 16:08.` },
    ],
    reminders: [
      { id: "r31b-tickets", at: at("08:30"), textHe: "הרכבת לצ'פאלו ב-09:42 מפלרמו צ'נטרלה. לקנות כרטיסים באפליקציית Trenitalia ולבדוק שהשעה לא השתנתה." },
      { id: "r31b-back", at: at("14:45"), textHe: "הרכבת חזרה ב-15:23. לצאת לתחנה עד 15:00." },
    ],
    planB: [
      "גשם או רוח חזקה: לעבור באפליקציה לתוכנית ג׳, יום גשום בפלרמו.",
      "כיף בצ'פאלו: להישאר ולחזור ברכבת של 16:08 או 17:23.",
      "הרכבת בוטלה: לקחת את היציאה הבאה, ואם אין, לעבור לתוכנית ג׳ בפלרמו.",
    ],
  },
  {
    id: "c",
    labelHe: "ג׳ · יום גשום בפלרמו",
    whenHe: "כשצפויים גשם או רוח, או כשאין רכבות.",
    titleHe: "יום בפלרמו: בלארו, כנסיות ומוזיאון",
    stops: [
      { id: "ballaro-c", nameHe: "שוק בלארו", nameEn: "Mercato di Ballarò", lat: 38.111677, lng: 13.360979, address: "Mercato di Ballarò, Palermo", start: at("09:30"), end: at("11:15"), outdoor: true, noteHe: "חלק מהדוכנים מקורים. ביום ראשון פחות דוכנים פתוחים, ונסגר מוקדם." },
      { id: "piazza-bellini", nameHe: "פיאצה בליני: סן קטלדו וסנטה קתרינה", nameEn: "Piazza Bellini: San Cataldo and Santa Caterina", lat: 38.114766, lng: 13.362868, address: "Piazza Bellini, Palermo", start: at("11:30"), end: at("13:00"), outdoor: false, noteHe: "במסמך מופיעה כאן מרטורנה, אבל בימי ראשון היא נפתחת למבקרים רק ב-13:00. שתי הכנסיות שלידה פתוחות." },
      { id: "focacceria", nameHe: "צהריים: Antica Focacceria San Francesco", nameEn: "Antica Focacceria San Francesco", lat: 38.116414, lng: 13.366116, address: "Antica Focacceria San Francesco, Via Alessandro Paternostro 58, Palermo", start: at("13:15"), end: at("14:45"), outdoor: false, noteHe: "להזמין מקום. 20-28 € לאדם. מרטורנה פתוחה אחרי הצהריים, כמה דקות הליכה מכאן." },
      { id: "gam", nameHe: "המוזיאון לאמנות מודרנית, GAM", nameEn: "Galleria d'Arte Moderna", lat: 38.1156, lng: 13.3665, address: "Galleria d'Arte Moderna, Via Sant'Anna 21, Palermo", start: at("15:00"), end: at("16:30"), outdoor: false, noteHe: "אם התבהר: טיילת פורו איטליקו ליד הים, במקום המוזיאון." },
      sundayDinner("dinner-galleria-c", "20:00"),
    ],
    drives: [],
    reminders: [{ id: "r31c-lunch", at: at("10:00"), textHe: "להזמין מקום לצהריים ב-Antica Focacceria San Francesco ל-13:15, אם עוד לא הוזמן." }],
    planB: [
      "הגשם פסק מוקדם: טיילת פורו איטליקו וגלידה ב-Ilardo אחרי הצהריים.",
      "גשם חזק מאוד: מונית בין המקומות, ולדלג על השוק הפתוח.",
      "לא רוצים לצאת בערב: לאכול במסעדה קרובה למלון.",
    ],
  },
];

const days: Day[] = [
  {
    date: "2027-01-27",
    titleHe: "טסים לפלרמו, נחיתה סביב חצות",
    lodgingId: null,
    stops: [],
    drives: [],
    reminders: [
      { id: "r27-hotel", at: "2027-01-27T17:00", textHe: "לוודא שהמלון יודע על צ'ק-אין אחרי חצות ושיש מספר טלפון למי שפותח את הדלת." },
      { id: "r27-offline", at: "2027-01-27T18:00", textHe: "לפתוח את האפליקציה פעם אחת עם אינטרנט, כדי שהתוכנית תישמר גם בלי קליטה." },
    ],
    planB: [
      "הטיסה מתעכבת: להודיע למלון ולהסעה על שעת הנחיתה החדשה. האוטובוס האחרון מהשדה יוצא בערך ב-01:05, ואחריו רק מונית.",
      "הטיסה בוטלה: לפנות לחברת התעופה ולחברת הביטוח, ולהודיע למלון.",
    ],
  },
  {
    date: "2027-01-28",
    titleHe: "היכרות עם פלרמו: קניות, תיאטרו מאסימו ושוק קאפו",
    lodgingId: "palermo",
    stops: [
      { id: "pmo-arrive", nameHe: "נחיתה בשדה התעופה של פלרמו", nameEn: "Palermo Airport (PMO)", lat: 38.18194, lng: 13.09944, start: "2027-01-28T00:00", end: "2027-01-28T00:45", outdoor: false, noteHe: "יוצאים מהטרמינל בין 00:30 ל-01:00. מונית או הסעה עד המלון כ-35 דקות." },
      { id: "via-roma", nameHe: "ויה רומא וכיכר סן דומניקו", nameEn: "Via Roma and Piazza San Domenico", lat: 38.1189, lng: 13.3632, address: "Piazza San Domenico, Palermo", start: "2027-01-28T09:30", end: "2027-01-28T10:00", outdoor: true },
      { id: "rinascente", nameHe: "לה רינשנטה: כלבו ותצפית מהגג", nameEn: "La Rinascente Palermo", lat: 38.119248, lng: 13.362589, address: "Rinascente, Via Roma 289, Palermo", start: "2027-01-28T10:00", end: "2027-01-28T10:20", outdoor: false },
      { id: "belmonte", nameHe: "קניות בוויה רוג'רו סטימו ובוויה בלמונטה", nameEn: "Via Principe di Belmonte", lat: 38.1236, lng: 13.3598, address: "Via Principe di Belmonte, Palermo", start: "2027-01-28T10:20", end: "2027-01-28T11:15", outdoor: true },
      { id: "teatro-massimo", nameHe: "תיאטרו מאסימו", nameEn: "Teatro Massimo", lat: 38.1203, lng: 13.3572, address: "Teatro Massimo, Piazza Verdi, Palermo", start: "2027-01-28T11:15", end: "2027-01-28T12:00", outdoor: false, noteHe: "סיור מודרך של כ-30 דקות." },
      { id: "capo-market", nameHe: "שוק קאפו ואוכל רחוב", nameEn: "Mercato del Capo", lat: 38.119145, lng: 13.3537712, address: "Mercato del Capo, Via Porta Carini, Palermo", start: "2027-01-28T12:00", end: "2027-01-28T12:45", outdoor: true, noteHe: "נכנסים מפורטה קריני. Friggitoria da Davide ברחוב Porta Carini 43, ו-Da Arianna לידו. רק טעימה, הצהריים מיד אחר כך." },
      { id: "rosanero", nameHe: "צהריים: Al Vecchio Club Rosanero", nameEn: "Trattoria Al Vecchio Club Rosanero", lat: 38.117541, lng: 13.359758, address: "Trattoria Al Vecchio Club Rosanero, Vicolo Caldomai 18, Palermo", start: "2027-01-28T13:00", end: "2027-01-28T14:30", outdoor: false, noteHe: "15-22 € לאדם. אחר כך מנוחה עד 19:30." },
      { id: "vucciria", nameHe: "ווצ'יריה בערב", nameEn: "Vucciria, Piazza Caracciolo", lat: 38.1178, lng: 13.3627, address: "Piazza Caracciolo, Palermo", start: "2027-01-28T19:45", end: "2027-01-28T20:00", outdoor: true },
      { id: "mangia-bevi", nameHe: "ארוחת ערב: Mangia e Bevi", nameEn: "Osteria Mangia e Bevi", lat: 38.120001, lng: 13.363966, address: "Osteria Mangia e Bevi, Largo Cavalieri di Malta 18, Palermo", start: "2027-01-28T20:00", end: "2027-01-28T22:00", outdoor: false, noteHe: "20-28 € לאדם." },
    ],
    drives: [{ id: "d28-hotel", fromId: "pmo-arrive", toId: HOTEL, mode: "taxi", departAt: "2027-01-28T00:45", noteHe: "50-65 € לרכב. מוניות: ‎+39 091 225455." }],
    reminders: [{ id: "r28-sunday", at: "2027-01-28T18:00", textHe: "לבדוק את התחזית ליום ראשון ולבחור תוכנית: צ'פאלו או יום בפלרמו. להזמין צהריים לפי הבחירה." }, { id: "r28-tour", at: "2027-01-28T19:00", textHe: "לבדוק את התחזית לאריצ'ה בשבת. ביטול חינם של הסיור אפשרי רק עד מחר, יום שישי, ב-08:30." }],
    planB: [
      "ההסעה מהשדה לא הגיעה: תור המוניות ביציאה מהנוסעים הנכנסים, מחיר קבוע לפי אזור. האוטובוס האחרון לעיר בערך ב-01:05.",
      "גשם: קודם לה רינשנטה ותיאטרו מאסימו, ולקצר את שוק קאפו.",
      "קמנו מאוחר: לדלג על הקניות ולהתחיל בתיאטרו מאסימו ב-11:15.",
      "יום חמישי יפה ויום ראשון גשום: אפשר להחליף ביניהם. לצ'פאלו לא נוסעים ביום שישי, יש בו שביתת רכבות.",
    ],
  },
  {
    date: "2027-01-29",
    titleHe: "מונריאלה, ארמון הנורמנים ושוק בלארו",
    lodgingId: "palermo",
    stops: [
      { id: "monreale", nameHe: "קתדרלת מונריאלה והקלויסטר", nameEn: "Monreale Cathedral and Cloister", lat: 38.08186, lng: 13.29207, address: "Duomo di Monreale, Piazza Guglielmo II, Monreale", start: "2027-01-29T09:45", end: "2027-01-29T11:30", outdoor: false, noteHe: "להתחיל בקתדרלה, שנסגרת למבקרים ב-12:45, ואז הקלויסטר." },
      { id: "palazzo-normanni", nameHe: "ארמון הנורמנים והקפלה הפלטינית", nameEn: "Palazzo dei Normanni and Cappella Palatina", lat: 38.11083, lng: 13.35306, address: "Palazzo dei Normanni, Piazza del Parlamento, Palermo", start: "2027-01-29T12:45", end: "2027-01-29T14:00", outdoor: false },
      { id: "ballaro", nameHe: "שוק בלארו", nameEn: "Mercato di Ballarò", lat: 38.111677, lng: 13.360979, address: "Mercato di Ballarò, Palermo", start: "2027-01-29T14:00", end: "2027-01-29T14:30", outdoor: true, noteHe: "הולכים לשם דרך ויה פורטה די קסטרו. השוק מתחיל להתקפל סביב 14:00." },
      { id: "calessino", nameHe: "צהריים: Trattoria Calessino", nameEn: "Trattoria Calessino", lat: 38.111187, lng: 13.362787, address: "Trattoria Calessino, Via Giovanni Naso 5, Palermo", start: "2027-01-29T14:30", end: "2027-01-29T15:45", outdoor: false, noteHe: "15-20 € לאדם. אם רעבים מוקדם, לאכול קודם ולראות את השוק אחר כך." },
      { id: "quattro-canti", nameHe: "ויה מקוודה וקוואטרו קנטי", nameEn: "Via Maqueda and Quattro Canti", lat: 38.1157, lng: 13.3614, address: "Quattro Canti, Palermo", start: "2027-01-29T15:45", end: "2027-01-29T16:30", outdoor: true, noteHe: "אחר כך מנוחה עד הערב." },
      { id: "buatta", nameHe: "ארוחת ערב: Buatta", nameEn: "Buatta Cucina Popolana", lat: 38.1171388, lng: 13.3651296, address: "Buatta Cucina Popolana, Corso Vittorio Emanuele 176, Palermo", start: "2027-01-29T20:00", end: "2027-01-29T22:00", outdoor: false, noteHe: "להזמין מקום. 25-35 € לאדם. חלופה: La Carnezzeria, Via Aloi 33." },
    ],
    drives: [
      { id: "d29-walk", fromId: HOTEL, toId: "piazza-indipendenza", mode: "walk", departAt: "2027-01-29T08:40", noteHe: "יוצאים לפני 09:00 כדי להספיק את האוטובוס." },
      { id: "d29-bus", fromId: "piazza-indipendenza", toId: "monreale", mode: "bus", departAt: "2027-01-29T09:05", arriveAt: "2027-01-29T09:40", noteHe: "קו 389 של AMAT. הבא ב-09:40. כרטיס 1.40 €, לתקף אחד לכל נוסע." },
      { id: "d29-back", fromId: "monreale-bus", toId: "palazzo-normanni", mode: "bus", departAt: "2027-01-29T11:45", arriveAt: "2027-01-29T12:30", noteHe: "קו 389 חזרה לפיאצה אינדיפנדנצה, ליד הארמון." },
    ],
    reminders: [{ id: "r29-tickets", at: "2027-01-29T08:15", textHe: "קו 389 יוצא ב-09:05 מפיאצה אינדיפנדנצה, יוצאים ברגל ב-08:40. צריך 8 כרטיסים הלוך וחזור, באפליקציית MyAMAT או בחנות טבק." }],
    planB: [
      "פספסנו את 09:05: האוטובוס הבא ב-09:40, או מונית למונריאלה (כ-20 דקות). הקתדרלה נסגרת למבקרים ב-12:45.",
      "קו 389 לא פועל: מונית הלוך, ולבקש מהנהג לחזור לאסוף.",
      "גשם: היום ברובו מקורה. לקצר את בלארו וללכת ישר לצהריים.",
      "Buatta מלאה: La Carnezzeria, ברחוב Aloi 33.",
    ],
  },
  {
    date: "2027-01-30",
    titleHe: "סיור לסג'סטה, אריצ'ה ומלחות טרפאני",
    lodgingId: "palermo",
    stops: [
      { id: "segesta", nameHe: "המקדש והתיאטרון של סג'סטה", nameEn: "Segesta Archaeological Park", lat: 37.94139, lng: 12.83222, start: "2027-01-30T09:30", end: "2027-01-30T11:00", outdoor: true, noteHe: "סיור עצמאי, בלי מדריך. הכניסה בתשלום נפרד במקום. אפשר לעלות לתיאטרון בשאטל." },
      { id: "erice", nameHe: "אריצ'ה, עיירת אבן על ההר", nameEn: "Erice", lat: 38.037, lng: 12.5873, start: "2027-01-30T11:45", end: "2027-01-30T12:45", outdoor: true, highland: true, noteHe: "750 מטר מעל הים: קר ב-5 עד 8 מעלות מפלרמו, ולרוב רוח או ערפל. קונדיטוריה: Maria Grammatico, ברחוב Vittorio Emanuele 14." },
      { id: "osteria-venere", nameHe: "צהריים: Osteria di Venere", nameEn: "Osteria di Venere, Erice", lat: 38.036635, lng: 12.588622, address: "Osteria di Venere, Via Roma 6, Erice", start: "2027-01-30T12:45", end: "2027-01-30T14:15", outdoor: false, noteHe: "25-35 € לאדם. המטבח פתוח עד 14:30." },
      { id: "salt-pans", nameHe: "מלחות טרפאני וטחנות הרוח", nameEn: "Trapani salt pans, Nubia", lat: 37.981, lng: 12.5, address: "Museo del Sale, Via Chiusa, Nubia, Paceco", start: "2027-01-30T14:30", end: "2027-01-30T15:30", outdoor: true, noteHe: "בחלק מהסיורים המלחות לפני אריצ'ה. לשאול את הנהג מה הסדר." },
      { id: "osteria-norma", nameHe: "ארוחת ערב: Osteria Norma", nameEn: "Osteria Norma", lat: 38.118365, lng: 13.359829, address: "Osteria Norma, Via Maqueda 339, Palermo", start: "2027-01-30T20:15", end: "2027-01-30T22:00", outdoor: false, noteHe: "להזמין מקום. 20-30 € לאדם." },
    ],
    drives: [
      { id: "d30-meet", fromId: HOTEL, toId: "tour-meeting", mode: "walk", departAt: "2027-01-30T08:00", noteHe: "להיות בנקודת המפגש ב-08:15." },
      { id: "d30-segesta", fromId: "tour-meeting", toId: "segesta", mode: "minibus", departAt: "2027-01-30T08:30", arriveAt: "2027-01-30T09:30", noteHe: "סיור GetYourGuide. להביא את האישור בטלפון." },
      { id: "d30-erice", fromId: "segesta", toId: "erice", mode: "minibus", departAt: "2027-01-30T11:00", arriveAt: "2027-01-30T11:45" },
      { id: "d30-salt", fromId: "erice", toId: "salt-pans", mode: "minibus", departAt: "2027-01-30T14:15" },
      { id: "d30-back", fromId: "salt-pans", toId: "tour-meeting", mode: "minibus", departAt: "2027-01-30T15:30", arriveAt: "2027-01-30T17:15" },
    ],
    reminders: [
      { id: "r30-tour", at: "2027-01-30T07:15", textHe: "הסיור יוצא ב-08:30 מפיאצה ורדי 59. מעיל רוח, שכבה חמה ונעליים סגורות לאריצ'ה." },
      { id: "r30-tomorrow", at: "2027-01-30T19:00", textHe: "מחר יום ראשון עם שלוש תוכניות. לבחור באפליקציה לפי התחזית, ולהזמין צהריים." },
    ],
    planB: [
      "ערפל או רוח חזקה באריצ'ה: יותר זמן במסעדה ובקונדיטוריה, ולוותר על המצודה.",
      "סערה צפויה: ביטול חינם של הסיור רק עד יום שישי ב-08:30. במקומו תוכנית ג׳ של יום ראשון, יום גשום בפלרמו.",
      "הסיור בוטל על ידי המפעיל: יום בצ'פאלו ברכבת, ולהזיז את פלרמו ליום ראשון.",
    ],
  },
  { date: SUNDAY, lodgingId: "palermo", titleHe: "", stops: [], drives: [], reminders: [], planB: [], variants: sunday },
  {
    date: "2027-02-01",
    titleHe: "בוקר אחרון וטיסה הביתה",
    lodgingId: null,
    stops: [
      { id: "segreti-chiostro", nameHe: "מתוקי המנזר: I Segreti del Chiostro", nameEn: "I Segreti del Chiostro, Santa Caterina", lat: 38.115426, lng: 13.363091, address: "I Segreti del Chiostro, Piazza Bellini 33, Palermo", start: "2027-02-01T10:00", end: "2027-02-01T11:30", outdoor: false, noteHe: "צ'ק-אאוט לפני כן, המזוודות נשארות במלון. חלופה: קתדרלת פלרמו." },
      { id: "ke-palle", nameHe: "ארנצ'יני ב-Ke Palle", nameEn: "Ke Palle", lat: 38.117711, lng: 13.360024, address: "Ke Palle, Via Maqueda 270, Palermo", start: "2027-02-01T11:30", end: "2027-02-01T12:30", outdoor: false, noteHe: "8-12 € לאדם. אחר כך אוספים את המזוודות." },
      { id: "pmo-depart", nameHe: "שדה התעופה של פלרמו", nameEn: "Palermo Airport (PMO)", lat: 38.18194, lng: 13.09944, start: "2027-02-01T13:30", end: "2027-02-01T16:00", outdoor: false },
    ],
    drives: [{ id: "d01-airport", fromId: HOTEL, toId: "pmo-depart", mode: "taxi", departAt: "2027-02-01T12:45", arriveAt: "2027-02-01T13:25", noteHe: "45-55 €. במקום מונית: האוטובוס של Prestia e Comandè ב-13:00 מוויה רומא או מהתחנה, כ-50 דקות, 6 € באינטרנט." }],
    reminders: [
      { id: "r01-checkout", at: "2027-02-01T09:00", textHe: "לארוז, צ'ק-אאוט, ולהשאיר מזוודות במלון עד 12:30." },
      { id: "r01-taxi", at: "2027-02-01T11:45", textHe: "להזמין מונית לשדה ל-12:45: ‎+39 091 225455 או ‎+39 091 513311." },
    ],
    planB: [
      "אין מונית: האוטובוס לשדה יוצא כל חצי שעה, כ-50 דקות. האחרון שמתאים לטיסה: 13:00.",
      "הטיסה מתעכבת או מבוטלת: לפנות לחברת התעופה ולחברת הביטוח, ולשמור קבלות על לינה ואוכל.",
      "גשם: בית הקפה של המנזר וקתדרלת פלרמו מקורים, ובין לבין מונית קצרה.",
    ],
  },
];

/**
 * The itinerary without hotels or flights, with every day's first variant in place. This is what the
 * app bundle contains, so it is safe to publish; the app fetches the private part from the worker.
 */
export const publicTrip: Trip = applyChoices({
  name: "פלרמו 2027",
  startDate: "2027-01-27",
  endDate: "2027-02-01",
  days,
  prep: [
    { id: "late-checkin", at: "2027-01-03T10:00", titleHe: "לתאם צ'ק-אין אחרי חצות", detailHe: "לכתוב למלון שמגיעים בין 01:00 ל-02:00 בלילה, ולהזמין הסעה מהשדה אם נוח." },
    { id: "tour", at: "2027-01-03T10:15", titleHe: "להזמין את הסיור של יום שבת", detailHe: "סיור t63361 ב-GetYourGuide (סג'סטה, אריצ'ה והמלחות), 30.1, ארבעה אנשים. לבחור \"הזמנה עכשיו ותשלום אחר כך\".", url: "https://www.getyourguide.com/palermo-l387/palermo-segesta-erice-and-salt-pans-full-day-excursion-t63361/" },
    { id: "apps", at: "2027-01-03T10:30", titleHe: "להתקין Trenitalia ו-MyAMAT", detailHe: "עם אמצעי תשלום, לכרטיסי הרכבת והאוטובוס." },
    { id: "forecast", at: "2027-01-24T10:00", titleHe: "לבדוק תחזית ולבחור תוכנית ליום ראשון", detailHe: "שלוש התוכניות והתחזית של כל אחת מופיעות ביום 31.1. אפשר גם להחליף בין חמישי לראשון." },
    { id: "tables", at: "2027-01-24T10:15", titleHe: "להזמין מסעדות", detailHe: "ערב שישי ב-Buatta, ערב שבת ב-Osteria Norma וצהריים של יום ראשון. הטלפונים בכרטיס של כל מסעדה." },
    { id: "tickets", at: "2027-01-24T10:30", titleHe: "כרטיסים מראש, למי שרוצה", detailHe: "תיאטרו מאסימו ליום חמישי וארמון הנורמנים ליום שישי. לא חובה בעונה הזאת." },
    { id: "packing", at: "2027-01-26T17:00", titleHe: "לארוז לפי רשימה", detailHe: "שכבות, מעיל אטום לרוח ולגשם, נעליים סגורות שלא מחליקות, מטרייה, סוללה ניידת ומעט מזומן באירו." },
  ],
  lodgings: [],
  flights: [],
});

export const withPrivate = (base: Trip, priv: TripPrivate | null | undefined): Trip =>
  priv ? { ...base, lodgings: priv.lodgings, flights: priv.flights } : base;
