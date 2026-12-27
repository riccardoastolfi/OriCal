"use client";

import { useEffect, useRef, useState } from "react";
import type { Race } from "@/lib/types";
import { dateParts, entriesInfo, raceLevelLabel, relativeLabel } from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";

type SortMode = "smart" | "desc" | "asc";

type Props = {
  races: Race[];
  total: number;
  hasMore: boolean;
  onMore: () => void;
  sort: SortMode;
  onSort: (s: SortMode) => void;
  today: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  activeFilters: number;
  onResetFilters: () => void;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
};

export default function RacesTable({
  races,
  total,
  hasMore,
  onMore,
  sort,
  onSort,
  today,
  selectedId,
  onSelect,
  activeFilters,
  onResetFilters,
  favorites,
  onToggleFavorite,
}: Props) {
  const [savedId, setSavedId] = useState<string | null>(null);
  const savedTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  const saveToCalendar = (race: Race) => {
    downloadRaceIcs(race);
    setSavedId(race.id);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedId(null), 2500);
  };

  return (
    <section className="table-view" aria-label="Elenco gare in tabella">
      <div className="table-panel">
        <div className="table-head">
          <h2>
            GARE IN TABELLA <span className="count">{total}</span>
          </h2>
          <label className="table-sort">
            <span>ORDINA</span>
            <select value={sort} onChange={(e) => onSort(e.target.value as SortMode)} aria-label="Ordinamento">
              <option value="smart">PROSSIME PRIMA</option>
              <option value="desc">PIÙ RECENTI</option>
              <option value="asc">PIÙ VECCHIE</option>
            </select>
          </label>
        </div>

        {races.length === 0 ? (
          <div className="empty table-empty">
            <p>Nessuna gara con questi filtri.</p>
            {activeFilters > 0 && (
              <button type="button" className="px-btn red" onClick={onResetFilters}>
                AZZERA FILTRI
              </button>
            )}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="races-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Gara</th>
                  <th>Luogo</th>
                  <th>Esito</th>
                  <th className="t-cal-col">
                    <span className="t-cal-head">Calendario</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {races.map((race) => {
                  const future = race.date >= today;
                  const dp = dateParts(race.date);
                  const rel = relativeLabel(race.date, today);
                  const ent = future ? entriesInfo(race, today) : null;
                  const fav = favorites.includes(race.id);
                  const sub = [race.province, race.region].filter(Boolean).join(" · ");
                  return (
                    <tr
                      key={race.id}
                      className={`${future ? "future" : race.hasResults ? "with-res" : "past"}${
                        selectedId === race.id ? " selected" : ""
                      }`}
                      tabIndex={0}
                      onClick={() => onSelect(race.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(race.id);
                        }
                      }}
                    >
                      <td className="t-date">
                        <span className="t-day">
                          {dp.day} {dp.month}
                        </span>
                        <span className="t-year">{dp.year}</span>
                        {rel && <span className="t-rel">{rel}</span>}
                        {ent && <span className={`t-entries tone-${ent.tone}`}>{ent.short}</span>}
                      </td>
                      <td className="t-race">
                        <span className="t-title">
                          <button
                            type="button"
                            className={`fav-btn${fav ? " active" : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(race.id);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label={fav ? `Rimuovi ${race.name} dalle mie gare` : `Salva ${race.name} nelle mie gare`}
                            title={fav ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
                          >
                            {fav ? "★" : "☆"}
                          </button>
                          <span className="t-name">{race.name}</span>
                        </span>
                        <span className="t-place-inline">
                          {race.place || race.province || "—"}
                          {sub ? ` · ${sub}` : ""}
                        </span>
                        <span className="race-chips">
                          {race.disciplines.map((d) => (
                            <span key={d} className="chip">
                              {d}
                            </span>
                          ))}
                          {race.level && <span className="chip chip-level">{raceLevelLabel(race)}</span>}
                          {race.school && <span className="chip chip-school">Scuole</span>}
                          {race.relay && <span className="chip">Staffetta</span>}
                        </span>
                      </td>
                      <td className="t-place">
                        <span className="t-place-main">{race.place || race.province || "—"}</span>
                        {sub && <span className="t-place-sub">{sub}</span>}
                      </td>
                      <td className="t-status">
                        {future ? (
                          <span className="status status-future">In programma</span>
                        ) : race.hasResults ? (
                          <span className="status status-results">Risultati</span>
                        ) : (
                          <span className="status status-past">—</span>
                        )}
                      </td>
                      <td className="t-cal">
                        <button
                          type="button"
                          className={`cal-btn${savedId === race.id ? " saved" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            saveToCalendar(race);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          aria-label={`Aggiungi ${race.name} al calendario`}
                          title="Salva questa gara nel calendario"
                        >
                          {savedId === race.id ? (
                            <span className="cal-label">✓ Salvata</span>
                          ) : (
                            <>
                              <span aria-hidden="true">＋</span>
                              <span className="cal-label">Calendario</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {hasMore && (
              <div className="table-more">
                <button type="button" className="btn-more" onClick={onMore}>
                  + ALTRE GARE ({total - races.length})
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
