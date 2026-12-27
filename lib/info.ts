/** App info, donation details and a small clipboard helper. */

export const APP_VERSION = "1.2.0";
export const APP_AUTHOR = "Riccardo Astolfi";
export const CONTACT_EMAIL = "riccardo.astolfi@gmail.com";
export const PAYPAL_EMAIL = "riccardo.astolfi@gmail.com";
export const PAYPAL_URL = `https://www.paypal.com/donate/?business=${encodeURIComponent(PAYPAL_EMAIL)}&currency_code=EUR&item_name=${encodeURIComponent("Offerta per OriCal")}`;
export const SATISPAY_PHONE = "+393515019154";
export const SATISPAY_DISPLAY = "+39 351 501 9154";
export const GITHUB_URL = "https://github.com/riccardoastolfi/OriCal";

export const RELEASE_NOTES: string[] = [
  "1.2.0 — Informazioni, impostazioni e privacy; funziona in locale anche senza campo.",
  "1.1.3 — Gara obiettivo, attività GPX, classifiche, backup e ora dell'ultimo aggiornamento FISO.",
  "1.1.0 — Profilo atleta, società, statistiche, feed e grafica chiara.",
];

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
