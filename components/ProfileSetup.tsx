"use client";

import { useEffect, useMemo, useState } from "react";
import type { Race } from "@/lib/types";
import { DISCIPLINES } from "@/lib/format";
import type { AthleteIdentity } from "@/lib/athlete";

type ProfilePrefs = {
  location: string;
  goals: string;
  project: string;
  discipline: string;
  national: boolean;
};

const STORAGE_KEY = "orical-profile-setup-v1";

type Props = {
  open: boolean;
  onClose: () => void;
  races: Race[];
  today: string;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSelectNational: () => void;
  myAthlete: AthleteIdentity | null;
  onClaimAthlete: () => void;
  onOpenRace: (id: string) => void;
};

function isNational(r: Race): boolean {
  if (r.level === "3") return true;
  const n = r.name.toLowerCase();
  return n.includes("coppa italia") || n.includes("campionato italiano");
}

function loadPrefs(): ProfilePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ProfilePrefs>;
      return {
        location: typeof p.location === "string" ? p.location : "",
        goals: typeof p.goals === "string" ? p.goals : "",
        project: typeof p.project === "string" ? p.project : "",
        discipline: typeof p.discipline === "string" ? p.discipline : "Tutte",
        national: typeof p.national === "boolean" ? p.national : false,
      };
    }
  } catch {
    /* ignore */
  }
  return { location: "", goals: "", project: "", discipline: "Tutte", national: false };
}

export default function ProfileSetup({
  open,
  onClose,
  races,
  today,
  favorites,
  onToggleFavorite,
  onSelectNational,
  myAthlete,
  onClaimAthlete,
  onOpenRace,
}: Props) {
  const [prefs, setPrefs] = useState<ProfilePrefs>(() => loadPrefs());
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setPrefs(loadPrefs());
      setSaved(false);
    }
  }, [open]);

  const suggested = useMemo(() => {
    const loc = prefs.location.trim().toLowerCase();
    const list = races.filter((r) => {
      if (r.date < today) return false;
      const nat = isNational(r);
      const local =
        loc.length > 0 &&
        (r.province.toLowerCase().includes(loc) ||
          r.region.toLowerCase().includes(loc) ||
          r.place.toLowerCase().includes(loc));
      if (prefs.discipline !== "Tutte" && !r.disciplines.includes(prefs.discipline)) return false;
      return nat || local;
    });
    list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "it"));
    return list.slice(0, 18);
  }, [races, today, prefs.location, prefs.discipline]);

  const nationalCount = useMemo(
    () => races.filter((r) => r.date >= today && isNational(r)).length,
    [races, today],
  );

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  if (!open) return null;

  return (
    <div className="welcome-backdrop" role="dialog" aria-modal="true" aria-label="Crea il tuo profilo">
      <div className="welcome-card">
        <button type="button" className="welcome-close" onClick={onClose} aria-label="Chiudi">
          ✕
        </button>
        <div className="welcome-head">
          <div>
            <h2>Crea il tuo profilo</h2>
            <p>Obiettivi, luogo e gare consigliate. I dati restano su questo dispositivo.</p>
          </div>
        </div>

        <section className="welcome-section">
          <h3>Profilo atleta</h3>
          {myAthlete ? (
            <p>
              Riscattato: <b>{myAthlete.name}</b> · {myAthlete.club || "Senza società"}
            </p>
          ) : (
            <button type="button" className="btn-primary" onClick={onClaimAthlete}>
              Riscatta il tuo profilo atleta
            </button>
          )}
        </section>

        <section className="welcome-section">
          <h3>Dove abiti</h3>
          <label className="field">
            <span>Provincia o regione</span>
            <input
              type="text"
              className="retro-input"
              value={prefs.location}
              onChange={(e) => setPrefs((p) => ({ ...p, location: e.target.value }))}
              placeholder="Es. Trento, Emilia-Romagna"
            />
          </label>
        </section>

        <section className="welcome-section">
          <h3>Obiettivi</h3>
          <label className="field">
            <span>Cosa vuoi migliorare</span>
            <textarea
              className="retro-input"
              rows={2}
              value={prefs.goals}
              onChange={(e) => setPrefs((p) => ({ ...p, goals: e.target.value }))}
              placeholder="Es. Migliorare la corsa in salita, podio in categoria"
            />
          </label>
          <label className="field">
            <span>Progetto stagione</span>
            <textarea
              className="retro-input"
              rows={2}
              value={prefs.project}
              onChange={(e) => setPrefs((p) => ({ ...p, project: e.target.value }))}
              placeholder="Es. Preparare il Campionato Italiano"
            />
          </label>
          <label className="field">
            <span>Disciplina preferita</span>
            <select
              className="retro-input"
              value={prefs.discipline}
              onChange={(e) => setPrefs((p) => ({ ...p, discipline: e.target.value }))}
            >
              <option value="Tutte">Tutte</option>
              {DISCIPLINES.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="welcome-section">
          <h3>Gare nazionali</h3>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={prefs.national}
              onChange={(e) => setPrefs((p) => ({ ...p, national: e.target.checked }))}
            />
            <span>Seguo tutte le gare nazionali (Coppa Italia, Campionato Italiano)</span>
          </label>
          <button type="button" className="btn-outline" onClick={onSelectNational}>
            Seleziona tutte le gare nazionali ({nationalCount})
          </button>
        </section>

        <section className="welcome-section">
          <h3>Gare consigliate</h3>
          {suggested.length === 0 ? (
            <p className="hint">Inserisci dove abiti o attiva le gare nazionali per vedere suggerimenti.</p>
          ) : (
            <div className="myrace-list">
              {suggested.map((r) => {
                const saved = favorites.includes(r.id);
                return (
                  <div key={r.id} className="myrace-row">
                    <button type="button" className="myrace-main" onClick={() => onOpenRace(r.id)}>
                      <span className="myrace-info">
                        <span className="myrace-name">{r.name}</span>
                        <span className="myrace-meta">
                          {r.date} · {r.place || r.province} · {r.level ? `Liv. ${r.level}` : ""}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={saved ? "btn-outline small" : "btn-primary"}
                      onClick={() => onToggleFavorite(r.id)}
                    >
                      {saved ? "★ Salvata" : "☆ Salva"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="welcome-foot">
          <button type="button" className="btn-link" onClick={onClose}>
            Chiudi
          </button>
          <button type="button" className="btn-primary welcome-start" onClick={save}>
            {saved ? "✓ Salvato" : "Salva profilo"}
          </button>
        </div>
      </div>
    </div>
  );
}
