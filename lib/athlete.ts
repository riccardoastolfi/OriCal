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

export type AthleteCandidate = AthleteIdentity & { count: number; latestRaceId: string; clubs: number };

export type ClubHistoryEntry = { club: string; count: number; firstYear: string | null; lastYear: string | null };

export type ClubGroup = { club: string; rows: AthleteResult[] };

export type FeedItem = AthleteResult & { race: Race };

export type Achievement = {
  id: string;
  icon: string;
  title: string;
  desc: string;
  unlocked: boolean;
};

export type RankedCount = { name: string; count: number };

export type AthleteLevel = {
  index: number;
  name: string;
  xp: number;
  nextXp: number | null;
  progress: number; // 0..100 toward the next level
};

export type DisciplineStat = { name: string; races: number; podiums: number; wins: number };

export type OriCalAttribute = { key: string; icon: string; label: string; value: number };

export type NextGoal = { icon: string; title: string; current: number; target: number; progress: number };

export type AthleteStats = {
  total: number;
  wins: number;
  podiums: number;
  seasons: number;
  clubs: number;
  clubHistory: ClubHistoryEntry[];
  disciplines: { name: string; count: number }[];
  years: { year: string; count: number }[];
  bestYear: { year: string; count: number } | null;
  top10: number;
  top10Rate: number;
  podiumRate: number;
  winRate: number;
  bestPos: number | null;
  avgPos: number | null;
  bestStreak: number;
  currentStreak: number;
  bestPodiumStreak: number;
  currentPodiumStreak: number;
  bestTop10Streak: number;
  bestMonthRecord: { period: string; count: number } | null;
  months: number[]; // 12 counts, January..December
  favoriteMonth: RankedCount | null;
  regions: RankedCount[];
  favoriteRegion: RankedCount | null;
  favoriteProvince: RankedCount | null;
  classes: RankedCount[];
  favoriteClass: RankedCount | null;
  firstYear: string | null;
  lastYear: string | null;
  disciplineStats: DisciplineStat[];
  heatmap: { year: string; months: number[] }[];
  attributes: OriCalAttribute[];
  nextGoals: NextGoal[];
  xp: number;
  level: AthleteLevel;
};

const SHORT_MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

// Level names for the gamification card (XP thresholds).
const XP_TIERS: { name: string; min: number }[] = [
  { name: "Bussola spenta", min: 0 },
  { name: "Principiante", min: 100 },
  { name: "Esploratore", min: 300 },
  { name: "Orientista", min: 700 },
  { name: "Cacciatore di lanterne", min: 1500 },
  { name: "Maestro dei boschi", min: 3000 },
  { name: "Leggenda dell'orienteering", min: 6000 },
];

function topCounts(map: Map<string, number>, limit = 5): RankedCount[] {
  return Array.from(map.entries())
    .filter(([name]) => name.trim() !== "")
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "it"))
    .slice(0, limit);
}

function bump(map: Map<string, number>, key: string) {
  if (!key) return;
  map.set(key, (map.get(key) ?? 0) + 1);
}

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

