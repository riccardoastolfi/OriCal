import type { Race } from "./types";
import { ORGANI } from "./format";

/** Preferences saved by the "Profilo e obiettivi" questionnaire. */

export type ProfileScope = "national" | "region" | "nearby" | "all";
export type ProfileDistance = "all" | "long" | "middle" | "sprint";
export type ProfileRaceType = "all" | "individual" | "relay";
export type ProfileSchool = "tutte" | "escludi" | "solo";
export type ProfileObjective = "podio" | "tecnica" | "partecipare" | "divertirsi";

export type ProfilePrefs = {
  scope: ProfileScope;
  region: string; // organo FISO code, used by scope "region"
  province: string; // province code, used by scope "nearby"
  discipline: string; // "Tutte" or a discipline code
  distance: ProfileDistance;
  raceType: ProfileRaceType;
  level: string; // "all" or a level code
  school: ProfileSchool;
  objective: ProfileObjective;
};

export type GeoPoint = { lat: number; lng: number };

export const PROFILE_STORAGE_KEY = "orical-profile-setup-v1";
export const NEARBY_RADIUS_KM = 60;

export const DEFAULT_PROFILE_PREFS: ProfilePrefs = {
  scope: "all",
  region: "",
  province: "",
  discipline: "Tutte",
  distance: "all",
  raceType: "all",
  level: "all",
  school: "tutte",
  objective: "partecipare",
};

const SCOPES: readonly ProfileScope[] = ["national", "region", "nearby", "all"];
const DISTANCES: readonly ProfileDistance[] = ["all", "long", "middle", "sprint"];
const RACE_TYPES: readonly ProfileRaceType[] = ["all", "individual", "relay"];
const SCHOOLS: readonly ProfileSchool[] = ["tutte", "escludi", "solo"];
const OBJECTIVES: readonly ProfileObjective[] = ["podio", "tecnica", "partecipare", "divertirsi"];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Validate stored or imported preferences, filling missing fields with defaults. */
export function normalizeProfilePrefs(raw: unknown): ProfilePrefs {
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    scope: pick(p.scope, SCOPES, "all"),
    region: typeof p.region === "string" ? p.region : "",
    province: typeof p.province === "string" ? p.province : "",
    discipline: typeof p.discipline === "string" && p.discipline ? p.discipline : "Tutte",
    distance: pick(p.distance, DISTANCES, "all"),
    raceType: pick(p.raceType, RACE_TYPES, "all"),
    level: typeof p.level === "string" && p.level ? p.level : "all",
    school: pick(p.school, SCHOOLS, "tutte"),
    objective: pick(p.objective, OBJECTIVES, "partecipare"),
  };
}

/** Stored preferences, or null when the questionnaire was never saved on this device. */
export function loadProfilePrefs(): ProfilePrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeProfilePrefs(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveProfilePrefs(prefs: ProfilePrefs) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage may be unavailable */
  }
}

export const PROVINCE_NAMES: Record<string, string> = {
  AG: "Agrigento",
  AL: "Alessandria",
  AN: "Ancona",
  AO: "Aosta",
  AP: "Ascoli Piceno",
  AQ: "L'Aquila",
  AR: "Arezzo",
  AT: "Asti",
  AV: "Avellino",
  BA: "Bari",
  BG: "Bergamo",
  BI: "Biella",
  BL: "Belluno",
  BN: "Benevento",
  BO: "Bologna",
  BR: "Brindisi",
  BS: "Brescia",
  BT: "Barletta-Andria-Trani",
  BZ: "Bolzano",
  CA: "Cagliari",
  CB: "Campobasso",
  CE: "Caserta",
  CH: "Chieti",
  CL: "Caltanissetta",
  CN: "Cuneo",
  CO: "Como",
  CR: "Cremona",
  CS: "Cosenza",
  CT: "Catania",
  CZ: "Catanzaro",
  EE: "Estero",
  EN: "Enna",
  FC: "Forlì-Cesena",
  FE: "Ferrara",
  FG: "Foggia",
  FI: "Firenze",
  FM: "Fermo",
  FR: "Frosinone",
  GE: "Genova",
  GO: "Gorizia",
  GR: "Grosseto",
  IM: "Imperia",
  IS: "Isernia",
  KR: "Crotone",
  LC: "Lecco",
  LE: "Lecce",
  LI: "Livorno",
  LO: "Lodi",
  LT: "Latina",
  LU: "Lucca",
  MB: "Monza e Brianza",
  MC: "Macerata",
  ME: "Messina",
  MI: "Milano",
  MN: "Mantova",
  MO: "Modena",
  MS: "Massa-Carrara",
  MT: "Matera",
  NA: "Napoli",
  NO: "Novara",
  NU: "Nuoro",
  OR: "Oristano",
  PA: "Palermo",
  PC: "Piacenza",
  PD: "Padova",
  PE: "Pescara",
  PG: "Perugia",
  PI: "Pisa",
  PN: "Pordenone",
  PO: "Prato",
  PR: "Parma",
  PT: "Pistoia",
  PU: "Pesaro e Urbino",
  PV: "Pavia",
  PZ: "Potenza",
  RA: "Ravenna",
  RC: "Reggio Calabria",
  RE: "Reggio Emilia",
  RG: "Ragusa",
  RI: "Rieti",
  RM: "Roma",
  RN: "Rimini",
  RO: "Rovigo",
  SA: "Salerno",
  SI: "Siena",
  SO: "Sondrio",
  SP: "La Spezia",
  SR: "Siracusa",
  SS: "Sassari",
  SU: "Sud Sardegna",
  SV: "Savona",
  TA: "Taranto",
  TE: "Teramo",
  TN: "Trento",
  TO: "Torino",
  TP: "Trapani",
  TR: "Terni",
  TS: "Trieste",
  TV: "Treviso",
  UD: "Udine",
  VA: "Varese",
  VB: "Verbano-Cusio-Ossola",
  VC: "Vercelli",
  VE: "Venezia",
  VI: "Vicenza",
  VR: "Verona",
  VT: "Viterbo",
  VV: "Vibo Valentia",
};

