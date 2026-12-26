import type { Race } from "./types";

function lngToTileX(lng: number, z: number) {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat: number, z: number) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z));
}

/**
 * Ask the service worker to cache the map tiles around saved races, so the
 * map still opens near those places when the phone has no signal.
 */
export async function prefetchTilesForRaces(races: Race[], maxRaces = 8) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) return;
  } catch {
    return;
  }
  const z = 12;
  let done = 0;
  for (const race of races) {
    if (race.lat == null || race.lng == null) continue;
    if (done >= maxRaces) break;
    done++;
    const x = lngToTileX(race.lng, z);
    const y = latToTileY(race.lat, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const url = `https://tile.openstreetmap.org/${z}/${x + dx}/${y + dy}.png`;
        try {
          await fetch(url, { mode: "no-cors", credentials: "omit" });
        } catch {
          /* offline or tile server unavailable */
        }
      }
    }
  }
}
