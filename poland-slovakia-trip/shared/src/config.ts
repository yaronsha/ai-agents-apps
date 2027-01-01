// Everything that ties the code to this particular trip and not to its days: the time zone, the
// countries, the place-name patterns. Another trip starts by changing this file and the itinerary.

/** IANA zone of the whole trip. Poland and Slovakia share the same clock, daylight saving included. */
export const TRIP_TZ = "Europe/Warsaw";

export type Country = "PL" | "SK";

export const COUNTRY_HE: Record<Country, string> = { PL: "פולין", SK: "סלובקיה" };

/** Calling code per country, to turn a local number into one that dials from any phone. */
export const DIAL_CODE: Record<Country, string> = { PL: "48", SK: "421" };

/** Where the map opens before any day is picked: the Tatras, between Kraków and Dobšiná. */
export const MAP_CENTER = { lat: 49.45, lng: 20.1, zoom: 8 } as const;

/** The weekly web check of every stop starts this many days before the trip; earlier it only costs money. */
export const PLACE_CHECK_FROM_DAYS = 35;

/** Places on the route, as they are written in English, Polish and Slovak news and travel advice. */
export const ROUTE_AREAS =
  /krak[oó]w|cracow|zakopane|nowy targ|tatra|tatry|podhale|ma[lł]opolsk|pieniny|szczawnic|dunaj(?:e|c)|morskie oko|gub[aá][lł][oó]wk|krup[oó]wk|chocho[lł]owsk|wieliczk|auschwitz|o[sś]wi[eę]cim|balice|zakopiank|poprad|ke[zž]marok|levo[cč]|spi[sš]|[sš]trbsk|[zž]diar|bachled|lomnic|doln[yý] smokovec|star[yý] smokovec|dob[sš]in|ro[zž][nň]av|[lł]ysa polana|jurgov|jurg[oó]w/i;