export function provinceName(code: string) {
  return PROVINCE_NAMES[code] ?? code;
}

export function isNationalRace(r: Race): boolean {
  if (r.level === "3") return true;
  const n = r.name.toLowerCase();
  return n.includes("coppa italia") || n.includes("campionato italiano");
}

/** Distance is not a race field: it is read from the race name (Long, Middle, Sprint). */
export function matchesDistance(r: Race, d: ProfileDistance): boolean {
  if (d === "all") return true;
  const n = r.name.toLowerCase();
  if (d === "long") return n.includes("long");
  if (d === "middle") return n.includes("middle");
  if (d === "sprint") return n.includes("sprint");
  return true;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Average position of the races in one province, used as the "near home" reference point. */
export function provinceCenter(races: Race[], province: string): GeoPoint | null {
  if (!province) return null;
  let lat = 0;
  let lng = 0;
  let n = 0;
  for (const r of races) {
    if (r.province !== province || r.lat == null || r.lng == null) continue;
    lat += r.lat;
    lng += r.lng;
    n += 1;
  }
  return n > 0 ? { lat: lat / n, lng: lng / n } : null;
}

/** Scope part of the preferences: national, region or near home (province + radius). */
export function matchesProfileScope(r: Race, prefs: ProfilePrefs, nearbyCenter?: GeoPoint | null): boolean {
  if (prefs.scope === "national") return isNationalRace(r);
  if (prefs.scope === "region") {
    if (!prefs.region) return true;
    return r.organo === prefs.region;
  }
  if (prefs.scope === "nearby") {
    if (prefs.province) {
      if (r.province === prefs.province) return true;
      if (!nearbyCenter || r.lat == null || r.lng == null) return false;
      return haversineKm(nearbyCenter, { lat: r.lat, lng: r.lng }) <= NEARBY_RADIUS_KM;
    }
    // Profiles saved before the province existed fall back to the region.
    if (prefs.region) return r.organo === prefs.region;
    return true;
  }
  return true;
}

/** True when a race respects every questionnaire preference except the date. */
export function matchesProfile(r: Race, prefs: ProfilePrefs, nearbyCenter?: GeoPoint | null): boolean {
  if (!matchesProfileScope(r, prefs, nearbyCenter)) return false;
  if (prefs.discipline !== "Tutte" && !r.disciplines.includes(prefs.discipline)) return false;
  if (!matchesDistance(r, prefs.distance)) return false;
  if (prefs.raceType === "relay" && !r.relay) return false;
  if (prefs.raceType === "individual" && r.relay) return false;
  if (prefs.level !== "all" && r.level !== prefs.level) return false;
  if (prefs.school === "escludi" && r.school) return false;
  if (prefs.school === "solo" && !r.school) return false;
  return true;
}

const DISTANCE_LABELS: Record<Exclude<ProfileDistance, "all">, string> = {
  long: "Long",
  middle: "Middle",
  sprint: "Sprint",
};

function organoShort(code: string) {
  const organo = ORGANI.find((o) => o.code === code);
  if (!organo) return "";
  return organo.label
    .replace(/^[A-Z]{2} - /, "")
    .replace(/^Delegazione /, "")
    .replace(/^Comitato Regionale /, "");
}

/** One-line description of the active preferences (Home, filters and Info). */
export function profileSummary(prefs: ProfilePrefs): string {
  const parts: string[] = [];
  if (prefs.scope === "national") parts.push("Gare nazionali");
  else if (prefs.scope === "region" && prefs.region) parts.push(organoShort(prefs.region) || prefs.region);
  else if (prefs.scope === "nearby" && prefs.province) parts.push(`Vicino a ${provinceName(prefs.province)}`);
  if (prefs.discipline !== "Tutte") parts.push(prefs.discipline);
  if (prefs.distance !== "all") parts.push(DISTANCE_LABELS[prefs.distance]);
  if (prefs.raceType === "relay") parts.push("Staffette");
  else if (prefs.raceType === "individual") parts.push("Individuali");
  if (prefs.level !== "all") parts.push(`Liv. ${prefs.level}`);
  if (prefs.school === "escludi") parts.push("No scuole");
  else if (prefs.school === "solo") parts.push("Solo scuole");
  return parts.length > 0 ? parts.join(" · ") : "Tutte le gare";
}
