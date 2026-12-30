"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Race } from "@/lib/types";
import { dateParts, daysFromToday, entriesInfo, formatDateShort, formatFeedUpdate, relativeLabel } from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";
import { feedbackMailto } from "@/lib/info";
import {
  computeStats,
  getAthleteResults,
  initials,
  isPodium,
  posLabel,
  type AthleteIdentity,
  type AthleteStats,
  type FeedItem,
} from "@/lib/athlete";

type Props = {
  today: string;
  myAthlete: AthleteIdentity | null;
  favoriteUpcoming: Race[];
  favoriteCount: number;
  weekendRaces: Race[];
  upcomingRaces: Race[];
  raceById: Map<string, Race>;
  saturday: string;
  sunday: string;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onOpenRace: (id: string) => void;
  onOpenProfile: () => void;
  onOpenWeekend: () => void;
  onOpenRaces: () => void;
  onOpenMyRaces: () => void;
  onOpenSearch: () => void;
  onOpenClubs: () => void;
  onOpenProfileSetup?: () => void;
  profileSummary?: string | null;
  onEditProfile?: () => void;
  feed: FeedItem[] | null;
  feedLoading: boolean;
  following: AthleteIdentity[];
  followingClubs: string[];
  canInstall: boolean;
  onInstall: () => void;
  updatedAt?: string | null;
  goalRaces: Race[];
  approachRaces: Race[];
  onOpenGoal: (id: string) => void;
};

const MEDALS: Record<string, string> = { "1": "🥇", "2": "🥈", "3": "🥉" };

