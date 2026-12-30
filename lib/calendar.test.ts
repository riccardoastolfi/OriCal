import { describe, expect, it } from "vitest";
import type { Race } from "./types";
import { buildRaceIcs, calendarFileName } from "./calendar";

function makeRace(extra: Partial<Race> = {}): Race {
  return {
    id: "123",
    date: "2026-05-10",
    name: "Coppa Italia Sprint",
    place: "Bosisio Parini",
    province: "LC",
    region: "Lombardia",
    organo: "LB",
    disciplines: ["C-O"],
    interest: "3",
    level: "3",
    school: false,
    hasResults: false,
    relay: false,
    status: "",
    lat: 45.8,
    lng: 9.3,
    geo: "place",
    ...extra,
  };
}

function lines(ics: string) {
  return ics.split("\r\n").filter(Boolean);
}

/** Rejoin lines folded at 75 octets, to check text content. */
function unfold(ics: string) {
  return ics.split("\r\n ").join("");
}

describe("buildRaceIcs", () => {
  it("crea un evento di tutto il giorno valido", () => {
    const ics = buildRaceIcs(makeRace());
    const rows = lines(ics);
    expect(rows[0]).toBe("BEGIN:VCALENDAR");
    expect(rows[rows.length - 1]).toBe("END:VCALENDAR");
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n"); // solo CRLF
    expect(rows).toContain("DTSTART;VALUE=DATE:20260510");
    expect(rows).toContain("DTEND;VALUE=DATE:20260511");
    expect(rows).toContain("UID:fiso-123@orical.vercel.app");
    expect(rows).toContain("SUMMARY:Coppa Italia Sprint");
    expect(rows).toContain("LOCATION:Bosisio Parini\\, LC\\, Lombardia");
    expect(rows).toContain("URL:https://www.fiso.it/gara/123");
    expect(unfold(ics)).toContain(
      "Gara FISO di orienteering\\nC-O\\nLivello: 3° livello\\nScheda FISO: https://www.fiso.it/gara/123",
    );
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(1);
    expect(rows).toContain("TRIGGER:-PT16H");
  });

  it("gestisce le gare su più giorni con la data di fine esclusiva", () => {
    const ics = buildRaceIcs(makeRace({ date: "2026-05-09", endDate: "2026-05-10" }));
    expect(ics).toContain("DTSTART;VALUE=DATE:20260509");
    expect(ics).toContain("DTEND;VALUE=DATE:20260511");
    expect(unfold(ics)).toContain("Evento su più giorni: dal 9 mag 2026 al 10 mag 2026");
  });

  it("aggiunge il promemoria per la scadenza iscrizioni", () => {
    const ics = buildRaceIcs(makeRace({ entriesClose: "2026-05-05", entriesStatus: "aperte" }));
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
    expect(ics).toContain("TRIGGER;VALUE=DATE-TIME:20260505T080000Z");
    const text = unfold(ics);
    expect(text).toContain("Iscrizioni online fino al 5 mag 2026");
    expect(text).toContain("Iscrizioni: https://www.fiso.it/iscrizioni/123");
    expect(text).toContain("Ultimo giorno per iscriversi: Coppa Italia Sprint");
  });

  it("segna le iscrizioni chiuse nel testo", () => {
    const ics = buildRaceIcs(makeRace({ entriesClose: "2026-05-05", entriesStatus: "chiuse" }));
    expect(unfold(ics)).toContain("Iscrizioni online chiuse il 5 mag 2026");
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(2);
  });

  it("non aggiunge la scadenza se manca entriesClose", () => {
    const ics = buildRaceIcs(makeRace({ entriesStatus: "non-attive", entriesOpen: "2026-04-01" }));
    expect((ics.match(/BEGIN:VALARM/g) ?? []).length).toBe(1);
    expect(ics).not.toContain("TRIGGER;VALUE=DATE-TIME");
    expect(unfold(ics)).toContain("Iscrizioni online dal 1 apr 2026");
  });

  it("fa l'escape di virgole, punti e virgola e barre rovesciate", () => {
    const ics = buildRaceIcs(makeRace({ name: "Gara, test; Nord\\Sud" }));
    expect(unfold(ics)).toContain("SUMMARY:Gara\\, test\\; Nord\\\\Sud");
  });

  it("spezzetta le righe lunghe a 75 ottetti", () => {
    const longName = `Gara, test; Nord\\Sud ${"Lunga ".repeat(25)}`.trim();
    const ics = buildRaceIcs(makeRace({ name: longName, place: "Località con un nome molto lungo, davvero molto lungo" }));
    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(ics.split("\r\n").some((line) => line.startsWith(" "))).toBe(true);
    const unfolded = ics.split("\r\n ").join("");
    expect(unfolded).toContain("SUMMARY:Gara\\, test\\; Nord\\\\Sud Lunga Lunga");
  });
});

describe("calendarFileName", () => {
  it("crea un nome file leggibile dal nome della gara", () => {
    expect(calendarFileName(makeRace({ name: "Coppa Italia, Sprint!" }))).toBe(
      "orical-2026-05-10-coppa-italia-sprint.ics",
    );
    expect(calendarFileName(makeRace({ name: "Città di Cuneo" }))).toBe("orical-2026-05-10-citta-di-cuneo.ics");
  });

  it("usa l'id quando il nome non ha lettere o numeri", () => {
    expect(calendarFileName(makeRace({ name: "!!!", id: "999" }))).toBe("orical-2026-05-10-999.ics");
  });

  it("accorcia i nomi lunghi a 40 caratteri", () => {
    const fileName = calendarFileName(makeRace({ name: "Una gara con un nome davvero molto molto lungo da abbreviare" }));
    expect(fileName).toBe("orical-2026-05-10-una-gara-con-un-nome-davvero-molto-molto.ics");
  });
});