/** Athlete identity is the name: history is merged across clubs. */
export function sameAthlete(a: AthleteIdentity | null | undefined, b: AthleteIdentity | null | undefined) {
  if (!a || !b) return false;
  return norm(a.name) === norm(b.name);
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

/** All published results of one athlete, merged by name across every club. */
export async function getAthleteResults(name: string): Promise<AthleteResult[] | null> {
  const shards = await loadByLetters("ath", [athleteInitial(name)]);
  if (!shards) return null;
  const nName = norm(name);
  const out: AthleteResult[] = [];
  const seen = new Set<string>();
  for (const shard of shards) {
    if (!shard) continue;
    for (const row of shard) {
      if (norm(row[3]) !== nName) continue;
      const k = rowKey(row);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(toResult(row));
    }
  }
  return out;
}

/**
 * Candidate athletes for a name query, aggregated by name (all clubs).
 * When race dates are available, the listed club is the most recent one.
 */
export async function searchAthletes(
  query: string,
  raceById?: Map<string, Race>,
): Promise<AthleteCandidate[] | null> {
  const nq = norm(query);
  if (nq.length < 3) return [];
  const letters = shardLetters(nq);
  if (letters.length === 0) return [];
  const shards = await loadByLetters("ath", letters);
  if (!shards) return null;
  const tokens = nq.split(" ").filter(Boolean);
  const groups = new Map<
    string,
    { name: string; club: string; clubs: Set<string>; count: number; latestRaceId: string; latestDate: string }
  >();
  for (const shard of shards) {
    if (!shard) continue;
    for (const row of shard) {
      const text = norm(row[3]);
      if (!tokens.every((t) => text.includes(t))) continue;
      const key = norm(row[3]);
      const date = raceById?.get(row[0])?.date ?? "";
      const g = groups.get(key);
      if (g) {
        g.count += 1;
        g.clubs.add(norm(row[4]));
        if (date > g.latestDate) {
          g.latestDate = date;
          g.latestRaceId = row[0];
          g.club = row[4];
        }
      } else {
        groups.set(key, {
          name: row[3],
          club: row[4],
          clubs: new Set([norm(row[4])]),
          count: 1,
          latestRaceId: row[0],
          latestDate: date,
        });
      }
    }
  }
  const list: AthleteCandidate[] = Array.from(groups.values()).map((g) => ({
    name: g.name,
    club: g.club,
    clubs: g.clubs.size,
    count: g.count,
    latestRaceId: g.latestRaceId,
  }));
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
  const athleteJobs = athletes.map((a) => getAthleteResults(a.name));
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
  let top10 = 0;
  let posSum = 0;
  let posCount = 0;
  let bestPos: number | null = null;
  const years = new Map<string, number>();
  const disciplines = new Map<string, number>();
  const regions = new Map<string, number>();
  const provinces = new Map<string, number>();
  const classes = new Map<string, number>();
  const clubs = new Set<string>();
  const clubStats = new Map<string, ClubHistoryEntry>();
  const months = new Array<number>(12).fill(0);
  const yearMonths = new Map<string, number[]>();
  const yearMonthCounts = new Map<string, number>();
  const discStats = new Map<string, DisciplineStat>();
  const ranked: { date: string; pos: number }[] = [];
  for (const r of results) {
    const n = Number(r.pos);
    const rankedPos = r.pos && Number.isInteger(n) && n >= 1 ? n : null;
    if (rankedPos != null) {
      if (rankedPos === 1) wins += 1;
      if (rankedPos <= 3) podiums += 1;
      if (rankedPos <= 10) top10 += 1;
      posSum += rankedPos;
      posCount += 1;
      if (bestPos == null || rankedPos < bestPos) bestPos = rankedPos;
    }
    if (r.club) {
      const ck = norm(r.club);
      clubs.add(ck);
      const entry = clubStats.get(ck) ?? { club: r.club.trim(), count: 0, firstYear: null, lastYear: null };
      entry.count += 1;
      clubStats.set(ck, entry);
    }
    bump(classes, r.cls);
    const race = raceById.get(r.raceId);
    if (!race) continue;
    if (rankedPos != null) ranked.push({ date: race.date, pos: rankedPos });
    const year = race.date.slice(0, 4);
    if (r.club) {
      const entry = clubStats.get(norm(r.club));
      if (entry) {
        if (entry.firstYear == null || year < entry.firstYear) entry.firstYear = year;
        if (entry.lastYear == null || year >= entry.lastYear) {
          entry.lastYear = year;
          entry.club = r.club.trim();
        }
      }
    }
    years.set(year, (years.get(year) ?? 0) + 1);
    const month = Number(race.date.slice(5, 7));
    if (month >= 1 && month <= 12) {
      months[month - 1] += 1;
      let arr = yearMonths.get(year);
      if (!arr) {
        arr = new Array<number>(12).fill(0);
        yearMonths.set(year, arr);
      }
      arr[month - 1] += 1;
      const ym = `${SHORT_MONTHS[month - 1]} ${year}`;
      yearMonthCounts.set(ym, (yearMonthCounts.get(ym) ?? 0) + 1);
    }
    const disc = race.disciplines[0] || "C-O";
    disciplines.set(disc, (disciplines.get(disc) ?? 0) + 1);
    const ds = discStats.get(disc) ?? { name: disc, races: 0, podiums: 0, wins: 0 };
    ds.races += 1;
    if (rankedPos != null) {
      if (rankedPos <= 3) ds.podiums += 1;
      if (rankedPos === 1) ds.wins += 1;
    }
    discStats.set(disc, ds);
    bump(regions, race.region);
    bump(provinces, race.province);
  }

  // Streaks in chronological order (only results with a numeric position).
  ranked.sort((a, b) => a.date.localeCompare(b.date));
  let bestPodiumStreak = 0;
  let bestTop10Streak = 0;
  let runPodium = 0;
  let runTop10 = 0;
  let currentPodiumStreak = 0;
  for (const item of ranked) {
    runPodium = item.pos <= 3 ? runPodium + 1 : 0;
    runTop10 = item.pos <= 10 ? runTop10 + 1 : 0;
    if (runPodium > bestPodiumStreak) bestPodiumStreak = runPodium;
    if (runTop10 > bestTop10Streak) bestTop10Streak = runTop10;
  }
  for (let i = ranked.length - 1; i >= 0 && ranked[i].pos <= 3; i--) currentPodiumStreak += 1;

  let bestMonthRecord: { period: string; count: number } | null = null;
  for (const [period, count] of yearMonthCounts) {
    if (bestMonthRecord == null || count > bestMonthRecord.count) bestMonthRecord = { period, count };
  }
  const yearList = Array.from(years.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year.localeCompare(b.year));
  const bestYear = yearList.reduce<{ year: string; count: number } | null>(
    (best, y) => (best == null || y.count > best.count ? y : best),
    null,
  );
  // Consecutive seasons with at least one race.
  let bestStreak = 0;
  let run = 0;
  let prev = 0;
  for (const y of yearList) {
    const num = Number(y.year);
    if (prev && num === prev + 1) run += 1;
    else run = 1;
    prev = num;
    if (run > bestStreak) bestStreak = run;
  }
  const currentStreak = yearList.length > 0 ? run : 0;

  const total = results.length;
  const discList = Array.from(disciplines.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const regionList = topCounts(regions, 5);
  const classList = topCounts(classes, 5);
  const monthList = months
    .map((count, i) => ({ name: SHORT_MONTHS[i], count }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count);
  const top10Rate = total > 0 ? Math.round((top10 / total) * 100) : 0;
  const disciplineStats = Array.from(discStats.values()).sort((a, b) => b.races - a.races);
  const heatmap = yearList.map((y) => ({ year: y.year, months: yearMonths.get(y.year) ?? new Array<number>(12).fill(0) }));
  const clubHistory: ClubHistoryEntry[] = Array.from(clubStats.values()).sort(
    (a, b) =>
      (b.lastYear ?? "").localeCompare(a.lastYear ?? "") ||
      b.count - a.count ||
      a.club.localeCompare(b.club, "it"),
  );

  const clamp100 = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const attributes: OriCalAttribute[] = [
    { key: "power", icon: "⚡", label: "Potenza", value: clamp100(wins * 8 + (total > 0 ? (wins / total) * 100 : 0) * 0.8) },
    { key: "podium", icon: "🥉", label: "Podio", value: clamp100(podiums * 4 + (total > 0 ? (podiums / total) * 100 : 0) * 0.4) },
    { key: "consistency", icon: "🎯", label: "Costanza", value: clamp100(top10Rate) },
    { key: "experience", icon: "🧭", label: "Esperienza", value: clamp100(total * 1.5) },
    { key: "adventure", icon: "🗺️", label: "Avventura", value: clamp100(regions.size * 20) },
    { key: "loyalty", icon: "🔥", label: "Fedeltà", value: clamp100(yearList.length * 12) },
  ];

  // Duolingo-style next milestones: closest unlocked-next goals first.
  const goalCandidates: NextGoal[] = [];
  const addGoal = (icon: string, title: string, current: number, target: number) => {
    if (current < target) {
      goalCandidates.push({ icon, title, current, target, progress: Math.round((current / target) * 100) });
    }
  };
  addGoal("🏁", "10 gare", total, 10);
  addGoal("🏁", "50 gare", total, 50);
  addGoal("⭐", "100 gare", total, 100);
  addGoal("🥉", "Primo podio", podiums, 1);
  addGoal("🥉", "5 podi", podiums, 5);
  addGoal("👑", "10 podi", podiums, 10);
  addGoal("🏆", "Prima vittoria", wins, 1);
  addGoal("⚡", "5 vittorie", wins, 5);
  addGoal("🎯", "10 Top 10", top10, 10);
  addGoal("📅", "5 stagioni", yearList.length, 5);
  addGoal("🗓️", "10 stagioni", yearList.length, 10);
  addGoal("🔥", "3 stagioni di fila", bestStreak, 3);
  addGoal("🧭", "3 discipline", discList.length, 3);
  addGoal("🗺️", "5 regioni", regions.size, 5);
  addGoal("📆", "6 mesi dell'anno", months.filter((c) => c > 0).length, 6);
  const nextGoals = goalCandidates.sort((a, b) => b.progress - a.progress || a.target - b.target).slice(0, 4);

  const xp = total * 10 + top10 * 15 + podiums * 25 + wins * 50 + yearList.length * 20 + discList.length * 50 + regions.size * 20;
  let tier = 0;
  for (let i = 0; i < XP_TIERS.length; i++) {
    if (xp >= XP_TIERS[i].min) tier = i;
  }
  const curMin = XP_TIERS[tier].min;
  const next = XP_TIERS[tier + 1] ?? null;
  const progress = next ? Math.max(0, Math.min(100, Math.round(((xp - curMin) / (next.min - curMin)) * 100))) : 100;
  const level: AthleteLevel = {
    index: tier + 1,
    name: XP_TIERS[tier].name,
    xp,
    nextXp: next ? next.min : null,
    progress,
  };

  return {
    total,
    wins,
    podiums,
    seasons: years.size,
    clubs: clubs.size,
    clubHistory,
    disciplines: discList,
    years: yearList,
    bestYear,
    top10,
    top10Rate,
    podiumRate: total > 0 ? Math.round((podiums / total) * 100) : 0,
    winRate: total > 0 ? Math.round((wins / total) * 100) : 0,
    bestPos,
    avgPos: posCount > 0 ? Math.round((posSum / posCount) * 10) / 10 : null,
    bestStreak,
    currentStreak,
    bestPodiumStreak,
    currentPodiumStreak,
    bestTop10Streak,
    bestMonthRecord,
    months,
    favoriteMonth: monthList[0] ?? null,
    regions: regionList,
    favoriteRegion: regionList[0] ?? null,
    favoriteProvince: topCounts(provinces, 1)[0] ?? null,
    classes: classList,
    favoriteClass: classList[0] ?? null,
    firstYear: yearList[0]?.year ?? null,
    lastYear: yearList[yearList.length - 1]?.year ?? null,
    disciplineStats,
    heatmap,
    attributes,
    nextGoals,
    xp,
    level,
  };
}

export function computeAchievements(
  results: AthleteResult[],
  raceById: Map<string, Race>,
  activitiesCount = 0,
): Achievement[] {
  let podiums = 0;
  let wins = 0;
  let top10 = 0;
  for (const r of results) {
    const n = Number(r.pos);
    if (r.pos && Number.isInteger(n) && n >= 1) {
      if (n === 1) wins += 1;
      if (n <= 3) podiums += 1;
      if (n <= 10) top10 += 1;
    }
  }
  const seasons = new Set<string>();
  const disciplines = new Set<string>();
  const regions = new Set<string>();
  const months = new Set<string>();
  for (const r of results) {
    const race = raceById.get(r.raceId);
    if (!race) continue;
    seasons.add(race.date.slice(0, 4));
    months.add(race.date.slice(5, 7));
    if (race.region) regions.add(norm(race.region));
    for (const d of race.disciplines) disciplines.add(d);
  }
  const yearsSorted = Array.from(seasons).map(Number).sort((a, b) => a - b);
  let bestStreak = 0;
  let run = 0;
  let prev = 0;
  for (const num of yearsSorted) {
    run = prev && num === prev + 1 ? run + 1 : 1;
    prev = num;
    if (run > bestStreak) bestStreak = run;
  }
  return [
    { id: "first", icon: "🏁", title: "Prima gara", desc: "Primo risultato pubblicato", unlocked: results.length >= 1 },
    { id: "podium", icon: "🥉", title: "Primo podio", desc: "Almeno un posto nei primi 3", unlocked: podiums >= 1 },
    { id: "win", icon: "🏆", title: "Prima vittoria", desc: "Primo posto in categoria", unlocked: wins >= 1 },
    { id: "ten", icon: "🔟", title: "10 gare", desc: "Dieci risultati in classifica", unlocked: results.length >= 10 },
    { id: "top10", icon: "🎯", title: "Top 10", desc: "Dieci piazzamenti nei primi 10", unlocked: top10 >= 10 },
    { id: "podiums5", icon: "🥇", title: "5 podi", desc: "Cinque piazzamenti nei primi 3", unlocked: podiums >= 5 },
    { id: "podiums10", icon: "👑", title: "10 podi", desc: "Dieci piazzamenti nei primi 3", unlocked: podiums >= 10 },
    { id: "wins5", icon: "⚡", title: "5 vittorie", desc: "Cinque primi posti in categoria", unlocked: wins >= 5 },
    { id: "fifty", icon: "⭐", title: "50 gare", desc: "Cinquanta risultati in classifica", unlocked: results.length >= 50 },
    { id: "hundred", icon: "💯", title: "100 gare", desc: "Cento risultati in classifica", unlocked: results.length >= 100 },
    { id: "seasons5", icon: "📅", title: "5 stagioni", desc: "Gare in cinque anni diversi", unlocked: seasons.size >= 5 },
    { id: "seasons10", icon: "🗓️", title: "10 stagioni", desc: "Gare in dieci anni diversi", unlocked: seasons.size >= 10 },
    { id: "streak3", icon: "🔥", title: "3 stagioni di fila", desc: "Gare per tre anni consecutivi", unlocked: bestStreak >= 3 },
    { id: "disc3", icon: "🧭", title: "3 discipline", desc: "Gare in tre discipline diverse", unlocked: disciplines.size >= 3 },
    { id: "regions5", icon: "🗺️", title: "5 regioni", desc: "Gare in cinque regioni diverse", unlocked: regions.size >= 5 },
    { id: "months6", icon: "📆", title: "6 mesi", desc: "Gare in sei mesi dell'anno diversi", unlocked: months.size >= 6 },
    { id: "gpx1", icon: "🛰️", title: "Esploratore GPS", desc: "Almeno una traccia GPX importata", unlocked: activitiesCount >= 1 },
  ];
}

export type RankingYearInfo = { rows: number; races: number };
export type Rankings = { built: string; years: Record<string, RankingYearInfo> };
/** [raceId, class, pos, athlete, club, time] */
export type RankingRow = [string, string, string, string, string, string];

export type FisoRankingRow = { pos: number; name: string; club: string; points: number };
export type FisoCategory = { code: string; rows: FisoRankingRow[] };
export type FisoClassification = {
  kind: "athletes" | "clubs";
  type: string;
  disc: string;
  label: string;
  url: string;
  categories: FisoCategory[];
};
export type FisoYear = { athletes: FisoClassification[]; clubs: FisoClassification[] };
export type FisoRankings = { built: string; source: string; years: Record<string, FisoYear> };

let fisoPromise: Promise<FisoRankings | null> | null = null;

/** Official FISO rankings scraped by scripts/build_fiso_rankings.py. */
export function loadFisoRankings(): Promise<FisoRankings | null> {
  if (fisoPromise) return fisoPromise;
  fisoPromise = (async () => {
    try {
      const res = await fetch("/rankings/fiso.json.gz");
      if (!res.ok) return null;
      const data = await decodeGzJson(res);
      if (!data || typeof data !== "object") return null;
      return data as FisoRankings;
    } catch {
      fisoPromise = null;
      return null;
    }
  })();
  return fisoPromise;
}

export function parseTimeSeconds(time: string): number | null {
  const t = (time || "").trim();
  if (!t) return null;
  const parts = t.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  let seconds: number;
  if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  else if (parts.length === 2) seconds = parts[0] * 60 + parts[1];
  else return null;
  return seconds > 0 ? seconds : null;
}

export function formatTimeSeconds(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

let rankingsPromise: Promise<Rankings | null> | null = null;

/** Season rankings index precomputed by scripts/build_rankings.py. */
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

const rankingYearCache = new Map<string, Promise<RankingRow[] | null>>();

/** Result rows of one season, used to build filtered rankings in the app. */
export function loadRankingYear(year: string): Promise<RankingRow[] | null> {
  const cached = rankingYearCache.get(year);
  if (cached) return cached;
  const p = (async () => {
    try {
      const res = await fetch(`/rankings/year-${year}.json.gz`);
      if (!res.ok) return null;
      const data = await decodeGzJson(res);
      if (!Array.isArray(data)) return null;
      return data as RankingRow[];
    } catch {
      rankingYearCache.delete(year);
      return null;
    }
  })();
  rankingYearCache.set(year, p);
  return p;
}

export function normalizeClass(cls: string) {
  return cls.trim().toUpperCase().replace(/\s+/g, " ");
}

const CLASS_ORDER: Record<string, number> = {
  ESO: 1,
  ES1: 2,
  ES2: 3,
  ES3: 4,
  ES4: 5,
  ESL: 6,
  ME: 10,
  WE: 11,
  MA: 12,
  WA: 13,
  MB: 14,
  WB: 15,
  MC: 16,
  WC: 17,
  MK: 18,
  WK: 19,
  BIANCO: 500,
  GIALLO: 501,
  ROSSO: 502,
  VERDE: 503,
  NERO: 504,
  AZZURRO: 505,
  VIOLA: 506,
  ARANCIONE: 507,
  SCU: 600,
  SC1: 601,
  SC2: 602,
  SC3: 603,
  DIR: 700,
  DIR1: 701,
  DIR2: 702,
  DIR3: 703,
  OPE: 800,
  OPL: 801,
  OPA: 802,
  OPB: 803,
  OPC: 804,
  OPD: 805,
  PRL: 810,
  ROD: 900,
};

export function classSortOrder(cls: string) {
  const c = normalizeClass(cls);
  if (c in CLASS_ORDER) return CLASS_ORDER[c];
  const m = /^([MW])(\d+)$/.exec(c);
  if (m) return 100 + Number(m[2]) * 2 + (m[1] === "W" ? 1 : 0);
  return 950;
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
