# OriCal

Calendario e profilo facile per l'orienteering ([fiso.it/gare](https://www.fiso.it/gare)):
gare passate e future sulla mappa dell'Italia, con filtri e risultati ufficiali, più il tuo profilo atleta,
la tua società e il feed degli atleti che segui. Grafica chiara in stile Strava (arancione, card e barra in basso).
Installabile come app (PWA).

## Cosa fa

- **Funziona in locale, anche senza campo**: nelle gare di orienteering la connessione spesso manca. Profilo, gare salvate, obiettivi, società seguite e tracce GPX restano sul telefono; mappe, gare, classifiche e ricerche già viste restano disponibili offline. Nessun account obbligatorio e nessun server per i dati personali.
- **Primo avvio**: un popup propone di installare l'app e di sostenere il progetto con PayPal o Satispay.
- **Info e impostazioni** (Tu → Info): istruzioni, schermata di avvio (Home/Mappa/Gare), notifiche, installazione, privacy, versione, autore, codice su GitHub, donazioni e cancellazione dei dati locali.
- **Gratuita**: OriCal non ha pubblicità né abbonamenti. Si può offrire un caffè con [PayPal.Me](https://www.paypal.com/paypalme/astolfiriccardo) o [Satispay](https://web.satispay.com/download/qrcode/S6Y-CON--E57AF8DB-73B0-4411-BC41-DE223F872D69?locale=it).
- **Profilo giocoso**: livello OriCal con XP e barra di progresso, percentuali di podi e vittorie, media e miglior piazzamento, serie di podi/Top 10 e record in un mese, attributi (Potenza, Podio, Costanza, Esperienza, Avventura, Fedeltà), prossimi traguardi in stile Duolingo, preferiti (disciplina, categoria, regione, provincia, mese), grafico gare per mese, mappa delle stagioni (heatmap), statistiche per disciplina, 17 obiettivi da sbloccare, totali delle attività GPS e GIF animate (bussola, fiamma, medaglia, coriandoli; `scripts/make_gifs.py`).
- **Condivisione stile Strava**: card 1080×1350 in tre temi (Arancione, Notte, Bosco) con livello e numeri principali, pronta da condividere come immagine (Web Share o download PNG) o come testo.
- Barra in basso con cinque sezioni: **Home**, **Mappa**, **Gare**, **Società** e **Tu**.
- **Home**: saluto con il tuo profilo, prossima gara salvata, gare del fine settimana e attività degli atleti e società che segui.
- **Profilo atleta** (tab Tu): scegli il tuo nome tra tutti i risultati FISO. L'app mostra gare, podi, vittorie, stagioni, grafico gare per anno, discipline, obiettivi sbloccati, storico dei risultati e storia delle società: le gare con lo stesso nome restano unite anche quando cambi società. Il profilo resta sul dispositivo.
- **Società** (tab Società): cerca una società, vedi numero di atleti, risultati, podi, classifica interna e ultimi risultati. Puoi seguire la società e i singoli atleti. C'è anche la **classifica stagionale** di società e atleti (podi, vittorie, risultati), aggiornata ogni notte.
- **Attività**: feed dei risultati recenti degli atleti e delle società che segui, in Home. L'app avvisa quando compare un nuovo risultato.
- **Gara obiettivo** (◎ nella scheda gara): in Home mostra countdown, iscrizioni e gare di avvicinamento della stessa disciplina nei 60 giorni prima.
- **Attività GPS**: nel profilo puoi importare file GPX (orologio o telefono), vedere distanza, tempo, passo e dislivello, collegarli a una gara salvata e vedere la traccia sulla mappa.
- **Backup e trasferimento**: nel profilo esporti e importi i tuoi dati (profilo, gare salvate, società seguite, obiettivi, tracce GPX, impostazioni e questionario Profilo e obiettivi) come file JSON. All'importazione l'app mostra un riepilogo e chiede se unire i dati o sostituirli.
- **Aggiornamento feed FISO**: la data e l'ora dell'ultimo aggiornamento sono in alto nella barra del titolo e in cima alla Home.
- **Condivisione**: link al profilo atleta, alla società e a una singola gara o risultato (con testo pronto per chat e social).
- **Percorso su Livelox**: dalla scheda gara con risultati, link alla ricerca Livelox per le scelte di rotta.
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
- **App installabile e offline**: manifest, icone pixel art, service worker che salva pagina, risultati delle gare salvate (scaricati in anticipo) e riquadri della mappa (tile OpenStreetMap) su più livelli di zoom intorno alle gare salvate; nella Mappa il pulsante "Scarica zona offline" salva l'area visibile (zoom attuale e due livelli in più, fino a 16). Il pulsante Aggiorna non cancella le tile salvate. Il pulsante "INSTALLA APP" compare quando il browser lo permette (su iPhone/iPad mostra le istruzioni).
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

`data/meta.json` contiene l'ora dell'ultimo aggiornamento del feed FISO (`updatedAt`), scritta dal workflow notturno.
Le classifiche ufficiali FISO (Coppa Italia, Lista Base, Campionato Italiano di Società) sono in
`public/rankings/fiso.json.gz`, generate da `scripts/build_fiso_rankings.py` dal sito fiso.it: l'app
mostra punti e posizioni ufficiali senza modificarli.
Le statistiche delle gare sono generate da `scripts/build_rankings.py` a partire dall'indice risultati:
`public/rankings/rankings.json.gz` è l'indice degli anni, mentre ogni stagione ha il suo file
`public/rankings/year-YYYY.json.gz` con i risultati e i tempi. L'app calcola statistiche senza punti
(vittorie, podi, top 10, miglior piazzamento, miglior tempo, % dal vincitore) con i filtri per
categoria, disciplina, regione, livello, tipo gara, società e minimo gare.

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

## Test e controlli

```bash
npm run typecheck   # controllo dei tipi TypeScript
npm test            # test Vitest delle funzioni in lib/ (statistiche, .ics, risultati FISO, GPX)
npm run build
```

Ogni push esegue typecheck, test e build con GitHub Actions (`.github/workflows/ci.yml`).

## Deploy

Il repository è collegato a Vercel: ogni push su `main` viene compilato e pubblicato. Non servono variabili d'ambiente.
