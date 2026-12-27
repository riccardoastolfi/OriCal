#!/usr/bin/env python3
"""Scrape official FISO rankings (Coppa Italia, Lista Base, Campionato Italiano di Società).

Reads the public ranking pages on fiso.it for the current season and the previous
four seasons, using the same AJAX endpoint as the FISO website. Writes
public/rankings/fiso.json.gz:

{
  "built": "YYYY-MM-DD",
  "source": "FISO",
  "years": {
    "2026": {
      "athletes": [
        {"type": "CITA", "disc": "CO", "label": "Coppa Italia C-O",
         "url": "https://www.fiso.it/classifica-atleti/2026/CITA/CO",
         "categories": [{"code": "M45", "rows": [{"pos": 1, "name": "...", "club": "...", "points": 188}]}]}
      ],
      "clubs": [...]
    }
  }
}

Points are the official FISO points shown on fiso.it; this script does not
compute or change them.
"""

import concurrent.futures
import datetime
import gzip
import html
import http.cookiejar
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "rankings")
BASE = "https://www.fiso.it"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
YEARS_BACK = 2  # current season + 2 previous seasons
DISC_LABELS = {"CO": "C-O", "MTBO": "MTB-O", "SCIO": "SCI-O", "TRAILO": "TRAIL-O"}
ATHLETE_CLASSES = [
    ("CITA", "CO"), ("CITA", "MTBO"), ("CITA", "SCIO"), ("CITA", "TRAILO"), ("LB", "CO"),
]
CLUB_CLASSES = [("CITA", "CO"), ("CITA", "MTBO"), ("CITA", "SCIO"), ("CITA", "TRAILO")]
TYPE_LABELS = {"CITA": "Coppa Italia", "LB": "Lista Base"}


