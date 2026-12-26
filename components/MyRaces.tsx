"use client";

import { useEffect, useRef, useState } from "react";
import type { Race } from "@/lib/types";
import { dateParts, entriesInfo, relativeLabel } from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";
import type { NotifyPermission } from "@/lib/notify";

type Props = {
  open: boolean;
  races: Race[];
  today: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  notifyPermission: NotifyPermission;
  onEnableNotifications: () => void;
};

export default function MyRaces({
  open,
  races,
  today,
  onClose,
  onSelect,
  onRemove,
  notifyPermission,
  onEnableNotifications,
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
    <>
      {open && <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside
        className={`drawer list-drawer myraces-drawer${open ? " open" : ""}`}
        aria-label="Le mie gare"
        aria-hidden={!open}
      >
        <div className="drawer-head">
          <h2>
            ★ LE MIE GARE <span className="count">{races.length}</span>
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi le mie gare">
            ✕
          </button>
        </div>

        <div className="myraces-tools">
          {notifyPermission === "granted" ? (
            <span className="notify-state on">🔔 NOTIFICHE ATTIVE</span>
          ) : notifyPermission === "denied" ? (
            <span className="notify-state">NOTIFICHE BLOCCATE DAL BROWSER</span>
          ) : notifyPermission === "default" ? (
            <button type="button" className="px-btn cyan" onClick={onEnableNotifications}>
              🔔 ATTIVA NOTIFICHE
            </button>
          ) : null}
          <p>
            Le gare salvate restano su questo dispositivo. Ricevi un avviso per il giorno prima e per la scadenza
            iscrizioni quando l&apos;app è aperta o aggiornata.
          </p>
        </div>

        <div className="race-list">
          {races.length === 0 && (
            <div className="empty">
              <p>NESSUNA GARA SALVATA.</p>
              <p className="empty-hint">Tocca ☆ su una gara in tabella o nella scheda gara per ritrovarla qui.</p>
            </div>
          )}

          {races.map((race, idx) => {
            const future = race.date >= today;
            const dp = dateParts(race.date);
            const rel = relativeLabel(race.date, today);
            const ent = future ? entriesInfo(race, today) : null;
            const isNext = idx === 0 && future;
            return (
              <div
                key={race.id}
                className={`fav-card${future ? " future" : ""}${isNext ? " next" : ""}`}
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
                {isNext && <span className="fav-next">PROSSIMA GARA</span>}
                <div className="fav-card-main">
                  <span className={`date-badge${future ? " future" : ""}`}>
                    <span className="day">{dp.day}</span>
                    <span className="month">{dp.month}</span>
                    <span className="year">{dp.year}</span>
                  </span>
                  <span className="race-info">
                    <span className="race-name">{race.name}</span>
                    <span className="race-meta">
                      {race.place || race.region}
                      {rel ? ` · ${rel}` : ""}
                    </span>
                    {ent && <span className={`fav-entries tone-${ent.tone}`}>{ent.text}</span>}
                  </span>
                </div>
                <div className="fav-card-actions">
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
                    {savedId === race.id ? "✓ Salvata" : "＋ Calendario"}
                  </button>
                  <button
                    type="button"
                    className="fav-btn active"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(race.id);
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-label={`Rimuovi ${race.name} dalle mie gare`}
                    title="Rimuovi dalle mie gare"
                  >
                    ★
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
}
