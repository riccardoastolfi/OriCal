import type { Race } from "./types";

export const DISCIPLINE_LABELS: Record<string, string> = {
  "C-O": "Corsa orienteering",
  "SCI-O": "Sci orientamento",
  "MTB-O": "Mountain bike orienteering",
  "TRAIL-O": "Trail orienteering",
};

export const LEVEL_LABELS: Record<string, string> = {
  M: "M. Internazionale",
  "4": "4° livello",
  "3": "3° livello",
  "2": "2° livello",
  "1": "1° livello",
};

export const STATUS_LABELS: Record<string, string> = {
  NP: "Non partito",
  RI: "Ritirato",
  SQ: "Squalificato",
  FT: "Fuori tempo massimo",
};

const MONTHS_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MONTHS_LONG = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
];
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

export function formatDateShort(date: string) {
  const { y, m, d } = parts(date);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatDateLong(date: string) {
  const { y, m, d } = parts(date);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd} ${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

export function dateParts(date: string) {
  const { y, m, d } = parts(date);
  return { day: String(d).padStart(2, "0"), month: MONTHS_SHORT[m - 1], year: String(y) };
}

export function isPast(date: string, today: string) {
  return date < today;
}

export function daysFromToday(date: string, today: string) {
  const a = Date.parse(date + "T00:00:00Z");
  const b = Date.parse(today + "T00:00:00Z");
  return Math.round((a - b) / 86400000);
}

export function relativeLabel(date: string, today: string) {
  const diff = daysFromToday(date, today);
  if (diff === 0) return "Oggi";
  if (diff === 1) return "Domani";
  if (diff === -1) return "Ieri";
  if (diff > 1 && diff <= 60) return `Tra ${diff} giorni`;
  if (diff < -1 && diff >= -60) return `${-diff} giorni fa`;
  return "";
}

export function raceLevelLabel(race: Race) {
  return LEVEL_LABELS[race.level] || race.interest || "";
}

export function regionList(races: Race[]) {
  const set = new Set<string>();
  for (const r of races) if (r.region) set.add(r.region);
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}

export function yearList(races: Race[]) {
  const set = new Set<string>();
  for (const r of races) set.add(r.date.slice(0, 4));
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function normalizeText(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
