"use client";

import { useState } from "react";
import {
  APP_VERSION,
  PAYPAL_EMAIL,
  PAYPAL_URL,
  SATISPAY_DISPLAY,
  SATISPAY_PHONE,
  copyToClipboard,
} from "@/lib/info";

type Props = {
  canInstall: boolean;
  onInstall: () => void;
  onClose: () => void;
  onOpenInfo: () => void;
};

export default function WelcomeModal({ canInstall, onInstall, onClose, onOpenInfo }: Props) {
  const [copied, setCopied] = useState<"satispay" | "paypal" | null>(null);

  const copy = async (kind: "satispay" | "paypal") => {
    const ok = await copyToClipboard(kind === "satispay" ? SATISPAY_PHONE : PAYPAL_EMAIL);
    if (ok) {
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2200);
    }
  };

  return (
    <div className="welcome-backdrop" role="dialog" aria-modal="true" aria-label="Benvenuto in OriCal">
      <div className="welcome-card">
        <button type="button" className="welcome-close" onClick={onClose} aria-label="Chiudi">
          ✕
        </button>

        <div className="welcome-head">
          <img src="/icons/icon-192.png" alt="" width={54} height={54} className="welcome-icon" />
          <div>
            <h2>Benvenuto in OriCal</h2>
            <p>Le gare di orienteering in Italia, sempre con te.</p>
          </div>
        </div>

        <div className="welcome-offline">
          <span className="welcome-offline-icon">📴</span>
          <p>
            <b>Funziona in locale sul telefono.</b> In gara, dove spesso non c&apos;è campo, gare salvate,
            profilo, classifiche e mappe già viste restano disponibili. Nessun account, nessun server: i tuoi
            dati restano sul dispositivo.
          </p>
        </div>

        <section className="welcome-section">
          <h3>Installa l&apos;app</h3>
          <p>Aggiungi OriCal alla schermata Home: si apre come un&apos;app e funziona anche offline.</p>
          <button type="button" className="btn-primary" onClick={onInstall}>
            {canInstall ? "Installa OriCal" : "Come installare"}
          </button>
        </section>

        <section className="welcome-section">
          <h3>OriCal è gratuita</h3>
          <p>
            È un progetto gratuito, senza pubblicità e senza abbonamenti. Se ti è utile in gara, puoi offrirmi
            un caffè con PayPal o Satispay.
          </p>
          <div className="donate-row">
            <a className="btn-donate paypal" href={PAYPAL_URL} target="_blank" rel="noopener noreferrer">
              Dona con PayPal
            </a>
            <button type="button" className="btn-donate satispay" onClick={() => copy("satispay")}>
              {copied === "satispay" ? "✓ Numero copiato" : `Satispay ${SATISPAY_DISPLAY}`}
            </button>
          </div>
          <p className="welcome-donate-hint">
            PayPal: <b>{PAYPAL_EMAIL}</b> · Satispay: <b>{SATISPAY_DISPLAY}</b> (tocca per copiare il numero,
            poi usa &ldquo;Paga&rdquo; in Satispay).
          </p>
        </section>

        <div className="welcome-foot">
          <button type="button" className="btn-link" onClick={onOpenInfo}>
            Info, privacy e impostazioni
          </button>
          <button type="button" className="btn-primary welcome-start" onClick={onClose}>
            Inizia
          </button>
        </div>
        <p className="welcome-version">Versione {APP_VERSION} · fatto da Riccardo Astolfi</p>
      </div>
    </div>
  );
}
