#!/usr/bin/env python3
"""Build a search index of FISO results (athletes and clubs) into public/search/.

Results come from https://www.fiso.it/txt-risultati-gara/{id} for every race
with results. The index is split into small JSON shards by first letter of the
athlete surname and of the club name, so the app downloads only the shard it
needs when the user searches.

Usage:
  python3 scripts/build_search_index.py             # incremental update
  python3 scripts/build_search_index.py --full      # rebuild from scratch
  python3 scripts/build_search_index.py --workers 12 --min-year 2000
"""

import argparse
import concurrent.futures
import gzip
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RACES = os.path.join(ROOT, "data", "races.json")
OUT_DIR = os.path.join(ROOT, "public", "search")
META = os.path.join(OUT_DIR, "meta.json")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
LETTERS = [chr(c) for c in range(97, 123)]

ENTITIES = {
    "Ouml": "Ö", "ouml": "ö", "Auml": "Ä", "auml": "ä", "Uuml": "Ü", "uuml": "ü",
    "szlig": "ß", "egrave": "è", "eacute": "é", "agrave": "à", "ograve": "ò",
    "igrave": "ì", "ugrave": "ù", "ccedil": "ç", "euml": "ë", "iuml": "ï",
    "yuml": "ÿ", "deg": "°", "ndash": "–", "mdash": "—",
}


def decode_entities(s):
    def repl(m):
        ent = m.group(1)
        if ent.startswith("#"):
            try:
                code = int(ent[2:], 16) if ent[1].lower() == "x" else int(ent[1:], 10)
                return chr(code)
            except ValueError:
                return m.group(0)
        if ent in ENTITIES:
            return ENTITIES[ent]
        low = ent.lower()
        if low in ENTITIES:
            v = ENTITIES[low]
            return v.upper() if ent[0].isupper() and ent[0] != ent[0].lower() else v
        return html.unescape(m.group(0))

    return re.sub(r"&(#x?[0-9a-fA-F]+|[a-zA-Z]+);", repl, s)


def parse_results(raw):
    """Return entries [[class, pos, name, club, time], ...] from the FISO txt feed."""
    text = decode_entities(re.sub(r"<br\s*/?>", "\n", raw, flags=re.I).replace("\r", ""))
    lines = [l.strip() for l in text.split("\n")]
    entries = []
    current = None
    i = 0
    while i < len(lines):
        line = lines[i]
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        if not line or line.startswith("___"):
            i += 1
            continue
        if re.fullmatch(r"-{3,}", nxt):
            current = line
            i += 2
            continue
        m = re.match(r"^([^)]+)\)\s*(.*)$", line)
        if m and current:
            fields = [f.strip() for f in m.group(2).split("|")]
            if len(fields) >= 3:
                token = m.group(1).strip()
                pos = token if token.isdigit() else token.upper()
                name = fields[2] if len(fields) > 2 else ""
                club = fields[3] if len(fields) > 3 else ""
                time_s = fields[1] if len(fields) > 1 else ""
                if name:
                    entries.append([current, pos, name, club, time_s])
        i += 1
    return entries


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


# Words that many club names start with; they are skipped when choosing the shard.
GENERIC_CLUB_WORDS = {
    "asd", "a", "s", "d", "associazione", "sportiva", "dilettantistica", "pol", "polisportiva",
    "sport", "sportivo", "gs", "g", "gruppo", "us", "uisp", "societa", "circolo", "club", "ss",
    "ori", "orientamento", "orienteering", "orientering", "team", "scuola", "sezione", "delegazione",
}


def club_letters(club):
    """Shard letters for a club: every meaningful word, so any word of the name finds it."""
    tokens = norm(club).split()
    meaningful = [t for t in tokens if t not in GENERIC_CLUB_WORDS]
    use = meaningful if meaningful else tokens[:1]
    letters = {shard_letter(t[0]) for t in use if t}
    return letters or {"z"}


def athlete_initial(name):
    parts = norm(name).split()
    return parts[0][0] if parts else ""


def fetch_race(race, delay=0.25):
    rid = race["id"]
    url = f"https://www.fiso.it/txt-risultati-gara/{rid}"
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=25) as r:
                raw = r.read().decode("cp1252", "replace")
            head = raw[:300].lower()
            if "<html" in head or "<!doctype" in head:
                return rid, []
            return rid, parse_results(raw)
        except urllib.error.HTTPError as ex:
            if ex.code in (403, 429) and attempt < 2:
                time.sleep(8 * (attempt + 1))
                continue
            if attempt == 2:
                return rid, None
            time.sleep(1.5)
        except Exception:
            if attempt == 2:
                return rid, None
            time.sleep(1.5)
        finally:
            time.sleep(delay)
    return rid, None


