import type { Race } from "./types";

/** [raceId, class, pos, athlete, club, time] */
export type IndexEntry = [string, string, string, string, string, string];

export type AthleteIdentity = { name: string; club: string };

export type AthleteResult = {
  raceId: string;
  cls: string;
  pos: string;
  name: string;
  club: string;
  time: string;
};

export type AthleteCandidate = AthleteIdentity & { count: number; latestRaceId: string };

export type ClubGroup = { club: string; rows: AthleteResult[] };

export type FeedItem = AthleteResult & { race: Race };

export type Achievement = {
  id: string;
  icon: string;
  title: string;
  desc: string;
  unlocked: boolean;
};

export type AthleteStats = {
  total: number;
  wins: number;
  podiums: number;
  seasons: number;
  clubs: number;
  disciplines: { name: string; count: number }[];
  years: { year: string; count: number }[];
  bestYear: { year: string; count: number } | null;
};

// Same generic leading words skipped by the index builder for club names.
const GENERIC_WORDS = new Set([
  "asd", "a", "s", "d", "associazione", "sportiva", "dilettantistica", "pol", "polisportiva",
  "sport", "sportivo", "gs", "g", "gruppo", "us", "uisp", "societa", "circolo", "club", "ss",
  "ori", "orientamento", "orienteering", "orientering", "team", "scuola", "sezione", "delegazione",
]);

export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function athleteKey(name: string, club: string) {
  return `${norm(name)}|${norm(club)}`;
}

export function sameAthlete(a: AthleteIdentity | null | undefined, b: AthleteIdentity | null | undefined) {
  if (!a || !b) return false;
  return athleteKey(a.name, a.club) === athleteKey(b.name, b.club);
}

/** Shard letter used by the index builder: first letter of the athlete name (surname first). */
export function athleteInitial(name: string) {
  const parts = norm(name).split(" ");
  const ch = parts[0]?.charAt(0) ?? "";
  return /^[a-z]$/.test(ch) ? ch : "z";
}

/** Shard letters for a query: initial of every meaningful word (max 3). */
export function shardLetters(query: string) {
  const tokens = norm(query).split(" ").filter(Boolean);
  const meaningful = tokens.filter((t) => !GENERIC_WORDS.has(t));
  const use = meaningful.length > 0 ? meaningful : tokens;
  const letters: string[] = [];
  for (const token of use) {
    const ch = token.charAt(0);
    if (/^[a-z]$/.test(ch) && !letters.includes(ch)) letters.push(ch);
    if (letters.length >= 3) break;
  }
  return letters;
}

async function decodeGzJson(res: Response): Promise<unknown> {
  const enc = (res.headers.get("content-encoding") || "").toLowerCase();
  if (enc.includes("gzip")) return res.json();
  if (typeof DecompressionStream !== "undefined" && res.body) {
    const stream = res.body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).json();
  }
  return JSON.parse(await res.text());
}

const shardCache = new Map<string, Promise<IndexEntry[] | null>>();

export function loadShard(key: string): Promise<IndexEntry[] | null> {
  const cached = shardCache.get(key);
  if (cached) return cached;
  const p = (async () => {
    try {
      const res = await fetch(`/search/${key}.json.gz`);
      if (!res.ok) return null;
      const data = await decodeGzJson(res);
      if (!Array.isArray(data)) return null;
      return data as IndexEntry[];
    } catch {
      shardCache.delete(key);
      return null;
    }
  })();
  shardCache.set(key, p);
  return p;
}

async function loadByLetters(prefix: "ath" | "club", letters: string[]) {
  const keys: string[] = [];
  for (const l of letters) keys.push(`${prefix}-${l}`);
  const shards = await Promise.all(keys.map(loadShard));
  if (shards.every((s) => s === null)) return null;
  return shards;
}

function toResult(row: IndexEntry): AthleteResult {
  return { raceId: row[0], cls: row[1], pos: row[2], name: row[3], club: row[4], time: row[5] };
}

function rowKey(row: IndexEntry | AthleteResult) {
  const r = Array.isArray(row) ? toResult(row) : row;
  return `${r.raceId}|${r.cls}|${r.pos}|${r.name}|${r.club}`;
}

function dateOf(raceById: Map<string, Race>, raceId: string) {
  return raceById.get(raceId)?.date ?? "";
}

