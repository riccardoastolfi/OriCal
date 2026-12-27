"use client";

import { useEffect, useRef, useState } from "react";
import type { Race } from "@/lib/types";
import { entriesInfo, formatDateShort, raceLevelLabel } from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";

type Props = {
  races: Race[];
  saturday: string;
  sunday: string;
  today: string;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSelect: (id: string) => void;
  activeFilters: number;
  onResetFilters: () => void;
};

export default function WeekendView({
  races,
  saturday,
  sunday,
  today,
  favorites,
  onToggleFavorite,
  onSelect,
  activeFilters,
  onResetFilters,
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

  const days: { key: string; label: string }[] = [
    { key: saturday, label: "SABATO" },
    { key: sunday, label: "DOMENICA" },
  ];

  return (
    <section className="table-view weekend-view" aria-label="Gare di questo weekend">
      <div className="table-panel">
        <div className="table-head">
          <h2>
            QUESTO WEEKEND <span className="count">{races.length}</span>
          </h2>
          <span className="weekend-range">
            {formatDateShort(saturday)} – {formatDateShort(sunday)}
          </span>
        </div>

        {races.length === 0 ? (
          <div className="empty table-empty">
            <p>Nessuna gara questo weekend con questi filtri.</p>
            {activeFilters > 0 && (
              <button type="button" className="px-btn red" onClick={onResetFilters}>
                AZZERA FILTRI
              </button>
            )}
          </div>
        ) : (
          <div className="table-scroll">
            {days.map((day) => {
              const list = races.filter((r) => r.date === day.key);
              const isToday = day.key === today;
              return (
                <div className="weekend-day" key={day.key}>
                  <h3 className="weekend-day-head">
                    {day.label} {formatDateShort(day.key)}
                    {isToday && <span className="weekend-today">OGGI</span>}
                    <span className="weekend-day-count">{list.length}</span>
                  </h3>
                  {list.length === 0 ? (
                    <p className="weekend-empty">Nessuna gara in programma.</p>
                  ) : (
                    list.map((race) => {
                      const ent = entriesInfo(race, today);
                      const fav = favorites.includes(race.id);
                      return (
                        <div
                          key={race.id}
                          className="weekend-card"
                          role="button"
                          tabIndex={0}
                          onClick={() => onSelect(race.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelect(race.id);
                            }
                          }}
                        >
                          <div className="weekend-card-info">
                            <span className="t-name">{race.name}</span>
                            <span className="weekend-place">
                              {race.place || race.province || "—"}
                              {race.province ? ` · ${race.province}` : ""}
                            </span>
                            <span className="race-chips">
                              {race.disciplines.map((d) => (
                                <span key={d} className="chip">
                                  {d}
                                </span>
                              ))}
                              {race.level && <span className="chip chip-level">{raceLevelLabel(race)}</span>}
                              {race.school && <span className="chip chip-school">Scuole</span>}
                            </span>
                            {ent && <span className={`weekend-entries tone-${ent.tone}`}>{ent.text}</span>}
                          </div>
                          <div className="weekend-card-actions">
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
                              {savedId === race.id ? "✓" : "＋ Cal"}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
