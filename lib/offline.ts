import type { Race } from "./types";

/** Name of the service worker cache that stores map tiles (OpenStreetMap). */
export const TILE_CACHE_NAME = "orical-tiles-v1";

// Zoom levels saved around each saved race: overview, province, town and venue.
export const SAVED_RACE_ZOOMS = [10, 11, 12, 13, 14, 15];
// From this zoom up a 3x3 block around the race is saved; below, only the centre tile.
const GRID_FROM_ZOOM = 12;

// "Scarica zona offline": current map zoom plus the next two levels.
export const ZONE_MIN_ZOOM = 11;
export const ZONE_MAX_ZOOM = 16;
export const ZONE_EXTRA_ZOOMS = 2;
export const ZONE_MAX_TILES = 300;

export type TileBounds = { south: number; west: number; north: number; east: number };

export type ZoneResult =
  | { ok: true; total: number; done: number; levels: number[] }
  | { ok: false; reason: "offline" | "zoom" | "too-large" | "no-sw"; total: number; done: number; levels: number[] };

function lngToTileX(lng: number, z: number) {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat: number, z: number) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z));
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function tileUrl(z: number, x: number, y: number) {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

async function hasActiveWorker(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  if (navigator.onLine === false) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  } catch {
    return false;
  }
}

/** Fetch the tiles four at a time; the service worker stores each one in the tile cache. */
async function downloadTiles(urls: string[], onProgress?: (done: number, total: number) => void) {
  const queue = [...urls];
  const total = urls.length;
  let done = 0;
  onProgress?.(0, total);
  const worker = async () => {
    for (;;) {
      const url = queue.shift();
      if (!url) return;
      try {
        await fetch(url, { mode: "no-cors", credentials: "omit" });
      } catch {
        /* offline or tile server unavailable */
      }
      done += 1;
      onProgress?.(done, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return done;
}

/** Tile URLs around one point (race venue or town). */
export function tileUrlsForPoint(lat: number, lng: number, zooms: readonly number[] = SAVED_RACE_ZOOMS): string[] {
  const urls: string[] = [];
  for (const z of zooms) {
    const x = lngToTileX(lng, z);
    const y = latToTileY(lat, z);
    const r = z >= GRID_FROM_ZOOM ? 1 : 0;
    const max = 2 ** z - 1;
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        const tx = x + dx;
        const ty = y + dy;
        if (tx < 0 || ty < 0 || tx > max || ty > max) continue;
        urls.push(tileUrl(z, tx, ty));
      }
    }
  }
  return urls;
}

/** Zoom levels saved by the zone button: current zoom and the next two, up to 16. */
export function zoneLevels(zoom: number): number[] {
  const start = clamp(Math.round(zoom), ZONE_MIN_ZOOM, ZONE_MAX_ZOOM);
  const levels: number[] = [];
  for (let z = start; z <= Math.min(start + ZONE_EXTRA_ZOOMS, ZONE_MAX_ZOOM); z++) levels.push(z);
  return levels;
}

/** All tile URLs that cover a map view at the given zoom levels. */
export function tileUrlsForBounds(bounds: TileBounds, levels: number[]): string[] {
  const urls: string[] = [];
  for (const z of levels) {
    const max = 2 ** z - 1;
    const xMin = clamp(lngToTileX(bounds.west, z), 0, max);
    const xMax = clamp(lngToTileX(bounds.east, z), 0, max);
    const yMin = clamp(latToTileY(bounds.north, z), 0, max);
    const yMax = clamp(latToTileY(bounds.south, z), 0, max);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) urls.push(tileUrl(z, x, y));
    }
  }
  return urls;
}

/**
 * Save several zoom levels around saved races, so the map still opens near
 * those places when the phone has no signal.
 */
export async function prefetchTilesForRaces(
  races: Race[],
  maxRaces = 8,
  onProgress?: (done: number, total: number) => void,
) {
  if (!(await hasActiveWorker())) return;
  const urls = new Set<string>();
  let count = 0;
  for (const race of races) {
    if (count >= maxRaces) break;
    if (race.lat == null || race.lng == null) continue;
    count += 1;
    for (const url of tileUrlsForPoint(race.lat, race.lng)) urls.add(url);
  }
  if (urls.size > 0) await downloadTiles(Array.from(urls), onProgress);
}

/** Save all map tiles of the visible area, from the current zoom to the next two levels. */
export async function prefetchTilesForBounds(
  bounds: TileBounds,
  zoom: number,
  onProgress?: (done: number, total: number) => void,
): Promise<ZoneResult> {
  const empty = { total: 0, done: 0, levels: [] as number[] };
  if (navigator.onLine === false) return { ok: false, reason: "offline", ...empty };
  if (zoom < ZONE_MIN_ZOOM) return { ok: false, reason: "zoom", ...empty };
  if (!(await hasActiveWorker())) return { ok: false, reason: "no-sw", ...empty };
  const levels = zoneLevels(zoom);
  const urls = tileUrlsForBounds(bounds, levels);
  if (urls.length > ZONE_MAX_TILES) return { ok: false, reason: "too-large", total: urls.length, done: 0, levels };
  const done = await downloadTiles(urls, onProgress);
  return { ok: true, total: urls.length, done, levels };
}
