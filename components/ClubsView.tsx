"use client";

import { useEffect, useMemo, useState } from "react";
import type { Race } from "@/lib/types";
import { DISCIPLINES, LEVELS, formatDateShort } from "@/lib/format";
import {
  athleteKey,
  classSortOrder,
  formatTimeSeconds,
  getClubGroups,
  initials,
  isPodium,
  loadFisoRankings,
  loadRankingYear,
  loadRankings,
  norm,
  normalizeClass,
  parseTimeSeconds,
  posLabel,
  sameAthlete,
  type AthleteIdentity,
  type AthleteResult,
  type ClubGroup,
  type FisoClassification,
  type FisoRankings,
  type RankingRow,
  type Rankings,
} from "@/lib/athlete";

type Props = {
  query: string;
  onQueryChange: (q: string) => void;
  raceById: Map<string, Race>;
  following: AthleteIdentity[];
  followingClubs: string[];
  myClub?: string;
  onToggleFollow: (a: AthleteIdentity) => void;
  onToggleFollowClub: (club: string) => void;
  onOpenAthlete: (a: AthleteIdentity) => void;
  onOpenRace: (id: string) => void;
  onShare: (text: string, url: string) => void;
};

type AthleteAgg = {
  identity: AthleteIdentity;
  count: number;
  podiums: number;
  wins: number;
  latestRaceId: string;
};

type RankAthleteAgg = {
  name: string;
  club: string;
  races: number;
  wins: number;
  podiums: number;
  top10: number;
  bestPos: number | null;
  bestTime: number | null;
  bestPct: number | null;
};

type RankClubAgg = {
  club: string;
  races: number;
  wins: number;
  podiums: number;
  top10: number;
  athletes: number;
};

function athleteMetric(a: RankAthleteAgg, sort: string): { value: string; unit: string } {
  if (sort === "podiums") return { value: String(a.podiums), unit: "podi" };
  if (sort === "top10") return { value: String(a.top10), unit: "top 10" };
  if (sort === "races") return { value: String(a.races), unit: "gare" };
  if (sort === "bestPos") return { value: a.bestPos != null ? `${a.bestPos}°` : "—", unit: "miglior" };
  if (sort === "bestTime") return { value: formatTimeSeconds(a.bestTime), unit: "miglior tempo" };
  if (sort === "bestPct") return { value: a.bestPct != null ? `${a.bestPct.toFixed(0)}%` : "—", unit: "del vincitore" };
  return { value: String(a.wins), unit: "vittorie" };
}

function clubMetric(c: RankClubAgg, sort: string): { value: string; unit: string } {
  if (sort === "podiums") return { value: String(c.podiums), unit: "podi" };
  if (sort === "top10") return { value: String(c.top10), unit: "top 10" };
  if (sort === "races") return { value: String(c.races), unit: "gare" };
  if (sort === "athletes") return { value: String(c.athletes), unit: "atleti" };
  return { value: String(c.wins), unit: "vittorie" };
}

function fisoClassKey(c: FisoClassification) {
  return `${c.type}|${c.disc}`;
}

