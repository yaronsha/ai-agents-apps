// Checked on 2026-12-24 against the hospitals' own and regional health pages, and the Foreign Ministry
// situation room against Israeli embassy pages (embassies.gov.il). A number marked verify: true rests on
// one source only.
import { distanceKm } from "./trip";
import type { LatLng } from "./types";

export interface EmergencyNumber {
  labelHe: string;
  /** What the phone dials, no spaces. */
  phone: string;
  /** How to show it when `phone` is too long to read at a glance. */
  display?: string;
  verify?: boolean;
}

/** The first one is the big button. 112 reaches every service in Italy, and answers in English. */
export const emergencyNumbers: EmergencyNumber[] = [
  { labelHe: "חירום: משטרה, אמבולנס וכבאות", phone: "112" },
  { labelHe: "אמבולנס", phone: "118" },
  { labelHe: "משטרה", phone: "113" },
  { labelHe: "כבאות", phone: "115" },
  { labelHe: "חמ\"ל משרד החוץ (ישראל)", phone: "+97225303155", display: "+972 2 530 3155" },
  { labelHe: "שגרירות ישראל ברומא", phone: "+390636198500", display: "+39 06 3619 8500", verify: true },
];

export const embassyUrl = "https://embassies.gov.il/italy/he/contacts";

export interface Hospital extends LatLng {
  name: string;
  area: string;
  /** Navigation goes to the address; the pins are approximate and only rank the list. */
  address: string;
  /** International format. */
  phone: string;
}

/** Public hospitals with an emergency room near the places on the plan. */
export const hospitals: Hospital[] = [
  { name: "Policlinico Paolo Giaccone", area: "פלרמו, ליד התחנה המרכזית", lat: 38.1036, lng: 13.3625, address: "Policlinico Paolo Giaccone, Via Liborio Giuffrè, Palermo", phone: "+390916553729" },
  { name: "Ospedale Civico", area: "פלרמו, דרום", lat: 38.1035, lng: 13.3585, address: "Ospedale Civico, Piazza Nicola Leotta 4, Palermo", phone: "+390916665517" },
  { name: "Buccheri La Ferla", area: "פלרמו, מזרח", lat: 38.0995, lng: 13.3975, address: "Ospedale Buccheri La Ferla, Via Messina Marine 197, Palermo", phone: "+39091479204" },
  { name: "Villa Sofia", area: "פלרמו, צפון", lat: 38.1545, lng: 13.334, address: "Ospedale Villa Sofia, Piazza Salerno 1, Palermo", phone: "+390917804031" },
  { name: "Fondazione Giglio", area: "צ'פאלו", lat: 38.0285, lng: 14.0, address: "Fondazione Istituto G. Giglio, Contrada Pietrapollastra, Cefalù", phone: "+390921920503" },
  { name: "Sant'Antonio Abate", area: "טרפאני", lat: 38.0256, lng: 12.5492, address: "Ospedale Sant'Antonio Abate, Via Cosenza 82, Erice Casa Santa", phone: "+390923805111" },
];

export interface Phrase {
  he: string;
  it: string;
}

/** To show a driver, a waiter or a local. */
export const phrases: Phrase[] = [
  { he: "בבקשה קחו אותנו לבית החולים", it: "Per favore, ci porti all'ospedale" },
  { he: "אנחנו צריכים רופא", it: "Abbiamo bisogno di un medico" },
  { he: "איפה בית המרקחת הקרוב?", it: "Dov'è la farmacia più vicina?" },
  { he: "הרכבת או האוטובוס יוצאים היום? יש שביתה?", it: "Il treno o l'autobus parte oggi? C'è sciopero?" },
  { he: "יש לנו הזמנה לארבעה", it: "Abbiamo una prenotazione per quattro" },
  { he: "יש לי אלרגיה ל...", it: "Sono allergico/a a..." },
  { he: "אפשר את החשבון?", it: "Il conto, per favore" },
];

/** Hospitals nearest first, each with its distance from `from` in km. */
export function hospitalsByDistance(from: LatLng): (Hospital & { km: number })[] {
  return hospitals.map((h) => ({ ...h, km: distanceKm(from, h) })).sort((a, b) => a.km - b.km);
}
