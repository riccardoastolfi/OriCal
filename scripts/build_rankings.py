#!/usr/bin/env python3
"""Build season rankings data (clubs and athletes) from the FISO results index.

Reads all club-*.json.gz shards, removes duplicate rows and joins with race dates
from data/races.json. Writes:

- public/rankings/rankings.json.gz: index of available years
  {"built": "YYYY-MM-DD", "years": {"2026": {"rows": 30985, "races": 160}, ...}}
- public/rankings/year-YYYY.json.gz: compact result rows for that season
  [[raceId, class, pos, athlete, club, points], ...]

Points per race: 100 to the winner, then proportional to the number of ranked
athletes in the class (e.g. 2nd of 10 = 90, last of 10 = 10). Non-numeric
positions (DNF, DNS, ...) get 0 points. The app aggregates points and lets the
user filter by class, discipline, region, race level, race type and club.
"""

import datetime
import gzip
import json
import os
import re
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEARCH_DIR = os.path.join(ROOT, "public", "search")
OUT_DIR = os.path.join(ROOT, "public", "rankings")
RACES = os.path.join(ROOT, "data", "races.json")


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


def normalize_class(cls):
    return re.sub(r"\s+", " ", (cls or "").strip().upper())


def pos_number(pos):
    try:
        n = int(pos)
        return n if n >= 1 else None
    except (TypeError, ValueError):
        return None


def main():
    races = json.load(open(RACES, encoding="utf-8"))
    race_date = {r["id"]: r["date"] for r in races}

    seen = set()
    rows = []
    for name in sorted(os.listdir(SEARCH_DIR)):
        if not (name.startswith("club-") and name.endswith(".json.gz")):
            continue
        with gzip.open(os.path.join(SEARCH_DIR, name), "rt", encoding="utf-8") as f:
            data = json.load(f)
        for rid, cls, pos, athlete, club, _tm in data:
            cls_n = normalize_class(cls)
            key = (rid, cls_n, pos, athlete, club)
            if key in seen:
                continue
            seen.add(key)
            date = race_date.get(rid)
            if not date or not club or not athlete:
                continue
            rows.append([rid, cls_n, pos, athlete, club, date[:4]])

    # Field size per race + class (ranked athletes), used for points.
    field = {}
    for rid, cls_n, pos, _athlete, _club, _year in rows:
        n = pos_number(pos)
        if n is None:
            continue
        k = (rid, cls_n)
        cur = field.get(k)
        if cur is None:
            field[k] = [1, n]  # [count, max_pos]
        else:
            cur[0] += 1
            if n > cur[1]:
                cur[1] = n

    years = {}
    for rid, cls_n, pos, athlete, club, year in rows:
        n = pos_number(pos)
        pts = 0
        if n is not None:
            count, max_pos = field.get((rid, cls_n), (1, 1))
            size = max(count, max_pos, 1)
            pts = max(1, (100 * (size - n + 1) + size // 2) // size)
            if n == 1:
                pts = 100
        y = years.setdefault(year, {"rows": [], "races": set()})
        y["rows"].append([rid, cls_n, pos, athlete, club, pts])
        y["races"].add(rid)

    os.makedirs(OUT_DIR, exist_ok=True)
    # Remove stale season files from older builds.
    keep = set()
    meta_years = {}
    for year in sorted(years, reverse=True):
        y = years[year]
        out_name = f"year-{year}.json.gz"
        keep.add(out_name)
        payload = json.dumps(y["rows"], ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        out_path = os.path.join(OUT_DIR, out_name)
        with open(out_path, "wb") as f:
            f.write(gzip.compress(payload, 9))
        meta_years[year] = {"rows": len(y["rows"]), "races": len(y["races"])}

    for old in os.listdir(OUT_DIR):
        if old.startswith("year-") and old.endswith(".json.gz") and old not in keep:
            os.remove(os.path.join(OUT_DIR, old))

    built = datetime.date.today().isoformat()
    index_payload = json.dumps(
        {"built": built, "years": meta_years}, ensure_ascii=False, separators=(",", ":")
    ).encode("utf-8")
    index_path = os.path.join(OUT_DIR, "rankings.json.gz")
    with open(index_path, "wb") as f:
        f.write(gzip.compress(index_payload, 9))

    total_size = sum(os.path.getsize(os.path.join(OUT_DIR, n)) for n in os.listdir(OUT_DIR))
    print(
        f"wrote {index_path} years={len(meta_years)} rows={len(rows)} "
        f"files={len(keep) + 1} size={total_size / 1e6:.1f}MB"
    )


if __name__ == "__main__":
    main()
