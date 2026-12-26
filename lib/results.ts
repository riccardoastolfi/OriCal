import type { RaceResults, ResultClass, ResultEntry } from "./types";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  Ouml: "Ö",
  ouml: "ö",
  Auml: "Ä",
  auml: "ä",
  Uuml: "Ü",
  uuml: "ü",
  szlig: "ß",
  egrave: "è",
  eacute: "é",
  agrave: "à",
  ograve: "ò",
  igrave: "ì",
  ugrave: "ù",
  ccedil: "ç",
  euml: "ë",
  iuml: "ï",
  yuml: "ÿ",
  deg: "°",
  ndash: "–",
  mdash: "—",
};

function decodeEntities(s: string) {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, ent: string) => {
    if (ent.startsWith("#")) {
      const code = ent[1].toLowerCase() === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (ENTITIES[ent]) return ENTITIES[ent];
    const lower = ENTITIES[ent.toLowerCase()];
    if (lower) return ent[0] === ent[0].toUpperCase() && ent[0] !== ent[0].toLowerCase()
      ? lower.toUpperCase()
      : lower;
    return match;
  });
}

/** Parse the plain-text results feed of FISO (txt-risultati-gara). */
export function parseTxtResults(raw: string): RaceResults {
  const text = decodeEntities(raw.replace(/<br\s*\/?>/gi, "\n").replace(/\r/g, ""));
  const lines = text.split("\n").map((l) => l.trim());

  const classes: ResultClass[] = [];
  let current: ResultClass | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.startsWith("___")) continue;

    // A class header is a line followed by a dashed separator line.
    if (/^-{3,}$/.test(lines[i + 1] ?? "")) {
      current = { name: line, entries: [] };
      classes.push(current);
      i++;
      continue;
    }

    const m = /^([^)]+)\)\s*(.*)$/.exec(line);
    if (!m || !current) continue;
    const fields = m[2].split("|").map((f) => f.trim());
    if (fields.length < 3) continue;
    const token = m[1].trim();
    const isRank = /^\d+$/.test(token);
    const entry: ResultEntry = {
      pos: isRank ? token : null,
      code: isRank ? null : token.toUpperCase(),
      time: fields[1] || "",
      name: fields[2] || "",
      club: fields[3] || "",
    };
    if (!entry.name) continue;
    current.entries.push(entry);
  }

  const cleaned = classes.filter((c) => c.entries.length > 0);
  const total = cleaned.reduce((sum, c) => sum + c.entries.length, 0);
  return { available: cleaned.length > 0, classes: cleaned, total };
}
