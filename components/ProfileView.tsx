"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Race } from "@/lib/types";
import { dateParts, entriesInfo, formatDateShort, formatFeedUpdate, relativeLabel } from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";
import ShareCard from "./ShareCard";
import { formatDistance, formatDuration, formatPace, parseGpx, type Activity } from "@/lib/gpx";
import { previewBackup, type BackupImportMode, type BackupPreview } from "@/lib/backup";
import {
  computeAchievements,
  computeStats,
  getAthleteResults,
  initials,
  isPodium,
  norm,
  posLabel,
  sameAthlete,
  searchAthletes,
  sortResultsByDate,
  type AthleteCandidate,
  type AthleteIdentity,
  type AthleteResult,
} from "@/lib/athlete";

type Props = {
  athlete: AthleteIdentity | null;
  isMe: boolean;
  myAthlete: AthleteIdentity | null;
  races: Race[];
  raceById: Map<string, Race>;
  today: string;
  favorites: string[];
  following: AthleteIdentity[];
  followingClubs: string[];
  onToggleFollow: (a: AthleteIdentity) => void;
  onToggleFollowClub: (club: string) => void;
  onSetAsMe: (a: AthleteIdentity) => void;
  onClearIdentity: () => void;
  onOpenRace: (id: string) => void;
  onOpenMyRaces: () => void;
  onOpenClub: (club: string) => void;
  onShare: (text: string, url: string) => void;
  onBack?: () => void;
  canCancelPicker?: boolean;
  onCancelPicker?: () => void;
  onOpenSearch: () => void;
  goals: string[];
  activities: Activity[];
  onAddActivity: (a: Activity) => void;
  onDeleteActivity: (id: string) => void;
  onLinkActivity: (id: string, raceId: string) => void;
  onShowTrack: (id: string) => void;
  onExportData: () => void;
  onImportData: (raw: unknown, mode: BackupImportMode) => boolean;
  onOpenInfo: () => void;
};

const RESULTS_PAGE = 25;

