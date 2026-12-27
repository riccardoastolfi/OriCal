"use client";

import { useEffect, useMemo, useState } from "react";
import type { Race } from "@/lib/types";
import { DISCIPLINES, LEVELS, formatDateShort } from "@/lib/format";
import {
  athleteKey,
  classSortOrder,
  getClubGroups,
  initials,
  isPodium,
  loadRankingYear,
  loadRankings,
  norm,
  normalizeClass,
  posLabel,
  sameAthlete,
  type AthleteIdentity,
  type AthleteResult,
  type ClubGroup,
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
  points: number;
  races: number;
  wins: number;
  podiums: number;
  avg: number;
};

type RankClubAgg = {
  club: string;
  points: number;
  races: number;
  wins: number;
  podiums: number;
  athletes: number;
};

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

  // Season rankings from public/rankings/ (metadata + one file per year)
  const [mode, setMode] = useState<"search" | "rank">("search");
  const [rankings, setRankings] = useState<Rankings | null>(null);
  const [rankLoaded, setRankLoaded] = useState(false);
  const [rankYear, setRankYear] = useState("");
  const [rankKind, setRankKind] = useState<"clubs" | "athletes">("clubs");
  const [rankClass, setRankClass] = useState("");
  const [rankDisc, setRankDisc] = useState("");
  const [rankRegion, setRankRegion] = useState("");
  const [rankLevel, setRankLevel] = useState("");
  const [rankType, setRankType] = useState("");
  const [rankClub, setRankClub] = useState("");
  const [rankMin, setRankMin] = useState("1");
  const [rankSort, setRankSort] = useState("points");
  const [rankShown, setRankShown] = useState(30);
  const [yearRows, setYearRows] = useState<RankingRow[] | null>(null);
  const [yearLoading, setYearLoading] = useState(false);
  const [yearFailed, setYearFailed] = useState(false);

  useEffect(() => {
    if (mode !== "rank" || rankLoaded) return;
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
  }, [mode, rankLoaded]);

  useEffect(() => {
    if (mode !== "rank" || !rankings || !rankYear) return;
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
  }, [mode, rankings, rankYear]);

  useEffect(() => {
    setRankShown(30);
  }, [rankYear, rankKind, rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub, rankMin, rankSort]);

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
    for (const row of yearRows) {
      const [rid, clsRaw, pos, name, club, ptsRaw] = row;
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
      // Only classified results (numeric position) count in rankings.
      if (!/^\d+$/.test(pos)) continue;
      const n = Number(pos);
      if (!Number.isInteger(n) || n < 1) continue;
      matchedRows += 1;
      raceIds.add(rid);
      const pts = Number(ptsRaw) || 0;
      const win = n === 1 ? 1 : 0;
      const podium = n <= 3 ? 1 : 0;
      const ak = `${norm(name)}|${clubNorm}`;
      let a = athletesMap.get(ak);
      if (!a) {
        a = { name, club, points: 0, races: 0, wins: 0, podiums: 0, avg: 0 };
        athletesMap.set(ak, a);
      }
      a.points += pts;
      a.races += 1;
      a.wins += win;
      a.podiums += podium;
      let c = clubsMap.get(clubNorm);
      if (!c) {
        c = { club, points: 0, races: 0, wins: 0, podiums: 0, athletes: 0, athleteKeys: new Set() };
        clubsMap.set(clubNorm, c);
      }
      c.points += pts;
      c.races += 1;
      c.wins += win;
      c.podiums += podium;
      c.athleteKeys.add(ak);
    }
    const athletes = Array.from(athletesMap.values())
      .map((a) => ({ ...a, avg: a.races ? a.points / a.races : 0 }))
      .filter((a) => a.races >= minGames);
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "it");
    if (rankSort === "avg") {
      athletes.sort((a, b) => b.avg - a.avg || b.points - a.points || b.races - a.races || byName(a, b));
    } else if (rankSort === "wins") {
      athletes.sort((a, b) => b.wins - a.wins || b.points - a.points || b.avg - a.avg || byName(a, b));
    } else if (rankSort === "podiums") {
      athletes.sort((a, b) => b.podiums - a.podiums || b.points - a.points || b.avg - a.avg || byName(a, b));
    } else if (rankSort === "races") {
      athletes.sort((a, b) => b.races - a.races || b.points - a.points || b.avg - a.avg || byName(a, b));
    } else {
      athletes.sort((a, b) => b.points - a.points || b.wins - a.wins || b.avg - a.avg || byName(a, b));
    }
    const clubs = Array.from(clubsMap.values()).map(({ athleteKeys, ...c }) => ({
      ...c,
      athletes: athleteKeys.size,
    }));
    const byClub = (a: { club: string }, b: { club: string }) => a.club.localeCompare(b.club, "it");
    if (rankSort === "wins") {
      clubs.sort((a, b) => b.wins - a.wins || b.points - a.points || b.races - a.races || byClub(a, b));
    } else if (rankSort === "podiums") {
      clubs.sort((a, b) => b.podiums - a.podiums || b.points - a.points || b.races - a.races || byClub(a, b));
    } else if (rankSort === "races") {
      clubs.sort((a, b) => b.races - a.races || b.points - a.points || b.wins - a.wins || byClub(a, b));
    } else if (rankSort === "athletes") {
      clubs.sort((a, b) => b.athletes - a.athletes || b.points - a.points || b.wins - a.wins || byClub(a, b));
    } else {
      clubs.sort((a, b) => b.points - a.points || b.wins - a.wins || b.races - a.races || byClub(a, b));
    }
    return { athletes, clubs, totalRows: matchedRows, raceCount: raceIds.size };
  }, [yearRows, raceById, rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub, rankMin, rankSort]);

  const activeRankFilters =
    [rankClass, rankDisc, rankRegion, rankLevel, rankType, rankClub.trim()].filter(Boolean).length +
    (rankKind === "athletes" && rankMin !== "1" ? 1 : 0) +
    (rankSort !== "points" ? 1 : 0);

  const resetRankFilters = () => {
    setRankClass("");
    setRankDisc("");
    setRankRegion("");
    setRankLevel("");
    setRankType("");
    setRankClub("");
    setRankMin("1");
    setRankSort("points");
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
          <div className="card rank-card">
            <div className="card-head">
              <h3>Classifiche {rankYear}</h3>
              <select
                className="rank-year"
                value={rankYear}
                onChange={(e) => {
                  setRankYear(e.target.value);
                  setRankClass("");
                }}
                aria-label="Anno della classifica"
              >
                {rankYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="segmented slim rank-kind" role="group" aria-label="Tipo di classifica">
              <button
                type="button"
                className={rankKind === "clubs" ? "active" : ""}
                onClick={() => {
                  setRankKind("clubs");
                  if (!["points", "wins", "podiums", "races", "athletes"].includes(rankSort)) setRankSort("points");
                }}
              >
                Società
              </button>
              <button
                type="button"
                className={rankKind === "athletes" ? "active" : ""}
                onClick={() => {
                  setRankKind("athletes");
                  if (rankSort === "athletes") setRankSort("points");
                }}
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
                  <option value="points">Punti</option>
                  {rankKind === "athletes" && <option value="avg">Media punti</option>}
                  <option value="wins">Vittorie</option>
                  <option value="podiums">Podi</option>
                  <option value="races">Gare</option>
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
                <span className="spinner" /> Carico le classifiche…
              </div>
            )}
            {rankLoaded && !rankings && (
              <p className="results-empty">Classifiche non disponibili. Riprova più tardi.</p>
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
                    {rankResult.clubs.slice(0, rankShown).map((c, i) => (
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
                          <span className="rank-sub">
                            {c.athletes} atleti · {c.races} gare · {c.wins} vittorie · {c.podiums} podi
                          </span>
                        </span>
                        <span className="rank-points">
                          <b>{c.points}</b>
                          <small>punti</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {rankKind === "athletes" && (
                  <div className="rank-list">
                    {rankResult.athletes.length === 0 && (
                      <p className="results-empty">Nessun atleta con questi filtri.</p>
                    )}
                    {rankResult.athletes.slice(0, rankShown).map((a, i) => (
                      <button
                        type="button"
                        className="rank-row"
                        key={`${a.name}-${a.club}-${i}`}
                        onClick={() => onOpenAthlete({ name: a.name, club: a.club })}
                      >
                        <span className={`rank-num${i < 3 ? " top" : ""}`}>{i + 1}</span>
                        <span className="rank-info">
                          <span className="rank-name">{a.name}</span>
                          <span className="rank-sub">
                            {a.club} · {a.races} gare · {a.wins}V {a.podiums}P · media {a.avg.toFixed(1)}
                          </span>
                        </span>
                        <span className="rank-points">
                          <b>{a.points}</b>
                          <small>punti</small>
                        </span>
                      </button>
                    ))}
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
              Punti per gara: 100 al 1° classificato, poi in proporzione agli atleti della categoria (es. 2° su
              10 = 90). Si sommano le gare della stagione. Classifiche calcolate dai risultati FISO con posizione
              numerica{rankings?.built ? ` · aggiornate ${formatDateShort(rankings.built)}` : ""}.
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
