// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { formatDistance, formatDuration, formatPace, parseGpx } from "./gpx";

function localDate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

const TRACK = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Test</name><trkseg>
    <trkpt lat="45.000000" lon="9.000000"><ele>100</ele><time>2024-05-01T09:00:00Z</time></trkpt>
    <trkpt lat="45.006000" lon="9.000000"><ele>130</ele><time>2024-05-01T09:05:00Z</time></trkpt>
    <trkpt lat="45.010000" lon="9.000000"><ele>150</ele><time>2024-05-01T09:10:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

describe("parseGpx", () => {
  it("calcola distanza, durata, passo, dislivello e data", () => {
    const activity = parseGpx(TRACK, "allenamento.gpx");
    expect(activity.id).toMatch(/^gpx-/);
    expect(activity.name).toBe("allenamento");
    expect(activity.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(activity.distanceKm).toBe(1.11);
    expect(activity.durationSec).toBe(600);
    expect(activity.paceSecPerKm).toBe(540);
    expect(activity.ascentM).toBe(50);
    expect(activity.date).toBe(localDate(new Date("2024-05-01T09:00:00Z")));
    expect(activity.raceId).toBeUndefined();
    expect(activity.points).toEqual([
      [45, 9],
      [45.006, 9],
      [45.01, 9],
    ]);
  });

  it("usa i punti di rotta (rtept) se manca la traccia", () => {
    const route = `<gpx><rte><rtept lat="45" lon="9"/><rtept lat="45.01" lon="9"/></rte></gpx>`;
    const activity = parseGpx(route, "percorso.GPX");
    expect(activity.name).toBe("percorso");
    expect(activity.distanceKm).toBe(1.11);
    expect(activity.durationSec).toBe(0);
    expect(activity.paceSecPerKm).toBeNull();
    expect(activity.ascentM).toBeNull();
    expect(activity.date).toBe(localDate(new Date()));
    expect(activity.points).toHaveLength(2);
  });

  it("semplifica le tracce molto lunghe mantenendo l'ultimo punto", () => {
    const points: string[] = [];
    for (let i = 0; i < 1100; i++) {
      points.push(`<trkpt lat="${(45 + i * 0.0001).toFixed(6)}" lon="9"/>`);
    }
    const big = `<gpx><trk><trkseg>${points.join("")}</trkseg></trk></gpx>`;
    const activity = parseGpx(big, "lunga.gpx");
    expect(activity.points.length).toBeLessThanOrEqual(501);
    expect(activity.points.length).toBeGreaterThan(300);
    expect(activity.points[activity.points.length - 1]).toEqual([45.1099, 9]);
  });

  it("rifiuta XML non valido e tracce senza almeno due punti", () => {
    expect(() => parseGpx("<gpx><trk>", "rotto.gpx")).toThrowError("bad-xml");
    expect(() => parseGpx("<gpx><trk><trkseg></trkseg></trk></gpx>", "vuoto.gpx")).toThrowError("no-points");
    expect(() =>
      parseGpx('<gpx><trk><trkseg><trkpt lat="45" lon="9"/></trkseg></trk></gpx>', "uno.gpx"),
    ).toThrowError("no-points");
    expect(() =>
      parseGpx(
        '<gpx><trk><trkseg><trkpt lat="45" lon="9"/><trkpt lat="x" lon="9"/></trkseg></trk></gpx>',
        "coordinate.gpx",
      ),
    ).toThrowError("no-points");
  });
});

describe("formato attività GPX", () => {
  it("formatta durata, passo e distanza", () => {
    expect(formatDuration(3661)).toBe("1h 01m");
    expect(formatDuration(125)).toBe("2m 05s");
    expect(formatDuration(42)).toBe("42s");
    expect(formatDuration(0)).toBe("—");

    expect(formatPace(540)).toBe("9:00/km");
    expect(formatPace(305)).toBe("5:05/km");
    expect(formatPace(null)).toBe("—");

    expect(formatDistance(0.45)).toBe("450 m");
    expect(formatDistance(2.5)).toBe("2.50 km");
    expect(formatDistance(1)).toBe("1.00 km");
  });
});
