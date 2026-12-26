"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Race } from "@/lib/types";
import {
  DISCIPLINES,
  LEVELS,
  MONTHS,
  ORGANI,
  dateParts,
  normalizeText,
  raceLevelLabel,
  relativeLabel,
  yearList,
} from "@/lib/format";
import RaceDetail from "./RaceDetail";
import RacesTable from "./RacesTable";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="map-wrap">
      <div className="map-loading">CARICAMENTO MAPPA...</div>
    </div>
  ),
});

type Props = {
  races: Race[];
  today: string;
};

type When = "all" | "future" | "past";
type View = "map" | "table";
type SortMode = "smart" | "desc" | "asc";
type SchoolMode = "tutte" | "escludi" | "solo";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

const PAGE_SIZE = 60;
const ALL_DISCIPLINES = DISCIPLINES.map((d) => d.code);
const ALL_LEVELS = LEVELS.map((l) => l.code);

function localToday() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function Explorer({ races, today: serverToday }: Props) {
  const [today, setToday] = useState(serverToday);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [view, setView] = useState<View>("map");

  // Drawers
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  // FISO filters
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("future");
  const [disciplines, setDisciplines] = useState<string[]>(ALL_DISCIPLINES);
  const [levels, setLevels] = useState<string[]>(ALL_LEVELS);
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  const [organo, setOrgano] = useState("all");
  const [school, setSchool] = useState<SchoolMode>("tutte");
  const [onlyResults, setOnlyResults] = useState(false);
  const [sort, setSort] = useState<SortMode>("smart");
  const [visible, setVisible] = useState(PAGE_SIZE);

  // PWA + refresh
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const installPromptRef = useRef<InstallPromptEvent | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string, ms = 3200) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // The page is prerendered at build time: use the browser date after mount and
  // drop the cache-busting query parameter left by a manual refresh.
  useEffect(() => {
    setToday(localToday());
    if (typeof window !== "undefined" && window.location.search.includes("u=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  // Register the service worker (installable app + offline shell).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      const secure = window.isSecureContext || window.location.hostname === "localhost";
      if (secure) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }
  }, []);

  // Install button (Android/Chrome/Edge) + iOS hint.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ua = window.navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);
    if (isIos) setCanInstall(true);

    const onBip = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e as InstallPromptEvent;
      setCanInstall(true);
    };
    const onInstalled = () => {
      installPromptRef.current = null;
      setCanInstall(false);
      showToast("APP INSTALLATA!");
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [showToast]);

  const refreshApp = useCallback(
    async (reloadAfter: boolean) => {
      if (refreshing) return;
      setRefreshing(true);
      try {
        // Drop cached shell and ask the service worker to do the same.
        if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
          navigator.serviceWorker.controller.postMessage("CLEAR_CACHES");
        }
        if (typeof caches !== "undefined") {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        const res = await fetch(`/?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error("http " + res.status);
        setToday(localToday());
        setRefreshing(false);
        if (reloadAfter) {
          const url = new URL(window.location.href);
          url.searchParams.set("u", String(Date.now()));
          window.location.replace(url.toString());
        } else {
          showToast("DATI AGGIORNATI");
        }
      } catch {
        setRefreshing(false);
        showToast("AGGIORNAMENTO NON RIUSCITO: RIPROVA", 4200);
      }
    },
    [refreshing, showToast],
  );

  // Auto update every day at 00:00 (local time).
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const timer = window.setTimeout(() => {
      refreshApp(true);
    }, nextMidnight.getTime() - now.getTime());

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const nowStr = localToday();
      if (nowStr !== today) {
        setToday(nowStr);
        refreshApp(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [today, refreshApp]);

  const years = useMemo(() => yearList(races), [races]);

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
      if (disciplines.length === 0 || !r.disciplines.some((d) => disciplines.includes(d))) return false;
      if (levels.length === 0 || !levels.includes(r.level)) return false;
      if (year !== "all" && !r.date.startsWith(year)) return false;
      if (month !== "all" && r.date.slice(5, 7) !== month) return false;
      if (organo !== "all" && r.organo !== organo) return false;
      if (school === "escludi" && r.school) return false;
      if (school === "solo" && !r.school) return false;
      if (when === "future" && r.date < today) return false;
      if (when === "past" && r.date >= today) return false;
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
  }, [races, searchIndex, query, when, disciplines, levels, year, month, organo, school, onlyResults, sort, today]);

  const stats = useMemo(() => {
    const future = races.filter((r) => r.date >= today).length;
    return { total: races.length, future, withResults: races.filter((r) => r.hasResults).length };
  }, [races, today]);

  const filterKey = `${query}|${when}|${disciplines.join(",")}|${levels.join(",")}|${year}|${month}|${organo}|${school}|${onlyResults}|${sort}`;
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [filterKey]);

  useEffect(() => {
    if (selectedId && !filtered.some((r) => r.id === selectedId)) setSelectedId(null);
  }, [filtered, selectedId]);

  const selectedRace = useMemo(
    () => (selectedId ? races.find((r) => r.id === selectedId) ?? null : null),
    [races, selectedId],
  );

  const activeFilters = useMemo(() => {
    let n = 0;
    if (query.trim()) n++;
    if (when !== "all") n++;
    if (disciplines.length !== ALL_DISCIPLINES.length) n++;
    if (levels.length !== ALL_LEVELS.length) n++;
    if (year !== "all") n++;
    if (month !== "all") n++;
    if (organo !== "all") n++;
    if (school !== "tutte") n++;
    if (onlyResults) n++;
    return n;
  }, [query, when, disciplines, levels, year, month, organo, school, onlyResults]);

  const resetFilters = () => {
    setQuery("");
    setWhen("all");
    setDisciplines(ALL_DISCIPLINES);
    setLevels(ALL_LEVELS);
    setYear("all");
    setMonth("all");
    setOrgano("all");
    setSchool("tutte");
    setOnlyResults(false);
  };

  const toggleIn = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const selectFromList = (id: string) => {
    setSelectedId(id);
    setFocusNonce((n) => n + 1);
    if (window.innerWidth < 900) setListOpen(false);
  };

  const openFilters = () => {
    setFiltersOpen(true);
    setListOpen(false);
  };
  const switchView = (next: View) => {
    setView(next);
    if (next === "table") setListOpen(false);
  };
  const openList = () => {
    setListOpen(true);
    setFiltersOpen(false);
  };

  const handleInstall = async () => {
    const ev = installPromptRef.current;
    if (ev) {
      try {
        await ev.prompt();
        const choice = await ev.userChoice;
        if (choice.outcome === "accepted") {
          setCanInstall(false);
          installPromptRef.current = null;
        }
      } catch {
        setInstallHelp(true);
      }
    } else {
      setInstallHelp(true);
    }
  };

  const shown = filtered.slice(0, visible);

  return (
    <div className="app">
      <MapView
        races={filtered}
        selectedId={selectedId}
        onSelect={setSelectedId}
        focusNonce={focusNonce}
        today={today}
        fitKey={filterKey}
        hidden={view !== "map"}
      />

      {view === "table" && (
        <RacesTable
          races={shown}
          total={filtered.length}
          hasMore={visible < filtered.length}
          onMore={() => setVisible((v) => v + PAGE_SIZE * 2)}
          sort={sort}
          onSort={setSort}
          today={today}
          selectedId={selectedId}
          onSelect={setSelectedId}
          activeFilters={activeFilters}
          onResetFilters={resetFilters}
        />
      )}

      <header className="hud-top">
        <div className="brand">
          <img src="/icons/icon-192.png" alt="" width={38} height={38} className="brand-icon" />
          <div className="brand-text">
            <h1>ORICAL</h1>
            <p>GARE DI ORIENTEERING · ITALIA</p>
          </div>
        </div>
        <div className="hud-stats">
          <span>
            <b>{stats.total}</b> GARE
          </span>
          <span className="pink">
            <b>{stats.future}</b> IN PROGRAMMA
          </span>
          <span className="green">
            <b>{stats.withResults}</b> CON RISULTATI
          </span>
        </div>
        <nav className="hud-actions">
          <button
            type="button"
            className="px-btn cyan"
            onClick={() => refreshApp(true)}
            disabled={refreshing}
            title="Aggiorna le gare e i risultati"
          >
            {refreshing ? "CARICO..." : "↻ AGGIORNA"}
          </button>
          {canInstall && (
            <button type="button" className="px-btn yellow" onClick={handleInstall}>
              ▼ INSTALLA APP
            </button>
          )}
          <a
            className="px-btn pink"
            href="https://control-31.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
          >
            ▶ GIOCA: CONTROL-31
          </a>
        </nav>
      </header>

      <div className="hud-bottom">
        <button type="button" className="arcade-btn green" onClick={openFilters}>
          ☰ FILTRI
          {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
        </button>
        <div className="map-legend">
          <span>
            <i className="dot dot-future" /> IN PROGRAMMA
          </span>
          <span>
            <i className="dot dot-past-results" /> CON RISULTATI
          </span>
          <span>
            <i className="dot dot-past" /> SENZA RISULTATI
          </span>
        </div>
        <button type="button" className="arcade-btn yellow" onClick={openList}>
          ★ GARE ({filtered.length})
        </button>
      </div>

      <div className="view-switch" role="group" aria-label="Tipo di vista">
        <button
          type="button"
          className={view === "map" ? "active" : ""}
          aria-pressed={view === "map"}
          onClick={() => switchView("map")}
        >
          MAPPA
        </button>
        <button
          type="button"
          className={view === "table" ? "active" : ""}
          aria-pressed={view === "table"}
          onClick={() => switchView("table")}
        >
          TABELLA
        </button>
      </div>

      {filtersOpen && (
        <div className="drawer-backdrop" onClick={() => setFiltersOpen(false)} aria-hidden="true" />
      )}
      <aside
        className={`drawer filters-drawer${filtersOpen ? " open" : ""}`}
        aria-label="Filtri"
        aria-hidden={!filtersOpen}
      >
        <div className="drawer-head">
          <h2>FILTRI</h2>
          <button type="button" className="icon-btn" onClick={() => setFiltersOpen(false)} aria-label="Chiudi filtri">
            ✕
          </button>
        </div>
        <div className="drawer-body">
          <section className="fgroup">
            <h3>Cerca</h3>
            <input
              type="search"
              className="retro-input"
              placeholder="Gara, luogo, provincia..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Cerca gara"
            />
          </section>

          <section className="fgroup">
            <h3>Stato</h3>
            <div className="segmented" role="group" aria-label="Stato della gara">
              {(
                [
                  ["all", "TUTTE"],
                  ["future", "IN PROGRAMMA"],
                  ["past", "PASSATE"],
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
          </section>

          <section className="fgroup">
            <h3>Disciplina</h3>
            <div className="check-grid">
              {DISCIPLINES.map((d) => (
                <label key={d.code} className="check">
                  <input
                    type="checkbox"
                    checked={disciplines.includes(d.code)}
                    onChange={() => toggleIn(disciplines, d.code, setDisciplines)}
                  />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="fgroup">
            <h3>Interesse</h3>
            <div className="check-grid">
              {LEVELS.map((l) => (
                <label key={l.code} className="check">
                  <input
                    type="checkbox"
                    checked={levels.includes(l.code)}
                    onChange={() => toggleIn(levels, l.code, setLevels)}
                  />
                  <span>{l.label.toUpperCase()}</span>
                </label>
              ))}
            </div>
          </section>

          <div className="select-grid">
            <label>
              <span>Anno</span>
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="all">TUTTI</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Mese</span>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="all">TUTTI</option>
                {MONTHS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span2">
              <span>Organo</span>
              <select value={organo} onChange={(e) => setOrgano(e.target.value)}>
                <option value="all">TUTTI</option>
                {ORGANI.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span2">
              <span>Gare scolastiche</span>
              <select value={school} onChange={(e) => setSchool(e.target.value as SchoolMode)}>
                <option value="tutte">Tutte le gare</option>
                <option value="escludi">Escludi gare scolastiche</option>
                <option value="solo">Solo gare scolastiche</option>
              </select>
            </label>
          </div>

          <section className="fgroup">
            <label className="check">
              <input
                type="checkbox"
                checked={onlyResults}
                onChange={(e) => setOnlyResults(e.target.checked)}
              />
              <span>Solo gare con risultati</span>
            </label>
          </section>
        </div>
        <div className="drawer-foot">
          <button type="button" className="px-btn green big" onClick={() => setFiltersOpen(false)}>
            APPLICA ({filtered.length})
          </button>
          <button type="button" className="px-btn red" onClick={resetFilters} disabled={activeFilters === 0}>
            AZZERA
          </button>
        </div>
      </aside>

      {listOpen && (
        <div className="drawer-backdrop" onClick={() => setListOpen(false)} aria-hidden="true" />
      )}
      <aside className={`drawer list-drawer${listOpen ? " open" : ""}`} aria-label="Elenco gare" aria-hidden={!listOpen}>
        <div className="drawer-head">
          <h2>
            GARE <span className="count">{filtered.length}</span>
          </h2>
          <button type="button" className="icon-btn" onClick={() => setListOpen(false)} aria-label="Chiudi elenco">
            ✕
          </button>
        </div>
        <div className="list-tools">
          <span>Scegli una gara per vederla sulla mappa</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Ordinamento">
            <option value="smart">PROSSIME PRIMA</option>
            <option value="desc">PIÙ RECENTI</option>
            <option value="asc">PIÙ VECCHIE</option>
          </select>
        </div>
        <div className="race-list">
          {shown.length === 0 && (
            <div className="empty">
              <p>NESSUNA GARA CON QUESTI FILTRI.</p>
              {activeFilters > 0 && (
                <button type="button" className="px-btn red" onClick={resetFilters}>
                  AZZERA FILTRI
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
                    {race.school && <span className="chip chip-school">Scuole</span>}
                    {race.hasResults && <span className="chip chip-res">Risultati</span>}
                  </span>
                </span>
              </button>
            );
          })}
          {visible < filtered.length && (
            <button type="button" className="btn-more" onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}>
              + ALTRE GARE ({filtered.length - visible})
            </button>
          )}
        </div>
      </aside>

      {selectedRace && (
        <RaceDetail race={selectedRace} today={today} onClose={() => setSelectedId(null)} />
      )}

      {toast && <div className="toast">{toast}</div>}

      {installHelp && (
        <div className="modal-center" role="dialog" aria-label="Come installare l'app">
          <h3>INSTALLA ORICAL</h3>
          <p>
            <b>iPhone / iPad:</b> tocca Condividi e poi &ldquo;Aggiungi alla schermata Home&rdquo;.
          </p>
          <p>
            <b>Android / Chrome / Edge:</b> apri il menu del browser e tocca &ldquo;Installa app&rdquo; o
            &ldquo;Aggiungi alla schermata Home&rdquo;.
          </p>
          <button type="button" className="px-btn yellow" onClick={() => setInstallHelp(false)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}