export function sortResultsByDate(results: AthleteResult[], raceById: Map<string, Race>) {
  return [...results].sort(
    (a, b) =>
      dateOf(raceById, b.raceId).localeCompare(dateOf(raceById, a.raceId)) ||
      a.name.localeCompare(b.name, "it"),
  );
}

/** All published results of one athlete (exact name + club). */
export async function getAthleteResults(name: string, club: string): Promise<AthleteResult[] | null> {
  const shards = await loadByLetters("ath", [athleteInitial(name)]);
  if (!shards) return null;
  const nName = norm(name);
  const nClub = norm(club);
  const out: AthleteResult[] = [];
  const seen = new Set<string>();
  for (const shard of shards) {
    if (!shard) continue;
    for (const row of shard) {
      if (norm(row[3]) !== nName) continue;
      if (nClub && norm(row[4]) !== nClub) continue;
      const k = rowKey(row);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(toResult(row));
    }
  }
  return out;
}

/** Candidate athletes for a name query, aggregated by name + club. */
export async function searchAthletes(query: string): Promise<AthleteCandidate[] | null> {
  const nq = norm(query);
  if (nq.length < 3) return [];
  const letters = shardLetters(nq);
  if (letters.length === 0) return [];
  const shards = await loadByLetters("ath", letters);
  if (!shards) return null;
  const tokens = nq.split(" ").filter(Boolean);
  const groups = new Map<string, { name: string; club: string; count: number; latestRaceId: string }>();
  for (const shard of shards) {
    if (!shard) continue;
    for (const row of shard) {
      const text = norm(row[3]);
      if (!tokens.every((t) => text.includes(t))) continue;
      const key = athleteKey(row[3], row[4]);
      const g = groups.get(key);
      if (g) g.count += 1;
      else groups.set(key, { name: row[3], club: row[4], count: 1, latestRaceId: row[0] });
    }
  }
  const list = Array.from(groups.values());
  list.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "it"));
  return list.slice(0, 80);
}

/** All results rows whose club name matches the query, grouped by exact club name. */
export async function getClubGroups(query: string): Promise<ClubGroup[] | null> {
  const nq = norm(query);
  if (nq.length < 3) return [];
  const letters = shardLetters(nq);
  if (letters.length === 0) return [];
  const shards = await loadByLetters("club", letters);
  if (!shards) return null;
  const tokens = nq.split(" ").filter(Boolean);
  const seen = new Set<string>();
  const groups = new Map<string, ClubGroup>();
  for (const shard of shards) {
    if (!shard) continue;
    for (const row of shard) {
      const club = row[4];
      if (!club) continue;
      if (!tokens.every((t) => norm(club).includes(t))) continue;
      const r = toResult(row);
      const k = rowKey(row);
      if (seen.has(k)) continue;
      seen.add(k);
      const gk = norm(club);
      let g = groups.get(gk);
      if (!g) {
        g = { club, rows: [] };
        groups.set(gk, g);
      }
      g.rows.push(r);
    }
  }
  const list = Array.from(groups.values());
  list.sort((a, b) => b.rows.length - a.rows.length || a.club.localeCompare(b.club, "it"));
  return list;
}

export function sortClubRowsByDate(rows: AthleteResult[], raceById: Map<string, Race>) {
  return sortResultsByDate(rows, raceById);
}

/** Activity feed: latest results of followed athletes and clubs. */
export async function getFeed(
  athletes: AthleteIdentity[],
  clubs: string[],
  raceById: Map<string, Race>,
  limit = 15,
): Promise<FeedItem[]> {
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  const add = (rows: AthleteResult[] | null) => {
    if (!rows) return;
    for (const r of rows) {
      const race = raceById.get(r.raceId);
      if (!race) continue;
      const k = rowKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      items.push({ ...r, race });
    }
  };
  const athleteJobs = athletes.map((a) => getAthleteResults(a.name, a.club));
  const clubJobs = clubs.map((c) => getClubGroups(c));
  const [athleteRows, clubGroups] = await Promise.all([Promise.all(athleteJobs), Promise.all(clubJobs)]);
  for (const rows of athleteRows) add(rows);
  for (const groups of clubGroups) {
    if (groups && groups.length > 0) add(groups[0].rows);
  }
  items.sort(
    (a, b) =>
      b.race.date.localeCompare(a.race.date) ||
      a.race.name.localeCompare(b.race.name, "it") ||
      a.name.localeCompare(b.name, "it"),
  );
  return items.slice(0, limit);
}

