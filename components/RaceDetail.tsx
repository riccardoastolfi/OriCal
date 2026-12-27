"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Race, RaceResults } from "@/lib/types";
import {
  STATUS_LABELS,
  entriesInfo,
  formatDateLong,
  formatDateShort,
  normalizeText,
  raceLevelLabel,
  relativeLabel,
} from "@/lib/format";
import { downloadRaceIcs } from "@/lib/calendar";
import { feedbackMailto } from "@/lib/info";

type Props = {
  race: Race;
  today: string;
  onClose: () => void;
  favorite: boolean;
  onToggleFavorite: () => void;
  goal?: boolean;
  onToggleGoal?: () => void;
};

type Row = {
  className: string;
  pos: string | null;
  code: string | null;
  time: string;
  name: string;
  club: string;
};

export default function RaceDetail({ race, today, onClose, favorite, onToggleFavorite, goal, onToggleGoal }: Props) {
  const [data, setData] = useState<RaceResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [selectedClass, setSelectedClass] = useState("");
  const [athleteQuery, setAthleteQuery] = useState("");
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);

  const past = race.date < today;
  const rel = relativeLabel(race.date, today);
  const ent = entriesInfo(race, today);
  const multiDay = Boolean(race.endDate && race.endDate > race.date);
  const navTarget =
    race.lat != null && race.lng != null
      ? `${race.lat},${race.lng}`
      : [race.place, race.province, race.region, "Italia"].filter(Boolean).join(", ");
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(navTarget)}`;

  useEffect(() => {
    setData(null);
    setError(false);
    setSelectedClass("");
    setAthleteQuery("");
    if (!race.hasResults) return;
    let alive = true;
    setLoading(true);
    fetch(`/api/results/${race.id}`)
      .then((res) => {
        if (!res.ok) throw new Error("http");
        return res.json() as Promise<RaceResults>;
      })
      .then((json) => {
        if (!alive) return;
        setData(json);
        setSelectedClass(json.classes[0]?.name ?? "");
      })
      .catch(() => {
        if (alive) setError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [race.id, race.hasResults]);

  // Close with Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  const saveToCalendar = () => {
    downloadRaceIcs(race);
    setSaved(true);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 2500);
  };

  const q = normalizeText(athleteQuery.trim());
  const searching = q.length >= 2;

  const rows: Row[] = useMemo(() => {
    if (!data) return [];
    if (searching) {
      const out: Row[] = [];
      for (const c of data.classes) {
        for (const e of c.entries) {
          if (normalizeText(`${e.name} ${e.club}`).includes(q)) {
            out.push({ className: c.name, ...e });
          }
        }
      }
      return out;
    }
    const c = data.classes.find((x) => x.name === selectedClass) ?? data.classes[0];
    return c ? c.entries.map((e) => ({ className: c.name, ...e })) : [];
  }, [data, searching, q, selectedClass]);

  const fisoRaceUrl = `https://www.fiso.it/gara/${race.id}`;
  const fisoResultsUrl = `https://www.fiso.it/${race.relay ? "risultati-ufficiali-staffetta" : "risultati-ufficiali"}/${race.id}`;
  const fisoEntriesUrl = `https://www.fiso.it/iscrizioni/${race.id}`;
  const liveloxUrl =
    race.lat != null && race.lng != null
      ? `https://www.livelox.com/?tab=allEvents&timePeriod=allTime&north=${(race.lat + 0.12).toFixed(3)}&south=${(race.lat - 0.12).toFixed(3)}&west=${(race.lng - 0.2).toFixed(3)}&east=${(race.lng + 0.2).toFixed(3)}&sorting=relevance&map=true`
      : `https://www.livelox.com/?tab=allEvents&country=ITA&q=${encodeURIComponent(race.name)}&timePeriod=allTime&sorting=relevance&map=true`;

  return (
    <section className="detail" aria-label={`Dettagli gara ${race.name}`}>
      <button type="button" className="detail-close" onClick={onClose} aria-label="Chiudi dettagli">
        ✕
      </button>

      <div className="detail-scroll">
        <div className="detail-head">
          <div className="detail-tags">
            <span className={`tag ${past ? "tag-past" : "tag-future"}`}>
              {past ? "Gara passata" : "In programma"}
            </span>
            {race.disciplines.map((d) => (
              <span key={d} className="tag tag-discipline">
                {d}
              </span>
            ))}
            {race.level && <span className="tag tag-level">{raceLevelLabel(race)}</span>}
            {race.school && <span className="tag tag-level">Scuole</span>}
            {race.relay && <span className="tag tag-level">Staffetta</span>}
            {goal && <span className="tag tag-orange">◎ Gara obiettivo</span>}
            {multiDay && race.endDate && (
              <span className="tag tag-level">Fino al {formatDateShort(race.endDate)}</span>
            )}
          </div>
          <h2>{race.name}</h2>
          <p className="detail-date">
            {formatDateLong(race.date)}
            {rel && <span className="detail-rel"> · {rel}</span>}
          </p>
          <p className="detail-place">
            {race.place || race.province}
            {race.region && <span className="detail-region"> · {race.region}</span>}
          </p>
          {ent && <p className={`detail-entries tone-${ent.tone}`}>{ent.text}</p>}
          {race.geo && race.geo !== "place" && (
            <p className="detail-geo">
              {race.geo === "province"
                ? `Posizione indicativa: capoluogo di provincia (${race.province}).`
                : "Posizione approssimativa sulla mappa."}
            </p>
          )}
        </div>

        <div className="detail-links">
          <button
            type="button"
            className={`fav-link${favorite ? " active" : ""}`}
            onClick={onToggleFavorite}
            title={favorite ? "Rimuovi dalle mie gare" : "Salva nelle mie gare"}
          >
            {favorite ? "★ Nelle mie gare" : "☆ Salva nelle mie gare"}
          </button>
          {onToggleGoal && (
            <button
              type="button"
              className={`cal-link goal-link${goal ? " saved" : ""}`}
              onClick={onToggleGoal}
              title={goal ? "Togli dagli obiettivi" : "Imposta come gara obiettivo"}
            >
              {goal ? "✓ Gara obiettivo" : "◎ Gara obiettivo"}
            </button>
          )}
          <button
            type="button"
            className={`cal-link${saved ? " saved" : ""}`}
            onClick={saveToCalendar}
            title="Salva questa gara nel calendario"
          >
            {saved ? "✓ Salvata in calendario" : "＋ Aggiungi al calendario"}
          </button>
          <a className="nav-link" href={mapsUrl} target="_blank" rel="noopener noreferrer">
            ➤ Naviga ↗
          </a>
          <a href={fisoRaceUrl} target="_blank" rel="noopener noreferrer">
            Scheda FISO ↗
          </a>
          {race.hasResults && (
            <>
              <a href={fisoResultsUrl} target="_blank" rel="noopener noreferrer">
                Risultati su FISO ↗
              </a>
              <a href={liveloxUrl} target="_blank" rel="noopener noreferrer" title="Cerca questa gara su Livelox">
                Percorso su Livelox ↗
              </a>
            </>
          )}
          {!past && (
            <a href={fisoEntriesUrl} target="_blank" rel="noopener noreferrer">
              Iscrizioni FISO ↗
            </a>
          )}
          <a
            className="cal-link feedback-link"
            href={feedbackMailto(
              `OriCal – segnalazione gara: ${race.name}`,
              [
                "Ciao Riccardo,",
                "",
                "segnalo una modifica per questa gara:",
                "",
                `Gara: ${race.name}`,
                `Data: ${formatDateShort(race.date)}`,
                `Luogo: ${race.place || race.province || "—"}`,
                `ID: ${race.id}`,
                `Link: https://orical.vercel.app/?gara=${race.id}`,
                "",
                "Modifica da segnalare:",
                "",
              ].join("\n"),
            )}
            title="Scrivi a Riccardo per segnalare una modifica a questa gara"
          >
            ✉ Segnala modifica
          </a>
        </div>

        <div className="detail-results">
          <h3>Risultati</h3>

          {!race.hasResults && (
            <p className="results-empty">
              {past
                ? "FISO non pubblica risultati ufficiali per questa gara. Apri la scheda FISO per vedere se ci sono altre informazioni."
                : "I risultati saranno disponibili dopo la gara."}
            </p>
          )}

          {race.hasResults && loading && (
            <div className="results-loading">
              <span className="spinner" /> Caricamento risultati…
            </div>
          )}

          {race.hasResults && error && (
            <p className="results-empty">
              Non è stato possibile caricare i risultati. Riprova o aprili direttamente su FISO.
            </p>
          )}

          {race.hasResults && data && !loading && !error && (
            <>
              {!data.available ? (
                <p className="results-empty">
                  Nessun risultato disponibile per questa gara.{" "}
                  <a href={fisoResultsUrl} target="_blank" rel="noopener noreferrer">
                    Apri la pagina FISO ↗
                  </a>
                </p>
              ) : (
                <>
                  <div className="results-toolbar">
                    <select
                      value={selectedClass}
                      onChange={(e) => {
                        setSelectedClass(e.target.value);
                        setAthleteQuery("");
                      }}
                      disabled={searching}
                      aria-label="Categoria"
                    >
                      {data.classes.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.entries.length})
                        </option>
                      ))}
                    </select>
                    <input
                      type="search"
                      value={athleteQuery}
                      onChange={(e) => setAthleteQuery(e.target.value)}
                      placeholder="Cerca atleta o società"
                      aria-label="Cerca atleta o società"
                    />
                  </div>

                  <p className="results-summary">
                    {searching
                      ? `${rows.length} risultat${rows.length === 1 ? "o" : "i"} per “${athleteQuery.trim()}”`
                      : `${data.classes.length} categorie · ${data.total} atleti in classifica`}
                  </p>

                  {rows.length === 0 ? (
                    <p className="results-empty">Nessun risultato trovato.</p>
                  ) : (
                    <div className="results-table">
                      <div className="results-row results-header">
                        <span>Pos.</span>
                        <span>{searching ? "Atleta / Categoria" : "Atleta"}</span>
                        <span>Tempo</span>
                      </div>
                      {rows.map((row, idx) => {
                        const rank = row.pos ? Number(row.pos) : null;
                        const medal = !searching && rank != null && rank <= 3 ? ` medal-${rank}` : "";
                        return (
                          <div className={`results-row${medal}`} key={`${row.className}-${row.name}-${idx}`}>
                            <span className="res-pos">
                              {row.pos ?? (
                                <abbr
                                  className="res-code"
                                  title={row.code ? STATUS_LABELS[row.code] ?? row.code : undefined}
                                >
                                  {row.code}
                                </abbr>
                              )}
                            </span>
                            <span className="res-athlete">
                              <span className="res-name">{row.name}</span>
                              {searching && <span className="res-class">{row.className}</span>}
                              {row.club && <span className="res-club">{row.club}</span>}
                            </span>
                            <span className="res-time">
                              {row.time && row.time !== "00:00:00" ? row.time : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="results-note">
                    Codici: NP non partito, RI ritirato, SQ squalificato, FT fuori tempo massimo. Dati da FISO.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
