#!/usr/bin/env python3
"""Scrape the FISO race calendar (https://www.fiso.it/gare) into data/races.json.

Usage: python3 scripts/scrape.py
The FISO calendar filters live in a PHP session, so we open one session per
year, set the filters and read the full list page. Race coordinates are taken
from the GeoNames Italy dump (cached in /tmp) by matching the place name and
province. Races without an exact place match fall back to the province capital.
"""

import concurrent.futures
import datetime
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
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
YEARS = list(range(2000, 2028))

# FISO delegation / regional committee code from the region (and province for Trentino-Alto Adige).
ORGANO_BY_REGION = {
    "Abruzzo": "AB",
    "Basilicata": "BA",
    "Calabria": "CL",
    "Campania": "CP",
    "Emilia-Romagna": "EM",
    "Friuli-Venezia Giulia": "FR",
    "Lazio": "LZ",
    "Liguria": "LI",
    "Lombardia": "LB",
    "Marche": "MA",
    "Molise": "MO",
    "Piemonte": "PI",
    "Puglia": "PU",
    "Sardegna": "SA",
    "Sicilia": "SI",
    "Toscana": "TO",
    "Trentino-Alto Adige/Südtirol": "TN",
    "Umbria": "UM",
    "Valle d'Aosta/Vallée d'Aoste": "VA",
    "Veneto": "VE",
}

DISCIPLINES = {
    "c-o": "C-O",
    "sci-o": "SCI-O",
    "mtb-o": "MTB-O",
    "trail-o": "TRAIL-O",
}

os.makedirs(CACHE, exist_ok=True)


def fetch(url, data=None, opener=None, timeout=30, retries=2):
    body = urllib.parse.urlencode(data).encode() if data else None
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "it-IT,it;q=0.9",
        },
    )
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


# Generic words that must not be used as a place match on their own.
STOP = {
    "parco", "parchi", "campo", "campi", "sportivo", "sportiva", "lago", "laghi", "monte", "monti",
    "bosco", "boschi", "pineta", "via", "piazza", "piazzale", "loc", "localita", "area", "zona",
    "centro", "stadio", "impianto", "riserva", "valle", "fiume", "torrente", "chiesa", "santuario",
    "castello", "villa", "tenuta", "agriturismo", "rifugio", "passo", "colle", "piana", "pian",
    "della", "delle", "dello", "degli", "dei", "del", "presso", "citta", "nuova", "vecchia", "alta",
    "bassa", "nord", "sud", "ovest", "est", "san", "santa", "sant", "madonna", "borgo", "casa",
    "case", "molino", "fontana", "fonte", "torre", "ponte", "porto", "isola", "isole", "costa",
    "selva", "foresta", "prato", "prati", "vigna", "cava", "quota", "percorso", "partenza", "arrivo",
    "ritrovo", "palestra", "scuola", "oratorio", "circolo", "club", "azienda", "fattoria", "malga",
    "alpe", "baita", "casera", "cascina", "corte", "cortile", "societa", "comune", "provinciale",
    "nazionale", "regionale", "comunale", "strada", "viale", "vicolo", "largo", "localita", "alpeggio",
    "quota", "punto", "ritrovo", "park", "centro", "civico", "scuole", "media", "elementare", "liceo",
}


def build_gazetteer():
    txt = load_geonames()
    places = {}  # (name, province) -> (score, lat, lng)
    province_capitals = {}  # province -> (score, lat, lng)
    all_names = {}  # name -> list of (score, lat, lng, province)

    def put(table, key, score, lat, lng):
        cur = table.get(key)
        if cur is None or score > cur[0]:
            table[key] = (score, lat, lng)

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
            all_names.setdefault(n, []).append((score, lat, lng, prov))
        # Province / region capitals: PPLA (region), PPLA2 (province), PPLC (country).
        if code in ("PPLC", "PPLA", "PPLA2") and prov:
            cur = province_capitals.get(prov)
            if cur is None or score > cur[0]:
                province_capitals[prov] = (score, lat, lng)

    # Fallback capitals from smaller admin seats when no PPLA/PPLA2 exists.
    for name, hits in all_names.items():
        for score, lat, lng, prov in hits:
            if not prov:
                continue
            cur = province_capitals.get(prov)
            if cur is None:
                province_capitals[prov] = (score, lat, lng)

    for hits in all_names.values():
        hits.sort(key=lambda h: h[0], reverse=True)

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


