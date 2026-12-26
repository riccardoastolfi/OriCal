# OriCal

Calendario facile delle gare FISO di orienteering ([fiso.it/gare](https://www.fiso.it/gare)):
gare passate e future sulla mappa dell'Italia, con filtri e risultati ufficiali. Grafica pixel in stile Super Mario.
Installabile come app (PWA).

## Cosa fa

- Si apre sulla mappa dell'Italia con i segnaposto raggruppati: arancioni in programma, verdi passate con risultati, grigi senza risultati.
- Pulsante **FILTRI** con tutti i filtri del sito FISO:
  - ricerca libera (gara, luogo, provincia)
  - disciplina (C-O, SCI-O, MTB-O, TRAIL-O)
  - interesse (M. INT, 4°, 3°, 2°, 1° livello)
  - anno, mese, organo (delegazioni e comitati regionali FISO)
  - gare scolastiche (tutte / escludi / solo)
  - in più: stato (tutte / in programma / passate) e "solo gare con risultati"
- Pulsante **GARE** con l'elenco filtrabile; cliccando una gara la mappa ci vola sopra e si apre la scheda con link a FISO e risultati (scelta categoria, medaglie per i primi 3, ricerca atleta o società).
- Pulsante **GIOCA: CONTROL-31** con il link a https://control-31.vercel.app/.
- **App installabile**: manifest, icone pixel art, service worker con copertura offline di base; il pulsante "INSTALLA APP" compare quando il browser lo permette (su iPhone/iPad mostra le istruzioni).
- **Aggiornamento giornaliero**: il client si aggiorna alle 00:00 (ora locale) e il workflow GitHub Actions rigenera `data/races.json` ogni notte alle 00:00 italiane; ogni push su `main` fa ricostruire Vercel. Il pulsante **↻ AGGIORNA** svuota la cache, riscarica la pagina e aggiorna i dati a mano.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Leaflet + leaflet.markercluster, font pixel locali (Press Start 2P, VT323)
- Route serverless `/api/results/[id]` che scarica e analizza i risultati testuali FISO
- Service worker in `public/sw.js`, manifest in `app/manifest.ts`

## Dati

`data/races.json` contiene una scheda per gara (anni 2000–2027, circa 7.300 gare), con luogo, provincia,
organo FISO, discipline, interesse, flag scuola e coordinate. Per rigenerarlo da FISO:

```bash
npm run scrape
```

Lo script `scripts/scrape.py` legge il calendario un anno alla volta con i filtri di FISO (incluse le gare
scolastiche), geocodifica i luoghi con il dump GeoNames dell'Italia e l'elenco dei comuni italiani.
Le gare di cui non si riconosce il luogo esatto sono messe sul capoluogo di provincia e segnate come indicative.

I risultati non sono salvati nel repository: vengono chiesti a `https://www.fiso.it/txt-risultati-gara/{id}`
dalla route `/api/results/[id]` e restano in cache un giorno.

## Sviluppo locale

```bash
npm install
npm run dev
```

Apri http://localhost:3000. Per l'aggiornamento automatico controlla `.github/workflows/update-races.yml`.
Per rigenerare le icone: `npm run icons`.

```bash
npm run build
npm start
```

## Deploy

Il repository è collegato a Vercel: ogni push su `main` viene compilato e pubblicato. Non servono variabili d'ambiente.
