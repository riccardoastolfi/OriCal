/** Minimal GPX import and statistics for orienteering activities. */

export type Activity = {
  id: string;
  name: string;
  importedAt: string; // ISO timestamp
  date: string; // YYYY-MM-DD
  distanceKm: number;
  durationSec: number;
  paceSecPerKm: number | null;
  ascentM: number | null;
  points: [number, number][]; // simplified [lat, lng] track
  raceId?: string;
};

const MAX_POINTS = 500;

function haversine(a: [number, number], b: [number, number]) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function dateOf(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Parse a GPX string. Returns an activity without race link, or throws an Error. */
export function parseGpx(text: string, fileName: string): Activity {
  if (typeof DOMParser === "undefined") throw new Error("no-dom");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("bad-xml");
  const nodes = Array.from(doc.getElementsByTagName("trkpt"));
  const pts = nodes.length > 0 ? nodes : Array.from(doc.getElementsByTagName("rtept"));
  if (pts.length < 2) throw new Error("no-points");

  const raw: { lat: number; lng: number; ele: number | null; time: number | null }[] = [];
  for (const node of pts) {
    const lat = Number(node.getAttribute("lat"));
    const lng = Number(node.getAttribute("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleText = node.getElementsByTagName("ele")[0]?.textContent;
    const timeText = node.getElementsByTagName("time")[0]?.textContent;
    const ele = eleText != null && eleText.trim() !== "" ? Number(eleText) : null;
    const t = timeText ? Date.parse(timeText) : NaN;
    raw.push({ lat, lng, ele: ele != null && Number.isFinite(ele) ? ele : null, time: Number.isFinite(t) ? t : null });
  }
  if (raw.length < 2) throw new Error("no-points");

  let distance = 0;
  let ascent = 0;
  let hasEle = false;
  for (let i = 1; i < raw.length; i++) {
    distance += haversine([raw[i - 1].lat, raw[i - 1].lng], [raw[i].lat, raw[i].lng]);
    if (raw[i].ele != null && raw[i - 1].ele != null) {
      hasEle = true;
      const diff = raw[i].ele! - raw[i - 1].ele!;
      if (diff > 0) ascent += diff;
    }
  }

  const times = raw.map((p) => p.time).filter((t): t is number => t != null);
  let durationSec = 0;
  let date = dateOf(new Date());
  if (times.length >= 2) {
    const valid = raw.filter((p) => p.time != null);
    if (valid.length >= 2) {
      durationSec = Math.max(0, Math.round((valid[valid.length - 1].time! - valid[0].time!) / 1000));
      date = dateOf(new Date(valid[0].time!));
    }
  }

  // Keep the track light: uniform sampling of the original points.
  const step = Math.max(1, Math.ceil(raw.length / MAX_POINTS));
  const points: [number, number][] = [];
  for (let i = 0; i < raw.length; i += step) {
    points.push([Number(raw[i].lat.toFixed(6)), Number(raw[i].lng.toFixed(6))]);
  }
  const last = raw[raw.length - 1];
  const lastPt: [number, number] = [Number(last.lat.toFixed(6)), Number(last.lng.toFixed(6))];
  const prevPt = points[points.length - 1];
  if (!prevPt || prevPt[0] !== lastPt[0] || prevPt[1] !== lastPt[1]) points.push(lastPt);

  const distanceKm = Math.round(distance / 10) / 100;
  const paceSecPerKm = distance > 50 && durationSec > 0 ? Math.round(durationSec / (distance / 1000)) : null;

  return {
    id: `gpx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: fileName.replace(/\.gpx$/i, "") || "Attività GPX",
    importedAt: new Date().toISOString(),
    date,
    distanceKm,
    durationSec,
    paceSecPerKm,
    ascentM: hasEle ? Math.round(ascent) : null,
    points,
  };
}

export function formatDuration(sec: number) {
  if (!sec || sec <= 0) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.round(sec % 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export function formatPace(secPerKm: number | null) {
  if (!secPerKm || secPerKm <= 0) return "—";
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

export function formatDistance(km: number) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(2)} km`;
}
