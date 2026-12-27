#!/usr/bin/env python3
"""Build season rankings (clubs and athletes) from the FISO results index.

Reads all club-*.json.gz shards, removes duplicate rows, joins with race dates
from data/races.json and writes public/rankings/rankings.json.gz:

{
  "built": "YYYY-MM-DD",
  "years": {
    "2026": {
      "clubs": [{club, results, podiums, wins, athletes}, ...],
      "athletes": [{name, club, results, podiums, wins}, ...]
    }
  }
}
"""

import gzip
import json
import os
import re
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEARCH_DIR = os.path.join(ROOT, "public", "search")
OUT_DIR = os.path.join(ROOT, "public", "rankings")
RACES = os.path.join(ROOT, "data", "races.json")
TOP_CLUBS = 30
TOP_ATHLETES = 30


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", s)).strip()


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
        for rid, cls, pos, athlete, club, tm in data:
            key = (rid, cls, pos, athlete, club)
            if key in seen:
                continue
            seen.add(key)
            date = race_date.get(rid)
            if not date or not club:
                continue
            rows.append((rid, pos, athlete, club, date))

    years = {}
    for rid, pos, athlete, club, date in rows:
        year = date[:4]
        y = years.setdefault(year, {"clubs": {}, "athletes": {}})

        ck = norm(club)
        c = y["clubs"].get(ck)
        if c is None:
            c = {"club": club, "results": 0, "podiums": 0, "wins": 0, "athletes": set()}
            y["clubs"][ck] = c
        c["results"] += 1
        c["athletes"].add(norm(athlete))
        n = pos_number(pos)
        if n is not None:
            if n <= 3:
                c["podiums"] += 1
            if n == 1:
                c["wins"] += 1

        ak = (norm(athlete), ck)
        a = y["athletes"].get(ak)
        if a is None:
            a = {"name": athlete, "club": club, "results": 0, "podiums": 0, "wins": 0}
            y["athletes"][ak] = a
        a["results"] += 1
        if n is not None:
            if n <= 3:
                a["podiums"] += 1
            if n == 1:
                a["wins"] += 1

    out_years = {}
    for year in sorted(years, reverse=True):
        y = years[year]
        clubs = sorted(
            (
                {
                    "club": c["club"],
                    "results": c["results"],
                    "podiums": c["podiums"],
                    "wins": c["wins"],
                    "athletes": len(c["athletes"]),
                }
                for c in y["clubs"].values()
            ),
            key=lambda c: (-c["podiums"], -c["wins"], -c["results"], c["club"]),
        )[:TOP_CLUBS]
        athletes = sorted(
            y["athletes"].values(),
            key=lambda a: (-a["podiums"], -a["wins"], -a["results"], a["name"]),
        )[:TOP_ATHLETES]
        out_years[year] = {"clubs": clubs, "athletes": athletes}

    os.makedirs(OUT_DIR, exist_ok=True)
    payload = json.dumps(
        {"built": max(race_date.values())[:10], "years": out_years},
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    out_path = os.path.join(OUT_DIR, "rankings.json.gz")
    with open(out_path, "wb") as f:
        f.write(gzip.compress(payload, 9))
    print(f"wrote {out_path} years={len(out_years)} rows={len(rows)} size={os.path.getsize(out_path)/1e3:.1f}KB")


if __name__ == "__main__":
    main()