def _find_name(name, province, region, all_names, places, prov_region, same_region=False):
    """Find a gazetteer point for a name, constrained to the province (or region)."""
    if province and (name, province) in places:
        _, lat, lng = places[(name, province)]
        return lat, lng
    hits = all_names.get(name)
    if not hits:
        return None
    if province:
        for score, lat, lng, prov in hits:
            if prov == province:
                return lat, lng
        if same_region and region:
            for score, lat, lng, prov in hits:
                if prov_region.get(prov) == region:
                    return lat, lng
        return None
    if region:
        for score, lat, lng, prov in hits:
            if prov_region.get(prov) == region:
                return lat, lng
        return None
    # No province and no region info: only trust a well-known place.
    if hits[0][0] >= 20_000_000:
        return hits[0][1], hits[0][2]
    return None


def geocode(place, province, gaz):
    places, all_names, province_capitals, prov_region = gaz
    region = prov_region.get(province, "")
    base = norm(re.sub(r"\([A-Z]{2}\)", " ", place))
    parts = re.split(r" - |,| / | ovest| est", base)
    cands = [base] + [p.strip() for p in parts if p.strip()]

    # 1) Exact match on the whole string or one of its parts, inside the province.
    for c in cands:
        if not c:
            continue
        hit = _find_name(c, province, region, all_names, places, prov_region)
        if hit:
            return hit[0], hit[1], "place"

    # 2) Longest gazetteer name contained in the place text, inside the province.
    for c in cands:
        tokens = c.split()
        if not tokens:
            continue
        for size in range(len(tokens), 0, -1):
            for i in range(0, len(tokens) - size + 1):
                phrase = " ".join(tokens[i:i + size])
                if len(phrase) < 3 or phrase in STOP:
                    continue
                hit = _find_name(phrase, province, region, all_names, places, prov_region)
                if hit:
                    return hit[0], hit[1], "place"

    # 3) Area or locality name inside the same province (or region when the race has no province).
    for c in cands:
        tokens = c.split()
        if not tokens:
            continue
        for size in range(len(tokens), 0, -1):
            for i in range(0, len(tokens) - size + 1):
                phrase = " ".join(tokens[i:i + size])
                if len(phrase) < 4 or phrase in STOP:
                    continue
                if not province and not region:
                    continue
                hit = _find_name(phrase, province, region, all_names, places, prov_region, same_region=False)
                if hit:
                    return hit[0], hit[1], "area"

    # 4) Fallback: province capital.
    if province in province_capitals:
        _, lat, lng = province_capitals[province]
        return lat, lng, "province"
    return None, None, None


ENTRY_RE = re.compile(
    r"<a href='https://www.fiso.it/gara/(\d+)' class='text-decoration-none' title=\"([^\"]*)\">"
    r"<div class='box-gara-small([^']*)'>([\s\S]*?)</div></a>"
)


def fetch_year_list(year, opener, scolastica):
    fetch(FISO + "/gare", opener=opener)
    dati = {
        "filtro_gare_disciplina": "csmt",
        "filtro_gare_interesse": "minrp",
        "filtro_gare_anno": str(year),
        "filtro_gare_mese": "all",
        "filtro_gare_com": "all",
        "filtro_gare_scolastica": scolastica,
    }
    res = fetch(
        FISO + "/_site/_ajax/setFiltri.php",
        data={"dati": json.dumps(dati), "page": "gare.php"},
        opener=opener,
    )
    if res.strip() != b"OK":
        print("filter error", year, scolastica, res[:100], flush=True)
    return fetch(FISO + "/gare", opener=opener).decode("utf-8", "replace")


def parse_list(page):
    out = {}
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
        place = re.sub(r"\s*-\s*SCOLASTICA\s*$", "", place, flags=re.I).strip()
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
        out[race_id] = {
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
            "school": False,
        }
    return out