export default function ClubsView({
  query,
  onQueryChange,
  raceById,
  following,
  followingClubs,
  myClub,
  onToggleFollow,
  onToggleFollowClub,
  onOpenAthlete,
  onOpenRace,
  onShare,
}: Props) {
  const [groups, setGroups] = useState<ClubGroup[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const [selectedClub, setSelectedClub] = useState("");
  const [searchedFor, setSearchedFor] = useState("");
  const [shown, setShown] = useState(20);

  // Rankings: official FISO rankings + race statistics (no invented points)
  const [mode, setMode] = useState<"search" | "rank">("search");
  const [rankSource, setRankSource] = useState<"fiso" | "stats">("fiso");
  const [rankKind, setRankKind] = useState<"clubs" | "athletes">("clubs");

  // Official FISO rankings from public/rankings/fiso.json.gz
  const [fiso, setFiso] = useState<FisoRankings | null>(null);
  const [fisoLoaded, setFisoLoaded] = useState(false);
  const [fisoYear, setFisoYear] = useState("");
  const [fisoKey, setFisoKey] = useState("");
  const [fisoCat, setFisoCat] = useState("");
  const [fisoClub, setFisoClub] = useState("");
  const [fisoShown, setFisoShown] = useState(50);

  // Race statistics from public/rankings/ (metadata + one file per year)
  const [rankings, setRankings] = useState<Rankings | null>(null);
  const [rankLoaded, setRankLoaded] = useState(false);
  const [rankYear, setRankYear] = useState("");
  const [rankClass, setRankClass] = useState("");
  const [rankDisc, setRankDisc] = useState("");
  const [rankRegion, setRankRegion] = useState("");
  const [rankLevel, setRankLevel] = useState("");
  const [rankType, setRankType] = useState("");
  const [rankClub, setRankClub] = useState("");
  const [rankMin, setRankMin] = useState("1");
  const [rankSort, setRankSort] = useState("wins");
  const [rankShown, setRankShown] = useState(30);
  const [yearRows, setYearRows] = useState<RankingRow[] | null>(null);
  const [yearLoading, setYearLoading] = useState(false);
  const [yearFailed, setYearFailed] = useState(false);

  useEffect(() => {
    if (mode !== "rank" || rankSource !== "fiso" || fisoLoaded) return;
    let alive = true;
    loadFisoRankings().then((data) => {
      if (!alive) return;
      setFiso(data);
      setFisoLoaded(true);
      if (data) {
        const years = Object.keys(data.years).sort((a, b) => b.localeCompare(a));
        setFisoYear((cur) => cur || years[0] || "");
      }
    });
    return () => {
      alive = false;
    };
  }, [mode, rankSource, fisoLoaded]);

  useEffect(() => {
    if (mode !== "rank" || rankSource !== "stats" || rankLoaded) return;
    let alive = true;
    loadRankings().then((data) => {
      if (!alive) return;
      setRankings(data);
      setRankLoaded(true);
      if (data) {
        const years = Object.keys(data.years).sort((a, b) => b.localeCompare(a));
        setRankYear((cur) => cur || years[0] || "");
      }
    });
    return () => {
      alive = false;
    };
  }, [mode, rankSource, rankLoaded]);

  useEffect(() => {
    if (mode !== "rank" || rankSource !== "stats" || !rankings || !rankYear) return;
    let alive = true;
    setYearLoading(true);
    setYearFailed(false);
    setYearRows(null);
    loadRankingYear(rankYear).then((rows) => {
      if (!alive) return;
      setYearRows(rows);
      setYearFailed(rows === null);
      setYearLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [mode, rankSource, rankings, rankYear]);

  useEffect(() => {
    setFisoShown(50);
  }, [fisoYear, rankKind, fisoKey, fisoCat, fisoClub]);

  useEffect(() => {
    setRankShown(30);
  }, [rankYear, rankKind, rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub, rankMin, rankSort]);

  const fisoYears = useMemo(
    () => (fiso ? Object.keys(fiso.years).sort((a, b) => b.localeCompare(a)) : []),
    [fiso],
  );
  const fisoYearData = fiso && fisoYear ? fiso.years[fisoYear] : null;
  const fisoList = fisoYearData ? fisoYearData[rankKind] : [];
  const fisoKeyVal = fisoList.some((c) => fisoClassKey(c) === fisoKey)
    ? fisoKey
    : fisoList.find((c) => c.disc === "CO")
      ? fisoClassKey(fisoList.find((c) => c.disc === "CO") as FisoClassification)
      : fisoList[0]
        ? fisoClassKey(fisoList[0])
        : "";
  const fisoActive = fisoList.find((c) => fisoClassKey(c) === fisoKeyVal) ?? null;
  const fisoCategories = fisoActive?.categories ?? [];
  const fisoCatVal = fisoCategories.some((c) => c.code === fisoCat)
    ? fisoCat
    : (fisoCategories.find((c) => ["GENERALE", "ME", "M"].includes(c.code))?.code ??
        fisoCategories[0]?.code ??
        "");
  const fisoActiveCat = fisoCategories.find((c) => c.code === fisoCatVal) ?? null;
  const fisoRows = useMemo(() => {
    if (!fisoActiveCat) return [];
    const nClub = norm(fisoClub.trim());
    if (!nClub) return fisoActiveCat.rows;
    return fisoActiveCat.rows.filter((r) => norm(r.name).includes(nClub) || norm(r.club).includes(nClub));
  }, [fisoActiveCat, fisoClub]);

  const rankYears = useMemo(
    () => (rankings ? Object.keys(rankings.years).sort((a, b) => b.localeCompare(a)) : []),
    [rankings],
  );

  // Filter options available in the selected season.
  const rankOptions = useMemo(() => {
    const classes = new Map<string, number>();
    const regions = new Set<string>();
    if (yearRows) {
      for (const row of yearRows) {
        const cls = normalizeClass(row[1]);
        classes.set(cls, (classes.get(cls) ?? 0) + 1);
        const race = raceById.get(row[0]);
        if (race?.region) regions.add(race.region);
      }
    }
    return {
      classes: Array.from(classes.entries()).sort(
        (a, b) => classSortOrder(a[0]) - classSortOrder(b[0]) || a[0].localeCompare(b[0], "it"),
      ),
      regions: Array.from(regions).sort((a, b) => a.localeCompare(b, "it")),
    };
  }, [yearRows, raceById]);

  const rankResult = useMemo(() => {
    if (!yearRows) return null;
    const nClub = norm(rankClub.trim());
    const minGames = Math.max(1, Number(rankMin) || 1);
    const athletesMap = new Map<string, RankAthleteAgg>();
    const clubsMap = new Map<string, RankClubAgg & { athleteKeys: Set<string> }>();
    const raceIds = new Set<string>();
    let matchedRows = 0;

    // Fastest time per race and class, used for the gap to the winner.
    // Time stats ignore relays and Trail-O (times there are penalties or legs).
    const fastest = new Map<string, number>();
    for (const row of yearRows) {
      const [rid, clsRaw, pos, , , timeRaw] = row;
      if (!/^\d+$/.test(pos)) continue;
      const race = raceById.get(rid);
      if (!race || race.relay) continue;
      if (race.disciplines.length === 1 && race.disciplines[0] === "TRAIL-O") continue;
      const t = parseTimeSeconds(timeRaw);
      if (t == null) continue;
      const key = `${rid}|${normalizeClass(clsRaw)}`;
      const cur = fastest.get(key);
      if (cur == null || t < cur) fastest.set(key, t);
    }

    for (const row of yearRows) {
      const [rid, clsRaw, pos, name, club, timeRaw] = row;
      if (rankClass && normalizeClass(clsRaw) !== rankClass) continue;
      const race = raceById.get(rid);
      if (!race) continue;
      if (rankDisc && !race.disciplines.includes(rankDisc)) continue;
      if (rankRegion && race.region !== rankRegion) continue;
      if (rankLevel && race.level !== rankLevel) continue;
      if (rankType === "ind" && race.relay) continue;
      if (rankType === "relay" && !race.relay) continue;
      if (rankType === "school" && !race.school) continue;
      const clubNorm = norm(club);
      if (nClub && !clubNorm.includes(nClub)) continue;
      // Only classified results (numeric position) count in the statistics.
      if (!/^\d+$/.test(pos)) continue;
      const n = Number(pos);
      if (!Number.isInteger(n) || n < 1) continue;
      matchedRows += 1;
      raceIds.add(rid);
      const useTime = !race.relay && !(race.disciplines.length === 1 && race.disciplines[0] === "TRAIL-O");
      const rawTime = useTime ? parseTimeSeconds(timeRaw) : null;
      const keyTime = `${rid}|${normalizeClass(clsRaw)}`;
      const fastestSec = rawTime != null ? fastest.get(keyTime) : null;
      const tSec = rawTime != null && fastestSec != null ? rawTime : null;
      const pct = rawTime != null && fastestSec ? (rawTime / fastestSec) * 100 : null;
      const win = n === 1 ? 1 : 0;
      const podium = n <= 3 ? 1 : 0;
      const top10 = n <= 10 ? 1 : 0;
      const ak = `${norm(name)}|${clubNorm}`;
      let a = athletesMap.get(ak);
      if (!a) {
        a = {
          name,
          club,
          races: 0,
          wins: 0,
          podiums: 0,
          top10: 0,
          bestPos: null,
          bestTime: null,
          bestPct: null,
        };
        athletesMap.set(ak, a);
      }
      a.races += 1;
      a.wins += win;
      a.podiums += podium;
      a.top10 += top10;
      if (a.bestPos == null || n < a.bestPos) a.bestPos = n;
      if (tSec != null && (a.bestTime == null || tSec < a.bestTime)) a.bestTime = tSec;
      if (pct != null && (a.bestPct == null || pct < a.bestPct)) a.bestPct = pct;
      let c = clubsMap.get(clubNorm);
      if (!c) {
        c = { club, races: 0, wins: 0, podiums: 0, top10: 0, athletes: 0, athleteKeys: new Set() };
        clubsMap.set(clubNorm, c);
      }
      c.races += 1;
      c.wins += win;
      c.podiums += podium;
      c.top10 += top10;
      c.athleteKeys.add(ak);
    }
    const athletes = Array.from(athletesMap.values()).filter((a) => a.races >= minGames);
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "it");
    const low = (x: number | null, y: number | null) => (x ?? Infinity) - (y ?? Infinity);
    if (rankSort === "podiums") {
      athletes.sort((a, b) => b.podiums - a.podiums || b.wins - a.wins || b.top10 - a.top10 || b.races - a.races || byName(a, b));
    } else if (rankSort === "top10") {
      athletes.sort((a, b) => b.top10 - a.top10 || b.wins - a.wins || b.podiums - a.podiums || b.races - a.races || byName(a, b));
    } else if (rankSort === "races") {
      athletes.sort((a, b) => b.races - a.races || b.wins - a.wins || b.podiums - a.podiums || byName(a, b));
    } else if (rankSort === "bestPos") {
      athletes.sort((a, b) => low(a.bestPos, b.bestPos) || b.wins - a.wins || b.podiums - a.podiums || byName(a, b));
    } else if (rankSort === "bestTime") {
      athletes.sort((a, b) => low(a.bestTime, b.bestTime) || b.wins - a.wins || b.podiums - a.podiums || byName(a, b));
    } else if (rankSort === "bestPct") {
      athletes.sort((a, b) => low(a.bestPct, b.bestPct) || b.wins - a.wins || b.podiums - a.podiums || byName(a, b));
    } else {
      athletes.sort((a, b) => b.wins - a.wins || b.podiums - a.podiums || b.top10 - a.top10 || b.races - a.races || byName(a, b));
    }
    const clubs = Array.from(clubsMap.values()).map(({ athleteKeys, ...c }) => ({
      ...c,
      athletes: athleteKeys.size,
    }));
    const byClub = (a: { club: string }, b: { club: string }) => a.club.localeCompare(b.club, "it");
    if (rankSort === "podiums") {
      clubs.sort((a, b) => b.podiums - a.podiums || b.wins - a.wins || b.top10 - a.top10 || b.races - a.races || byClub(a, b));
    } else if (rankSort === "top10") {
      clubs.sort((a, b) => b.top10 - a.top10 || b.wins - a.wins || b.podiums - a.podiums || b.races - a.races || byClub(a, b));
    } else if (rankSort === "races") {
      clubs.sort((a, b) => b.races - a.races || b.wins - a.wins || b.podiums - a.podiums || byClub(a, b));
    } else if (rankSort === "athletes") {
      clubs.sort((a, b) => b.athletes - a.athletes || b.wins - a.wins || b.podiums - a.podiums || byClub(a, b));
    } else {
      clubs.sort((a, b) => b.wins - a.wins || b.podiums - a.podiums || b.top10 - a.top10 || b.races - a.races || byClub(a, b));
    }
    return { athletes, clubs, totalRows: matchedRows, raceCount: raceIds.size };
  }, [yearRows, raceById, rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub, rankMin, rankSort]);

  const activeRankFilters =
    [rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub.trim()].filter(Boolean).length +
    (rankKind === "athletes" && rankMin !== "1" ? 1 : 0) +
    (rankSort !== "wins" ? 1 : 0);

  const resetRankFilters = () => {
    setRankClass("");
    setRankDisc("");
    setRankRegion("");
    setRankLevel("");
    setRankType("");
    setRankClub("");
    setRankMin("1");
    setRankSort("wins");
  };

  const switchRankKind = (k: "clubs" | "athletes") => {
    setRankKind(k);
    setFisoKey("");
    setFisoCat("");
    if (k === "clubs" && ["bestPos", "bestTime", "bestPct"].includes(rankSort)) setRankSort("wins");
    if (k === "athletes" && rankSort === "athletes") setRankSort("wins");
  };

  const nq = norm(query.trim());

  useEffect(() => {
    if (nq.length < 3) {
      setGroups(null);
      setLoading(false);
      setMissing(false);
      setSearchedFor("");
      return;
    }
    let alive = true;
    setLoading(true);
    setMissing(false);
    const timer = window.setTimeout(() => {
      getClubGroups(nq)
        .then((rows) => {
          if (!alive) return;
          if (rows === null) {
            setMissing(true);
            setGroups([]);
          } else {
            setGroups(rows);
            setSelectedClub(rows[0]?.club ?? "");
          }
          setSearchedFor(nq);
          setShown(20);
          setLoading(false);
        })
        .catch(() => {
          if (!alive) return;
          setMissing(true);
          setGroups([]);
          setLoading(false);
        });
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [nq]);

  const selected = useMemo(() => {
    if (!groups || groups.length === 0) return null;
    if (!selectedClub) return groups[0];
    return groups.find((g) => norm(g.club) === norm(selectedClub)) ?? groups[0];
  }, [groups, selectedClub]);

  const agg = useMemo(() => {
    if (!selected) return null;
    const rows = selected.rows;
    const map = new Map<string, AthleteAgg>();
    let podiums = 0;
    let wins = 0;
    const sorted = [...rows].sort((a, b) => {
      const da = raceById.get(a.raceId)?.date ?? "";
      const db = raceById.get(b.raceId)?.date ?? "";
      return db.localeCompare(da);
    });
    for (const r of rows) {
      const k = athleteKey(r.name, r.club);
      let a = map.get(k);
      if (!a) {
        a = { identity: { name: r.name, club: r.club }, count: 0, podiums: 0, wins: 0, latestRaceId: r.raceId };
        map.set(k, a);
      }
      a.count += 1;
      const n = Number(r.pos);
      if (r.pos && Number.isInteger(n) && n >= 1) {
        if (n === 1) {
          a.wins += 1;
          wins += 1;
        }
        if (n <= 3) {
          a.podiums += 1;
          podiums += 1;
        }
      }
      if (raceById.get(r.raceId)?.date) {
        const latest = raceById.get(a.latestRaceId)?.date ?? "";
        if ((raceById.get(r.raceId)?.date ?? "") > latest) a.latestRaceId = r.raceId;
      }
    }
    const athletes = Array.from(map.values()).sort(
      (a, b) =>
        b.podiums - a.podiums ||
        b.wins - a.wins ||
        b.count - a.count ||
        a.identity.name.localeCompare(b.identity.name, "it"),
    );
    return { rows, sorted, athletes, podiums, wins };
  }, [selected, raceById]);

  const followed = selected ? followingClubs.some((c) => norm(c) === norm(selected.club)) : false;

  const shareClub = (g: ClubGroup) => {
    const base = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
    onShare(
      `Guarda ${g.club} su OriCal`,
      `${base}?tab=club&societa=${encodeURIComponent(g.club)}`,
    );
  };

  const shortcutClubs = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (c: string | undefined) => {
      if (!c) return;
      const k = norm(c);
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push(c);
    };
    if (myClub) add(myClub);
    for (const c of followingClubs) add(c);
    return out;
  }, [myClub, followingClubs]);

  return (
    <div className="page-scroll">
      <div className="page-inner club-page">
        <div className="page-head">
          <h2>Società</h2>
          <p>Trova la tua società o guarda le classifiche della stagione.</p>
        </div>

        <div className="segmented mode-switch" role="group" aria-label="Società o classifiche">
          <button
            type="button"
            className={mode === "search" ? "active" : ""}
            aria-pressed={mode === "search"}
            onClick={() => setMode("search")}
          >
            Cerca società
          </button>
          <button
            type="button"
            className={mode === "rank" ? "active" : ""}
            aria-pressed={mode === "rank"}
            onClick={() => setMode("rank")}
          >
            Classifiche
          </button>
        </div>

        {mode === "rank" && (
          <div className="segmented slim rank-source" role="group" aria-label="Fonte classifica">
            <button
              type="button"
              className={rankSource === "fiso" ? "active" : ""}
              aria-pressed={rankSource === "fiso"}
              onClick={() => setRankSource("fiso")}
            >
              FISO ufficiali
            </button>
            <button
              type="button"
              className={rankSource === "stats" ? "active" : ""}
              aria-pressed={rankSource === "stats"}
              onClick={() => setRankSource("stats")}
            >
              Statistiche gare
            </button>
          </div>
        )}

        {mode === "rank" && rankSource === "fiso" && (
          <div className="card rank-card">
            <div className="card-head">
              <h3>Classifiche FISO {fisoYear}</h3>
              <select
                className="rank-year"
                value={fisoYear}
                onChange={(e) => {
                  setFisoYear(e.target.value);
                  setFisoKey("");
                  setFisoCat("");
                }}
                aria-label="Anno classifica FISO"
                disabled={fisoYears.length === 0}
              >
                {fisoYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="segmented slim rank-kind" role="group" aria-label="Tipo di classifica FISO">
              <button
                type="button"
                className={rankKind === "clubs" ? "active" : ""}
                onClick={() => switchRankKind("clubs")}
              >
                Società
              </button>
              <button
                type="button"
                className={rankKind === "athletes" ? "active" : ""}
                onClick={() => switchRankKind("athletes")}
              >
                Atleti
              </button>
            </div>
            {!fisoLoaded && (
              <div className="results-loading">
                <span className="spinner" /> Carico le classifiche FISO…
              </div>
            )}
            {fisoLoaded && !fiso && (
              <p className="results-empty">Classifiche FISO non disponibili. Riprova più tardi.</p>
            )}
            {fiso && fisoList.length === 0 && (
              <p className="results-empty">Nessuna classifica FISO per il {fisoYear}.</p>
            )}
            {fisoActive && fisoActiveCat && (
              <>
                <div className="rank-filters">
                  <label className="rank-filter rank-filter-wide">
                    <span>Classifica ufficiale</span>
                    <select
                      value={fisoKeyVal}
                      onChange={(e) => {
                        setFisoKey(e.target.value);
                        setFisoCat("");
                      }}
                      aria-label="Classifica FISO"
                    >
                      {fisoList.map((c) => (
                        <option key={fisoClassKey(c)} value={fisoClassKey(c)}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="rank-filter">
                    <span>{rankKind === "clubs" ? "Settore" : "Categoria"}</span>
                    <select
                      value={fisoCatVal}
                      onChange={(e) => setFisoCat(e.target.value)}
                      aria-label={rankKind === "clubs" ? "Settore FISO" : "Categoria FISO"}
                    >
                      {fisoCategories.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="rank-filter">
                    <span>Società</span>
                    <input
                      type="search"
                      className="retro-input"
                      value={fisoClub}
                      onChange={(e) => setFisoClub(e.target.value)}
                      placeholder="Filtra società"
                      aria-label="Filtra società FISO"
                    />
                  </label>
                </div>
                <p className="rank-summary">
                  {fisoRows.length} classificati · {fisoActiveCat.code}
                </p>
                <div className="rank-list">
                  {fisoRows.length === 0 && (
                    <p className="results-empty">Nessun risultato con questi filtri.</p>
                  )}
                  {fisoRows.slice(0, fisoShown).map((r, idx) => (
                    <button
                      type="button"
                      className="rank-row"
                      key={`${r.pos}-${r.name}-${idx}`}
                      onClick={() => {
                        if (rankKind === "athletes") {
                          if (r.club) onOpenAthlete({ name: r.name, club: r.club });
                        } else {
                          setMode("search");
                          onQueryChange(r.name);
                        }
                      }}
                    >
                      <span className={`rank-num${r.pos <= 3 ? " top" : ""}`}>{r.pos}</span>
                      <span className="rank-info">
                        <span className="rank-name">{r.name}</span>
                        {rankKind === "athletes" && r.club && <span className="rank-sub">{r.club}</span>}
                      </span>
                      <span className="rank-points">
                        <b>{r.points.toLocaleString("it-IT", { maximumFractionDigits: 1 })}</b>
                        <small>punti FISO</small>
                      </span>
                    </button>
                  ))}
                </div>
                {fisoRows.length > fisoShown && (
                  <button
                    type="button"
                    className="btn-outline block rank-more"
                    onClick={() => setFisoShown((v) => v + 100)}
                  >
                    Mostra altri ({fisoRows.length - fisoShown})
                  </button>
                )}
              </>
            )}
            <p className="hint">
              Classifiche nazionali ufficiali FISO · {fisoActive?.label ?? "FISO"}
              {fiso?.built ? ` · aggiornate ${formatDateShort(fiso.built)}` : ""}. Punti e posizioni sono quelli
              pubblicati da FISO.{" "}
              {fisoActive?.url && (
                <a href={fisoActive.url} target="_blank" rel="noreferrer" className="rank-fiso-link">
                  Apri su fiso.it ↗
                </a>
              )}
            </p>
          </div>
        )}

        {mode === "rank" && rankSource === "stats" && (
          <div className="card rank-card">
            <div className="card-head">
              <h3>Statistiche gare {rankYear}</h3>
              <select
                className="rank-year"
                value={rankYear}
                onChange={(e) => {
                  setRankYear(e.target.value);
                  setRankClass("");
                }}
                aria-label="Anno delle statistiche"
              >
                {rankYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="segmented slim rank-kind" role="group" aria-label="Tipo di statistica">
              <button
                type="button"
                className={rankKind === "clubs" ? "active" : ""}
                onClick={() => switchRankKind("clubs")}
              >
                Società
              </button>
              <button
                type="button"
                className={rankKind === "athletes" ? "active" : ""}
                onClick={() => switchRankKind("athletes")}
              >
                Atleti
              </button>
            </div>
            <div className="rank-filters-head">
              <span className="info-label">Filtri</span>
              {activeRankFilters > 0 && (
                <button type="button" className="rank-reset" onClick={resetRankFilters}>
                  Azzera filtri ({activeRankFilters})
                </button>
              )}
            </div>
            <div className="rank-filters">
              <label className="rank-filter">
                <span>Categoria</span>
                <select
                  value={rankClass}
                  onChange={(e) => setRankClass(e.target.value)}
                  aria-label="Categoria"
                  disabled={!yearRows}
                >
                  <option value="">Tutte le categorie</option>
                  {rankOptions.classes.map(([cls, count]) => (
                    <option key={cls} value={cls}>
                      {cls} ({count})
                    </option>
                  ))}
                </select>
              </label>
              <label className="rank-filter">
                <span>Disciplina</span>
                <select
                  value={rankDisc}
                  onChange={(e) => setRankDisc(e.target.value)}
                  aria-label="Disciplina"
                  disabled={!yearRows}
                >
                  <option value="">Tutte le discipline</option>
                  {DISCIPLINES.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rank-filter">
                <span>Regione</span>
                <select
                  value={rankRegion}
                  onChange={(e) => setRankRegion(e.target.value)}
                  aria-label="Regione"
                  disabled={!yearRows}
                >
                  <option value="">Tutte le regioni</option>
                  {rankOptions.regions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rank-filter">
                <span>Livello gara</span>
                <select
                  value={rankLevel}
                  onChange={(e) => setRankLevel(e.target.value)}
                  aria-label="Livello gara"
                  disabled={!yearRows}
                >
                  <option value="">Tutti i livelli</option>
                  {LEVELS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="rank-filter">
                <span>Tipo gara</span>
                <select
                  value={rankType}
                  onChange={(e) => setRankType(e.target.value)}
                  aria-label="Tipo gara"
                  disabled={!yearRows}
                >
                  <option value="">Tutte le gare</option>
                  <option value="ind">Individuali</option>
                  <option value="relay">Staffette</option>
                  <option value="school">Scuole</option>
                </select>
              </label>
              <label className="rank-filter">
                <span>Ordina per</span>
                <select
                  value={rankSort}
                  onChange={(e) => setRankSort(e.target.value)}
                  aria-label="Ordina per"
                >
                  <option value="wins">Vittorie</option>
                  <option value="podiums">Podi</option>
                  <option value="top10">Top 10</option>
                  <option value="races">Gare</option>
                  {rankKind === "athletes" && (
                    <>
                      <option value="bestPos">Miglior piazzamento</option>
                      <option value="bestTime">Miglior tempo</option>
                      <option value="bestPct">Miglior % dal vincitore</option>
                    </>
                  )}
                  {rankKind === "clubs" && <option value="athletes">Atleti</option>}
                </select>
              </label>
              {rankKind === "athletes" && (
                <label className="rank-filter">
                  <span>Min. gare</span>
                  <select
                    value={rankMin}
                    onChange={(e) => setRankMin(e.target.value)}
                    aria-label="Minimo gare"
                    disabled={!yearRows}
                  >
                    <option value="1">Tutte</option>
                    <option value="3">Almeno 3</option>
                    <option value="5">Almeno 5</option>
                    <option value="10">Almeno 10</option>
                  </select>
                </label>
              )}
              <label className="rank-filter rank-filter-wide">
                <span>Società</span>
                <input
                  type="search"
                  className="retro-input"
                  value={rankClub}
                  onChange={(e) => setRankClub(e.target.value)}
                  placeholder="Cerca una società (es. Valtellina)"
                  aria-label="Filtra per società"
                  disabled={!yearRows}
                />
              </label>
            </div>
            {!rankLoaded && (
              <div className="results-loading">
                <span className="spinner" /> Carico le statistiche…
              </div>
            )}
            {rankLoaded && !rankings && (
              <p className="results-empty">Statistiche non disponibili. Riprova più tardi.</p>
            )}
            {rankings && yearLoading && (
              <div className="results-loading">
                <span className="spinner" /> Carico i risultati {rankYear}…
              </div>
            )}
            {rankings && !yearLoading && yearFailed && (
              <p className="results-empty">Risultati {rankYear} non disponibili. Riprova più tardi.</p>
            )}
            {rankings && !yearLoading && yearRows && rankResult && (
              <>
                <p className="rank-summary">
                  {rankResult.totalRows.toLocaleString("it-IT")} risultati · {rankResult.raceCount} gare ·{" "}
                  {rankKind === "clubs"
                    ? `${rankResult.clubs.length} società`
                    : `${rankResult.athletes.length} atleti`}
                </p>
                {rankKind === "clubs" && (
                  <div className="rank-list">
                    {rankResult.clubs.length === 0 && (
                      <p className="results-empty">Nessuna società con questi filtri.</p>
                    )}
                    {rankResult.clubs.slice(0, rankShown).map((c, i) => {
                      const m = clubMetric(c, rankSort);
                      return (
                        <button
                          type="button"
                          className="rank-row"
                          key={c.club}
                          onClick={() => {
                            setMode("search");
                            onQueryChange(c.club);
                          }}
                        >
                          <span className={`rank-num${i < 3 ? " top" : ""}`}>{i + 1}</span>
                          <span className="rank-info">
                            <span className="rank-name">{c.club}</span>
                            <span className="rank-sub">{c.athletes} atleti · {c.races} gare</span>
                            <span className="rank-sub rank-sub-stats">
                              {c.wins}V · {c.podiums}P · top10 {c.top10}
                            </span>
                          </span>
                          <span className="rank-points">
                            <b>{m.value}</b>
                            <small>{m.unit}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {rankKind === "athletes" && (
                  <div className="rank-list">
                    {rankResult.athletes.length === 0 && (
                      <p className="results-empty">Nessun atleta con questi filtri.</p>
                    )}
                    {rankResult.athletes.slice(0, rankShown).map((a, i) => {
                      const m = athleteMetric(a, rankSort);
                      return (
                        <button
                          type="button"
                          className="rank-row"
                          key={`${a.name}-${a.club}`}
                          onClick={() => onOpenAthlete({ name: a.name, club: a.club })}
                        >
                          <span className={`rank-num${i < 3 ? " top" : ""}`}>{i + 1}</span>
                          <span className="rank-info">
                            <span className="rank-name">{a.name}</span>
                            <span className="rank-sub">{a.club}</span>
                            <span className="rank-sub rank-sub-stats">
                              {a.races} gare · {a.wins}V · {a.podiums}P · top10 {a.top10}
                              {a.bestPos != null ? ` · miglior ${a.bestPos}°` : ""}
                              {a.bestTime != null ? ` · ⏱ ${formatTimeSeconds(a.bestTime)}` : ""}
                              {a.bestPct != null ? ` · ${a.bestPct.toFixed(1)}% del vincitore` : ""}
                            </span>
                          </span>
                          <span className="rank-points">
                            <b>{m.value}</b>
                            <small>{m.unit}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {((rankKind === "clubs" ? rankResult.clubs.length : rankResult.athletes.length) >
                  rankShown) && (
                  <button
                    type="button"
                    className="btn-outline block rank-more"
                    onClick={() => setRankShown((v) => v + 50)}
                  >
                    Mostra altri (
                    {(rankKind === "clubs" ? rankResult.clubs.length : rankResult.athletes.length) - rankShown})
                  </button>
                )}
              </>
            )}
            <p className="hint">
              Nessun punto calcolato da OriCal: qui contano vittorie, podi, top 10, gare, miglior piazzamento,
              miglior tempo e tempo in percentuale rispetto al più veloce della categoria (solo gare individuali,
              escluse Trail-O e staffette). Per le classifiche nazionali ufficiali con punti FISO usa <b>FISO
              ufficiali</b>. Dati FISO · risultati con posizione numerica
              {rankings?.built ? ` · aggiornati ${formatDateShort(rankings.built)}` : ""}.
            </p>
          </div>
        )}

        {mode === "search" && (
          <>
        <div className="card search-card">
          <label className="field">
            <span>Nome società</span>
            <input
              type="search"
              className="retro-input"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Es. Valtellina, Panda, Cai"
              aria-label="Cerca una società"
            />
          </label>
          {shortcutClubs.length > 0 && !nq && (
            <div className="shortcut-row">
              <span className="hint">Le tue società:</span>
              {shortcutClubs.map((c) => (
                <button type="button" key={c} className="chip-btn" onClick={() => onQueryChange(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          {nq.length > 0 && nq.length < 3 && <p className="hint">Scrivi almeno 3 lettere.</p>}
        </div>

        {!nq && shortcutClubs.length === 0 && (
          <div className="card empty-card">
            <span className="empty-icon">🧭</span>
            <h3>Segui una società</h3>
            <p className="hint">
              Cerca il nome di una società. OriCal mostra atleti, podi, risultati recenti e ti permette di
              seguire la società nel feed della Home.
            </p>
            {(myClub || followingClubs.length > 0) && null}
          </div>
        )}

        {loading && (
          <div className="card">
            <div className="results-loading">
              <span className="spinner" /> Cerco la società…
            </div>
          </div>
        )}
        {!loading && missing && (
          <div className="card">
            <p className="results-empty">Indice risultati non disponibile. Riprova più tardi.</p>
          </div>
        )}
        {!loading && !missing && searchedFor && groups && groups.length === 0 && (
          <div className="card">
            <p className="results-empty">Nessuna società trovata per “{query.trim()}”.</p>
          </div>
        )}

        {!loading && selected && agg && (
          <>
            {groups && groups.length > 1 && (
              <div className="club-switch" role="group" aria-label="Società trovate">
                {groups.slice(0, 6).map((g) => (
                  <button
                    type="button"
                    key={g.club}
                    className={`chip-btn${norm(g.club) === norm(selected.club) ? " active" : ""}`}
                    onClick={() => setSelectedClub(g.club)}
                  >
                    {g.club} ({g.rows.length})
                  </button>
                ))}
              </div>
            )}

            <div className="card club-head">
              <div className="profile-top">
                <span className="avatar avatar-lg club-avatar">{initials(selected.club)}</span>
                <div className="profile-id">
                  <h2>{selected.club}</h2>
                  <span className="profile-sub">Società di orienteering</span>
                </div>
              </div>
              <div className="profile-actions">
                <button
                  type="button"
                  className={`btn-primary${followed ? " following" : ""}`}
                  onClick={() => onToggleFollowClub(selected.club)}
                >
                  {followed ? "✓ Segui già" : "+ Segui società"}
                </button>
                <button type="button" className="btn-outline" onClick={() => shareClub(selected)}>
                  ⤴ Condividi
                </button>
              </div>
            </div>

            <div className="stat-grid">
              <div className="stat-card">
                <span className="stat-num">{agg.athletes.length}</span>
                <span className="stat-label">Atleti</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{agg.rows.length}</span>
                <span className="stat-label">Risultati</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{agg.podiums}</span>
                <span className="stat-label">Podi</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{agg.wins}</span>
                <span className="stat-label">Vittorie</span>
              </div>
            </div>

            <section className="card">
              <div className="card-head">
                <h3>Atleti</h3>
                <span className="card-note">ordinati per podi</span>
              </div>
              <div className="athlete-list">
                {agg.athletes.slice(0, shown).map((a) => {
                  const isFollowed = following.some((f) => sameAthlete(f, a.identity));
                  const latest = raceById.get(a.latestRaceId);
                  return (
                    <div className="athlete-row" key={athleteKey(a.identity.name, a.identity.club)}>
                      <button type="button" className="athlete-main" onClick={() => onOpenAthlete(a.identity)}>
                        <span className="avatar">{initials(a.identity.name)}</span>
                        <span className="athlete-info">
                          <span className="athlete-name">{a.identity.name}</span>
                          <span className="athlete-meta">
                            {a.count} {a.count === 1 ? "gara" : "gare"} · {a.podiums} podi
                            {latest ? ` · ultima ${formatDateShort(latest.date)}` : ""}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`follow-btn${isFollowed ? " active" : ""}`}
                        onClick={() => onToggleFollow(a.identity)}
                        aria-label={isFollowed ? "Smetti di seguire" : "Segui atleta"}
                        title={isFollowed ? "Segui già" : "Segui atleta"}
                      >
                        {isFollowed ? "✓" : "+"}
                      </button>
                    </div>
                  );
                })}
              </div>
              {shown < agg.athletes.length && (
                <button
                  type="button"
                  className="btn-outline block"
                  onClick={() => setShown((v) => v + 40)}
                >
                  Mostra altri ({agg.athletes.length - shown})
                </button>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h3>Ultimi risultati</h3>
              </div>
              <div className="feed-list">
                {agg.sorted.slice(0, 10).map((r: AthleteResult, idx) => {
                  const race = raceById.get(r.raceId);
                  if (!race) return null;
                  return (
                    <button
                      type="button"
                      key={`${r.raceId}-${r.name}-${r.cls}-${idx}`}
                      className="feed-row"
                      onClick={() => onOpenRace(r.raceId)}
                    >
                      <span className="feed-top">
                        <span className="feed-name">{r.name}</span>
                        <span className={`feed-pos${isPodium(r.pos) ? " podium" : ""}`}>
                          {r.pos ? posLabel(r.pos) : r.time && r.time !== "00:00:00" ? r.time : "—"}
                        </span>
                      </span>
                      <span className="feed-sub">
                        {race.name} · {r.cls} · {formatDateShort(race.date)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}
          </>
        )}
      </div>
    </div>
  );
}
