"use client";

import { useEffect, useMemo, useState } from "react";
import type { Race } from "@/lib/types";
import { DISCIPLINES, formatDateShort, ORGANI } from "@/lib/format";
import type { AthleteIdentity } from "@/lib/athlete";

type Scope = "national" | "region" | "nearby" | "all";
type Distance = "all" | "long" | "middle" | "sprint";
type RaceType = "all" | "individual" | "relay";
type SchoolMode = "tutte" | "escludi" | "solo";
type Objective = "podio" | "tecnica" | "partecipare" | "divertirsi";

type ProfilePrefs = {
  scope: Scope;
  region: string;
  discipline: string;
  distance: Distance;
  raceType: RaceType;
  level: string;
  school: SchoolMode;
  objective: Objective;
};

const STORAGE_KEY = "orical-profile-setup-v1";

const DEFAULT_PREFS: ProfilePrefs = {
  scope: "all",
  region: "",
  discipline: "Tutte",
  distance: "all",
  raceType: "all",
  level: "all",
  school: "tutte",
  objective: "partecipare",
};

type Props = {
  open: boolean;
  onClose: () => void;
  races: Race[];
  today: string;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSelectRaces: (ids: string[]) => void;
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

function matchesDistance(r: Race, d: Distance): boolean {
  if (d === "all") return true;
  const n = r.name.toLowerCase();
  if (d === "long") return n.includes("long");
  if (d === "middle") return n.includes("middle");
  if (d === "sprint") return n.includes("sprint");
  return true;
}

function loadPrefs(): ProfilePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ProfilePrefs>;
      if (typeof p.scope === "string") {
        return {
          scope: (["national", "region", "nearby", "all"].includes(p.scope) ? p.scope : "all") as Scope,
          region: typeof p.region === "string" ? p.region : "",
          discipline: typeof p.discipline === "string" ? p.discipline : "Tutte",
          distance: (["all", "long", "middle", "sprint"].includes(p.distance as string) ? p.distance : "all") as Distance,
          raceType: (["all", "individual", "relay"].includes(p.raceType as string) ? p.raceType : "all") as RaceType,
          level: typeof p.level === "string" ? p.level : "all",
          school: (["tutte", "escludi", "solo"].includes(p.school as string) ? p.school : "tutte") as SchoolMode,
          objective: (["podio", "tecnica", "partecipare", "divertirsi"].includes(p.objective as string) ? p.objective : "partecipare") as Objective,
        };
      }
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_PREFS };
}

function profileLabel(p: ProfilePrefs): { title: string; badge: string; desc: string } {
  if (p.raceType === "relay") return { title: "Staffettista", badge: "🤝", desc: "Lavoro di squadra e staffette" };
  if (p.distance === "long") return { title: "Fondista", badge: "🏃", desc: "Lunghe distanze" };
  if (p.distance === "sprint") return { title: "Sprinter", badge: "⚡", desc: "Velocità e tecnica" };
  if (p.scope === "national") return { title: "Competitore nazionale", badge: "🇮🇹", desc: "Gare di alto livello in tutta Italia" };
  if (p.scope === "region" || p.scope === "nearby") return { title: "Esploratore locale", badge: "🗺️", desc: "Gare vicino a casa" };
  return { title: "Polivalente", badge: "🧭", desc: "Un po' di tutto" };
}

const STEPS = [
  "Dove gareggi",
  "Disciplina",
  "Distanza",
  "Tipo di gara",
  "Livello",
  "Gare scolastiche",
  "Obiettivo",
  "Il tuo profilo",
];

