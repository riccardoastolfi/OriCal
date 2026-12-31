"use client";

import { useEffect, useState } from "react";
import type { NotifyPermission } from "@/lib/notify";
import {
  APP_AUTHOR,
  APP_VERSION,
  CONTACT_EMAIL,
  GITHUB_URL,
  PAYPAL_EMAIL,
  PAYPAL_URL,
  RELEASE_NOTES,
  SATISPAY_DISPLAY,
  SATISPAY_PHONE,
  SATISPAY_URL,
  copyToClipboard,
  feedbackMailto,
} from "@/lib/info";

export type StartTab = "home" | "map" | "races";

type Props = {
  open: boolean;
  onClose: () => void;
  startTab: StartTab;
  onChangeStartTab: (t: StartTab) => void;
  notifyPermission: NotifyPermission;
  onEnableNotifications: () => void;
  canInstall: boolean;
  onInstall: () => void;
  onOpenWelcome: () => void;
  onResetData: () => void;
  onOpenProfileSetup: () => void;
  profileSummary?: string | null;
};

export default function InfoSheet({
  open,
  onClose,
  startTab,
  onChangeStartTab,
  notifyPermission,
  onEnableNotifications,
  canInstall,
  onInstall,
  onOpenWelcome,
  onResetData,
  onOpenProfileSetup,
  profileSummary,
}: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [open]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      /* fullscreen not supported by this browser */
    }
  };

  const copy = async (kind: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2200);
    }
  };

  const reset = () => {
    if (typeof window === "undefined") return;
    if (window.confirm("Cancellare tutti i dati di OriCal su questo dispositivo? Profilo, gare salvate, obiettivi e tracce GPX saranno eliminati.")) {
      onResetData();
    }
  };

  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="info-sheet" role="dialog" aria-modal="true" aria-label="Informazioni, impostazioni e privacy">
        <div className="info-head">
          <h2>Info e impostazioni</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi info">
            ×
          </button>
        </div>

        <div className="info-body">
          {/* Offline / local-first */}
          <section className="card">
            <div className="info-hero">
              <div>
                <h3>Funziona in locale, anche senza campo</h3>
                <p>Nelle gare di orienteering la connessione spesso manca. OriCal è pensato per funzionare lo stesso.</p>
              </div>
            </div>
            <ul className="info-list">
              <li>Profilo, gare salvate, obiettivi, società seguite e tracce GPX restano sul tuo telefono.</li>
              <li>
                La mappa (con più livelli di zoom intorno alle gare salvate e con “Scarica zona offline”), le gare,
                i risultati delle gare salvate, le classifiche e le ricerche già fatte restano disponibili offline.
              </li>
              <li>Nessun account e nessun server: non devi registrarti e i tuoi dati non partono dal dispositivo.</li>
              <li>Quando torni online, l&apos;app aggiorna i dati FISO. Il backup JSON serve per spostare i dati su un altro telefono.</li>
            </ul>
          </section>

          {/* Settings */}
          <section className="card">
            <div className="card-head">
              <h3>Impostazioni</h3>
            </div>

            <div className="info-field">
              <span className="info-label">Schermata di avvio</span>
              <div className="segmented slim" role="group" aria-label="Schermata di avvio">
                {(
                  [
                    ["home", "Home"],
                    ["map", "Mappa"],
                    ["races", "Gare"],
                  ] as [StartTab, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={startTab === value ? "active" : ""}
                    aria-pressed={startTab === value}
                    onClick={() => onChangeStartTab(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="info-field">
              <span className="info-label">Profilo e obiettivi</span>
              <div className="info-row">
                <button type="button" className="btn-outline" onClick={onOpenProfileSetup}>
                  Apri questionario
                </button>
                <span className="hint">
                  {profileSummary
                    ? `Preferenze attive: ${profileSummary}. Mappa e Home seguono queste scelte.`
                    : "Compila il questionario per filtrare mappa e Home in base alle tue preferenze."}
                </span>
              </div>
            </div>

            <div className="info-field">
              <span className="info-label">Notifiche</span>
              {notifyPermission === "granted" ? (
                <div className="info-row">
                  <span className="notify-state on">NOTIFICHE ATTIVE</span>
                  <span className="hint">Avvisi per gare salvate, scadenze iscrizioni e nuovi risultati.</span>
                </div>
              ) : notifyPermission === "denied" ? (
                <div className="info-row">
                  <span className="notify-state">NOTIFICHE BLOCCATE DAL BROWSER</span>
                  <span className="hint">Riattivale dalle impostazioni del sito nel browser.</span>
                </div>
              ) : notifyPermission === "default" ? (
                <div className="info-row">
                  <button type="button" className="btn-outline" onClick={onEnableNotifications}>
                    Attiva notifiche
                  </button>
                  <span className="hint">Funzionano quando l&apos;app è aperta o aggiornata.</span>
                </div>
              ) : (
                <span className="hint">Questo browser non supporta le notifiche.</span>
              )}
            </div>

            <div className="info-field">
              <span className="info-label">App sul telefono</span>
              <div className="info-row">
                <button type="button" className="btn-outline" onClick={onInstall}>
                  {canInstall ? "Installa OriCal" : "Come installare"}
                </button>
                <button type="button" className="btn-outline" onClick={toggleFullscreen}>
                  {isFullscreen ? "Esci da schermo intero" : "Schermo intero"}
                </button>
                <button type="button" className="btn-ghost" onClick={onOpenWelcome}>
                  Rivedi il messaggio di benvenuto
                </button>
              </div>
              <span className="hint">
                L&apos;app installata si apre a schermo intero. Nel browser lo schermo intero si attiva al primo tocco.
              </span>
            </div>

            <div className="info-field">
              <span className="info-label">Dati locali</span>
              <div className="info-row">
                <button type="button" className="btn-outline danger" onClick={reset}>
                  Cancella tutti i dati
                </button>
              </div>
            </div>
          </section>

          {/* Instructions */}
          <section className="card">
            <div className="card-head">
              <h3>Istruzioni</h3>
            </div>
            <ol className="info-steps">
              <li>
                <b>Crea il profilo</b> nella sezione <b>Tu</b>: cerca il tuo nome tra i risultati FISO e scegli la tua società.
              </li>
              <li>
                <b>Salva le gare</b> con ☆ dalla tabella o dalla scheda gara. Le trovi in <b>Home</b> e in <b>Mie gare</b>.
              </li>
              <li>
                <b>Imposta una gara obiettivo</b> con il pulsante Gara obiettivo nella scheda gara: in Home vedi il countdown e le gare di avvicinamento.
              </li>
              <li>
                <b>Cerca le gare</b> in <b>Mappa</b> o <b>Gare</b>, con i filtri FISO (disciplina, livello, anno, mese, organo, scuole). In <b>Gare → Weekend</b> trovi sabato e domenica.
              </li>
              <li>
                <b>Importa la traccia GPX</b> nel profilo (Tu → Attività GPS), collegala a una gara salvata e aprila sulla mappa.
              </li>
              <li>
                <b>Segui atleti e società</b>: in <b>Società</b> cerca una società o guarda le classifiche; in <b>Home → Attività</b> vedi i loro risultati.
              </li>
              <li>
                <b>Aggiungi al calendario</b> una gara con + Calendario: il file .ics apre il calendario del telefono.
              </li>
              <li>
                <b>Condividi</b> profilo, società, gara o risultato con il pulsante Condividi.
              </li>
              <li>
                <b>Offline</b>: dopo la prima apertura puoi usare l&apos;app anche senza connessione. Con Aggiorna in alto aggiorni i dati quando torni online.
              </li>
            </ol>
          </section>

          {/* Privacy */}
          <section className="card">
            <div className="card-head">
              <h3>Privacy</h3>
            </div>
            <ul className="info-list">
              <li>OriCal non ha account, non usa cookie di tracciamento, non mostra pubblicità e non profila gli utenti.</li>
              <li>I dati che inserisci (profilo atleta, gare salvate, obiettivi, società seguite, attività GPX, impostazioni) restano nel browser del tuo dispositivo.</li>
              <li>Non sono inviati a nessun server. Puoi esportarli o cancellarli dalle impostazioni in qualsiasi momento.</li>
              <li>Per mostrare le gare, la mappa e i risultati l&apos;app scarica dati statici e, quando apri una gara con risultati, il testo dei risultati da FISO. Le mappe arrivano da OpenFreeMap (dati OpenMapTiles e OpenStreetMap). Nessun dato personale è inviato a questi servizi.</li>
              <li>I pulsanti di donazione portano a PayPal o Satispay, che hanno le loro regole privacy. OriCal non riceve dati di pagamento.</li>
              <li>Lo sviluppatore non raccoglie statistiche d&apos;uso né log personali.</li>
            </ul>
          </section>

          {/* About + donations */}
          <section className="card">
            <div className="card-head">
              <h3>Informazioni</h3>
            </div>
            <div className="info-about">
              <img src="/icons/icon-192.png" alt="" width={46} height={46} className="welcome-icon" />
              <div>
                <b>OriCal</b> · versione {APP_VERSION}
                <br />
                Fatto da {APP_AUTHOR}
                <br />
                <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                  Codice su GitHub
                </a>
                {" · "}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
              </div>
            </div>
            <a
              className="btn-outline info-feedback"
              href={feedbackMailto(
                "OriCal – segnalazione o suggerimento",
                "Ciao Riccardo,\n\nho una segnalazione / un suggerimento per OriCal:\n\n",
              )}
            >
              Segnala una modifica o un suggerimento
            </a>
            <p className="welcome-donate-hint">
              Si apre la tua app di posta con una email già pronta per {CONTACT_EMAIL}.
            </p>
            <ul className="info-list">
              {RELEASE_NOTES.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>

            <div className="donate-box">
              <h3>OriCal è gratuita</h3>
              <p>
                Nessuna pubblicità, nessun abbonamento. Se l&apos;app ti è utile, puoi offrirmi un caffè: il
                sostegno aiuta a mantenere e migliorare OriCal.
              </p>
              <div className="donate-row">
                <a className="btn-donate paypal" href={PAYPAL_URL} target="_blank" rel="noopener noreferrer">
                  Dona con PayPal
                </a>
                <a className="btn-donate satispay" href={SATISPAY_URL} target="_blank" rel="noopener noreferrer">
                  Dona con Satispay
                </a>
              </div>
              <p className="welcome-donate-hint">
                PayPal.Me: <b>{PAYPAL_EMAIL}</b>{" "}
                <button type="button" className="mini-copy" onClick={() => copy("paypal", PAYPAL_EMAIL)}>
                  {copied === "paypal" ? "✓ copiato" : "copia"}
                </button>
                <br />
                Satispay: <b>{SATISPAY_DISPLAY}</b>{" "}
                <button type="button" className="mini-copy" onClick={() => copy("satispay", SATISPAY_PHONE)}>
                  {copied === "satispay" ? "✓ copiato" : "copia"}
                </button>{" "}
                — oppure apri il link Satispay per il QR di pagamento.
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
