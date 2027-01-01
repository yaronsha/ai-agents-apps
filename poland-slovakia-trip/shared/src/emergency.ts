// Checked on 2026-12-24. Slovak mountain rescue: 153 is new since 15 Dec 2026 and 18300 still works
// (noviny.sk). TOPR (Polish Tatras): topr.pl. Hospitals: Overture Maps; one without a phone has
// no number that a second source confirmed.
import type { Country } from "./config";
import { distanceKm } from "./trip";
import type { LatLng } from "./types";

export interface EmergencyNumber {
  labelHe: string;
  /** What the phone dials, no spaces. */
  phone: string;
  /** How to show it when `phone` is too long to read at a glance. */
  display?: string;
  /** Set when it only works in one of the two countries. */
  country?: Country;
  verify?: boolean;
}

/** The first one is the big button: it works in both countries, in English, also without a SIM. */
export const emergencyNumbers: EmergencyNumber[] = [
  { labelHe: "חירום: אמבולנס, משטרה, כבאות", phone: "112" },
  { labelHe: "חילוץ בטטרה הפולנית (TOPR)", phone: "+48601100300", display: "+48 601 100 300", country: "PL" },
  { labelHe: "אמבולנס", phone: "999", country: "PL" },
  { labelHe: "חילוץ בהרים (HZS)", phone: "18300", country: "SK" },
  { labelHe: "חילוץ בהרים, מספר חדש", phone: "153", country: "SK" },
  { labelHe: "אמבולנס", phone: "155", country: "SK" },
  { labelHe: "חמ\"ל משרד החוץ (ישראל)", phone: "+97225303155", display: "+972 2 530 3155" },
];

export const embassies: Array<{ country: Country; labelHe: string; url: string }> = [
  { country: "PL", labelHe: "שגרירות ישראל בוורשה", url: "https://new.embassies.gov.il/poland/en/contacts" },
  { country: "SK", labelHe: "שגרירות ישראל בברטיסלבה", url: "https://new.embassies.gov.il/slovakia/en/contacts" },
];

export interface Hospital {
  name: string;
  area: string;
  country: Country;
  lat: number;
  lng: number;
  /** Main line, international format. */
  phone?: string;
}

export const hospitals: Hospital[] = [
  { name: "Podhalański Szpital, Nowy Targ", area: "נובי טארג", country: "PL", lat: 49.48962, lng: 20.02999 },
  { name: "Szpital Powiatowy, Zakopane", area: "זקופנה", country: "PL", lat: 49.30482, lng: 19.95607 },
  { name: "Nemocnica Poprad", area: "פופרד", country: "SK", lat: 49.0515, lng: 20.305 },
  { name: "Nemocnica Kežmarok", area: "קז'מרוק", country: "SK", lat: 49.13197, lng: 20.42075, phone: "+421524512200" },
  { name: "Nemocnica Spišská Nová Ves", area: "ספישסקה נובה וס", country: "SK", lat: 48.9552, lng: 20.5677 },
  { name: "Szpital Uniwersytecki, Kraków", area: "קרקוב", country: "PL", lat: 50.00977, lng: 20.00232, phone: "+48124001000" },
  { name: "Szpital Powiatowy, Oświęcim", area: "אושוויינצ'ים", country: "PL", lat: 50.0405, lng: 19.235 },
];

export interface Phrase {
  he: string;
  pl: string;
  sk: string;
}

/** To show or read out to a local. */
export const phrases: Phrase[] = [
  { he: "אנחנו צריכים רופא", pl: "Potrzebujemy lekarza", sk: "Potrebujeme lekára" },
  { he: "תתקשרו בבקשה לאמבולנס", pl: "Proszę zadzwonić po karetkę", sk: "Prosím, zavolajte sanitku" },
  { he: "איפה בית החולים הקרוב?", pl: "Gdzie jest najbliższy szpital?", sk: "Kde je najbližšia nemocnica?" },
  { he: "איפה בית המרקחת הקרוב?", pl: "Gdzie jest najbliższa apteka?", sk: "Kde je najbližšia lekáreň?" },
  { he: "הרכב שלנו התקלקל", pl: "Zepsuł nam się samochód", sk: "Pokazilo sa nám auto" },
  { he: "הייתה תאונה", pl: "Zdarzył się wypadek", sk: "Stala sa nehoda" },
  { he: "יש לי אלרגיה ל...", pl: "Mam alergię na...", sk: "Mám alergiu na..." },
  { he: "בלי בשר חזיר, בבקשה", pl: "Bez wieprzowiny, proszę", sk: "Bez bravčového mäsa, prosím" },
];

/** Hospitals nearest first, each with its distance from `from` in km. */
export function hospitalsByDistance(from: LatLng): (Hospital & { km: number })[] {
  return hospitals.map((h) => ({ ...h, km: distanceKm(from, h) })).sort((a, b) => a.km - b.km);
}
