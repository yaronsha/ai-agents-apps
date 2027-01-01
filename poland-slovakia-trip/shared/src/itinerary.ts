// Built from the family's plan document (Google Doc "פולין סלובקיה", version of 2026-12-24).
// Coordinates were checked on 2026-12-24 against Overture Maps (which includes OpenStreetMap);
// the ones that were not found there say so in the stop's note.
// Hours the document does not give are marked "השעה משוערת" in the note.
import type { Day, Trip, TripPrivate } from "./types";

// Districts as MeteoAlarm names them (see Day.areas).
const NOWY_TARG = "PL1211";
const TATRA_PL = "PL1217";
const KRAKOW = "PL1261";
const WIELICZKA = "PL1219";
const OSWIECIM = "PL1213";

const days: Day[] = [
  {
    date: "2027-05-22",
    titleHe: "נחיתה בקרקוב ונסיעה לנובי טארג",
    lodgingId: "nt",
    areas: [KRAKOW, NOWY_TARG],
    stops: [
      { id: "krk-arrive", nameHe: "נחיתה בקרקוב ואיסוף הרכבים", nameEn: "Kraków John Paul II Airport", lat: 50.0717, lng: 19.8008, start: "2027-05-22T13:50", end: "2027-05-22T15:15", outdoor: false, noteHe: "איסוף שני הרכבים בדלפק Europcar בשדה. משם כ-95 ק\"מ, שעה ורבע, לנובי טארג. צ'ק-אין 17:00-18:00." },
      { id: "nowy-targ-square", nameHe: "כיכר השוק של נובי טארג", nameEn: "Nowy Targ Market Square", lat: 49.482, lng: 20.0306, start: "2027-05-22T18:00", end: "2027-05-22T19:15", outdoor: true, noteHe: "סיבוב קצר בכיכר ואז ארוחת ערב. לטעום ז'ורק (מרק שיפון חמצמץ) ואוסציפק (גבינת כבשים מעושנת)." },
    ],
    drives: [{ id: "d22-nowytarg", fromId: "krk-arrive", toId: "lodging:nt", departAt: "2027-05-22T15:15" }],
    reminders: [
      { id: "r22-europcar", at: "2027-05-18T10:00", textHe: "לאשר מול Europcar את החזרת הרכבים בשבת 29/5 ב-15:00 בסניף במרכז קרקוב. לפי חלק מהמקורות הסניף סגור בשבת או נסגר ב-14:00. טלפון ‎+48 12 374 56 96." },
      { id: "r22-docs", at: "2027-05-21T18:00", textHe: "מחר טסים. דרכונים, רישיונות נהיגה, כרטיס אשראי על שם הנהג, וביטוח נסיעות שכולל חילוץ בהרים (בסלובקיה החילוץ בתשלום)." },
    ],
    planB: [
      "הטיסה מתעכבת: להודיע ל-Europcar ולמלון, ולוותר על הסיבוב בכיכר.",
      "גשם בערב: לנסוע ישר למסעדה, הכיכר נשארת במקום גם בבוקר.",
    ],
  },
  {
    date: "2027-05-23",
    titleHe: "סכר צ'ורשטין, שיט בדונאייץ ומעבר לזקופנה",
    lodgingId: "zk",
    areas: [NOWY_TARG, TATRA_PL],
    stops: [
      { id: "niedzica-dam", nameHe: "סכר צ'ורשטין ותצפית לטירת נידז'יצה", nameEn: "Czorsztyn Dam and Niedzica Castle view", lat: 49.41904, lng: 20.32358, start: "2027-05-23T10:00", end: "2027-05-23T10:45", outdoor: true, noteHe: "הליכה על הסכר, עם נוף לשתי טירות משני צידי האגם." },
      { id: "dunajec-raft", nameHe: "שיט רפסודות בנהר דונאייץ", nameEn: "Dunajec River Rafting, Sromowce Niżne", lat: 49.39901, lng: 20.41276, start: "2027-05-23T11:15", end: "2027-05-23T13:00", outdoor: true, noteHe: "מהרציף ב-Trzech Koron 34a. לקנות בקופה כרטיס משולב של שיט ואוטובוס חזרה לרכבים." },
      { id: "szczawnica", nameHe: "צהריים בשצ'בניצה וחזרה לרכבים", nameEn: "Szczawnica", lat: 49.4253, lng: 20.4799, start: "2027-05-23T13:00", end: "2027-05-23T15:00", outdoor: false, noteHe: "האוטובוס חזרה יוצא מרחוב Pienińska 1, בערך כל 40 דקות." },
      { id: "krupowki", nameHe: "ערב ברחוב קרופובקי", nameEn: "Krupówki Street, Zakopane", lat: 49.2925, lng: 19.9554, start: "2027-05-23T19:00", end: "2027-05-23T21:00", outdoor: true, noteHe: "צ'ק-אין בזקופנה 16:00-17:00, ואז ערב במדרחוב. השעה משוערת." },
    ],
    drives: [
      { id: "d23-dam", fromId: "lodging:nt", toId: "niedzica-dam", departAt: "2027-05-23T09:00" },
      { id: "d23-raft", fromId: "niedzica-dam", toId: "dunajec-raft", departAt: "2027-05-23T10:45" },
      { id: "d23-zakopane", fromId: "dunajec-raft", toId: "lodging:zk", departAt: "2027-05-23T15:00" },
    ],
    reminders: [
      { id: "r23-swap", at: "2027-05-23T08:15", textHe: "היום עד 12:00 זה המועד האחרון לבטל ולקנות מחדש את החניה ואת האוטובוס למורסקי אוקו. אם התחזית למחר גרועה, להחליף בין מחר ליום שלישי." },
    ],
    planB: [
      "גשם או מים גבוהים, והשיט מבוטל: שביל ההליכה לאורך הדונאייץ, או ביקור בתוך טירת נידז'יצה.",
      "גשם חזק כל היום: לנסוע ישר לזקופנה ולבלות במרחצאות Chochołowskie Termy.",
    ],
  },
  {
    date: "2027-05-24",
    titleHe: "אגם מורסקי אוקו",
    lodgingId: "zk",
    areas: [TATRA_PL],
    stops: [
      { id: "palenica", nameHe: "חניון פלניצה ואוטובוס חשמלי", nameEn: "Palenica Białczańska car park", lat: 49.256, lng: 20.10305, start: "2027-05-24T09:20", end: "2027-05-24T10:00", outdoor: false, noteHe: "האוטובוס ב-10:00 עד Włosienica, ומשם 1.7-2 ק\"מ ברגל, 45-60 דקות." },
      { id: "morskie-oko", nameHe: "אגם מורסקי אוקו", nameEn: "Morskie Oko", lat: 49.20131, lng: 20.07124, start: "2027-05-24T11:30", end: "2027-05-24T13:00", outdoor: true, highland: true, view: true, noteHe: "ללכת על הגדה השמאלית (המזרחית). ב-13:00 חוזרים לאוטובוס, ב-14:00 בחניון." },
    ],
    drives: [
      { id: "d24-palenica", fromId: "lodging:zk", toId: "palenica", departAt: "2027-05-24T08:45" },
      { id: "d24-back", fromId: "palenica", toId: "lodging:zk", departAt: "2027-05-24T14:30" },
    ],
    reminders: [
      { id: "r24-book", at: "2027-04-24T10:00", textHe: "להזמין חניה בפלניצה לשני הרכבים ואוטובוס חשמלי למורסקי אוקו ליום 24/5. המחיר עולה ככל שמתקרבים. באתר הפארק: tpn.gov.pl." },
      { id: "r24-tickets", at: "2027-05-24T08:00", textHe: "לצאת ב-08:45. לשמור את כרטיסי החניה והאוטובוס בטלפון, הקליטה חלשה. לקחת מעיל, מים ותעודה עם תאריך לידה להנחת 65+." },
    ],
    planB: [
      "ערפל, סערה או קור: להחליף עם יום שלישי, שהוא יום גיבוי. ביטול חניה ואוטובוס רק עד 12:00 ביום שלפני.",
      "האוטובוס מלא או לא יוצא: 9 ק\"מ ברגל לכל כיוון בכביש סלול. מתאים רק למי שרגיל ללכת.",
    ],
  },
  {
    date: "2027-05-25",
    titleHe: "יום רגוע בזקופנה: גובאלובקה או עמק סטרונז'יסקה",
    lodgingId: "zk",
    areas: [TATRA_PL],
    stops: [
      { id: "gubalowka", nameHe: "רכבל גובאלובקה וטיילת הרכס", nameEn: "Gubałówka", lat: 49.30641, lng: 19.93279, arriveAt: { lat: 49.29845, lng: 19.94535 }, start: "2027-05-25T10:00", end: "2027-05-25T12:30", outdoor: true, highland: true, view: true, noteHe: "רק בראות טובה. למעלה הולכים 1-2 ק\"מ על הרכס מול הטטרה. השעה משוערת." },
      { id: "jaszczurowka", nameHe: "קפלת העץ ביאשצ'ורובקה", nameEn: "Jaszczurówka Chapel", lat: 49.28424, lng: 20.00108, start: "2027-05-25T15:00", end: "2027-05-25T15:30", outdoor: false, noteHe: "אחרי הצהריים, יחד עם סיבוב נוסף בקרופובקי. השעה משוערת." },
    ],
    drives: [{ id: "d25-chapel", fromId: "lodging:zk", toId: "jaszczurowka", departAt: "2027-05-25T14:45" }],
    reminders: [{ id: "r25-vignette", at: "2027-05-25T18:30", textHe: "מחר נכנסים לסלובקיה. לקנות היום באתר eznamka.sk ויניטה ל-10 ימים, אחת לכל רכב, ולבדוק את מספרי הרישוי." }],
    planB: [
      "אין ראות: עמק סטרונז'יסקה ומפל סיקלביצה, כ-2 ק\"מ לכל כיוון, יפה גם כשמעונן.",
      "גשם: מרחצאות Chochołowskie Termy, 20 דקות נסיעה, כרטיס ל-3 שעות.",
      "אם מורסקי אוקו נדחה מאתמול: זה היום שלו.",
    ],
  },
  {
    date: "2027-05-26",
    titleHe: "מעבר לסלובקיה: שביל צמרות העצים בבחלדקה",
    lodgingId: "sp",
    areas: [TATRA_PL, "Kežmarok", "Poprad"],
    stops: [
      { id: "bachledka", nameHe: "רכבל ושביל צמרות העצים בבחלדקה", nameEn: "Bachledka Treetop Walk", lat: 49.28613, lng: 20.31441, arriveAt: { lat: 49.2722, lng: 20.31024 }, start: "2027-05-26T10:30", end: "2027-05-26T13:00", outdoor: true, highland: true, view: true, lift: true, noteHe: "עולים ברכבל מהחניון. בערפל עוברים למערת בליאנסקה, 10 דקות נסיעה." },
      { id: "strbske-lake", nameHe: "הקפת האגם בשטרבסקה פלסו", nameEn: "Štrbské Pleso Lake", lat: 49.122, lng: 20.057, start: "2027-05-26T17:30", end: "2027-05-26T18:45", outdoor: true, highland: true, noteHe: "צ'ק-אין ב-15:00, ובערב מסלול שטוח של 2.2 ק\"מ סביב האגם. השעה משוערת." },
    ],
    drives: [
      { id: "d26-bachledka", fromId: "lodging:zk", toId: "bachledka", departAt: "2027-05-26T09:30" },
      { id: "d26-strbske", fromId: "bachledka", toId: "lodging:sp", departAt: "2027-05-26T13:00" },
    ],
    reminders: [{ id: "r26-border", at: "2027-05-26T08:30", textHe: "היום עוברים לסלובקיה: דרכונים בהישג יד, ויניטה פעילה לשני הרכבים, ואורות דולקים בנסיעה גם ביום." }],
    planB: [
      "ערפל בבחלדקה: מערת בליאנסקה, 10 דקות נסיעה. סיורים ב-09:30, 11:00, 12:30 ו-14:00, כ-860 מדרגות.",
      "רוח חזקה והרכבל עומד: אפשר לעלות ברגל, או לעבור למערה.",
      "גשם בערב: לדחות את הקפת האגם לאחד הערבים הבאים.",
    ],
  },
  {
    date: "2027-05-27",
    titleHe: "מערת הקרח דובשינה, לבוצ'ה וספישסקה סובוטה",
    lodgingId: "sp",
    areas: ["Poprad", "Rožňava", "Levoča", "Spišská Nová Ves"],
    stops: [
      { id: "dobsinska", nameHe: "מערת הקרח דובשינה", nameEn: "Dobšinská Ice Cave", lat: 48.868, lng: 20.3025, arriveAt: { lat: 48.87375, lng: 20.30164 }, start: "2027-05-27T10:00", end: "2027-05-27T12:00", outdoor: true, noteHe: "מהחניון עולים כ-25 דקות, 130 מ' גובה. סיור ב-11:00, הבא אחריו ב-12:30. בפנים מתחת לאפס." },
      { id: "levoca", nameHe: "לבוצ'ה: הכיכר וכנסיית יעקב הקדוש", nameEn: "Levoča, Basilica of St James", lat: 49.02637, lng: 20.58917, start: "2027-05-27T13:00", end: "2027-05-27T15:00", outdoor: false, noteHe: "צהריים בכיכר וסיור בכנסייה. חניה ברחוב Hradobná priekopa." },
      { id: "spisska-sobota", nameHe: "ספישסקה סובוטה, פופרד", nameEn: "Spišská Sobota, Poprad", lat: 49.06582, lng: 20.3159, start: "2027-05-27T15:30", end: "2027-05-27T17:00", outdoor: false },
    ],
    drives: [
      { id: "d27-dobsinska", fromId: "lodging:sp", toId: "dobsinska", departAt: "2027-05-27T09:00" },
      { id: "d27-levoca", fromId: "dobsinska", toId: "levoca", departAt: "2027-05-27T12:15" },
      { id: "d27-sobota", fromId: "levoca", toId: "spisska-sobota", departAt: "2027-05-27T15:00" },
      { id: "d27-back", fromId: "spisska-sobota", toId: "lodging:sp", departAt: "2027-05-27T17:00" },
    ],
    reminders: [{ id: "r27-warm", at: "2027-05-27T08:15", textHe: "היום מערת הקרח: מעיל חם, כפפות, נעליים עם אחיזה טובה, ומזומן באירו לכרטיסים." }],
    planB: [
      "פספסתם את הסיור של 11:00: הבא ב-12:30, ואז לקצר בלבוצ'ה.",
      "גשם חזק: העלייה למערה בחוץ. אפשר לוותר עליה ולהתחיל בלבוצ'ה.",
    ],
  },
  {
    date: "2027-05-28",
    titleHe: "רכבל לסקלנטה פלסו וטירת קז'מרוק",
    lodgingId: "sp",
    areas: ["Poprad", "Kežmarok"],
    stops: [
      { id: "skalnate-pleso", nameHe: "רכבל לאגם סקלנטה פלסו", nameEn: "Skalnaté Pleso cable car", lat: 49.18725, lng: 20.23194, arriveAt: { lat: 49.16649, lng: 20.27038 }, start: "2027-05-28T10:00", end: "2027-05-28T12:00", outdoor: true, highland: true, view: true, lift: true, noteHe: "עולים מטטרנסקה לומניצה לגובה 1,751 מ'. קר למעלה גם בסוף מאי." },
      { id: "kezmarok", nameHe: "קז'מרוק: צהריים וטירה", nameEn: "Kežmarok Castle", lat: 49.13951, lng: 20.43311, start: "2027-05-28T13:00", end: "2027-05-28T15:00", outdoor: false, noteHe: "13:00-14:00 צהריים, 14:00-15:00 סיור מודרך בטירה." },
    ],
    drives: [
      { id: "d28-lift", fromId: "lodging:sp", toId: "skalnate-pleso", departAt: "2027-05-28T09:00" },
      { id: "d28-kezmarok", fromId: "skalnate-pleso", toId: "kezmarok", departAt: "2027-05-28T12:15" },
      { id: "d28-back", fromId: "kezmarok", toId: "lodging:sp", departAt: "2027-05-28T15:00" },
    ],
    reminders: [{ id: "r28-lift", at: "2027-05-20T10:00", textHe: "לבדוק ב-vt.sk שהרכבל לסקלנטה פלסו פתוח ב-28/5. בשנים האחרונות הוא נסגר לתחזוקה בחלק גדול ממאי ונפתח שוב בין 20 ל-24 בחודש." }],
    planB: [
      "הרכבל סגור (תחזוקה או רוח), או ערפל למעלה: מערת בליאנסקה, ואז קז'מרוק כרגיל.",
    ],
  },
  {
    date: "2027-05-29",
    titleHe: "מכרה המלח וייליצ'קה וערב ראשון בקרקוב",
    lodgingId: "kr",
    areas: ["Poprad", WIELICZKA, KRAKOW],
    stops: [
      { id: "wieliczka", nameHe: "מכרה המלח וייליצ'קה", nameEn: "Wieliczka Salt Mine", lat: 49.9836, lng: 20.056, arriveAt: { lat: 49.98267, lng: 20.0563 }, start: "2027-05-29T11:00", end: "2027-05-29T14:15", outdoor: false, noteHe: "ירידה ב-11:30 בכרטיס שהוזמן מראש. לחנות רק בחניון הרשמי, Daniłowicza 10. המזוודות נשארות ברכב, לא להשאיר דבר גלוי." },
      { id: "car-return", nameHe: "החזרת הרכבים", nameEn: "Europcar Kraków city", lat: 50.0476, lng: 19.9525, start: "2027-05-29T15:00", end: "2027-05-29T15:45", outdoor: false, noteHe: "Nadwiślańska 6. לפני ההחזרה למלא דלק, להוריד מזוודות במלון ולצלם את הרכבים." },
      { id: "wawel", nameHe: "גבעת ואוול ורחוב קנוניצ'ה", nameEn: "Wawel Hill and Kanonicza Street", lat: 50.05389, lng: 19.93472, start: "2027-05-29T17:00", end: "2027-05-29T18:20", outdoor: true, noteHe: "חצר הטירה והתצפית לנהר, ומ-18:00 ברגל דרך Kanonicza ו-Grodzka לכיכר." },
      { id: "rynek", nameHe: "כיכר השוק של קרקוב", nameEn: "Rynek Główny, Kraków", lat: 50.0615, lng: 19.93735, start: "2027-05-29T18:20", end: "2027-05-29T19:30", outdoor: true, noteHe: "ב-19:00 נגינת החצוצרה ממגדל כנסיית מריה." },
    ],
    drives: [
      { id: "d29-wieliczka", fromId: "lodging:sp", toId: "wieliczka", departAt: "2027-05-29T08:30" },
      { id: "d29-return", fromId: "wieliczka", toId: "car-return", departAt: "2027-05-29T14:15" },
    ],
    reminders: [
      { id: "r29-book", at: "2027-04-28T10:00", textHe: "להזמין כרטיסים למכרה המלח וייליצ'קה לשבת 29/5 ב-11:30. זה סוף שבוע ארוך בפולין (חג ב-27/5), והכרטיסים נגמרים." },
      { id: "r29-mine", at: "2027-05-29T07:45", textHe: "יוצאים ב-08:30. למכרה: סוודר (17-18 מעלות), נעליים נוחות (כ-800 מדרגות) ותיק קטן, עד 35 ס\"מ." },
    ],
    planB: [
      "פקק בדרך לקרקוב: זה סוף שבוע ארוך. לצאת חצי שעה מוקדם, ולהתקשר למכרה אם מאחרים.",
      "סניף Europcar במרכז סגור בשבת: להחזיר את הרכבים בשדה התעופה ולחזור במונית.",
      "גשם בערב: אולם הבדים (Sukiennice) והארקדות בכיכר מקורים.",
    ],
  },
  {
    date: "2027-05-30",
    titleHe: "אושוויץ-בירקנאו",
    lodgingId: "kr",
    areas: [KRAKOW, OSWIECIM],
    stops: [
      { id: "auschwitz", nameHe: "אושוויץ-בירקנאו", nameEn: "Auschwitz-Birkenau Memorial", lat: 50.03058, lng: 19.2056, start: "2027-05-30T12:30", end: "2027-05-30T16:00", outdoor: true, noteHe: "השעה משוערת: בתוכנית אין שעה, והיא תיקבע לפי הכרטיס. סיור מודרך נמשך כ-3.5 שעות. הרכבים כבר הוחזרו, לכן צריך הסעה או סיור עם הסעה." },
    ],
    drives: [],
    reminders: [
      { id: "r30-book", at: "2027-03-01T11:45", textHe: "ב-12:00 נפתחת ההזמנה לאושוויץ ליום 30/5, באתר visit.auschwitz.org. הכרטיסים לסיורים מודרכים נגמרים מהר." },
      { id: "r30-bag", at: "2027-05-29T19:45", textHe: "מחר אושוויץ: תעודה מזהה לכל אחד, תיק קטן בלבד (35x25x15 ס\"מ), ולהגיע 30 דקות לפני השעה שבכרטיס." },
    ],
    planB: [
      "אין כרטיסים: סיור מאורגן מקרקוב שכולל כניסה והסעה.",
      "גשם: בירקנאו כולו בחוץ. מעיל גשם ונעליים סגורות.",
    ],
  },
  {
    date: "2027-05-31",
    titleHe: "הרובע היהודי קז'ימייז' וקניות",
    lodgingId: "kr",
    areas: [KRAKOW],
    stops: [
      { id: "remuh", nameHe: "בית הכנסת והקברות של הרמ\"א", nameEn: "Remuh Synagogue and Cemetery", lat: 50.0527, lng: 19.94763, start: "2027-05-31T09:30", end: "2027-05-31T10:30", outdoor: true, noteHe: "כיסוי ראש לגברים, ומזומן לכניסה, בערך 15-20 זלוטי." },
      { id: "kazimierz", nameHe: "רחוב שרוקה ומעבר רשימת שינדלר", nameEn: "Szeroka Street and Schindler's List Passage", lat: 50.05086, lng: 19.94418, start: "2027-05-31T10:30", end: "2027-05-31T11:30", outdoor: true, noteHe: "המעבר מחבר בין Józefa 12 ל-Meiselsa 17." },
      { id: "galeria-krakowska", nameHe: "קניון גלריה קרקובסקה", nameEn: "Galeria Krakowska", lat: 50.0675, lng: 19.9455, start: "2027-05-31T13:45", end: "2027-05-31T16:15", outdoor: false },
    ],
    drives: [],
    reminders: [{ id: "r31-pack", at: "2027-05-31T21:00", textHe: "מחר טסים הביתה. לארוז הערב, ולעשות צ'ק-אין לטיסה באינטרנט." }],
    planB: ["גשם בבוקר: להתחיל בקניון או במוזיאון המפעל של שינדלר, ולחזור לרובע אחרי הצהריים."],
  },
  {
    date: "2027-06-01",
    titleHe: "טיסה הביתה",
    lodgingId: null,
    areas: [KRAKOW],
    stops: [
      { id: "krk-depart", nameHe: "שדה התעופה קרקוב", nameEn: "Kraków John Paul II Airport", lat: 50.0717, lng: 19.8008, start: "2027-06-01T12:30", end: "2027-06-01T15:10", outdoor: false, noteHe: "הטיסה ב-15:10. להגיע כשעתיים וחצי לפני." },
    ],
    drives: [{ id: "d01-airport", fromId: "lodging:kr", toId: "krk-depart", departAt: "2027-06-01T11:50" }],
    reminders: [{ id: "r01-taxi", at: "2027-06-01T09:00", textHe: "להזמין הסעה לשדה התעופה ל-11:45, ולוודא שלא נשאר כלום בחדר ובכספת." }],
    planB: ["הטיסה בוטלה או מתעכבת: לפנות לחברת התעופה ולחברת הביטוח, ולשמור קבלות על לינה ואוכל."],
  },
];

/**
 * The itinerary without hotels or flights. This is what the app bundle contains, so it is safe
 * to publish; the app fetches the private part from the worker with its access code.
 */
export const publicTrip: Trip = {
  name: "פולין וסלובקיה 2027",
  startDate: "2027-05-22",
  endDate: "2027-06-01",
  days,
  lodgings: [],
  flights: [],
};

export const withPrivate = (base: Trip, priv: TripPrivate | null | undefined): Trip =>
  priv ? { ...base, lodgings: priv.lodgings, flights: priv.flights } : base;
