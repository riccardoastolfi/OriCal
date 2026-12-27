"use client";

import { useEffect, useMemo, useState } from "react";
import type { Race } from "@/lib/types";
import { formatDateShort } from "@/lib/format";
import {
  athleteKey,
  getClubGroups,
  initials,
  isPodium,
  loadRankings,
  norm,
  posLabel,
  sameAthlete,
  type AthleteIdentity,
  type AthleteResult,
  type ClubGroup,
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

  // Season rankings from public/rankings/rankings.json.gz
  const [mode, setMode] = useState<"search" | "rank">("search");
  const [rankings, setRankings] = useState<Rankings | null>(null);
  const [rankLoaded, setRankLoaded] = useState(false);
  const [rankYear, setRankYear] = useState("");
  const [rankKind, setRankKind] = useState<"clubs" | "athletes">("clubs");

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

  const rankYears = useMemo(
    () => (rankings ? Object.keys(rankings.years).sort((a, b) => b.localeCompare(a)) : []),
    [rankings],
  );
  const yearData = rankings && rankYear ? rankings.years[rankYear] : null;
  const rankClubs = yearData?.clubs ?? [];
  const rankAthletes = yearData?.athletes ?? [];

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
              <h3>Classifica {rankYear}</h3>
              <select
                className="rank-year"
                value={rankYear}
                onChange={(e) => setRankYear(e.target.value)}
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
                onClick={() => setRankKind("clubs")}
              >
                Società
              </button>
              <button
                type="button"
                className={rankKind === "athletes" ? "active" : ""}
                onClick={() => setRankKind("athletes")}
              >
                Atleti
              </button>
            </div>
            {!rankLoaded && (
              <div className="results-loading">
                <span className="spinner" /> Carico le classifiche…
              </div>
            )}
            {rankLoaded && !rankings && (
              <p className="results-empty">Classifiche non disponibili. Riprova più tardi.</p>
            )}
            {rankings && rankKind === "clubs" && (
              <div className="rank-list">
                {rankClubs.map((c, i) => (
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
                        {c.athletes} atleti · {c.results} risultati
                      </span>
                    </span>
                    <span className="rank-points">
                      <b>{c.podiums}</b>
                      <small>podi</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {rankings && rankKind === "athletes" && (
              <div className="rank-list">
                {rankAthletes.map((a, i) => (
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
                        {a.club} · {a.results} gare · {a.wins} vittorie
                      </span>
                    </span>
                    <span className="rank-points">
                      <b>{a.podiums}</b>
                      <small>podi</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <p className="hint">
              Classifica per podi nella stagione, poi vittorie e risultati. Dati FISO
              {rankings?.built ? ` · aggiornata ${formatDateShort(rankings.built)}` : ""}.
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