export default function ProfileSetup({
  open,
  onClose,
  races,
  today,
  favorites,
  onToggleFavorite,
  onSelectRaces,
  onSelectNational,
  myAthlete,
  onClaimAthlete,
  onOpenRace,
}: Props) {
  const [prefs, setPrefs] = useState<ProfilePrefs>(() => loadPrefs());
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setPrefs(loadPrefs());
      setStep(0);
      setSaved(false);
    }
  }, [open]);

  const suggested = useMemo(() => {
    const list = races.filter((r) => {
      if (r.date < today) return false;
      // scope
      if (prefs.scope === "national" && !isNational(r)) return false;
      if ((prefs.scope === "region" || prefs.scope === "nearby") && prefs.region && r.organo !== prefs.region) return false;
      // discipline
      if (prefs.discipline !== "Tutte" && !r.disciplines.includes(prefs.discipline)) return false;
      // distance
      if (!matchesDistance(r, prefs.distance)) return false;
      // race type
      if (prefs.raceType === "relay" && !r.relay) return false;
      if (prefs.raceType === "individual" && r.relay) return false;
      // level
      if (prefs.level !== "all" && r.level !== prefs.level) return false;
      // school
      if (prefs.school === "escludi" && r.school) return false;
      if (prefs.school === "solo" && !r.school) return false;
      return true;
    });
    list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "it"));
    return list.slice(0, 24);
  }, [races, today, prefs]);

  const regionRaces = useMemo(() => {
    if (!prefs.region) return [];
    return races.filter((r) => r.date >= today && r.organo === prefs.region).map((r) => r.id);
  }, [races, today, prefs.region]);

  const nationalCount = useMemo(
    () => races.filter((r) => r.date >= today && isNational(r)).length,
    [races, today],
  );

  const label = profileLabel(prefs);

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const saveAllSuggested = () => {
    onSelectRaces(suggested.map((r) => r.id));
  };

  const saveRegion = () => {
    onSelectRaces(regionRaces.slice(0, 60));
  };

  const canNext = () => {
    if (step === 0 && (prefs.scope === "region" || prefs.scope === "nearby") && !prefs.region) return false;
    return true;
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
            <p>Questionario: rispondi e ti consiglio le gare. I dati restano su questo dispositivo.</p>
          </div>
        </div>

        {/* progress */}
        <div style={{ margin: "8px 0 12px" }}>
          <div style={{ height: 6, background: "#eee", borderRadius: 3, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${((step + 1) / STEPS.length) * 100}%`,
                background: "#ff6b35",
                transition: "width 0.2s",
              }}
            />
          </div>
          <div className="hint" style={{ marginTop: 4 }}>
            Passo {step + 1} di {STEPS.length}: {STEPS[step]}
          </div>
        </div>

        {step === 0 && (
          <section className="welcome-section">
            <h3>Dove gareggi?</h3>
            <div className="field">
              {(
                [
                  ["national", "Solo gare nazionali (Coppa Italia, Campionato Italiano)"],
                  ["region", "Solo nella mia regione"],
                  ["nearby", "Solo vicino a casa (stessa regione)"],
                  ["all", "Tutte le gare"],
                ] as [Scope, string][]
              ).map(([v, label]) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="scope"
                    checked={prefs.scope === v}
                    onChange={() => setPrefs((p) => ({ ...p, scope: v }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {(prefs.scope === "region" || prefs.scope === "nearby") && (
              <label className="field">
                <span>La tua regione (organo FISO)</span>
                <select
                  className="retro-input"
                  value={prefs.region}
                  onChange={(e) => setPrefs((p) => ({ ...p, region: e.target.value }))}
                >
                  <option value="">Seleziona…</option>
                  {ORGANI.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>
        )}

        {step === 1 && (
          <section className="welcome-section">
            <h3>Disciplina preferita</h3>
            <div className="field">
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <input
                  type="radio"
                  name="disc"
                  checked={prefs.discipline === "Tutte"}
                  onChange={() => setPrefs((p) => ({ ...p, discipline: "Tutte" }))}
                />
                <span>Tutte</span>
              </label>
              {DISCIPLINES.map((d) => (
                <label key={d.code} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="disc"
                    checked={prefs.discipline === d.code}
                    onChange={() => setPrefs((p) => ({ ...p, discipline: d.code }))}
                  />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="welcome-section">
            <h3>Distanza preferita</h3>
            <div className="field">
              {(
                [
                  ["all", "Tutte"],
                  ["long", "Long (lunga)"],
                  ["middle", "Middle (media)"],
                  ["sprint", "Sprint (corta)"],
                ] as [Distance, string][]
              ).map(([v, label]) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="dist"
                    checked={prefs.distance === v}
                    onChange={() => setPrefs((p) => ({ ...p, distance: v }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="welcome-section">
            <h3>Tipo di gara</h3>
            <div className="field">
              {(
                [
                  ["all", "Tutte"],
                  ["individual", "Solo individuali"],
                  ["relay", "Solo staffette"],
                ] as [RaceType, string][]
              ).map(([v, label]) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="type"
                    checked={prefs.raceType === v}
                    onChange={() => setPrefs((p) => ({ ...p, raceType: v }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="welcome-section">
            <h3>Livello</h3>
            <div className="field">
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <input
                  type="radio"
                  name="lvl"
                  checked={prefs.level === "all"}
                  onChange={() => setPrefs((p) => ({ ...p, level: "all" }))}
                />
                <span>Tutti i livelli</span>
              </label>
              {[
                ["M", "M. INT"],
                ["4", "4° livello"],
                ["3", "3° livello"],
                ["2", "2° livello"],
                ["1", "1° livello"],
              ].map(([code, label]) => (
                <label key={code} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="lvl"
                    checked={prefs.level === code}
                    onChange={() => setPrefs((p) => ({ ...p, level: code }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 5 && (
          <section className="welcome-section">
            <h3>Gare scolastiche</h3>
            <div className="field">
              {(
                [
                  ["tutte", "Includi tutte"],
                  ["escludi", "Escludi scolastiche"],
                  ["solo", "Solo scolastiche"],
                ] as [SchoolMode, string][]
              ).map(([v, label]) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="school"
                    checked={prefs.school === v}
                    onChange={() => setPrefs((p) => ({ ...p, school: v }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 6 && (
          <section className="welcome-section">
            <h3>Il tuo obiettivo</h3>
            <div className="field">
              {(
                [
                  ["podio", "Puntare al podio"],
                  ["tecnica", "Migliorare la tecnica"],
                  ["partecipare", "Partecipare e divertirsi"],
                  ["divertirsi", "Esplorare nuovi posti"],
                ] as [Objective, string][]
              ).map(([v, label]) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="obj"
                    checked={prefs.objective === v}
                    onChange={() => setPrefs((p) => ({ ...p, objective: v }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        {step === 7 && (
          <section className="welcome-section">
            <h3>Il tuo profilo: {label.badge} {label.title}</h3>
            <p className="hint">{label.desc}</p>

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
              <h3>Azioni rapide</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {prefs.scope === "national" && (
                  <button type="button" className="btn-outline" onClick={onSelectNational}>
                    Seleziona tutte le gare nazionali ({nationalCount})
                  </button>
                )}
                {(prefs.scope === "region" || prefs.scope === "nearby") && prefs.region && (
                  <button type="button" className="btn-outline" onClick={saveRegion}>
                    Salva gare della mia regione ({regionRaces.length})
                  </button>
                )}
                <button type="button" className="btn-primary" onClick={saveAllSuggested}>
                  Salva gare consigliate ({suggested.length})
                </button>
              </div>
            </section>

            <section className="welcome-section">
              <h3>Gare consigliate</h3>
              {suggested.length === 0 ? (
                <p className="hint">Nessuna gara con questi criteri. Torna indietro e allarga i filtri.</p>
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
                              {formatDateShort(r.date)} · {r.place || r.province} · {r.level ? `Liv. ${r.level}` : ""}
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
          </section>
        )}

        <div className="welcome-foot">
          <button
            type="button"
            className="btn-link"
            onClick={() => (step > 0 ? setStep((s) => s - 1) : onClose())}
          >
            {step > 0 ? "Indietro" : "Chiudi"}
          </button>
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              className="btn-primary welcome-start"
              onClick={() => setStep((s) => s + 1)}
              disabled={!canNext()}
            >
              Avanti
            </button>
          ) : (
            <button type="button" className="btn-primary welcome-start" onClick={save}>
              {saved ? "✓ Salvato" : "Salva profilo"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
