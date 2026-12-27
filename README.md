# OriCal

Calendario e profilo facile per l'orienteering ([fiso.it/gare](https://www.fiso.it/gare)):
gare passate e future sulla mappa dell'Italia, con filtri e risultati ufficiali, più il tuo profilo atleta,
la tua società e il feed degli atleti che segui. Grafica chiara in stile Strava (arancione, card e barra in basso).
Installabile come app (PWA).

## Cosa fa

- Barra in basso con cinque sezioni: **Home**, **Mappa**, **Gare**, **Società** e **Tu**.
- **Home**: saluto con il tuo profilo, prossima gara salvata, gare del fine settimana e attività degli atleti e società che segui.
- **Profilo atleta** (tab Tu): scegli il tuo nome tra tutti i risultati FISO. L'app mostra gare, podi, vittorie, stagioni, grafico gare per anno, discipline, obiettivi sbloccati e storico dei risultati. Il profilo resta sul dispositivo.
- **Società** (tab Società): cerca una società, vedi numero di atleti, risultati, podi, classifica interna e ultimi risultati. Puoi seguire la società e i singoli atleti.
- **Attività**: feed dei risultati recenti degli atleti e delle società che segui, in Home.
- **Condivisione**: link al profilo atleta, alla società e a una singola gara o risultato (con testo pronto per chat e social).
- Si apre sulla mappa dell'Italia con i segnaposto raggruppati: arancioni in programma, verdi passate con risultati, grigi senza risultati.
- Pulsante **FILTRI** con tutti i filtri del sito FISO:
  - ricerca libera (gara, luogo, provincia)
  - disciplina (C-O, SCI-O, MTB-O, TRAIL-O)
  - interesse (M. INT, 4°, 3°, 2°, 1° livello)
  - anno, mese, organo (delegazioni e comitati regionali FISO)
  - gare scolastiche (tutte / escludi / solo)
  - in più: stato (tutte / in programma / passate) e "solo gare con risultati"
- Pulsante **GARE** con l'elenco filtrabile; cliccando una gara la mappa ci vola sopra e si apre la scheda con link a FISO e risultati (scelta categoria, medaglie per i primi 3, ricerca atleta o società).
- Nella tab **Gare**: viste **Elenco** e **Weekend** (gare di sabato e domenica più vicini); nella tab **Mappa**: filtri ed elenco gare.
- **Salvataggio in calendario** (file `.ics`) dalla tabella, dalla scheda gara e dalle mie gare: evento di tutto il giorno (o su più giorni), luogo, link FISO, promemoria il giorno prima e alla scadenza iscrizioni.
- **Scadenze iscrizioni**: per le gare future l'app mostra stato, apertura e chiusura delle iscrizioni online prese dalla scheda FISO.
- **★ MIE GARE**: gare salvate sul dispositivo (☆ in tabella o nella scheda), con la prossima in evidenza, stato iscrizioni, calendario e notifiche per il giorno prima, la scadenza iscrizioni e i cambi di data/luogo.
- **Filtri e vista condivisibili**: la pagina tiene filtri, ordinamento e vista nel link; "⧉ CONDIVIDI LINK" copia l'indirizzo da mandare a un amico.
- **⌕ ATLETI**: cerca un cognome o una società in tutti i risultati FISO pubblicati.
- **➤ Naviga**: apre Google Maps con il percorso fino al luogo della gara.
- Pulsante **GIOCA: CONTROL-31** con il link a https://control-31.vercel.app/.
- **App installabile e offline**: manifest, icone pixel art, service worker che salva pagina, risultati già visti e riquadri della mappa (tile OpenStreetMap, inclusi quelli intorno alle gare salvate); il pulsante "INSTALLA APP" compare quando il browser lo permette (su iPhone/iPad mostra le istruzioni).
- **Aggiornamento giornaliero**: il client si aggiorna alle 00:00 (ora locale) e il workflow GitHub Actions rigenera `data/races.json` ogni notte alle 00:00 italiane; ogni push su `main` fa ricostruire Vercel. Il pulsante **↻ AGGIORNA** svuota la cache, riscarica la pagina e aggiorna i dati a mano.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- Leaflet + leaflet.markercluster
- Route serverless `/api/results/[id]` che scarica e analizza i risultati testuali FISO
- Profili, statistiche, società e feed calcolati nel browser da `lib/athlete.ts` sull'indice `public/search/`
- Tema chiaro arancione in `app/strava.css` (sopra il vecchio stile in `app/globals.css`)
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

Per ogni gara futura `scripts/scrape.py` legge anche la scheda FISO (`/gara/{id}`) per ricavare stato, apertura e chiusura
delle iscrizioni online, e segna come multi-giorno le gare con lo stesso nome in giorni consecutivi.
`python3 scripts/scrape.py --extras-only` aggiorna solo questi dati senza rifare il calendario.

I risultati delle singole gare non sono salvati nel repository: vengono chiesti a `https://www.fiso.it/txt-risultati-gara/{id}`
dalla route `/api/results/[id]` e restano in cache un giorno.

La ricerca **⌕ ATLETI** usa un indice statico in `public/search/` (shard JSON per lettera del cognome e della società),
costruito da `scripts/build_search_index.py` (incrementale; `--full` per rifarlo da zero). Il workflow notturno aggiorna
sia `data/races.json` sia l'indice.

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
