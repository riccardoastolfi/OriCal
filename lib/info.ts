/** App info, donation details and a small clipboard helper. */

import pkg from "../package.json";

/** Single source of truth for the version shown in the app. */
export const APP_VERSION: string = pkg.version;
export const APP_AUTHOR = "Riccardo Astolfi";
export const CONTACT_EMAIL = "riccardo.astolfi@gmail.com";
export const PAYPAL_EMAIL = "riccardo.astolfi@gmail.com";
export const PAYPAL_URL = "https://www.paypal.com/paypalme/astolfiriccardo?utm_source=substack&utm_medium=email";
export const SATISPAY_URL =
  "https://web.satispay.com/download/qrcode/S6Y-CON--E57AF8DB-73B0-4411-BC41-DE223F872D69?locale=it";
export const SATISPAY_PHONE = "+393515019154";
export const SATISPAY_DISPLAY = "+39 351 501 9154";
export const GITHUB_URL = "https://github.com/riccardoastolfi/OriCal";

export const RELEASE_NOTES: string[] = [
  "1.9.1 — Date in formato italiano (gg mmm aaaa) invece di ISO.",
  "1.9.0 — Profilo come questionario: scelta guidata di dove gareggi, disciplina, distanza, tipo di gara, livello, scolastiche e obiettivo; profilo atleta con badge e gare consigliate; salvataggio in blocco delle gare consigliate, regionali o nazionali.",
  "1.8.0 — Classifiche FISO ufficiali con i punti FISO (Coppa Italia, Lista Base, Campionato Italiano di Società); per le altre gare statistiche senza punti: vittorie, podi, top 10, miglior tempo e distacco dal vincitore.",
  "1.7.0 — Classifiche di società e atleti con filtri per categoria, disciplina, regione, livello, tipo gara, società e minimo gare.",
  "1.6.0 — Apertura a schermo intero: automatica per l'app installata e al primo tocco nel browser; pulsante Schermo intero nelle impostazioni.",
  "1.5.0 — Card da condividere (immagine, download e testo), animazioni GIF, serie e record, attributi, prossimi traguardi e mappa delle stagioni nel profilo.",
  "1.4.0 — Home riorganizzata (livello, scorciatoie, prossime gare, feed) e link per segnalare modifiche e suggerimenti.",
  "1.3.0 — Livello, XP, statistiche della carriera e nuovi obiettivi nel profilo; link PayPal.Me e Satispay.",
  "1.2.0 — Informazioni, impostazioni e privacy; funziona in locale anche senza campo.",
  "1.1.3 — Gara obiettivo, attività GPX, classifiche, backup e ora dell'ultimo aggiornamento FISO.",
  "1.1.0 — Profilo atleta, società, statistiche, feed e grafica chiara.",
];

/** mailto link that opens the mail app with a ready email to the author. */
export function feedbackMailto(subject: string, body = ""): string {
  const s = encodeURIComponent(subject);
  const b = body ? `&body=${encodeURIComponent(body)}` : "";
  return `mailto:${CONTACT_EMAIL}?subject=${s}${b}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to the old copy method */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