export function computeStats(results: AthleteResult[], raceById: Map<string, Race>): AthleteStats {
  let wins = 0;
  let podiums = 0;
  const years = new Map<string, number>();
  const disciplines = new Map<string, number>();
  const clubs = new Set<string>();
  for (const r of results) {
    const n = Number(r.pos);
    if (r.pos && Number.isInteger(n) && n >= 1) {
      if (n === 1) wins += 1;
      if (n <= 3) podiums += 1;
    }
    if (r.club) clubs.add(norm(r.club));
    const race = raceById.get(r.raceId);
    if (!race) continue;
    const year = race.date.slice(0, 4);
    years.set(year, (years.get(year) ?? 0) + 1);
    const disc = race.disciplines[0] || "C-O";
    disciplines.set(disc, (disciplines.get(disc) ?? 0) + 1);
  }
  const yearList = Array.from(years.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year.localeCompare(b.year));
  const bestYear = yearList.reduce<{ year: string; count: number } | null>(
    (best, y) => (best == null || y.count > best.count ? y : best),
    null,
  );
  return {
    total: results.length,
    wins,
    podiums,
    seasons: years.size,
    clubs: clubs.size,
    disciplines: Array.from(disciplines.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    years: yearList,
    bestYear,
  };
}

export function computeAchievements(results: AthleteResult[], raceById: Map<string, Race>): Achievement[] {
  let podiums = 0;
  let wins = 0;
  for (const r of results) {
    const n = Number(r.pos);
    if (r.pos && Number.isInteger(n) && n >= 1) {
      if (n === 1) wins += 1;
      if (n <= 3) podiums += 1;
    }
  }
  const seasons = new Set<string>();
  const disciplines = new Set<string>();
  for (const r of results) {
    const race = raceById.get(r.raceId);
    if (!race) continue;
    seasons.add(race.date.slice(0, 4));
    for (const d of race.disciplines) disciplines.add(d);
  }
  return [
    { id: "first", icon: "🏁", title: "Prima gara", desc: "Primo risultato pubblicato", unlocked: results.length >= 1 },
    { id: "podium", icon: "🥉", title: "Primo podio", desc: "Almeno un posto nei primi 3", unlocked: podiums >= 1 },
    { id: "win", icon: "🏆", title: "Prima vittoria", desc: "Primo posto in categoria", unlocked: wins >= 1 },
    { id: "ten", icon: "🔟", title: "10 gare", desc: "Dieci risultati in classifica", unlocked: results.length >= 10 },
    { id: "podiums5", icon: "🥇", title: "5 podi", desc: "Cinque piazzamenti nei primi 3", unlocked: podiums >= 5 },
    { id: "fifty", icon: "⭐", title: "50 gare", desc: "Cinquanta risultati in classifica", unlocked: results.length >= 50 },
    { id: "seasons5", icon: "📅", title: "5 stagioni", desc: "Gare in cinque anni diversi", unlocked: seasons.size >= 5 },
    { id: "disc3", icon: "🧭", title: "3 discipline", desc: "Gare in tre discipline diverse", unlocked: disciplines.size >= 3 },
  ];
}

export type ClubRank = { club: string; results: number; podiums: number; wins: number; athletes: number };
export type AthleteRank = { name: string; club: string; results: number; podiums: number; wins: number };
export type RankingYear = { clubs: ClubRank[]; athletes: AthleteRank[] };
export type Rankings = { built: string; years: Record<string, RankingYear> };

let rankingsPromise: Promise<Rankings | null> | null = null;

/** Season rankings precomputed by scripts/build_rankings.py. */
export function loadRankings(): Promise<Rankings | null> {
  if (rankingsPromise) return rankingsPromise;
  rankingsPromise = (async () => {
    try {
      const res = await fetch("/rankings/rankings.json.gz");
      if (!res.ok) return null;
      const data = await decodeGzJson(res);
      if (!data || typeof data !== "object") return null;
      return data as Rankings;
    } catch {
      rankingsPromise = null;
      return null;
    }
  })();
  return rankingsPromise;
}

export function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
}

export function posLabel(pos: string) {
  return pos && /^\d+$/.test(pos) ? `${pos}°` : pos || "—";
}

export function isPodium(pos: string) {
  const n = Number(pos);
  return Boolean(pos) && Number.isInteger(n) && n >= 1 && n <= 3;
}
