#!/usr/bin/env python3
"""Scrape the FISO race calendar (https://www.fiso.it/gare) into data/races.json.

Usage: python3 scripts/scrape.py
The FISO calendar filters live in a PHP session, so we open one session per
year, set the filters and read the full list page. Race coordinates are taken
from the GeoNames Italy dump (cached in /tmp) by matching the place name and
province. Races without an exact place match fall back to the province capital.
"""

import concurrent.futures
import html
import http.cookiejar
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "races.json")
CACHE = "/tmp/orical-cache"
FISO = "https://www.fiso.it"
UA = "OriCal/1.0 (+https://github.com/riccardoastolfi/OriCal)"
YEARS = list(range(2000, 2028))

DISCIPLINES = {
    "c-o": "C-O",
    "sci-o": "SCI-O",
    "mtb-o": "MTB-O",
    "trail-o": "TRAIL-O",
}

os.makedirs(CACHE, exist_ok=True)


def fetch(url, data=None, opener=None, timeout=30, retries=2):
    body = urllib.parse.urlencode(data).encode() if data else None
    req = urllib.request.Request(url, data=body, headers={"User-Agent": UA})
    opener = opener or urllib.request.build_opener()
    for attempt in range(retries + 1):
        try:
            with opener.open(req, timeout=timeout) as r:
                return r.read()
        except Exception:
            if attempt == retries:
                raise
            time.sleep(1.5)


def cached_download(name, url):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        print("download", url, flush=True)
        raw = fetch(url, timeout=120)
        with open(path, "wb") as f:
            f.write(raw)
    return path


def load_geonames():
    zip_path = cached_download("IT.zip", "https://download.geonames.org/export/dump/IT.zip")
    txt = os.path.join(CACHE, "IT.txt")
    if not os.path.exists(txt):
        with zipfile.ZipFile(zip_path) as z:
            with z.open("IT.txt") as src, open(txt, "wb") as dst:
                dst.write(src.read())
    return txt


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def build_gazetteer():
    txt = load_geonames()
    places = {}  # (name, province) -> (score, lat, lng)
    province_capitals = {}
    all_names = {}  # name -> (score, lat, lng, province)

    def put(table, key, score, lat, lng, extra=None):
        cur = table.get(key)
        if cur is None or score > cur[0]:
            table[key] = (score, lat, lng) if extra is None else (score, lat, lng, extra)

    for line in open(txt, encoding="utf-8"):
        f = line.rstrip("\n").split("\t")
        if len(f) < 15 or f[8] != "IT":
            continue
        cls, code, prov = f[6], f[7], f[11]
        if cls not in ("P", "A", "H", "T", "L", "S", "V"):
            continue
        if cls in ("H", "T", "L", "S", "V") and not prov:
            continue
        try:
            lat, lng = float(f[4]), float(f[5])
            pop = int(f[14] or 0)
        except ValueError:
            continue
        rank = {"PPLC": 4, "PPLA": 4, "ADM3": 3, "PPLA2": 3, "PPLA3": 2, "PPL": 2, "PPLA4": 1}.get(code, 1)
        if cls in ("H", "T", "L", "S", "V"):
            rank = 0
        score = rank * 10_000_000 + min(pop, 9_000_000)
        names = {norm(f[1]), norm(f[2])}
        if pop > 4000 or code in ("PPLA", "PPLA2", "ADM3"):
            for alt in f[3].split(",")[:12]:
                n = norm(alt)
                if n and len(n) > 2 and re.fullmatch(r"[a-z0-9 ]+", n):
                    names.add(n)
        for n in names:
            if not n:
                continue
            if prov:
                put(places, (n, prov), score, lat, lng)
            put(all_names, n, score, lat, lng, prov)
        if code == "PPLA" and prov:
            province_capitals[prov] = (float(f[4]), float(f[5]))

    comuni_path = cached_download(
        "comuni.json",
        "https://raw.githubusercontent.com/matteocontrini/comuni-json/master/comuni.json",
    )
    province_region = {}
    for c in json.load(open(comuni_path, encoding="utf-8")):
        sigla = c.get("sigla")
        reg = c.get("regione")
        if sigla and isinstance(reg, dict) and sigla not in province_region:
            province_region[sigla] = reg.get("nome")

    return places, all_names, province_capitals, province_region


def geocode(place, province, gaz):
    places, all_names, province_capitals, _ = gaz
    base = norm(re.sub(r"\([A-Z]{2}\)", " ", place))
    parts = re.split(r" - |,| / | ovest| est", base)
    cands = [base] + [p.strip() for p in parts if p.strip()]

    for c in cands:
        if province and (c, province) in places:
            s, lat, lng = places[(c, province)]
            return lat, lng, "place"

    for c in cands:
        if (c, "") in places:
            s, lat, lng = places[(c, "")]
            return lat, lng, "place"

    # substring match: find the longest gazetteer name contained in the place
    for c in cands:
        tokens = c.split()
        if not tokens:
            continue
        for size in range(len(tokens), 0, -1):
            for i in range(0, len(tokens) - size + 1):
                phrase = " ".join(tokens[i:i + size])
                if len(phrase) < 4:
                    continue
                if (phrase, province) in places:
                    s, lat, lng = places[(phrase, province)]
                    return lat, lng, "place"
                hit = all_names.get(phrase)
                if hit and hit[3] == province:
                    return hit[1], hit[2], "place"
    for c in cands:
        tokens = c.split()
        if not tokens:
            continue
        for size in range(len(tokens), 0, -1):
            for i in range(0, len(tokens) - size + 1):
                phrase = " ".join(tokens[i:i + size])
                if len(phrase) < 4:
                    continue
                hit = all_names.get(phrase)
                if hit:
                    return hit[1], hit[2], "area"

    if province in province_capitals:
        lat, lng = province_capitals[province]
        return lat, lng, "province"
    return None, None, None