export default function HomeView({
  today,
  myAthlete,
  favoriteUpcoming,
  favoriteCount,
  weekendRaces,
  upcomingRaces,
  raceById,
  saturday,
  sunday,
  favorites,
  onToggleFavorite,
  onOpenRace,
  onOpenProfile,
  onOpenWeekend,
  onOpenRaces,
  onOpenMyRaces,
  onOpenSearch,
  onOpenClubs,
  onOpenProfileSetup,
  profileSummary,
  onEditProfile,
  feed,
  feedLoading,
  following,
  followingClubs,
  canInstall,
  onInstall,
  updatedAt,
  goalRaces,
  approachRaces,
  onOpenGoal,
}: Props) {
  const [savedId, setSavedId] = useState<string | null>(null);
  const savedTimer = useRef<number | null>(null);
  const [stats, setStats] = useState<AthleteStats | null>(null);
  const [feedFilter, setFeedFilter] = useState<"all" | "podium">("all");
  const [feedExpanded, setFeedExpanded] = useState(false);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  // Level and career numbers for the greeting card (computed from the same local data as the profile).
  useEffect(() => {
    let alive = true;
    setStats(null);
    if (!myAthlete) return;
    getAthleteResults(myAthlete.name)
      .then((rows) => {
        if (!alive || !rows) return;
        setStats(computeStats(rows, raceById));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [myAthlete, raceById]);

  useEffect(() => {
    setFeedExpanded(false);
  }, [feedFilter]);

  const saveToCalendar = (race: Race) => {
    downloadRaceIcs(race);
    setSavedId(race.id);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedId(null), 2500);
  };

  // FISO lists names as "SURNAME Name": greet with the given name when present.
  const nameParts = myAthlete ? myAthlete.name.trim().split(/\s+/) : [];
  const rawGiven = nameParts.length > 1 ? nameParts[1] : nameParts[0] ?? "";
  const firstName = rawGiven ? rawGiven.charAt(0).toUpperCase() + rawGiven.slice(1).toLowerCase() : "";
  const weekendPreview = weekendRaces.slice(0, 3);
  const followingCount = following.length + followingClubs.length;

  const goal = goalRaces[0] ?? null;
  const goalDays = goal ? daysFromToday(goal.date, today) : null;

  // Do not show the goal race twice: the saved card skips it.
  const next = favoriteUpcoming.find((r) => r.id !== goal?.id) ?? null;
  const moreUpcoming = upcomingRaces
    .filter((r) => r.id !== goal?.id && r.id !== next?.id)
    .slice(0, 3);

  const podiumCount = useMemo(() => (feed ?? []).filter((f) => isPodium(f.pos)).length, [feed]);
  const feedFiltered = useMemo(
    () => (feed ?? []).filter((f) => feedFilter === "all" || isPodium(f.pos)),
    [feed, feedFilter],
  );
  const feedShown = feedExpanded ? feedFiltered : feedFiltered.slice(0, 5);

  return (
    <div className="page-scroll">
      <div className="page-inner home-page">
        <p className="feed-update">
          <span className="feed-dot" />
          Ultimo aggiornamento dal feed FISO: <b>{formatFeedUpdate(updatedAt) || "—"}</b>
        </p>

        {myAthlete ? (
          <button type="button" className="home-hello" onClick={onOpenProfile}>
            <span className="avatar">{initials(myAthlete.name)}</span>
            <span className="home-hello-text">
              <span className="home-hello-hi">Ciao, {firstName}</span>
              <span className="home-hello-sub">{myAthlete.club || "Il tuo profilo atleta"}</span>
              {stats && (
                <span className="home-level">
                  <span className="home-level-top">
                    <b>
                      Lv. {stats.level.index} · {stats.level.name}
                    </b>
                    <small>{stats.xp} XP</small>
                  </span>
                  <span className="home-xp">
                    <span className="home-xp-fill" style={{ width: `${stats.level.progress}%` }} />
                  </span>
                  <span className="home-level-stats">
                    {stats.total} gare · {stats.podiums} podi · {stats.wins} vittorie
                  </span>
                </span>
              )}
            </span>
            <span className="home-hello-go">Profilo →</span>
          </button>
        ) : (
          <div className="card cta-card">
            <div className="cta-icon">👤</div>
            <div className="cta-body">
              <h3>Il tuo profilo atleta</h3>
              <p>Trova il tuo nome: gare, podi, statistiche e obiettivi in un solo posto.</p>
            </div>
            <button type="button" className="btn-primary" onClick={onOpenProfile}>
              Crea
            </button>
          </div>
        )}

        {profileSummary && onEditProfile && (
          <button type="button" className="home-profile-bar" onClick={onEditProfile}>
            <span className="home-profile-text">
              <span className="home-profile-label">🎯 Profilo e obiettivi</span>
              <span className="home-profile-value">{profileSummary}</span>
            </span>
            <span className="home-hello-go">Modifica →</span>
          </button>
        )}

        {onOpenProfileSetup && (
          <div className="card cta-card">
            <div className="cta-icon">🎯</div>
            <div className="cta-body">
              <h3>Profilo e obiettivi</h3>
              <p>Imposta dove abiti, obiettivi e gare consigliate.</p>
            </div>
            <button type="button" className="btn-outline" onClick={onOpenProfileSetup}>
              Apri
            </button>
          </div>
        )}

        {/* Quick shortcuts */}
        <div className="home-tiles" role="group" aria-label="Scorciatoie">
          <button type="button" className="home-tile" onClick={onOpenRaces}>
            <span className="home-tile-icon">🗓️</span>
            <span className="home-tile-label">Gare</span>
          </button>
          <button type="button" className="home-tile" onClick={onOpenWeekend}>
            <span className="home-tile-icon">
              📅
              {weekendRaces.length > 0 && <span className="home-tile-badge">{weekendRaces.length}</span>}
            </span>
            <span className="home-tile-label">Weekend</span>
          </button>
          <button type="button" className="home-tile" onClick={onOpenSearch}>
            <span className="home-tile-icon">🔍</span>
            <span className="home-tile-label">Cerca</span>
          </button>
          <button type="button" className="home-tile" onClick={onOpenClubs}>
            <span className="home-tile-icon">👥</span>
            <span className="home-tile-label">Società</span>
          </button>
        </div>

        {canInstall && (
          <div className="card install-banner">
            <span className="cta-icon">📲</span>
            <div className="cta-body">
              <h3>Installa OriCal</h3>
              <p>Apri l&apos;app dalla schermata Home, anche offline.</p>
            </div>
            <button type="button" className="btn-outline" onClick={onInstall}>
              Installa
            </button>
          </div>
        )}

        {/* Goal race + preparation races */}
        {goal && (
          <section className="card goal-card">
            <div className="card-head">
              <h3>◎ Gara obiettivo</h3>
              {goalDays != null && (
                <span className="goal-count">
                  {goalDays === 0 ? "Oggi" : goalDays === 1 ? "Domani" : `Tra ${goalDays} giorni`}
                </span>
              )}
            </div>
            {(() => {
              const dp = dateParts(goal.date);
              const ent = entriesInfo(goal, today);
              return (
                <div className="next-body">
                  <button type="button" className="next-main" onClick={() => onOpenGoal(goal.id)}>
                    <span className="date-badge future big">
                      <span className="day">{dp.day}</span>
                      <span className="month">{dp.month}</span>
                      <span className="year">{dp.year}</span>
                    </span>
                    <span className="next-info">
                      <span className="next-name">{goal.name}</span>
                      <span className="next-meta">
                        {goal.place || goal.province || "—"} · {relativeLabel(goal.date, today)}
                      </span>
                      {ent && <span className={`next-entries tone-${ent.tone}`}>{ent.text}</span>}
                    </span>
                  </button>
                  {approachRaces.length > 0 && (
                    <div className="approach">
                      <span className="approach-title">Gare di avvicinamento</span>
                      {approachRaces.map((r) => (
                        <button
                          type="button"
                          key={r.id}
                          className="approach-row"
                          onClick={() => onOpenGoal(r.id)}
                        >
                          <span className="approach-date">{formatDateShort(r.date).replace(/ \d{4}$/, "")}</span>
                          <span className="approach-name">{r.name}</span>
                          <span className="wp-go">›</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="next-actions">
                    <button type="button" className="btn-primary" onClick={() => onOpenGoal(goal.id)}>
                      Dettagli
                    </button>
                    <button
                      type="button"
                      className={`btn-outline${savedId === goal.id ? " saved" : ""}`}
                      onClick={() => saveToCalendar(goal)}
                    >
                      {savedId === goal.id ? "✓ Salvata" : "＋ Calendario"}
                    </button>
                    <button
                      type="button"
                      className={`icon-toggle${favorites.includes(goal.id) ? " active" : ""}`}
                      onClick={() => onToggleFavorite(goal.id)}
                      aria-label={favorites.includes(goal.id) ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                      title={favorites.includes(goal.id) ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                    >
                      {favorites.includes(goal.id) ? "★" : "☆"}
                    </button>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* Next saved race (not already shown as goal) */}
        {next && (
          <section className="card next-card">
            <div className="card-head">
              <h3>Prossima gara salvata</h3>
              {favoriteCount > 0 && (
                <button type="button" className="link-btn" onClick={onOpenMyRaces}>
                  ★ Le mie gare ({favoriteCount}) →
                </button>
              )}
            </div>
            {(() => {
              const dp = dateParts(next.date);
              const ent = entriesInfo(next, today);
              const fav = favorites.includes(next.id);
              return (
                <div className="next-body">
                  <button type="button" className="next-main" onClick={() => onOpenRace(next.id)}>
                    <span className="date-badge future big">
                      <span className="day">{dp.day}</span>
                      <span className="month">{dp.month}</span>
                      <span className="year">{dp.year}</span>
                    </span>
                    <span className="next-info">
                      <span className="next-name">{next.name}</span>
                      <span className="next-meta">
                        {next.place || next.province || "—"} · {relativeLabel(next.date, today)}
                      </span>
                      {ent && <span className={`next-entries tone-${ent.tone}`}>{ent.text}</span>}
                    </span>
                  </button>
                  <div className="next-actions">
                    <button type="button" className="btn-primary" onClick={() => onOpenRace(next.id)}>
                      Dettagli
                    </button>
                    <button
                      type="button"
                      className={`btn-outline${savedId === next.id ? " saved" : ""}`}
                      onClick={() => saveToCalendar(next)}
                    >
                      {savedId === next.id ? "✓ Salvata" : "＋ Calendario"}
                    </button>
                    <button
                      type="button"
                      className={`icon-toggle${fav ? " active" : ""}`}
                      onClick={() => onToggleFavorite(next.id)}
                      aria-label={fav ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                      title={fav ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                    >
                      {fav ? "★" : "☆"}
                    </button>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* Upcoming races to discover and save */}
        <section className="card">
          <div className="card-head">
            <h3>Prossime gare</h3>
            {favoriteCount > 0 && (
              <button type="button" className="link-btn" onClick={onOpenMyRaces}>
                ★ Le mie gare ({favoriteCount}) →
              </button>
            )}
          </div>
          {moreUpcoming.length === 0 ? (
            <p className="hint">Nessuna altra gara in programma con i filtri attuali.</p>
          ) : (
            <div className="home-upcoming">
              {moreUpcoming.map((race) => {
                const dp = dateParts(race.date);
                const fav = favorites.includes(race.id);
                return (
                  <div className="home-race-row" key={race.id}>
                    <button type="button" className="home-race-main" onClick={() => onOpenRace(race.id)}>
                      <span className="wp-date">
                        <span className="wp-day">{dp.day}</span>
                        <span className="wp-month">{dp.month}</span>
                      </span>
                      <span className="wp-info">
                        <span className="wp-name">{race.name}</span>
                        <span className="wp-meta">
                          {race.place || race.province || "—"} · {relativeLabel(race.date, today)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`icon-toggle${fav ? " active" : ""}`}
                      onClick={() => onToggleFavorite(race.id)}
                      aria-label={fav ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                      title={fav ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                    >
                      {fav ? "★" : "☆"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <p className="home-upcoming-hint">Tocca ☆ per salvare una gara: la ritrovi con scadenze e avvisi.</p>
        </section>

        {/* This weekend */}
        <section className="card">
          <div className="card-head">
            <h3>Questo weekend</h3>
            <button type="button" className="link-btn" onClick={onOpenWeekend}>
              Vedi tutti ({weekendRaces.length}) →
            </button>
          </div>
          <p className="card-sub">
            {formatDateShort(saturday)} – {formatDateShort(sunday)}
          </p>
          {weekendPreview.length === 0 ? (
            <p className="hint">Nessuna gara in programma questo weekend con i filtri attuali.</p>
          ) : (
            <div className="weekend-preview">
              {weekendPreview.map((race) => {
                const dp = dateParts(race.date);
                return (
                  <button
                    type="button"
                    key={race.id}
                    className="weekend-preview-row"
                    onClick={() => onOpenRace(race.id)}
                  >
                    <span className="wp-date">
                      <span className="wp-day">{dp.day}</span>
                      <span className="wp-month">{dp.month}</span>
                    </span>
                    <span className="wp-info">
                      <span className="wp-name">{race.name}</span>
                      <span className="wp-meta">
                        {race.place || race.province || "—"}
                        {race.province ? ` · ${race.province}` : ""}
                      </span>
                    </span>
                    <span className="wp-go">›</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Activity feed */}
        <section className="card">
          <div className="card-head">
            <h3>Attività</h3>
            {followingCount > 0 && (
              <span className="card-note">
                {following.length} atlet{following.length === 1 ? "a" : "i"}
                {followingClubs.length > 0 ? ` · ${followingClubs.length} società` : ""}
              </span>
            )}
          </div>
          {followingCount === 0 && (
            <div className="feed-empty">
              <p className="hint">
                Segui atleti o la tua società per vedere qui i loro ultimi risultati.
              </p>
              <div className="next-actions">
                <button type="button" className="btn-primary" onClick={onOpenClubs}>
                  Cerca una società
                </button>
                <button type="button" className="btn-outline" onClick={onOpenSearch}>
                  Cerca un atleta
                </button>
              </div>
            </div>
          )}
          {followingCount > 0 && feedLoading && (
            <div className="results-loading">
              <span className="spinner" /> Carico le attività…
            </div>
          )}
          {followingCount > 0 && !feedLoading && feed && feed.length === 0 && (
            <p className="hint">Nessun risultato recente per gli atleti o le società che segui.</p>
          )}
          {followingCount > 0 && !feedLoading && feed && feed.length > 0 && (
            <>
              <div className="feed-filters" role="group" aria-label="Filtra attività">
                <button
                  type="button"
                  className={`feed-chip${feedFilter === "all" ? " active" : ""}`}
                  onClick={() => setFeedFilter("all")}
                >
                  Tutte ({feed.length})
                </button>
                <button
                  type="button"
                  className={`feed-chip${feedFilter === "podium" ? " active" : ""}`}
                  onClick={() => setFeedFilter("podium")}
                >
                  🏅 Podi ({podiumCount})
                </button>
              </div>
              {feedShown.length === 0 ? (
                <p className="hint">Nessun podio recente per ora.</p>
              ) : (
                <div className="feed-list">
                  {feedShown.map((item, idx) => (
                    <button
                      type="button"
                      key={`${item.raceId}-${item.name}-${item.cls}-${idx}`}
                      className="feed-row home-feed-row"
                      onClick={() => onOpenRace(item.raceId)}
                    >
                      <span className="feed-avatar">{initials(item.name)}</span>
                      <span className="feed-body">
                        <span className="feed-top">
                          <span className="feed-name">{item.name}</span>
                          <span className={`feed-pos${isPodium(item.pos) ? " podium" : ""}`}>
                            {isPodium(item.pos) && MEDALS[item.pos] ? `${MEDALS[item.pos]} ` : ""}
                            {item.pos ? posLabel(item.pos) : item.time && item.time !== "00:00:00" ? item.time : "—"}
                          </span>
                        </span>
                        <span className="feed-sub">
                          {item.race.name} · {item.cls} · {formatDateShort(item.race.date)}
                        </span>
                        {item.club && <span className="feed-club">{item.club}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {feedFiltered.length > 5 && (
                <button type="button" className="btn-outline feed-more" onClick={() => setFeedExpanded((v) => !v)}>
                  {feedExpanded ? "Mostra meno" : `Mostra tutti (${feedFiltered.length})`}
                </button>
              )}
            </>
          )}
        </section>

        <a
          className="home-feedback"
          href={feedbackMailto(
            "OriCal – segnalazione o suggerimento",
            "Ciao Riccardo,\n\nho una segnalazione / un suggerimento per OriCal:\n\n",
          )}
        >
          ✉ Segnala una modifica o un suggerimento
        </a>

        <p className="home-foot">
          Dati FISO · Aggiornamento giornaliero ·{" "}
          <a href="https://control-31.vercel.app/" target="_blank" rel="noopener noreferrer">
            Gioca Control-31 ↗
          </a>
        </p>
      </div>
    </div>
  );
}
