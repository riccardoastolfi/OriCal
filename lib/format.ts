import type { Race } from "./types";

export const DISCIPLINES: { code: string; label: string }[] = [
  { code: "C-O", label: "C-O Corsa orienteering" },
  { code: "SCI-O", label: "SCI-O Sci orientamento" },
  { code: "MTB-O", label: "MTB-O Mountain bike" },
  { code: "TRAIL-O", label: "TRAIL-O Trail orienteering" },
];

export const DISCIPLINE_LABELS: Record<string, string> = Object.fromEntries(
  DISCIPLINES.map((d) => [d.code, d.label]),
);

export const LEVELS: { code: string; label: string }[] = [
  { code: "M", label: "M. INT" },
  { code: "4", label: "4° livello" },
  { code: "3", label: "3° livello" },
  { code: "2", label: "2° livello" },
  { code: "1", label: "1° livello" },
];

export const LEVEL_LABELS: Record<string, string> = Object.fromEntries(
  LEVELS.map((l) => [l.code, l.label]),
);

/** FISO "Organo di appartenenza" filter options (delegations and regional committees). */
export const ORGANI: { code: string; label: string }[] = [
  { code: "AA", label: "AA - Delegazione Alto Adige" },
  { code: "AB", label: "AB - Delegazione Abruzzo" },
  { code: "BA", label: "BA - Delegazione Basilicata" },
  { code: "CL", label: "CL - Delegazione Calabria" },
  { code: "CP", label: "CP - Delegazione Campania" },
  { code: "EM", label: "EM - Comitato Regionale Emilia Romagna" },
  { code: "FR", label: "FR - Comitato Regionale Friuli Venezia Giulia" },
  { code: "LB", label: "LB - Comitato Regionale Lombardia" },
  { code: "LI", label: "LI - Delegazione Liguria" },
  { code: "LZ", label: "LZ - Delegazione Lazio" },
  { code: "MA", label: "MA - Delegazione Marche" },
  { code: "MO", label: "MO - Delegazione Molise" },
  { code: "PI", label: "PI - Delegazione Piemonte" },
  { code: "PU", label: "PU - Delegazione Puglia" },
  { code: "SA", label: "SA - Delegazione Sardegna" },
  { code: "SI", label: "SI - Delegazione Sicilia" },
  { code: "TN", label: "TN - Comitato Regionale Trentino" },
  { code: "TO", label: "TO - Delegazione Toscana" },
  { code: "UM", label: "UM - Delegazione Umbria" },
  { code: "VA", label: "VA - Delegazione Valle d'Aosta" },
  { code: "VE", label: "VE - Comitato Regionale Veneto" },
];

export const MONTHS: { code: string; label: string }[] = [
  { code: "01", label: "Gennaio" },
  { code: "02", label: "Febbraio" },
  { code: "03", label: "Marzo" },
  { code: "04", label: "Aprile" },
  { code: "05", label: "Maggio" },
  { code: "06", label: "Giugno" },
  { code: "07", label: "Luglio" },
  { code: "08", label: "Agosto" },
  { code: "09", label: "Settembre" },
  { code: "10", label: "Ottobre" },
  { code: "11", label: "Novembre" },
  { code: "12", label: "Dicembre" },
];

export const STATUS_LABELS: Record<string, string> = {
  NP: "Non partito",
  RI: "Ritirato",
  SQ: "Squalificato",
  FT: "Fuori tempo massimo",
};

const MONTHS_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MONTHS_LONG = MONTHS.map((m) => m.label.toLowerCase());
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

export function yearList(races: Race[]) {
  const set = new Set<string>();
  for (const r of races) set.add(r.date.slice(0, 4));
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

/** Human date/time of the last FISO feed update (ISO string), shown in Italy time. */
export function formatFeedUpdate(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("it-IT", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return `${get("day")} ${get("month").replace(".", "")} ${get("year")}, ${get("hour")}:${get("minute")}`;
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

/** Escape text before putting it inside HTML (map tooltips built by Leaflet). */
export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function normalizeText(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Saturday and Sunday of the current weekend (the current one if today is Sat/Sun). */
export function weekendDates(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const cur = new Date(Date.UTC(y, m - 1, d));
  const dow = cur.getUTCDay();
  const shift = dow === 0 ? -1 : 6 - dow;
  const sat = new Date(Date.UTC(y, m - 1, d + shift));
  const sun = new Date(Date.UTC(sat.getUTCFullYear(), sat.getUTCMonth(), sat.getUTCDate() + 1));
  const fmt = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  return { saturday: fmt(sat), sunday: fmt(sun) };
}

export type EntriesTone = "open" | "soon" | "closed" | "idle";

/** Online entries summary for a race, from the FISO race page data. */
export function entriesInfo(race: Race, today: string): { text: string; short: string; tone: EntriesTone } | null {
  const status = race.entriesStatus;
  const close = race.entriesClose;
  const open = race.entriesOpen;
  if (!status && !close && !open) return null;

  const daysToClose = close ? daysFromToday(close, today) : null;

  if (status === "aperte" || (status !== "non-attive" && daysToClose != null && daysToClose >= 0 && race.date >= today)) {
    if (close) {
      const short = formatDateShort(close).replace(/ \d{4}$/, "");
      if (daysToClose === 0) return { text: "Iscrizioni chiudono oggi", short: "Iscr. oggi", tone: "soon" };
      if (daysToClose === 1) return { text: "Iscrizioni chiudono domani", short: "Iscr. domani", tone: "soon" };
      if (daysToClose != null && daysToClose > 1 && daysToClose <= 7)
        return { text: `Iscrizioni aperte, chiudono tra ${daysToClose} giorni (${formatDateShort(close)})`, short: `Iscr. tra ${daysToClose} gg`, tone: "soon" };
      return { text: `Iscrizioni online aperte fino al ${formatDateShort(close)}`, short: `Iscr. fino ${short}`, tone: "open" };
    }
    return { text: "Iscrizioni online aperte", short: "Iscr. aperte", tone: "open" };
  }

  if (status === "chiuse" || (daysToClose != null && daysToClose < 0)) {
    return {
      text: close ? `Iscrizioni online chiuse il ${formatDateShort(close)}` : "Iscrizioni online chiuse",
      short: "Iscr. chiuse",
      tone: "closed",
    };
  }

  if (status === "non-attive") {
    if (open && daysFromToday(open, today) > 0) {
      const from = formatDateShort(open).replace(/ \d{4}$/, "");
      return { text: `Iscrizioni online dal ${formatDateShort(open)}`, short: `Iscr. dal ${from}`, tone: "idle" };
    }
    return { text: "Iscrizioni online non ancora attive", short: "Iscr. non attive", tone: "idle" };
  }

  return null;
}