ENTRY_RE = re.compile(
    r"<a href='https://www.fiso.it/gara/(\d+)' class='text-decoration-none' title=\"([^\"]*)\">"
    r"<div class='box-gara-small([^']*)'>([\s\S]*?)</div></a>"
)


def scrape_year(year, opener):
    fetch(FISO + "/gare", opener=opener)
    dati = {
        "filtro_gare_disciplina": "csmt",
        "filtro_gare_interesse": "minrp",
        "filtro_gare_anno": str(year),
        "filtro_gare_mese": "all",
        "filtro_gare_com": "all",
        "filtro_gare_scolastica": "all",
    }
    res = fetch(
        FISO + "/_site/_ajax/setFiltri.php",
        data={"dati": json.dumps(dati), "page": "gare.php"},
        opener=opener,
    )
    if res.strip() != b"OK":
        print("filter error", year, res[:100], flush=True)
    page = fetch(FISO + "/gare", opener=opener).decode("utf-8", "replace")
    out = []
    for m in ENTRY_RE.finditer(page):
        race_id, title, box_class, body = m.group(1), m.group(2), m.group(3), m.group(4)
        dm = re.search(r"<i>(\d{2})/(\d{2})/(\d{4})</i>", body)
        if not dm:
            continue
        date = f"{dm.group(3)}-{dm.group(2)}-{dm.group(1)}"
        h4 = re.search(r"<h4>([\s\S]*?)</h4>", body)
        name = html.unescape(re.sub(r"<[^>]+>", "", h4.group(1))).strip() if h4 else html.unescape(title).strip()
        name = re.sub(r"\s+", " ", name)
        small = re.search(r"<small>([\s\S]*?)</small>", body)
        small_txt = html.unescape(re.sub(r"<[^>]+>", "", small.group(1))) if small else ""
        sm = re.match(r"INTERESSE:\s*(.*?)\s*\|\s*LUOGO:\s*(.*)", small_txt)
        interest = re.sub(r"\s+", " ", sm.group(1)) if sm else ""
        place = re.sub(r"\s+", " ", sm.group(2)).strip() if sm else ""
        place = re.sub(r"\s*\(([A-Z]{2})\)\s*\(([A-Z]{2})\)\s*$", r" (\1)", place)
        pm = re.search(r"\(([A-Z]{2})\)\s*$", place)
        province = pm.group(1) if pm else ""
        discs = []
        for d in re.findall(r"<li class='([a-z-]+)'>", body):
            label = DISCIPLINES.get(d)
            if label and label not in discs:
                discs.append(label)
        rm = re.search(r"risultati-ufficiali(-staffetta)?/(\d+)", body)
        has_results = bool(rm)
        relay = bool(rm and rm.group(1))
        status = "".join(box_class.split())
        out.append({
            "id": race_id,
            "date": date,
            "name": name,
            "place": place,
            "province": province,
            "disciplines": discs,
            "interest": interest,
            "hasResults": has_results,
            "relay": relay,
            "status": status or "svolta",
        })
    return out


def level_code(interest):
    if "M. INT" in interest:
        return "M"
    m = re.search(r"([1-4])°", interest)
    return m.group(1) if m else ""


def main():
    gaz = build_gazetteer()
    province_region = gaz[3]
    races = {}
    years_done = []
    for year in YEARS:
        try:
            cj = http.cookiejar.CookieJar()
            opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
            entries = scrape_year(year, opener)
            for e in entries:
                races[e["id"]] = e
            if entries:
                years_done.append((year, len(entries)))
            print(year, len(entries), flush=True)
        except Exception as ex:
            print(year, "ERROR", ex, flush=True)

    result = []
    for r in races.values():
        lat, lng, precision = geocode(r["place"], r["province"], gaz)
        r["lat"] = round(lat, 5) if lat is not None else None
        r["lng"] = round(lng, 5) if lng is not None else None
        r["geo"] = precision
        r["region"] = province_region.get(r["province"], "")
        r["level"] = level_code(r["interest"])
        result.append(r)
    result.sort(key=lambda r: (r["date"], r["name"]))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    geo = {}
    for r in result:
        geo[r["geo"]] = geo.get(r["geo"], 0) + 1
    print("TOTAL", len(result), "geo", geo, "withResults", sum(1 for r in result if r["hasResults"]))
    print("saved", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
