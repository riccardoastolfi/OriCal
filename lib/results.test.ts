import { describe, expect, it } from "vitest";
import { parseTxtResults } from "./results";

const FEED = [
  "___________________________________________________________________________________",
  "Risultati gara: 100 anno: 2025",
  "___________________________________________________________________________________",
  "",
  "DIR",
  "---------------",
  "1) DIR | 00:37:26 | SLANZI Marco | A.S.D. EREBUS ORIENTAMENTO VICENZA | ",
  "2) DIR | 00:38:06 | TAUFER Piero | U.S. PRIMIERO A.S.D. | ",
  "NP) DIR | | NERI Paolo | ASD Verdi | ",
  "",
  "M 40",
  "---------------",
  "1) M40 | 00:45:00 | ROSSI &amp; BIANCHI | Societ&agrave; Sportiva | ",
  "2) M40 | 00:46:10 | D&apos;ANGELO &egrave; | Citt&agrave; di Cuneo | ",
  "3) M40 | 00:47:00 | CAFF&#232; &#xE9; | Club &#38; Co | ",
  "___",
  "VUOTA",
  "---------------",
  "Solo un'intestazione senza atleti",
].join("<br />");

describe("parseTxtResults", () => {
  it("legge categorie, piazzamenti, tempi, atleti e società", () => {
    const parsed = parseTxtResults(FEED);
    expect(parsed.available).toBe(true);
    expect(parsed.total).toBe(6);
    expect(parsed.classes.map((c) => c.name)).toEqual(["DIR", "M 40"]);

    const dir = parsed.classes[0];
    expect(dir.entries).toHaveLength(3);
    expect(dir.entries[0]).toEqual({
      pos: "1",
      code: null,
      time: "00:37:26",
      name: "SLANZI Marco",
      club: "A.S.D. EREBUS ORIENTAMENTO VICENZA",
    });
    expect(dir.entries[1].pos).toBe("2");

    const nonRanked = dir.entries[2];
    expect(nonRanked).toEqual({
      pos: null,
      code: "NP",
      time: "",
      name: "NERI Paolo",
      club: "ASD Verdi",
    });
  });

  it("decodifica le entità HTML, anche numeriche", () => {
    const parsed = parseTxtResults(FEED);
    const entries = parsed.classes[1].entries;
    expect(entries[0].name).toBe("ROSSI & BIANCHI");
    expect(entries[0].club).toBe("Società Sportiva");
    expect(entries[1].name).toBe("D'ANGELO è");
    expect(entries[1].club).toBe("Città di Cuneo");
    expect(entries[2].name).toBe("CAFFè é");
    expect(entries[2].club).toBe("Club & Co");
  });

  it("scarta le categorie vuote e le righe senza dati validi", () => {
    const parsed = parseTxtResults(FEED);
    expect(parsed.classes.some((c) => c.name === "VUOTA")).toBe(false);
    expect(parsed.classes.some((c) => c.name === "Solo un'intestazione senza atleti")).toBe(false);
  });

  it("accetta <br> senza barra e fine riga Windows", () => {
    const raw =
      "DIR\r\n---\r\n1) DIR | 00:30:00 | ROSSI Mario | ASD Alfa |<br>2) DIR | 00:31:00 | | ASD Alfa |<br>3) DIR | 00:32:00";
    const parsed = parseTxtResults(raw);
    expect(parsed.total).toBe(1);
    expect(parsed.classes[0].entries[0].name).toBe("ROSSI Mario");
  });

  it("restituisce un risultato vuoto se il file non ha gare", () => {
    expect(parseTxtResults("")).toEqual({ available: false, classes: [], total: 0 });
    expect(parseTxtResults("<br />Risultati gara: 100 anno: 2025<br />Solo testo")).toEqual({
      available: false,
      classes: [],
      total: 0,
    });
    expect(parseTxtResults("DIR<br />---<br />1) DIR | 00:30:00 | | |")).toEqual({
      available: false,
      classes: [],
      total: 0,
    });
  });
});