export default function ProfileView({
  athlete,
  isMe,
  myAthlete,
  races,
  raceById,
  today,
  favorites,
  following,
  followingClubs,
  onToggleFollow,
  onToggleFollowClub,
  onSetAsMe,
  onClearIdentity,
  onOpenRace,
  onOpenMyRaces,
  onOpenClub,
  onShare,
  onBack,
  canCancelPicker,
  onCancelPicker,
  onOpenSearch,
  goals,
  activities,
  onAddActivity,
  onDeleteActivity,
  onLinkActivity,
  onShowTrack,
  onExportData,
  onImportData,
  onOpenInfo,
}: Props) {
  // ----- Profile data -----
  const [results, setResults] = useState<AthleteResult[] | null>(null);
  const [error, setError] = useState(false);
  const [shown, setShown] = useState(RESULTS_PAGE);
  const [savedId, setSavedId] = useState<string | null>(null);
  const savedTimer = useRef<number | null>(null);
  const [gpxMsg, setGpxMsg] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    raw: unknown;
    fileName: string;
    preview: BackupPreview;
  } | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const targetKey = athlete ? norm(athlete.name) : "";

  useEffect(() => {
    setResults(null);
    setError(false);
    setShown(RESULTS_PAGE);
    if (!athlete) return;
    let alive = true;
    setResults(null);
    getAthleteResults(athlete.name)
      .then((rows) => {
        if (!alive || !rows) return;
        setResults(sortResultsByDate(rows, raceById));
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [targetKey, raceById, athlete]);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  // ----- Picker (when there is no "me" yet) -----
  const [pickQ, setPickQ] = useState("");
  const [candidates, setCandidates] = useState<AthleteCandidate[] | null>(null);
  const [pickLoading, setPickLoading] = useState(false);
  const [pickMissing, setPickMissing] = useState(false);
  const [pickedFor, setPickedFor] = useState("");

  useEffect(() => {
    if (athlete) return;
    const nq = norm(pickQ.trim());
    if (nq.length < 3) {
      setCandidates(null);
      setPickLoading(false);
      setPickMissing(false);
      setPickedFor("");
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      setPickLoading(true);
      searchAthletes(nq, raceById)
        .then((rows) => {
          if (!alive) return;
          if (!rows) {
            setPickMissing(true);
            setCandidates([]);
          } else {
            setPickMissing(false);
            const withDates = rows.map((c) => ({
              ...c,
              // Sort by most recent race date using the race map.
              latestRaceId: c.latestRaceId,
            }));
            withDates.sort(
              (a, b) =>
                (raceById.get(b.latestRaceId)?.date ?? "").localeCompare(
                  raceById.get(a.latestRaceId)?.date ?? "",
                ) ||
                b.count - a.count ||
                a.name.localeCompare(b.name, "it"),
            );
            setCandidates(withDates);
          }
          setPickedFor(nq);
          setPickLoading(false);
        })
        .catch(() => {
          if (!alive) return;
          setPickMissing(true);
          setCandidates([]);
          setPickLoading(false);
        });
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [pickQ, athlete, raceById]);

  const stats = useMemo(() => (results ? computeStats(results, raceById) : null), [results, raceById]);
  const achievements = useMemo(
    () => (results ? computeAchievements(results, raceById, activities.length) : []),
    [results, raceById, activities.length],
  );

  const activityTotals = useMemo(() => {
    if (!isMe || activities.length === 0) return null;
    let km = 0;
    let sec = 0;
    let asc = 0;
    let ascCount = 0;
    for (const a of activities) {
      km += a.distanceKm;
      sec += a.durationSec;
      if (a.ascentM != null) {
        asc += a.ascentM;
        ascCount += 1;
      }
    }
    return {
      count: activities.length,
      km: Math.round(km * 10) / 10,
      sec,
      asc: ascCount > 0 ? Math.round(asc) : null,
    };
  }, [activities, isMe]);

  const myUpcoming = useMemo(() => {
    if (!isMe) return [];
    const list = races.filter((r) => favorites.includes(r.id) && r.date >= today);
    list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "it"));
    return list;
  }, [isMe, races, favorites, today]);

  // Saved races available when linking an imported GPX activity.
  const linkedChoices = useMemo(() => {
    const list = races.filter((r) => favorites.includes(r.id));
    list.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "it"));
    return list;
  }, [races, favorites]);

  const onGpxFile = async (file: File | null | undefined) => {
    if (!file) return;
    setGpxMsg(null);
    try {
      const text = await file.text();
      const activity = parseGpx(text, file.name);
      onAddActivity(activity);
    } catch {
      setGpxMsg("File GPX non valido o senza punti di traccia.");
    }
    if (gpxInputRef.current) gpxInputRef.current.value = "";
  };

  const onBackupFile = async (file: File | null | undefined) => {
    if (!file) return;
    setBackupMsg(null);
    try {
      const data = JSON.parse(await file.text()) as unknown;
      const preview = previewBackup(data);
      if (!preview) setBackupMsg("File di backup non riconosciuto.");
      else setPendingImport({ raw: data, fileName: file.name, preview });
    } catch {
      setBackupMsg("File di backup non valido.");
    }
    if (backupInputRef.current) backupInputRef.current.value = "";
  };

  const confirmImport = (mode: BackupImportMode) => {
    if (!pendingImport) return;
    const ok = onImportData(pendingImport.raw, mode);
    setPendingImport(null);
    setBackupMsg(
      ok
        ? mode === "replace"
          ? "Backup importato: dati sostituiti."
          : "Backup importato: dati uniti."
        : "File di backup non riconosciuto.",
    );
  };

  const saveToCalendar = (race: Race) => {
    downloadRaceIcs(race);
    setSavedId(race.id);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedId(null), 2500);
  };

  const profileUrl = (a: AthleteIdentity) => {
    const base = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
    return `${base}?tab=profile&atleta=${encodeURIComponent(a.name)}&club=${encodeURIComponent(a.club)}`;
  };

  const shareProfile = (a: AthleteIdentity) => {
    onShare(`Guarda il profilo di ${a.name} su OriCal`, profileUrl(a));
  };

  const shareResult = (r: AthleteResult) => {
    const race = raceById.get(r.raceId);
    if (!race) return;
    const base = typeof window !== "undefined" ? window.location.origin + window.location.pathname : "";
    const parts = [r.name, race.name];
    const line = [
      r.pos ? posLabel(r.pos) : "",
      r.cls,
      r.time && r.time !== "00:00:00" ? r.time : "",
      `${formatDateShort(race.date)} · ${race.place || race.province}`,
    ]
      .filter(Boolean)
      .join(" · ");
    onShare(
      `${parts[0]}: ${line}`,
      `${base}?gara=${encodeURIComponent(race.id)}`,
    );
  };

  // ---------- Picker (no athlete selected yet) ----------
  if (!athlete) {
    return (
      <div className="page-scroll">
        <div className="page-inner profile-page">
          {canCancelPicker && onCancelPicker && (
            <button type="button" className="back-link" onClick={onCancelPicker}>
              ← Torna al mio profilo
            </button>
          )}
          <div className="card hero-card profile-picker">
            <div className="hero-badge">👤</div>
            <h2 className="hero-title">Crea il tuo profilo atleta</h2>
            <p className="hero-text">
              Cerca il tuo nome nei risultati FISO. OriCal raccoglie le tue gare, i piazzamenti, le
              statistiche e i tuoi obiettivi. I dati restano su questo dispositivo.
            </p>
            <label className="field">
              <span>Cognome e nome</span>
              <input
                type="search"
                className="retro-input"
                value={pickQ}
                onChange={(e) => setPickQ(e.target.value)}
                placeholder="Es. Rossi Mario"
                aria-label="Cerca il tuo nome nei risultati"
              />
            </label>
            <p className="hint">
              Scrivi almeno 3 lettere del cognome. I risultati vengono dalle gare FISO pubblicate.
            </p>

            {pickLoading && (
              <div className="results-loading">
                <span className="spinner" /> Ricerca in corso…
              </div>
            )}
            {!pickLoading && pickMissing && (
              <p className="results-empty">Indice risultati non disponibile. Riprova più tardi.</p>
            )}
            {!pickLoading && !pickMissing && pickedFor && candidates && candidates.length === 0 && (
              <p className="results-empty">Nessun atleta trovato per “{pickQ.trim()}”. Prova con il solo cognome.</p>
            )}
            {!pickLoading && candidates && candidates.length > 0 && (
              <div className="picker-list">
                <p className="results-summary">{candidates.length} atleti trovati · scegli il tuo nome e la tua società</p>
                {candidates.map((c) => {
                  const latest = raceById.get(c.latestRaceId);
                  return (
                    <button
                      type="button"
                      key={`${c.name}|${c.club}`}
                      className="picker-row"
                      onClick={() => onSetAsMe({ name: c.name, club: c.club })}
                    >
                      <span className="avatar">{initials(c.name)}</span>
                      <span className="picker-main">
                        <span className="picker-name">{c.name}</span>
                        <span className="picker-club">{c.club || "Senza società"}</span>
                        <span className="picker-meta">
                          {c.count} risultat{c.count === 1 ? "o" : "i"}
                          {c.clubs > 1 ? ` · ${c.clubs} società` : ""}
                          {latest ? ` · ultima gara ${formatDateShort(latest.date)}` : ""}
                        </span>
                      </span>
                      <span className="picker-go">Sono io →</span>
                    </button>
                  );
                })}
              </div>
            )}
            <button type="button" className="btn-ghost" onClick={onOpenSearch}>
              Cerca invece nei risultati di una gara
            </button>
            <button type="button" className="btn-ghost" onClick={onOpenInfo}>
              ℹ Info, impostazioni e privacy
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Athlete profile ----------
  const isFollowing = following.some((f) => sameAthlete(f, athlete));
  // Latest club in the merged history, or the club saved with the profile.
  const primaryClub = stats?.clubHistory[0]?.club ?? athlete.club;
  const latestClass = results?.find((r) => r.cls)?.cls ?? "";
  const maxYear = stats && stats.years.length > 0 ? Math.max(...stats.years.map((y) => y.count)) : 0;
  const yearsToShow = stats ? stats.years.slice(-8) : [];

  return (
    <div className="page-scroll">
      <div className="page-inner profile-page">
        {onBack && (
          <button type="button" className="back-link" onClick={onBack}>
            ← Indietro
          </button>
        )}

        <div className="card profile-head">
          <div className="profile-top">
            <span className="avatar avatar-lg">{initials(athlete.name)}</span>
            <div className="profile-id">
              <h2>{athlete.name}</h2>
              {primaryClub ? (
                <button type="button" className="club-link" onClick={() => onOpenClub(primaryClub)}>
                  {primaryClub}
                </button>
              ) : (
                <span className="profile-sub">Senza società</span>
              )}
              <div className="profile-chips">
                {isMe && <span className="tag tag-orange">Il tuo profilo</span>}
                {stats && (
                  <span className="tag tag-level">
                    Lv. {stats.level.index} · {stats.level.name}
                  </span>
                )}
                {latestClass && <span className="tag tag-soft">Categoria {latestClass}</span>}
                {results && (
                  <span className="tag tag-soft">
                    {stats?.seasons ?? 0} {(stats?.seasons ?? 0) === 1 ? "stagione" : "stagioni"}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="profile-actions">
            {!isMe && (
              <button
                type="button"
                className={`btn-primary${isFollowing ? " following" : ""}`}
                onClick={() => onToggleFollow(athlete)}
              >
                {isFollowing ? "✓ Segui già" : "+ Segui"}
              </button>
            )}
            {!isMe && (
              <button type="button" className="btn-outline" onClick={() => onSetAsMe(athlete)}>
                Sono io
              </button>
            )}
            <button type="button" className="btn-outline" onClick={() => shareProfile(athlete)}>
              ⤴ Condividi
            </button>
            {isMe && (
              <button type="button" className="btn-ghost" onClick={onClearIdentity}>
                Cambia atleta
              </button>
            )}
          </div>
        </div>

        {!results && !error && (
          <div className="card">
            <div className="results-loading">
              <span className="spinner" /> Carico i risultati…
            </div>
          </div>
        )}

        {error && (
          <div className="card">
            <p className="results-empty">Non è stato possibile caricare i risultati. Riprova più tardi.</p>
          </div>
        )}

        {results && stats && (
          <>
            <div className="stat-grid">
              <div className="stat-card">
                <span className="stat-num">{stats.total}</span>
                <span className="stat-label">Gare</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{stats.podiums}</span>
                <span className="stat-label">Podi</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{stats.wins}</span>
                <span className="stat-label">Vittorie</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{stats.seasons}</span>
                <span className="stat-label">Stagioni</span>
              </div>
            </div>

            <section className="card level-card">
              <div className="level-top">
                <div className="level-badge">
                  <span className="level-badge-num">{stats.level.index}</span>
                  <span className="level-badge-label">LIVELLO</span>
                </div>
                <div className="level-info">
                  <span className="level-kicker">Livello OriCal</span>
                  <span className="level-name">{stats.level.name}</span>
                </div>
                <div className="level-xp">
                  <b>{stats.xp}</b>
                  <small>XP</small>
                </div>
              </div>
              <div
                className="xp-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={stats.level.progress}
                aria-label="Progresso verso il prossimo livello"
              >
                <div className="xp-fill" style={{ width: `${stats.level.progress}%` }} />
              </div>
              <p className="level-note">
                {stats.level.nextXp != null
                  ? `Ancora ${Math.max(0, stats.level.nextXp - stats.xp)} XP per il prossimo livello.`
                  : "Hai raggiunto il livello massimo!"}
              </p>
              <div className="level-actions">
                <img src="/gifs/compass.gif" alt="" width={30} height={30} className="level-gif" aria-hidden="true" />
                <button type="button" className="btn-share-card" onClick={() => setShareOpen(true)}>
                  ⤴ Condividi i tuoi numeri
                </button>
              </div>
            </section>

            {shareOpen && (
              <ShareCard
                athlete={athlete}
                stats={stats}
                initials={initials(athlete.name)}
                badgesUnlocked={achievements.filter((a) => a.unlocked).length}
                badgesTotal={achievements.length}
                profileUrl={profileUrl(athlete)}
                onShare={onShare}
                onClose={() => setShareOpen(false)}
              />
            )}

            <section className="card streak-card">
              <div className="card-head">
                <h3>Serie e record</h3>
                <span className="card-note">stile Duolingo</span>
              </div>
              <div className="streak-hero">
                <img src="/gifs/flame.gif" alt="" width={54} height={54} className="streak-gif" aria-hidden="true" />
                <div className="streak-hero-text">
                  <b>
                    {stats.currentPodiumStreak > 0
                      ? `${stats.currentPodiumStreak} ${stats.currentPodiumStreak === 1 ? "podio" : "podi"} di fila!`
                      : stats.currentStreak > 0
                        ? `${stats.currentStreak} ${stats.currentStreak === 1 ? "stagione" : "stagioni"} di fila`
                        : "Inizia la serie"}
                  </b>
                  <small>
                    {stats.currentPodiumStreak > 0
                      ? "Serie attuale di gare consecutive a podio."
                      : "La serie di podi parte dal prossimo podio."}
                  </small>
                </div>
                {stats.wins > 0 && (
                  <img src="/gifs/medal.gif" alt="" width={46} height={46} className="streak-medal" aria-hidden="true" />
                )}
              </div>
              <div className="streak-grid">
                <div className="streak-item">
                  <span className="streak-num">{stats.bestPodiumStreak}</span>
                  <span className="streak-label">Miglior serie di podi</span>
                </div>
                <div className="streak-item">
                  <span className="streak-num">{stats.bestTop10Streak}</span>
                  <span className="streak-label">Miglior serie Top 10</span>
                </div>
                <div className="streak-item">
                  <span className="streak-num">{stats.bestMonthRecord ? stats.bestMonthRecord.count : 0}</span>
                  <span className="streak-label">
                    Record in un mese{stats.bestMonthRecord ? ` (${stats.bestMonthRecord.period})` : ""}
                  </span>
                </div>
                <div className="streak-item">
                  <span className="streak-num">{stats.firstYear ?? "—"}</span>
                  <span className="streak-label">
                    Esordio{stats.lastYear && stats.lastYear !== stats.firstYear ? ` · ultima ${stats.lastYear}` : ""}
                  </span>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <h3>Numeri della carriera</h3>
                <span className="card-note">stile Strava</span>
              </div>
              <div className="crazy-grid">
                <div className="crazy-item">
                  <span className="crazy-num">{stats.top10}</span>
                  <span className="crazy-label">Top 10</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.podiumRate}%</span>
                  <span className="crazy-label">% podi</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.winRate}%</span>
                  <span className="crazy-label">% vittorie</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.bestPos != null ? posLabel(String(stats.bestPos)) : "—"}</span>
                  <span className="crazy-label">Miglior piazzamento</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.avgPos != null ? stats.avgPos : "—"}</span>
                  <span className="crazy-label">Media piazzamento</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.currentStreak}</span>
                  <span className="crazy-label">Stagioni di fila</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.bestStreak}</span>
                  <span className="crazy-label">Miglior serie</span>
                </div>
                <div className="crazy-item">
                  <span className="crazy-num">{stats.bestYear ? stats.bestYear.count : "—"}</span>
                  <span className="crazy-label">Record gare in un anno</span>
                </div>
              </div>
            </section>

            {stats.clubHistory.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <h3>Storia delle società</h3>
                  <span className="card-note">
                    {stats.clubHistory.length === 1 ? "1 società" : `${stats.clubHistory.length} società`}
                  </span>
                </div>
                <div className="club-history">
                  {stats.clubHistory.map((c, i) => (
                    <div className="club-history-row" key={c.club}>
                      <button type="button" className="club-history-main" onClick={() => onOpenClub(c.club)}>
                        <span className="club-history-name">{c.club}</span>
                        <span className="club-history-meta">
                          {c.count} {c.count === 1 ? "gara" : "gare"}
                          {c.firstYear
                            ? ` · ${c.firstYear}${c.lastYear && c.lastYear !== c.firstYear ? `–${c.lastYear}` : ""}`
                            : ""}
                        </span>
                      </button>
                      {i === 0 && stats.clubHistory.length > 1 && <span className="tag tag-orange">Attuale</span>}
                    </div>
                  ))}
                </div>
                <p className="hint">Lo storico unisce tutte le gare con lo stesso nome, anche in società diverse.</p>
              </section>
            )}

            <section className="card">
              <div className="card-head">
                <h3>Attributi OriCal</h3>
                <span className="card-note">su 100</span>
              </div>
              <div className="attr-list">
                {stats.attributes.map((a) => (
                  <div className="attr-row" key={a.key}>
                    <span className="attr-icon">{a.icon}</span>
                    <span className="attr-label">{a.label}</span>
                    <span className="attr-track">
                      <span className="attr-fill" style={{ width: `${a.value}%` }} />
                    </span>
                    <span className="attr-val">{a.value}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <div className="card-head">
                <h3>Prossimi traguardi</h3>
                <span className="card-note">continua così</span>
              </div>
              {stats.nextGoals.length === 0 ? (
                <p className="hint">Hai sbloccato tutti i traguardi! 🎉</p>
              ) : (
                <div className="goal-progress-list">
                  {stats.nextGoals.map((g) => (
                    <div className="goal-prog" key={g.title}>
                      <span className="goal-prog-icon">{g.icon}</span>
                      <span className="goal-prog-body">
                        <span className="goal-prog-top">
                          <b>{g.title}</b>
                          <small>
                            {g.current}/{g.target}
                          </small>
                        </span>
                        <span className="goal-prog-track">
                          <span className="goal-prog-fill" style={{ width: `${g.progress}%` }} />
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h3>I tuoi preferiti</h3>
              </div>
              <div className="fav-stats">
                {stats.disciplines[0] && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">🧭</span>
                    <span className="fav-stat-body">
                      <small>Disciplina preferita</small>
                      <b>{stats.disciplines[0].name}</b>
                    </span>
                    <span className="fav-stat-count">{stats.disciplines[0].count}</span>
                  </div>
                )}
                {stats.favoriteClass && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">🏷️</span>
                    <span className="fav-stat-body">
                      <small>Categoria preferita</small>
                      <b>{stats.favoriteClass.name}</b>
                    </span>
                    <span className="fav-stat-count">{stats.favoriteClass.count}</span>
                  </div>
                )}
                {stats.favoriteRegion && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">🗺️</span>
                    <span className="fav-stat-body">
                      <small>Regione preferita</small>
                      <b>{stats.favoriteRegion.name}</b>
                    </span>
                    <span className="fav-stat-count">{stats.favoriteRegion.count}</span>
                  </div>
                )}
                {stats.favoriteProvince && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">📍</span>
                    <span className="fav-stat-body">
                      <small>Provincia preferita</small>
                      <b>{stats.favoriteProvince.name}</b>
                    </span>
                    <span className="fav-stat-count">{stats.favoriteProvince.count}</span>
                  </div>
                )}
                {stats.favoriteMonth && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">📅</span>
                    <span className="fav-stat-body">
                      <small>Mese preferito</small>
                      <b>{stats.favoriteMonth.name}</b>
                    </span>
                    <span className="fav-stat-count">{stats.favoriteMonth.count}</span>
                  </div>
                )}
                {primaryClub && (
                  <div className="fav-stat">
                    <span className="fav-stat-icon">👥</span>
                    <span className="fav-stat-body">
                      <small>Società attuale</small>
                      <b>{primaryClub}</b>
                    </span>
                  </div>
                )}
              </div>
            </section>

            {stats.total > 0 && (
              <section className="card">
                <div className="card-head">
                  <h3>Gare per mese</h3>
                  <span className="card-note">quando corri di più</span>
                </div>
                <div className="month-chart" role="img" aria-label="Numero di gare per mese">
                  {stats.months.map((count, i) => {
                    const maxMonth = Math.max(...stats.months);
                    const names = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
                    return (
                      <div className="month-col" key={names[i]}>
                        <div className="month-track">
                          <div
                            className={`month-bar${count > 0 && count === maxMonth ? " best" : ""}`}
                            style={{ height: `${maxMonth > 0 && count > 0 ? Math.max(10, (count / maxMonth) * 100) : 0}%` }}
                            title={`${names[i]}: ${count}`}
                          />
                        </div>
                        <span className="month-label">{names[i]}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {stats.heatmap.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <h3>Mappa delle stagioni</h3>
                  <span className="card-note">gare per mese</span>
                </div>
                {(() => {
                  const names = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
                  const maxCell = Math.max(1, ...stats.heatmap.flatMap((y) => y.months));
                  const levelOf = (count: number) => {
                    if (count <= 0) return 0;
                    return Math.max(1, Math.min(4, Math.ceil((count / maxCell) * 4)));
                  };
                  return (
                    <div className="heatmap-wrap">
                      <div className="heatmap-months" aria-hidden="true">
                        {names.map((n) => (
                          <span key={n}>{n}</span>
                        ))}
                      </div>
                      <div className="heatmap-cols">
                        {stats.heatmap.map((y) => (
                          <div className="heatmap-col" key={y.year}>
                            <div className="heatmap-cells">
                              {y.months.map((count, i) => (
                                <span
                                  key={names[i]}
                                  className={`hm-cell hm-${levelOf(count)}`}
                                  title={`${names[i]} ${y.year}: ${count} ${count === 1 ? "gara" : "gare"}`}
                                />
                              ))}
                            </div>
                            <span className="heatmap-year">{y.year.slice(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                <p className="hint">Più arancione = più gare in quel mese.</p>
              </section>
            )}

            {stats.years.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <h3>Gare per anno</h3>
                  {stats.bestYear && (
                    <span className="card-note">
                      Migliore: {stats.bestYear.year} ({stats.bestYear.count})
                    </span>
                  )}
                </div>
                <div className="year-chart" role="img" aria-label="Numero di gare per anno">
                  {yearsToShow.map((y) => (
                    <div className="year-col" key={y.year}>
                      <span className="year-value">{y.count}</span>
                      <div className="year-track">
                        <div
                          className={`year-bar${stats.bestYear?.year === y.year ? " best" : ""}`}
                          style={{ height: `${maxYear > 0 ? Math.max(8, (y.count / maxYear) * 100) : 0}%` }}
                        />
                      </div>
                      <span className="year-label">{y.year.slice(2)}</span>
                    </div>
                  ))}
                </div>
                {stats.disciplineStats.length > 0 && (
                  <div className="disc-row">
                    {stats.disciplineStats.map((d) => (
                      <span className="chip" key={d.name}>
                        {d.name} · {d.races} gare
                        {d.podiums > 0 ? ` · ${d.podiums} podi` : ""}
                        {d.wins > 0 ? ` · ${d.wins} vittorie` : ""}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section className="card">
              <div className="card-head">
                <h3>Obiettivi</h3>
                <span className="card-note">
                  {achievements.filter((a) => a.unlocked).length}/{achievements.length} sbloccati
                </span>
              </div>
              <div className="badge-grid">
                {achievements.map((a) => (
                  <div
                    key={a.id}
                    className={`badge-item${a.unlocked ? " unlocked" : ""}`}
                    title={a.desc}
                  >
                    <span className="badge-icon">{a.icon}</span>
                    <span className="badge-body">
                      <span className="badge-title">{a.title}</span>
                      <span className="badge-desc">{a.desc}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {isMe && (
              <section className="card">
                <div className="card-head">
                  <h3>Le mie gare</h3>
                  <button type="button" className="link-btn" onClick={onOpenMyRaces}>
                    Gestisci ★ ({myUpcoming.length}) →
                  </button>
                </div>
                {myUpcoming.length === 0 ? (
                  <p className="hint">
                    Nessuna gara in programma salvata. Tocca ☆ su una gara per aggiungerla qui.
                  </p>
                ) : (
                  <div className="myrace-list">
                    {myUpcoming.slice(0, 3).map((race) => {
                      const dp = dateParts(race.date);
                      const ent = entriesInfo(race, today);
                      return (
                        <div key={race.id} className="myrace-row">
                          <button type="button" className="myrace-main" onClick={() => onOpenRace(race.id)}>
                            <span className="date-badge future">
                              <span className="day">{dp.day}</span>
                              <span className="month">{dp.month}</span>
                            </span>
                            <span className="myrace-info">
                              {goals.includes(race.id) && <span className="goal-tag">◎ Gara obiettivo</span>}
                              <span className="myrace-name">{race.name}</span>
                              <span className="myrace-meta">
                                {race.place || race.region} · {relativeLabel(race.date, today)}
                              </span>
                              {ent && <span className={`myrace-entries tone-${ent.tone}`}>{ent.text}</span>}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`cal-btn${savedId === race.id ? " saved" : ""}`}
                            onClick={() => saveToCalendar(race)}
                            aria-label={`Aggiungi ${race.name} al calendario`}
                          >
                            {savedId === race.id ? "✓" : "＋ Cal"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {isMe && (
              <section className="card">
                <div className="card-head">
                  <h3>Attività GPS</h3>
                  <label className="link-btn file-btn">
                    ＋ Importa GPX
                    <input
                      ref={gpxInputRef}
                      type="file"
                      accept=".gpx,application/gpx+xml,application/xml,text/xml"
                      onChange={(e) => void onGpxFile(e.target.files?.[0])}
                    />
                  </label>
                </div>
                <p className="hint">
                  Importa la traccia GPX esportata da orologio o telefono (Garmin, Suunto, Coros, Apple Watch)
                  e collegala a una gara salvata. La traccia si apre sulla mappa.
                </p>
                {gpxMsg && <p className="results-empty">{gpxMsg}</p>}
                {activityTotals && (
                  <div className="activity-totals">
                    <span className="chip">🛰️ {activityTotals.count} uscite</span>
                    <span className="chip">📏 {activityTotals.km} km</span>
                    <span className="chip">⏱ {formatDuration(activityTotals.sec)}</span>
                    {activityTotals.asc != null && <span className="chip">⛰ +{activityTotals.asc} m</span>}
                  </div>
                )}
                {activities.length === 0 ? (
                  <p className="hint">Nessuna attività importata. La traccia resta su questo dispositivo.</p>
                ) : (
                  <div className="activity-list">
                    {activities.map((a) => {
                      const linked = a.raceId ? raceById.get(a.raceId) : null;
                      return (
                        <div className="activity-row" key={a.id}>
                          <div className="activity-main">
                            <span className="activity-name">{a.name}</span>
                            <span className="activity-meta">
                              {a.date ? `${formatDateShort(a.date)} · ` : ""}
                              {formatDistance(a.distanceKm)} · {formatDuration(a.durationSec)}
                              {a.paceSecPerKm ? ` · ${formatPace(a.paceSecPerKm)}` : ""}
                              {a.ascentM != null ? ` · +${a.ascentM} m` : ""}
                            </span>
                            <label className="activity-link">
                              <span>Gara collegata</span>
                              <select
                                value={a.raceId ?? ""}
                                onChange={(e) => onLinkActivity(a.id, e.target.value)}
                                aria-label={`Collega ${a.name} a una gara`}
                              >
                                <option value="">Nessuna gara</option>
                                {linkedChoices.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {formatDateShort(r.date)} · {r.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {linked && <span className="activity-linked">→ {linked.name}</span>}
                          </div>
                          <div className="activity-actions">
                            <button
                              type="button"
                              className="btn-outline small"
                              onClick={() => onShowTrack(a.id)}
                              disabled={a.points.length < 2}
                            >
                              Mappa
                            </button>
                            <button
                              type="button"
                              className="res-share"
                              onClick={() => onDeleteActivity(a.id)}
                              aria-label={`Elimina ${a.name}`}
                              title="Elimina attività"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <section className="card">
              <div className="card-head">
                <h3>Risultati</h3>
                <span className="card-note">{results.length} in totale</span>
              </div>
              {results.length === 0 ? (
                <p className="hint">Nessun risultato pubblicato per questo atleta.</p>
              ) : (
                <>
                  <div className="res-list">
                    {results.slice(0, shown).map((r, idx) => {
                      const race = raceById.get(r.raceId);
                      if (!race) return null;
                      const podium = isPodium(r.pos);
                      return (
                        <div className="res-item" key={`${r.raceId}-${r.cls}-${idx}`}>
                          <button type="button" className="res-main" onClick={() => onOpenRace(r.raceId)}>
                            <span className="res-date">{formatDateShort(race.date)}</span>
                            <span className="res-info">
                              <span className="res-race">{race.name}</span>
                              <span className="res-sub">
                                {race.place || race.province} · {r.cls}
                              </span>
                            </span>
                            <span className={`res-pos${podium ? " podium" : ""}`}>
                              {r.pos ? posLabel(r.pos) : r.time && r.time !== "00:00:00" ? r.time : "—"}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="res-share"
                            onClick={() => shareResult(r)}
                            aria-label="Condividi questo risultato"
                            title="Condividi risultato"
                          >
                            ⤴
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {shown < results.length && (
                    <button
                      type="button"
                      className="btn-outline block"
                      onClick={() => setShown((v) => v + RESULTS_PAGE * 2)}
                    >
                      Mostra altri ({results.length - shown})
                    </button>
                  )}
                </>
              )}
            </section>

            {isMe && (
              <section className="card settings-card">
                <h3>Altro</h3>
                <p className="hint">
                  I tuoi dati (profilo, gare salvate, società seguite, obiettivi, tracce GPX, impostazioni e
                  questionario) restano su questo dispositivo. Esportali per spostarli su un altro telefono o fare
                  un backup. Importando puoi unire i dati o sostituirli.
                </p>
                <div className="settings-links">
                  <button type="button" className="btn-primary" onClick={onOpenInfo}>
                    ℹ Info, impostazioni e privacy
                  </button>
                  <button type="button" className="btn-outline" onClick={onExportData}>
                    ⤓ Esporta dati
                  </button>
                  <label className="btn-outline file-btn">
                    ⤒ Importa dati
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => void onBackupFile(e.target.files?.[0])}
                    />
                  </label>
                  <button type="button" className="btn-outline" onClick={onOpenMyRaces}>
                    ★ Mie gare
                  </button>
                  <button type="button" className="btn-outline" onClick={onOpenSearch}>
                    ⌕ Cerca risultati
                  </button>
                  <a
                    className="btn-outline"
                    href="https://control-31.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ▶ Gioca Control-31
                  </a>
                </div>
                {backupMsg && <p className="results-empty">{backupMsg}</p>}
                {primaryClub && (
                  <p className="hint">
                    Segui anche la tua società:{" "}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onToggleFollowClub(primaryClub)}
                    >
                      {followingClubs.some((c) => norm(c) === norm(primaryClub))
                        ? "✓ Società seguita"
                        : `Segui ${primaryClub}`}
                    </button>
                  </p>
                )}
              </section>
            )}

            {pendingImport &&
              typeof document !== "undefined" &&
              createPortal(
                <div className="welcome-backdrop" role="dialog" aria-modal="true" aria-label="Importa backup">
                  <div className="welcome-card import-backup-card">
                    <button
                      type="button"
                      className="welcome-close"
                      onClick={() => setPendingImport(null)}
                      aria-label="Annulla importazione"
                    >
                      ✕
                    </button>
                    <div className="welcome-head">
                      <div>
                        <h2>Importa backup</h2>
                        <p>
                          {pendingImport.fileName}
                          {pendingImport.preview.exportedAt
                            ? ` · ${formatFeedUpdate(pendingImport.preview.exportedAt)}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <ul className="import-summary">
                      <li>
                        <span>Profilo atleta</span>
                        <b>{pendingImport.preview.athlete ?? "nessuno"}</b>
                      </li>
                      <li>
                        <span>Gare salvate</span>
                        <b>{pendingImport.preview.favorites}</b>
                      </li>
                      <li>
                        <span>Atleti seguiti</span>
                        <b>{pendingImport.preview.following}</b>
                      </li>
                      <li>
                        <span>Società seguite</span>
                        <b>{pendingImport.preview.followingClubs}</b>
                      </li>
                      <li>
                        <span>Gare obiettivo</span>
                        <b>{pendingImport.preview.goals}</b>
                      </li>
                      <li>
                        <span>Attività GPS</span>
                        <b>{pendingImport.preview.activities}</b>
                      </li>
                      <li>
                        <span>Impostazioni</span>
                        <b>{pendingImport.preview.hasSettings ? "incluse" : "non incluse"}</b>
                      </li>
                      <li>
                        <span>Profilo e obiettivi</span>
                        <b>{pendingImport.preview.hasProfile ? "incluso" : "non incluso"}</b>
                      </li>
                    </ul>
                    <p className="hint">Scegli cosa fare con i dati già presenti su questo dispositivo.</p>
                    <div className="import-choices">
                      <button type="button" className="btn-primary" onClick={() => confirmImport("merge")}>
                        Unisci ai dati attuali
                      </button>
                      <p className="hint">Aggiunge i dati del backup. Quelli già presenti restano.</p>
                      <button type="button" className="btn-outline danger" onClick={() => confirmImport("replace")}>
                        Sostituisci tutto
                      </button>
                      <p className="hint">Cancella i dati attuali e mette quelli del backup.</p>
                      <button type="button" className="btn-ghost" onClick={() => setPendingImport(null)}>
                        Annulla
                      </button>
                    </div>
                  </div>
                </div>,
                document.body,
              )}
          </>
        )}
      </div>
    </div>
  );
}