def strip_html(value):
    text = re.sub(r"<[^>]+>", "", value or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def first_link_text(value):
    m = re.search(r"<a\b[^>]*>(.*?)</a>", value or "", re.S | re.I)
    return strip_html(m.group(1) if m else value)


def parse_points(value):
    text = strip_html(value).replace(".", "").replace(",", ".")
    try:
        num = float(text)
    except ValueError:
        return 0
    return int(num) if num.is_integer() else round(num, 2)


def category_options(page_html):
    i = page_html.find("filtro_categoria_options")
    if i < 0:
        return []
    chunk = page_html[i:i + 12000]
    end = chunk.find("</ul>")
    if end >= 0:
        chunk = chunk[:end]
    values = re.findall(r"data-value=['\"]([^'\"]*)['\"]", chunk)
    return [v for v in values if v and v != "ALL"]


def make_opener():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", UA)]
    return opener


def fetch_text(opener, url, tries=3):
    for attempt in range(tries):
        try:
            with opener.open(url, timeout=25) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as ex:
            if ex.code == 404:
                return None
            if attempt == tries - 1:
                return None
            time.sleep(1.5 * (attempt + 1))
        except Exception:
            if attempt == tries - 1:
                return None
            time.sleep(1.5 * (attempt + 1))
    return None


def fetch_table(opener, endpoint, referer, columns):
    data = {
        "draw": "1",
        "start": "0",
        "length": "10000",
        "order[0][column]": "0",
        "order[0][dir]": "asc",
        "columnsDef[]": columns,
    }
    body = urllib.parse.urlencode(data, doseq=True).encode()
    req = urllib.request.Request(
        f"{BASE}/_site/_ajax/{endpoint}",
        data=body,
        headers={
            "User-Agent": UA,
            "X-Requested-With": "XMLHttpRequest",
            "Referer": referer,
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    try:
        with opener.open(req, timeout=25) as r:
            payload = json.loads(r.read().decode("utf-8", "replace"))
        return payload.get("aaData") or []
    except Exception:
        return []


def scrape_classification(year, kind, typ, disc):
    """Scrape one classification (all categories) for a year/kind/type/discipline."""
    section = "classifica-atleti" if kind == "athletes" else "classifica-societa"
    endpoint = "getTableClassAtleti.php" if kind == "athletes" else "getTableClassSocieta.php"
    columns = ["pos", "cat", "nome", "societa", "punti"] if kind == "athletes" else ["pos", "cat", "nome", "punti"]
    base_url = f"{BASE}/{section}/{year}/{typ}/{disc}"
    opener = make_opener()
    page = fetch_text(opener, base_url)
    if not page:
        return None
    title = re.search(r"<title>(.*?)</title>", page, re.S)
    if not title or "classifica" not in title.group(1).lower() and "coppa" not in title.group(1).lower() \
            and "lista" not in title.group(1).lower() and "campionato" not in title.group(1).lower():
        return None
    codes = category_options(page)
    if not codes:
        return None
    categories = []
    for code in codes:
        cat_url = f"{base_url}/{urllib.parse.quote(code)}"
        cat_page = fetch_text(opener, cat_url)
        if not cat_page:
            continue
        raw_rows = fetch_table(opener, endpoint, cat_url, columns)
        rows = []
        for row in raw_rows:
            pos_text = strip_html(row.get("pos", ""))
            m = re.match(r"^(\d+)", pos_text)
            if not m:
                continue
            pos = int(m.group(1))
            name = first_link_text(row.get("nome", ""))
            club = first_link_text(row.get("societa", "")) if kind == "athletes" else ""
            if not name:
                continue
            entry = {
                "pos": pos,
                "name": name,
                "club": club,
                "points": parse_points(row.get("punti", "")),
            }
            rows.append(entry)
        rows.sort(key=lambda r: (r["pos"], r["name"]))
        if rows:
            categories.append({"code": code, "rows": rows})
        time.sleep(0.04)
    if not categories:
        return None
    if kind == "athletes":
        label = f"{TYPE_LABELS.get(typ, typ)} {DISC_LABELS.get(disc, disc)}"
    else:
        label = f"Campionato Italiano di Società {DISC_LABELS.get(disc, disc)}"
    return {
        "kind": kind,
        "type": typ,
        "disc": disc,
        "label": label,
        "url": base_url,
        "categories": categories,
    }


def scrape_year(year):
    athlete_results = []
    club_results = []
    for typ, disc in ATHLETE_CLASSES:
        try:
            res = scrape_classification(year, "athletes", typ, disc)
            if res:
                athlete_results.append(res)
        except Exception as ex:
            print(f"  warn {year} athletes {typ}/{disc}: {ex}", flush=True)
    for typ, disc in CLUB_CLASSES:
        try:
            res = scrape_classification(year, "clubs", typ, disc)
            if res:
                club_results.append(res)
        except Exception as ex:
            print(f"  warn {year} clubs {typ}/{disc}: {ex}", flush=True)
    return year, {"athletes": athlete_results, "clubs": club_results}


def main():
    today = datetime.date.today()
    years = [str(today.year - i) for i in range(YEARS_BACK + 1)]
    out_years = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futures = [pool.submit(scrape_year, y) for y in years]
        for fut in concurrent.futures.as_completed(futures):
            year, data = fut.result()
            na = sum(len(c["rows"]) for k in data["athletes"] for c in k["categories"])
            nc = sum(len(c["rows"]) for k in data["clubs"] for c in k["categories"])
            print(f"year {year}: athletes={na} clubs={nc} classifications={len(data['athletes'])}/{len(data['clubs'])}", flush=True)
            if data["athletes"] or data["clubs"]:
                out_years[year] = data

    payload = {
        "built": today.isoformat(),
        "source": "FISO",
        "years": {y: out_years[y] for y in sorted(out_years, reverse=True)},
    }
    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, "fiso.json.gz")
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(out_path, "wb") as f:
        f.write(gzip.compress(raw, 9))
    print(f"wrote {out_path} years={list(payload['years'])} size={os.path.getsize(out_path)/1e3:.1f}KB")


if __name__ == "__main__":
    main()