def shard_letter(value):
    return value if value in LETTERS else "z"


def read_shard(path):
    if path.endswith(".gz"):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            return json.load(f)
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--full", action="store_true")
    ap.add_argument("--reshard-only", action="store_true", help="rewrite shards from existing data, no network")
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--min-year", type=int, default=2000)
    ap.add_argument("--out", default=OUT_DIR)
    ap.add_argument("--max-races", type=int, default=0, help="debug: limit fetched races")
    args = ap.parse_args()

    out_dir = args.out
    os.makedirs(out_dir, exist_ok=True)
    meta_path = os.path.join(out_dir, "meta.json")
    races = json.load(open(RACES, encoding="utf-8"))
    races = [r for r in races if r.get("hasResults") and r["date"][:4] >= str(args.min_year)]

    indexed = {}
    entries_by_race = {}
    old_ath = f"ath-{LETTERS[0]}.json"
    old_ath_gz = old_ath + ".gz"
    if (not args.full or args.reshard_only) and (os.path.exists(os.path.join(out_dir, old_ath)) or os.path.exists(os.path.join(out_dir, old_ath_gz))):
        try:
            if os.path.exists(meta_path):
                meta = json.load(open(meta_path, encoding="utf-8"))
                indexed = meta.get("races", {})
            for letter in LETTERS:
                p = os.path.join(out_dir, f"ath-{letter}.json")
                if not os.path.exists(p):
                    p += ".gz"
                if not os.path.exists(p):
                    continue
                data = read_shard(p)
                for rid, cls, pos, name, club, tm in data:
                    entries_by_race.setdefault(rid, []).append([cls, pos, name, club, tm])
        except Exception as ex:
            print("shard read error, full rebuild:", ex, flush=True)
            indexed = {}
            entries_by_race = {}

    # Re-fetch races not yet indexed, and recent ones whose results may be updated.
    today = time.strftime("%Y-%m-%d")
    cutoff = time.strftime("%Y-%m-%d", time.localtime(time.time() - 45 * 86400))
    todo = []
    if not args.reshard_only:
        for r in races:
            seen = indexed.get(r["id"])
            if r["id"] not in entries_by_race and seen is None:
                todo.append(r)
            elif r["date"] >= cutoff and seen != today:
                todo.append(r)
        if args.max_races:
            todo = todo[: args.max_races]
    print(f"races={len(races)} indexed={len(entries_by_race)} to_fetch={len(todo)}", flush=True)

    failed = 0
    done = 0
    t0 = time.time()
    with concurrent.futures.ThreadPoolExecutor(args.workers) as pool:
        futures = [pool.submit(fetch_race, r) for r in todo]
        for fut in concurrent.futures.as_completed(futures):
            rid, entries = fut.result()
            done += 1
            if entries is None:
                failed += 1
            else:
                entries_by_race[rid] = entries
                indexed[rid] = today
            if done % 100 == 0 or done == len(todo):
                print(f"  {done}/{len(todo)} failed={failed} elapsed={time.time()-t0:.0f}s", flush=True)

    # Drop races that no longer exist or have no results.
    valid_ids = {r["id"] for r in races}
    entries_by_race = {k: v for k, v in entries_by_race.items() if k in valid_ids and v}

    ath = {l: [] for l in LETTERS}
    club = {l: [] for l in LETTERS}
    for rid, entries in entries_by_race.items():
        for cls, pos, name, club_name, tm in entries:
            row = [rid, cls, pos, name, club_name, tm]
            ath[shard_letter(athlete_initial(name))].append(row)
            if club_name:
                for letter in sorted(club_letters(club_name)):
                    club[letter].append(row)

    total = sum(len(v) for v in ath.values())
    keep = set()
    for letter in LETTERS:
        for prefix, table in (("ath", ath), ("club", club)):
            name = f"{prefix}-{letter}.json.gz"
            keep.add(name)
            payload = json.dumps(table[letter], ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            with open(os.path.join(out_dir, name), "wb") as f:
                f.write(gzip.compress(payload, 6))
    # Remove old uncompressed shards from earlier versions.
    for name in os.listdir(out_dir):
        if (name.startswith("ath-") or name.startswith("club-")) and name.endswith(".json") and name not in keep:
            os.remove(os.path.join(out_dir, name))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump({"built": today, "races": indexed, "entries": total}, f, separators=(",", ":"))

    size = sum(os.path.getsize(os.path.join(out_dir, n)) for n in os.listdir(out_dir))
    print(f"DONE entries={total} races={len(entries_by_race)} failed={failed} size={size/1e6:.1f}MB", flush=True)


if __name__ == "__main__":
    main()
