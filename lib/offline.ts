import type { Race } from "./types";

/** OpenFreeMap vector style used by the map (also prefetched for offline use). */
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const MAP_ORIGIN = "https://tiles.openfreemap.org";
const TILEJSON_URL = `${MAP_ORIGIN}/planet`;

/** Name of the service worker cache that stores map data (OpenFreeMap). */
export const TILE_CACHE_NAME = "orical-tiles-v2";

// Zoom levels saved around each saved race: overview, province, town and venue.
export const SAVED_RACE_ZOOMS = [10, 11, 12, 13, 14, 15];
// From this zoom up a 3x3 block around the race is saved; below, only the centre tile.
const GRID_FROM_ZOOM = 12;

// "Scarica zona offline": current map zoom plus the next two levels.
export const ZONE_MIN_ZOOM = 11;
export const ZONE_MAX_ZOOM = 16;
export const ZONE_EXTRA_ZOOMS = 2;
export const ZONE_MAX_TILES = 300;

// Glyph ranges saved ahead so place names stay readable offline (Latin and Latin Extended).
const GLYPH_RANGES = ["0-255", "256-511", "512-767", "768-1023"];
const SPRITE_RATIOS = ["", "@2x"];
const FALLBACK_MAX_ZOOM = 14;

export type TileBounds = { south: number; west: number; north: number; east: number };

export type ZoneResult =
  | { ok: true; total: number; done: number; levels: number[] }
  | {
      ok: false;
      reason: "offline" | "network" | "zoom" | "too-large" | "no-sw";
      total: number;
      done: number;
      levels: number[];
    };

type MapSource = { template: string; maxzoom: number };

let sourcePromise: Promise<MapSource | null> | null = null;

/**
 * OpenFreeMap serves vector tiles from a dated path, so the tile URL template
 * is read once from the TileJSON document instead of being hard-coded.
 */
function loadVectorSource(): Promise<MapSource | null> {
  if (!sourcePromise) {
    sourcePromise = (async () => {
      try {
        const res = await fetch(TILEJSON_URL);
        if (!res.ok) return null;
        const data = (await res.json()) as { tiles?: unknown; maxzoom?: unknown };
        const template = Array.isArray(data.tiles)
          ? data.tiles.find((u): u is string => typeof u === "string" && u.includes("{z}"))
          : undefined;
        if (!template) return null;
        return {
          template,
          maxzoom: typeof data.maxzoom === "number" ? data.maxzoom : FALLBACK_MAX_ZOOM,
        };
      } catch {
        return null;
      }
    })().then((source) => {
      if (!source) sourcePromise = null;
      return source;
    });
  }
  return sourcePromise;
}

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

function tileUrl(template: string, z: number, x: number, y: number) {
  return template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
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

/** Fetch URLs four at a time; the service worker stores each response in the tile cache. */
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
        await fetch(url, { credentials: "omit" });
      } catch {
        /* offline or map server unavailable */
      }
      done += 1;
      onProgress?.(done, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return done;
}

/**
 * Style, TileJSON, sprites and a few font glyph ranges: the files MapLibre
 * needs before it can draw the vector tiles.
 */
async function mapAssetUrls(): Promise<string[]> {
  const urls = new Set<string>([MAP_STYLE_URL, TILEJSON_URL]);
  try {
    const res = await fetch(MAP_STYLE_URL);
    if (!res.ok) return Array.from(urls);
    const style = (await res.json()) as {
      sprite?: unknown;
      glyphs?: unknown;
      layers?: Array<{ layout?: { "text-font"?: unknown } }>;
    };
    if (typeof style.sprite === "string") {
      for (const ratio of SPRITE_RATIOS) {
        urls.add(`${style.sprite}${ratio}.json`);
        urls.add(`${style.sprite}${ratio}.png`);
      }
    }
    if (typeof style.glyphs === "string") {
      const fonts = new Set<string>();
      for (const layer of style.layers ?? []) {
        const font = layer.layout?.["text-font"];
        if (Array.isArray(font) && font.length > 0 && font.every((f) => typeof f === "string")) {
          fonts.add(font.join(","));
        }
      }
      for (const font of fonts) {
        const stack = encodeURIComponent(font);
        for (const range of GLYPH_RANGES) {
          urls.add(style.glyphs.replace("{fontstack}", stack).replace("{range}", range));
        }
      }
    }
  } catch {
    /* style not reachable: the tile download below will report the failure */
  }
  return Array.from(urls);
}

/** Tile URLs around one point (race venue or town). */
export function tileUrlsForPoint(
  lat: number,
  lng: number,
  template: string,
  zooms: readonly number[] = SAVED_RACE_ZOOMS,
): string[] {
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
        urls.push(tileUrl(template, z, tx, ty));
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
export function tileUrlsForBounds(bounds: TileBounds, levels: number[], template: string): string[] {
  const urls: string[] = [];
  for (const z of levels) {
    const max = 2 ** z - 1;
    const xMin = clamp(lngToTileX(bounds.west, z), 0, max);
    const xMax = clamp(lngToTileX(bounds.east, z), 0, max);
    const yMin = clamp(latToTileY(bounds.north, z), 0, max);
    const yMax = clamp(latToTileY(bounds.south, z), 0, max);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) urls.push(tileUrl(template, z, x, y));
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
  const source = await loadVectorSource();
  if (!source) return;
  const zooms = SAVED_RACE_ZOOMS.filter((z) => z <= source.maxzoom);
  const urls = new Set<string>(await mapAssetUrls());
  let count = 0;
  for (const race of races) {
    if (count >= maxRaces) break;
    if (race.lat == null || race.lng == null) continue;
    count += 1;
    for (const url of tileUrlsForPoint(race.lat, race.lng, source.template, zooms)) urls.add(url);
  }
  await downloadTiles(Array.from(urls), onProgress);
}

/** Save the map data of the visible area, from the current zoom to the next two levels. */
export async function prefetchTilesForBounds(
  bounds: TileBounds,
  zoom: number,
  onProgress?: (done: number, total: number) => void,
): Promise<ZoneResult> {
  const empty = { total: 0, done: 0, levels: [] as number[] };
  if (navigator.onLine === false) return { ok: false, reason: "offline", ...empty };
  if (zoom < ZONE_MIN_ZOOM) return { ok: false, reason: "zoom", ...empty };
  if (!(await hasActiveWorker())) return { ok: false, reason: "no-sw", ...empty };
  const source = await loadVectorSource();
  if (!source) return { ok: false, reason: "network", ...empty };
  // Vector tiles stop at the source max zoom; above it MapLibre overzooms the max-zoom tiles.
  const levels = zoneLevels(zoom).filter((z) => z <= source.maxzoom);
  if (levels.length === 0) levels.push(source.maxzoom);
  const tileUrls = tileUrlsForBounds(bounds, levels, source.template);
  if (tileUrls.length > ZONE_MAX_TILES) {
    return { ok: false, reason: "too-large", total: tileUrls.length, done: 0, levels };
  }
  const urls = [...new Set([...(await mapAssetUrls()), ...tileUrls])];
  const done = await downloadTiles(urls, onProgress);
  return { ok: true, total: tileUrls.length, done, levels };
}
