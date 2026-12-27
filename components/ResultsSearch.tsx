"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Race } from "@/lib/types";
import { formatDateShort, normalizeText } from "@/lib/format";

type Props = {
  open: boolean;
  races: Race[];
  onClose: () => void;
  onSelect: (id: string) => void;
  onOpenAthlete: (a: { name: string; club: string }) => void;
};

// [raceId, class, pos, athlete, club, time]
type IndexEntry = [string, string, string, string, string, string];

type Hit = {
  race: Race;
  cls: string;
  pos: string;
  name: string;
  club: string;
  time: string;
};

const MAX_HITS = 150;

// Same generic leading words skipped by the index builder for club names.
const GENERIC_WORDS = new Set([
  "asd", "a", "s", "d", "associazione", "sportiva", "dilettantistica", "pol", "polisportiva",
  "sport", "sportivo", "gs", "g", "gruppo", "us", "uisp", "societa", "circolo", "club", "ss",
  "ori", "orientamento", "orienteering", "orientering", "team", "scuola", "sezione", "delegazione",
]);

/** First letters used to pick the shards: every meaningful word of the query (max 3). */
function shardLetters(query: string) {
  const tokens = query.split(/\s+/).filter(Boolean);
  const meaningful = tokens.filter((t) => !GENERIC_WORDS.has(t));
  const use = meaningful.length > 0 ? meaningful : tokens;
  const letters: string[] = [];
  for (const token of use) {
    const ch = token.charAt(0);
    if (/^[a-z]$/.test(ch) && !letters.includes(ch)) letters.push(ch);
    if (letters.length >= 3) break;
  }
  return letters;
}

async function decodeGzJson(res: Response): Promise<unknown> {
  const enc = (res.headers.get("content-encoding") || "").toLowerCase();
  if (enc.includes("gzip")) return res.json();
  if (typeof DecompressionStream !== "undefined" && res.body) {
    const stream = res.body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).json();
  }
  return JSON.parse(await res.text());
}

export default function ResultsSearch({ open, races, onClose, onSelect, onOpenAthlete }: Props) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const [searchedFor, setSearchedFor] = useState("");
  const cacheRef = useRef<Map<string, IndexEntry[]>>(new Map());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const raceById = useMemo(() => {
    const map = new Map<string, Race>();
    for (const r of races) map.set(r.id, r);
    return map;
  }, [races]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 180);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    const query = normalizeText(q.trim());
    if (query.length < 3) {
      setHits([]);
      setTotal(0);
      setLoading(false);
      setMissing(false);
      setSearchedFor("");
      return;
    }
    let alive = true;
    const timer = window.setTimeout(async () => {
      const letters = shardLetters(query);
      if (letters.length === 0) {
        setHits([]);
        setTotal(0);
        setMissing(false);
        setSearchedFor(query);
        setLoading(false);
        return;
      }
      setLoading(true);
      setMissing(false);
      const load = async (key: string): Promise<IndexEntry[] | null> => {
        const cached = cacheRef.current.get(key);
        if (cached) return cached;
        try {
          const res = await fetch(`/search/${key}.json.gz`);
          if (!res.ok) return null;
          const data = (await decodeGzJson(res)) as IndexEntry[];
          if (!Array.isArray(data)) return null;
          cacheRef.current.set(key, data);
          return data;
        } catch {
          return null;
        }
      };
      try {
        const keys: string[] = [];
        for (const letter of letters) keys.push(`ath-${letter}`, `club-${letter}`);
        const shards = await Promise.all(keys.map(load));
        if (!alive) return;
        if (shards.every((s) => s === null)) {
          setMissing(true);
          setHits([]);
          setTotal(0);
          setSearchedFor(query);
          setLoading(false);
          return;
        }
        const tokens = query.split(/\s+/).filter(Boolean);
        const seen = new Set<string>();
        const found: Hit[] = [];
        const scan = (rows: IndexEntry[] | null) => {
          if (!rows) return;
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const text = normalizeText(`${row[3]} ${row[4]}`);
            if (!tokens.every((t) => text.includes(t))) continue;
            const key = `${row[0]}|${row[1]}|${row[2]}|${row[3]}|${row[4]}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const race = raceById.get(row[0]);
            if (!race) continue;
            found.push({ race, cls: row[1], pos: row[2], name: row[3], club: row[4], time: row[5] });
          }
        };
        for (const shard of shards) scan(shard);
        found.sort((a, b) => b.race.date.localeCompare(a.race.date) || a.name.localeCompare(b.name, "it"));
        if (!alive) return;
        setTotal(found.length);
        setHits(found.slice(0, MAX_HITS));
        setSearchedFor(query);
        setLoading(false);
      } catch {
        if (!alive) return;
        setMissing(true);
        setHits([]);
        setTotal(0);
        setLoading(false);
      }
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [q, open, raceById]);

  return (
    <>
      {open && <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside
        className={`drawer list-drawer search-drawer${open ? " open" : ""}`}
        aria-label="Cerca atleta o società nei risultati"
        aria-hidden={!open}
      >
        <div className="drawer-head">
          <h2>⌕ RISULTATI</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi ricerca risultati">
            ✕
          </button>
        </div>

        <div className="search-tools">
          <input
            ref={inputRef}
            type="search"
            className="retro-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cognome atleta o società"
            aria-label="Cerca atleta o società nei risultati"
          />
          <p className="search-hint">
            Cerca per cognome dell&apos;atleta (es. Rossi) o per nome della società (es. Valtellina). I risultati
            vengono da FISO e coprono le gare con risultati pubblicati.
          </p>
        </div>

        <div className="search-results">
          {loading && (
            <div className="results-loading">
              <span className="spinner" /> Ricerca in corso…
            </div>
          )}

          {!loading && missing && (
            <p className="results-empty">
              Indice risultati non disponibile. Riprova più tardi o aggiorna l&apos;app.
            </p>
          )}

          {!loading && !missing && searchedFor && hits.length === 0 && (
            <p className="results-empty">Nessun risultato per &ldquo;{searchedFor}&rdquo;.</p>
          )}

          {!loading && hits.length > 0 && (
            <>
              <p className="results-summary">
                {total} risultat{total === 1 ? "o" : "i"} per &ldquo;{searchedFor}&rdquo;
                {total > hits.length ? ` · primi ${hits.length}` : ""}
              </p>
              <div className="search-list">
                {hits.map((hit, idx) => (
                  <div className="search-row" key={`${hit.race.id}-${hit.name}-${hit.cls}-${idx}`}>
                    <button
                      type="button"
                      className="search-row-main"
                      onClick={() => onSelect(hit.race.id)}
                    >
                      <span className="search-row-top">
                        <span className="search-date">{formatDateShort(hit.race.date)}</span>
                        <span className="search-race">{hit.race.name}</span>
                      </span>
                      <span className="search-athlete">
                        {hit.pos && /^\d+$/.test(hit.pos) ? `${hit.pos}° ` : hit.pos ? `${hit.pos} ` : ""}
                        {hit.name}
                      </span>
                      <span className="search-meta">
                        {hit.cls}
                        {hit.club ? ` · ${hit.club}` : ""}
                        {hit.time && hit.time !== "00:00:00" ? ` · ${hit.time}` : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="search-profile-btn"
                      onClick={() => onOpenAthlete({ name: hit.name, club: hit.club })}
                      title="Apri il profilo atleta"
                      aria-label={`Apri il profilo di ${hit.name}`}
                    >
                      Profilo
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
