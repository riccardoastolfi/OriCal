import type { Race } from "./types";
import { formatDateShort, raceLevelLabel } from "./format";

function escapeIcs(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold one content line at 75 octets, as RFC 5545 requires. */
function foldLine(line: string) {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    if (bytes + size > 75 && cur.length > 0) {
      parts.push(cur);
      cur = " ";
      bytes = 1;
    }
    cur += ch;
    bytes += size;
  }
  parts.push(cur);
  return parts.join("\r\n");
}

function dayStamp(date: string) {
  return date.replace(/-/g, "");
}

/** All-day events use an exclusive DTEND: the day after the last day. */
function dayAfter(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return [
    next.getUTCFullYear(),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("");
}

function utcStampAt(date: string, hour: number) {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}T${String(hour).padStart(2, "0")}0000Z`;
}

export function calendarFileName(race: Race) {
  const slug = race.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `orical-${race.date}-${slug || race.id}.ics`;
}

export function buildRaceIcs(race: Race) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const url = `https://www.fiso.it/gara/${race.id}`;
  const entriesUrl = `https://www.fiso.it/iscrizioni/${race.id}`;
  const location = [race.place, race.province, race.region].filter(Boolean).join(", ");
  const level = raceLevelLabel(race);
  const lastDay = race.endDate && race.endDate > race.date ? race.endDate : race.date;

  const entriesLine =
    race.entriesStatus === "aperte" && race.entriesClose
      ? `Iscrizioni online fino al ${formatDateShort(race.entriesClose)}`
      : race.entriesStatus === "chiuse" || (race.entriesClose && race.entriesClose < race.date)
        ? `Iscrizioni online chiuse${race.entriesClose ? ` il ${formatDateShort(race.entriesClose)}` : ""}`
        : race.entriesStatus === "non-attive" && race.entriesOpen
          ? `Iscrizioni online dal ${formatDateShort(race.entriesOpen)}${race.entriesClose ? ` al ${formatDateShort(race.entriesClose)}` : ""}`
          : "";

  const description = [
    "Gara FISO di orienteering",
    race.disciplines.join(", "),
    level ? `Livello: ${level}` : "",
    race.school ? "Gara scolastica" : "",
    race.relay ? "Staffetta" : "",
    lastDay !== race.date ? `Evento su più giorni: dal ${formatDateShort(race.date)} al ${formatDateShort(lastDay)}` : "",
    entriesLine,
    entriesLine ? `Iscrizioni: ${entriesUrl}` : "",
    `Scheda FISO: ${url}`,
  ]
    .filter(Boolean)
    .join("\n");

  const alarms = [
    "BEGIN:VALARM",
    "TRIGGER:-PT16H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(`Domani: ${race.name}`)}`,
    "END:VALARM",
  ];

  // Extra reminder for the online entries deadline, when FISO gives it.
  if (race.entriesClose && race.entriesClose <= race.date) {
    alarms.push(
      "BEGIN:VALARM",
      `TRIGGER;VALUE=DATE-TIME:${utcStampAt(race.entriesClose, 8)}`,
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcs(`Ultimo giorno per iscriversi: ${race.name}`)}`,
      "END:VALARM",
    );
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OriCal//Calendario gare FISO//IT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:fiso-${race.id}@orical.vercel.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dayStamp(race.date)}`,
    `DTEND;VALUE=DATE:${dayAfter(lastDay)}`,
    `SUMMARY:${escapeIcs(race.name)}`,
    ...(location ? [`LOCATION:${escapeIcs(location)}`] : []),
    `DESCRIPTION:${escapeIcs(description)}`,
    `URL:${url}`,
    "TRANSP:OPAQUE",
    ...alarms,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function downloadRaceIcs(race: Race) {
  const blob = new Blob([buildRaceIcs(race)], { type: "text/calendar;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = calendarFileName(race);
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 4000);
}
