"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { Race } from "@/lib/types";
import {
  DISCIPLINE_LABELS,
  LEVEL_LABELS,
  dateParts,
  normalizeText,
  raceLevelLabel,
  regionList,
  relativeLabel,
  yearList,
} from "@/lib/format";
import RaceDetail from "./RaceDetail";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="map-wrap">
      <div className="map-loading">Caricamento mappa…</div>
    </div>
  ),
});

type Props = {
  races: Race[];
  today: string;
};

type When = "all" | "future" | "past";
type SortMode = "smart" | "desc" | "asc";

const PAGE_SIZE = 60;

function localToday() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function Explorer({ races, today: serverToday }: Props) {
  const [today, setToday] = useState(serverToday);
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("all");
  const [discipline, setDiscipline] = useState("all");
  const [level, setLevel] = useState("all");
  const [region, setRegion] = useState("all");
  const [year, setYear] = useState("all");
  const [onlyResults, setOnlyResults] = useState(false);
  const [sort, setSort] = useState<SortMode>("smart");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [visible, setVisible] = useState(PAGE_SIZE);

  // Use the browser's date once mounted (the page is prerendered at build time).
  useEffect(() => {
    setToday(localToday());
  }, []);

  const stats = useMemo(() => {
    const future = races.filter((r) => r.date >= today).length;
    return {
      total: races.length,
      future,
      withResults: races.filter((r) => r.hasResults).length,
    };
  }, [races, today]);

  const regions = useMemo(() => regionList(races), [races]);
  const years = useMemo(() => yearList(races), [races]);

  // Pre-compute normalized haystack once.
  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of races) {
      map.set(r.id, normalizeText(`${r.name} ${r.place} ${r.province} ${r.region} ${r.date}`));
    }
    return map;
  }, [races]);

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    const list = races.filter((r) => {
      if (when === "future" && r.date < today) return false;
      if (when === "past" && r.date >= today) return false;
      if (discipline !== "all" && !r.disciplines.includes(discipline)) return false;
      if (level !== "all" && r.level !== level) return false;
      if (region !== "all" && r.region !== region) return false;
      if (year !== "all" && !r.date.startsWith(year)) return false;
      if (onlyResults && !r.hasResults) return false;
      if (q && !(searchIndex.get(r.id) ?? "").includes(q)) return false;
      return true;
    });

    const byName = (a: Race, b: Race) => a.name.localeCompare(b.name, "it");
    if (sort === "asc") {
      list.sort((a, b) => a.date.localeCompare(b.date) || byName(a, b));
    } else if (sort === "desc") {
      list.sort((a, b) => b.date.localeCompare(a.date) || byName(a, b));
    } else {
      list.sort((a, b) => {
        const fa = a.date >= today;
        const fb = b.date >= today;
        if (fa !== fb) return fa ? -1 : 1;
        const byDate = fa ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
        return byDate || byName(a, b);
      });
    }
    return list;
  }, [races, searchIndex, query, when, discipline, level, region, year, onlyResults, sort, today]);

  // Reset paging and selection when the filter result changes.
  const filterKey = `${query}|${when}|${discipline}|${level}|${region}|${year}|${onlyResults}|${sort}`;
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [filterKey]);

  useEffect(() => {
    if (selectedId && !filtered.some((r) => r.id === selectedId)) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  const selectedRace = useMemo(
    () => (selectedId ? races.find((r) => r.id === selectedId) ?? null : null),
    [races, selectedId],
  );

  const hasActiveFilters =
    query.trim() !== "" ||
    when !== "all" ||
    discipline !== "all" ||
    level !== "all" ||
    region !== "all" ||
    year !== "all" ||
    onlyResults;

  const resetFilters = () => {
    setQuery("");
    setWhen("all");
    setDiscipline("all");
    setLevel("all");
    setRegion("all");
    setYear("all");
    setOnlyResults(false);
  };

  const selectFromList = (id: string) => {
    setSelectedId(id);
    setFocusNonce((n) => n + 1);
  };

  const shown = filtered.slice(0, visible);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="28" height="28">
              <circle cx="16" cy="16" r="14" fill="#15803d" />
              <polygon points="21,10 14,14 10,22 18,18" fill="#fb923c" />
              <circle cx="16" cy="16" r="2" fill="#fff" />
            </svg>
          </div>
          <div>
            <h1>OriCal</h1>
            <p>Le gare di orienteering in Italia, su una mappa</p>
          </div>
        </div>
        <div className="stats">
          <span>
            <b>{stats.total}</b> gare
          </span>
          <span>
            <b>{stats.future}</b> in programma
          </span>
          <span>
            <b>{stats.withResults}</b> con risultati
          </span>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="controls">
            <div className="search-row">
              <input
                type="search"
                className="search-input"
                placeholder="Cerca gara, luogo, provincia…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Cerca gara"
              />
              <button
                type="button"
                className="btn-filters-mobile"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
              >
                Filtri
              </button>
            </div>

            <div className={`controls-body${filtersOpen ? " open" : ""}`}>
              <div className="segmented" role="group" aria-label="Stato della gara">
                {(
                  [
                    ["all", "Tutte"],
                    ["future", "In programma"],
                    ["past", "Passate"],
                  ] as [When, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={when === value ? "active" : ""}
                    onClick={() => setWhen(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="select-grid">
                <label>
                  <span>Anno</span>
                  <select value={year} onChange={(e) => setYear(e.target.value)}>
                    <option value="all">Tutti gli anni</option>
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Regione</span>
                  <select value={region} onChange={(e) => setRegion(e.target.value)}>
                    <option value="all">Tutte le regioni</option>
                    {regions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Disciplina</span>
                  <select value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
                    <option value="all">Tutte</option>
                    {Object.entries(DISCIPLINE_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {code} — {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Livello</span>
                  <select value={level} onChange={(e) => setLevel(e.target.value)}>
                    <option value="all">Tutti i livelli</option>
                    {Object.entries(LEVEL_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="controls-foot">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={onlyResults}
                    onChange={(e) => setOnlyResults(e.target.checked)}
                  />
                  <span>Solo gare con risultati</span>
                </label>
                {hasActiveFilters && (
                  <button type="button" className="btn-reset" onClick={resetFilters}>
                    Azzera filtri
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="list-head">
            <span>
              <b>{filtered.length}</b> gare trovate
              {filtered.length !== races.length ? ` su ${races.length}` : ""}
            </span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              aria-label="Ordinamento"
            >
              <option value="smart">Prossime prima</option>
              <option value="desc">Più recenti prima</option>
              <option value="asc">Dalla più vecchia</option>
            </select>
          </div>

          <div className="race-list">
            {shown.length === 0 && (
              <div className="empty">
                <p>Nessuna gara corrisponde ai filtri.</p>
                {hasActiveFilters && (
                  <button type="button" className="btn-reset" onClick={resetFilters}>
                    Azzera filtri
                  </button>
                )}
              </div>
            )}

            {shown.map((race) => {
              const future = race.date >= today;
              const dp = dateParts(race.date);
              const rel = relativeLabel(race.date, today);
              return (
                <button
                  type="button"
                  key={race.id}
                  className={`race-card${selectedId === race.id ? " selected" : ""}${future ? " future" : ""}`}
                  onClick={() => selectFromList(race.id)}
                >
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
                    <span className="race-chips">
                      {race.disciplines.map((d) => (
                        <span key={d} className="chip">
                          {d}
                        </span>
                      ))}
                      {race.level && <span className="chip chip-level">{raceLevelLabel(race)}</span>}
                      {race.hasResults && <span className="chip chip-res">Risultati</span>}
                    </span>
                  </span>
                </button>
              );
            })}

            {visible < filtered.length && (
              <button
                type="button"
                className="btn-more"
                onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}
              >
                Mostra altre gare ({filtered.length - visible})
              </button>
            )}
          </div>
        </aside>

        <main className="map-panel">
          <MapView
            races={filtered}
            selectedId={selectedId}
            onSelect={setSelectedId}
            focusNonce={focusNonce}
            today={today}
          />
          {selectedRace && (
            <RaceDetail race={selectedRace} today={today} onClose={() => setSelectedId(null)} />
          )}
        </main>
      </div>
    </div>
  );
}