def scrape_year(year, opener):
    """Return all races of a year; school races come from FISO's dedicated filter."""
    page = fetch_year_list(year, opener, "tutte")
    races = parse_list(page)
    time.sleep(0.3)
    school_page = fetch_year_list(year, opener, "solo")
    for race_id in parse_list(school_page):
        if race_id in races:
            races[race_id]["school"] = True
    return list(races.values())


def organo_for(province, region):
    if province == "BZ":
        return "AA"
    if province == "TN":
        return "TN"
    return ORGANO_BY_REGION.get(region, "")


def level_code(interest):
    if "M. INT" in interest:
        return "M"
    m = re.search(r"([1-4])°", interest)
    return m.group(1) if m else ""


def parse_entries(page):
    """Read the online entries box (status, opening and closing date) of a race page."""
    i = page.find("<div class='iscrizioni'>")
    if i < 0:
        return {}
    block = page[i:i + 1500]
    out = {}
    st = re.search(r"<h4>ISCRIZIONI ONLINE</h4>\s*<img[^>]*alt='([^']*)'", block)
    if st:
        status = st.group(1).strip().lower()
        out["entriesStatus"] = {"non attive": "non-attive"}.get(status, status)

    def box_date(label):
        m = re.search(
            rf"<div class='{label}'><h4>[^<]*</h4>\s*(\d{{2}})/(\d{{2}})/(\d{{4}})", block
        )
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""

    opened = box_date("apertura")
    closed = box_date("chiusura")
    if opened:
        out["entriesOpen"] = opened
    if closed:
        out["entriesClose"] = closed
    return out


def add_end_dates(result):
    """Mark multi-day events: same name and province on consecutive days."""
    groups = {}
    for r in result:
        groups.setdefault((r["name"].strip().lower(), r["province"]), []).append(r)
    for group in groups.values():
        if len(group) < 2:
            continue
        group.sort(key=lambda r: r["date"])
        run = [group[0]]

        def flush(items):
            if len(items) < 2:
                return
            end = items[-1]["date"]
            for item in items[:-1]:
                item["endDate"] = end

        for r in group[1:]:
            prev = run[-1]
            if (datetime.date.fromisoformat(r["date"]) - datetime.date.fromisoformat(prev["date"])).days == 1:
                run.append(r)
            else:
                flush(run)
                run = [r]
        flush(run)


def add_entries_info(result):
    """Fetch the online entries status and deadlines for future races."""
    today = datetime.date.today().isoformat()
    future = [r for r in result if r["date"] >= today]

    def work(race):
        try:
            page = fetch(FISO + f"/gara/{race['id']}").decode("utf-8", "replace")
            return race, parse_entries(page)
        except Exception:
            return race, None
        finally:
            time.sleep(0.3)

    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for race, info in pool.map(work, future):
            for key in ("entriesStatus", "entriesOpen", "entriesClose"):
                race.pop(key, None)
            if info:
                race.update({k: v for k, v in info.items() if v})


def extras_only():
    """Update the existing data/races.json with entry deadlines and multi-day events."""
    result = json.load(open(OUT, encoding="utf-8"))
    add_end_dates(result)
    add_entries_info(result)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    today = datetime.date.today().isoformat()
    future = [r for r in result if r["date"] >= today]
    print(
        "extras updated: future", len(future),
        "withClose", sum(1 for r in future if r.get("entriesClose")),
        "status", {s: sum(1 for r in future if r.get("entriesStatus") == s) for s in set(r.get("entriesStatus") for r in future)},
        "multiDay", sum(1 for r in result if r.get("endDate")),
    )


def main():
    if "--extras-only" in sys.argv:
        extras_only()
        return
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
            time.sleep(0.4)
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
        r["organo"] = organo_for(r["province"], r["region"])
        r["level"] = level_code(r["interest"])
        result.append(r)
    result.sort(key=lambda r: (r["date"], r["name"]))
    add_end_dates(result)
    add_entries_info(result)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    geo = {}
    for r in result:
        geo[r["geo"]] = geo.get(r["geo"], 0) + 1
    print(
        "TOTAL", len(result), "geo", geo,
        "withResults", sum(1 for r in result if r["hasResults"]),
        "school", sum(1 for r in result if r["school"]),
        "organo", len(set(r["organo"] for r in result if r["organo"])),
    )
    print("saved", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
