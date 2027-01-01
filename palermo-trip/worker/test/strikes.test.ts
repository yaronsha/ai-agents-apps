import { describe, expect, it } from "vitest";
import { datesIn, parseStrikes } from "../src/sources/strikes";
import { parseWarnings } from "../src/sources/meteoalarm";

const feed = (...items: string[]) => `<rss><channel>${items.map((i) => `<item>${i}</item>`).join("")}</channel></rss>`;
const read = (...items: string[]) => parseStrikes(feed(...items), "2027-01-27", "2027-02-01");

describe("strike list reader", () => {
  it("reads dates however they are written", () => {
    expect(datesIn("dal 29/01/2027 al 2027-01-30, poi 1 febbraio 2027 e 1.2.2027")).toEqual(["2027-01-29", "2027-01-30", "2027-02-01", "2027-02-01"]);
  });

  it("takes sector, place and hours from the text", () => {
    const [s, ...rest] = read("<title>Sciopero ferroviario - Sicilia</title><link>https://scioperi.example/1</link><description><![CDATA[Data inizio: 29/01/2027<br>Dalle ore 09:01 alle 17:00]]></description><pubDate>Sat, 30 Jan 2027 10:00:00 GMT</pubDate>");
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ date: "2027-01-29", mode: "train", from: "09:01", to: "17:00", url: "https://scioperi.example/1" });
  });

  // As the live feed wrote it on 2027-01-01.
  const item = (day: string, announced: string) => `<title>Data inizio: ${day} - Settore: Plurisettoriale - Rilevanza: Nazionale - Regione:  Italia - Provincia: Tutte</title>
    <description>
      Modalità: 1/2 FERROVIARIO 8 ORE: DALLE 9.00 ALLE 17.00 - 3/2 AEREO: 4 ORE: DALLE 10.00 ALLE 14.00
      Data fine: ${day}
      Data proclamazione: ${announced}
      Data e ora ricezione: ${announced} 15:25
    </description>
    <link>https://scioperi.mit.gov.it</link>`;

  it("reads the ministry's own layout", () => {
    expect(read(item("01/02/2027", "21/12/2026"))).toMatchObject([{ date: "2027-02-01", mode: "all", from: "09:00", to: "17:00" }]);
  });

  it("does not take the day a strike was announced for the day of the strike", () => {
    expect(read(item("10/02/2027", "28/01/2027"))).toEqual([]);
  });

  it("covers every day of a two-day strike that the text names", () => {
    expect(read("<title>Sciopero generale nazionale 29/01/2027 - 30/01/2027</title>").map((s) => [s.date, s.mode])).toEqual([["2027-01-29", "all"], ["2027-01-30", "all"]]);
  });

  it("leaves out other regions, other cities' buses, other dates and cancelled strikes", () => {
    expect(
      read(
        "<title>Sciopero ferroviario Lombardia 29/01/2027</title>",
        "<title>Trasporto pubblico locale, Roma, 29/01/2027</title>",
        "<title>Sciopero ferroviario nazionale 10/02/2027</title>",
        "<title>REVOCATO sciopero ferroviario nazionale 29/01/2027</title>",
        "<title>Sciopero ferroviario nazionale, data da definire</title>",
      ),
    ).toEqual([]);
  });
});

describe("official warnings reader", () => {
  const info = (over: object) => ({ event: "Yellow Wind Warning", onset: "2027-01-30T05:00:00+01:00", expires: "2027-01-31T00:00:00+01:00", area: [{ areaDesc: "Sicily" }], ...over });
  const parse = (...infos: object[]) => parseWarnings({ warnings: infos.map((i) => ({ alert: { info: [i] } })) });

  it("reads level, kind, area and days, and ends a midnight warning the day before", () => {
    expect(parse(info({}))).toEqual([{ from: "2027-01-30", to: "2027-01-30", level: "yellow", kind: "wind", kindHe: "רוח חזקה", area: "Sicily" }]);
  });

  it("skips green ones, other regions, the island's east and broken entries", () => {
    expect(parse(info({ event: "Green Snow-ice Warning" }), info({ area: [{ areaDesc: "Toscana" }] }), info({ area: [{ areaDesc: "Sicilia Orientale" }] }), info({ expires: undefined }), {})).toEqual([]);
    expect(parseWarnings({})).toEqual([]);
  });
});
