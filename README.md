# OriCal

Smart Calendar for all Orienteering Italian Races.

OriCal is an easy way to browse the FISO race calendar ([fiso.it/gare](https://www.fiso.it/gare)): past and
future orienteering races on a map of Italy, with filters and official results.

## Features

- Map of Italy (OpenStreetMap) with clustered markers: orange = upcoming, green = past with results, grey = past without results.
- Filters: free text search, upcoming / past, year, region, discipline (C-O, SCI-O, MTB-O, TRAIL-O), interest level, "only races with results".
- Race detail panel with date, place, level, links to FISO and the official results loaded from FISO (search by class, athlete or club).
- Responsive layout for desktop and mobile.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Leaflet + leaflet.markercluster
- Vercel serverless route `/api/results/[id]` that proxies and parses the FISO text results

## Data

Race calendar data lives in `data/races.json` (one record per race, years 2000–2027, about 7.300 races).
To refresh it from FISO:

```bash
npm run scrape
```

The scraper (`scripts/scrape.py`) reads the calendar one year at a time using FISO's own filter session, then
geocodes each place with the GeoNames Italy dump and the Italian municipalities list. Races whose place cannot
be matched exactly are placed on the province capital and flagged as approximate.

Results are **not** stored in the repository: they are fetched on demand from `https://www.fiso.it/txt-risultati-gara/{id}`
by the `/api/results/[id]` route and cached for one day.

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npm run build
npm start
```

## Deploy

The repository is connected to Vercel: every push to `main` is built and published.
No environment variables are needed.
