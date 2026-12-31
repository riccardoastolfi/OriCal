"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, CircleMarker, Polyline } from "leaflet";
import { MAP_STYLE_URL, prefetchTilesForBounds } from "@/lib/offline";
import { escapeHtml } from "@/lib/format";

type ClusterGroup = {
  clearLayers: () => void;
  addLayer: (layer: CircleMarker) => void;
};
import type { Race } from "@/lib/types";

type Props = {
  races: Race[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusNonce: number;
  today: string;
  fitKey: string;
  hidden?: boolean;
  track?: [number, number][] | null;
  trackLabel?: string | null;
  onClearTrack?: () => void;
};

const ITALY_CENTER: [number, number] = [42.4, 12.5];
const MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> ' +
  '<a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

export default function MapView({ races, selectedId, onSelect, focusNonce, today, fitKey, hidden, track, trackLabel, onClearTrack }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastFitKeyRef = useRef<string | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const clusterRef = useRef<ClusterGroup | null>(null);
  const markersRef = useRef<Map<string, CircleMarker>>(new Map());
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const trackLayerRef = useRef<Polyline | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);
  const [zone, setZone] = useState<{
    status: "idle" | "working" | "done" | "error";
    done: number;
    total: number;
    message: string;
  }>({ status: "idle", done: 0, total: 0, message: "" });
  const zoneTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (zoneTimer.current) window.clearTimeout(zoneTimer.current);
    };
  }, []);

  // Init map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      await import("leaflet.markercluster");
      if (cancelled || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: ITALY_CENTER,
        zoom: 5,
        minZoom: 4,
        maxZoom: 17,
        zoomControl: false,
        attributionControl: false,
      });
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.control.attribution({ prefix: false }).addAttribution(MAP_ATTRIBUTION).addTo(map);

      // Base map: OpenFreeMap vector tiles rendered by MapLibre (style "positron").
      const maplibre = await import("maplibre-gl");
      const { maplibreGL } = await import("@maplibre/maplibre-gl-leaflet");
      if (cancelled || !containerRef.current) {
        map.remove();
        return;
      }
      maplibre.setWorkerUrl("/maplibre-gl-worker.mjs");
      maplibreGL({ style: MAP_STYLE_URL, attributionControl: false }).addTo(map);

      const cluster = (L as unknown as { markerClusterGroup: (opts: object) => ClusterGroup }).markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 46,
        spiderfyOnMaxZoom: true,
        disableClusteringAtZoom: 11,
        chunkedLoading: true,
        iconCreateFunction: (c: {
          getChildCount: () => number;
          getAllChildMarkers: () => Array<{ options?: { fillColor?: string } }>;
        }) => {
          const count = c.getChildCount();
          const color = c.getAllChildMarkers()[0]?.options?.fillColor ?? "#fc4c02";
          const size = count < 10 ? "small" : count < 50 ? "medium" : "large";
          const px = count < 10 ? 38 : count < 50 ? 44 : 50;
          return L.divIcon({
            html: `<div style="background:${color}"><span>${count}</span></div>`,
            className: `marker-cluster marker-cluster-${size}`,
            iconSize: L.point(px, px),
          });
        },
      });
      map.addLayer(cluster as unknown as import("leaflet").Layer);

      mapRef.current = map;
      clusterRef.current = cluster;
      leafletRef.current = L;
      setReady(true);
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        clusterRef.current = null;
        markersRef.current.clear();
      }
    };
  }, []);

  // Build markers for the filtered races.
  useEffect(() => {
    if (!ready || !mapRef.current || !clusterRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    const cluster = clusterRef.current;

    cluster.clearLayers();
    markersRef.current.clear();

    const points: [number, number][] = [];
    for (const race of races) {
      if (race.lat == null || race.lng == null) continue;
      points.push([race.lat, race.lng]);
      const isFuture = race.date >= today;
      const cls = isFuture
        ? "pin-future"
        : race.hasResults
          ? "pin-past-results"
          : "pin-past";
      const marker = L.circleMarker([race.lat, race.lng], {
        radius: 8,
        weight: 2.5,
        color: "#ffffff",
        fillColor: isFuture ? "#fc4c02" : race.hasResults ? "#3f3f46" : "#a1a1aa",
        fillOpacity: 1,
        className: `pin ${cls}`,
        bubblingMouseEvents: false,
      });
      marker.on("click", () => onSelectRef.current(race.id));
      // Tooltip HTML: escape names and places coming from FISO data.
      const tipDate = race.date.split("-").reverse().join("/");
      marker.bindTooltip(
        `<b>${escapeHtml(race.name)}</b><br/>${escapeHtml(tipDate)} · ${escapeHtml(race.place ?? "")}`,
        { direction: "top", offset: [0, -6], opacity: 1, className: "pin-tooltip" },
      );
      cluster.addLayer(marker);
      markersRef.current.set(race.id, marker);
    }

    const map = mapRef.current;
    // First load always opens on the map of Italy; later filter changes fit the results.
    if (lastFitKeyRef.current !== fitKey) {
      const first = lastFitKeyRef.current === null;
      lastFitKeyRef.current = fitKey;
      if (first) {
        map.setView(ITALY_CENTER, 5, { animate: false });
      } else if (points.length === 1) {
        map.setView(points[0], 10, { animate: false });
      } else if (points.length > 1) {
        map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 10, animate: false });
      } else {
        map.setView(ITALY_CENTER, 5, { animate: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [races, ready, today, fitKey]);

  // Draw the imported GPX track (if any) and fit it.
  useEffect(() => {
    if (!ready || !mapRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (trackLayerRef.current) {
      map.removeLayer(trackLayerRef.current as unknown as import("leaflet").Layer);
      trackLayerRef.current = null;
    }
    if (!track || track.length < 2) return;
    const line = L.polyline(track, { color: "#fc4c02", weight: 4, opacity: 0.92, lineJoin: "round" });
    line.addTo(map);
    trackLayerRef.current = line;
    map.fitBounds(L.latLngBounds(track), { padding: [36, 36], maxZoom: 15 });
  }, [track, ready]);

  // Highlight selected marker.
  useEffect(() => {
    for (const [id, marker] of markersRef.current) {
      const isSel = id === selectedId;
      marker.setStyle({
        radius: isSel ? 12 : 8,
        weight: isSel ? 3.5 : 2.5,
        color: isSel ? "#242428" : "#ffffff",
      });
      if (isSel && marker.bringToFront) marker.bringToFront();
    }
  }, [selectedId, races, ready]);

  // Fly to the selected race when it is picked from the list.
  useEffect(() => {
    if (!ready || !mapRef.current || !selectedId) return;
    const marker = markersRef.current.get(selectedId);
    if (!marker) return;
    const map = mapRef.current;
    const targetZoom = Math.max(map.getZoom(), 9);
    map.flyTo(marker.getLatLng(), targetZoom, { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce, ready]);

  const downloadZone = async () => {
    const map = mapRef.current;
    if (!map || zone.status === "working") return;
    const bounds = map.getBounds();
    const zoom = map.getZoom();
    if (zoneTimer.current) window.clearTimeout(zoneTimer.current);
    setZone({ status: "working", done: 0, total: 0, message: "Scarico la mappa della zona…" });
    const res = await prefetchTilesForBounds(
      { south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() },
      zoom,
      (done, total) => setZone({ status: "working", done, total, message: "Scarico la mappa della zona…" }),
    );
    if (res.ok) {
      setZone({
        status: "done",
        done: res.done,
        total: res.total,
        message:
          res.levels.length > 1
            ? `Zona salvata: ${res.total} riquadri, zoom ${res.levels[0]}–${res.levels[res.levels.length - 1]}.`
            : `Zona salvata: ${res.total} riquadri, zoom ${res.levels[0]}.`,
      });
    } else {
      const message =
        res.reason === "offline"
          ? "Sei offline: impossibile scaricare la zona."
          : res.reason === "network"
            ? "Mappa non raggiungibile: controlla la connessione e riprova."
            : res.reason === "zoom"
              ? "Ingrandisci la mappa sulla zona (almeno zoom 11) e riprova."
              : res.reason === "too-large"
                ? "Zona troppo grande: ingrandisci la mappa e riprova."
                : "Offline non pronto: ricarica l'app e riprova.";
      setZone({ status: "error", done: 0, total: 0, message });
    }
    zoneTimer.current = window.setTimeout(
      () => setZone({ status: "idle", done: 0, total: 0, message: "" }),
      res.ok ? 5000 : 6500,
    );
  };

  const resetView = () => {
    if (!mapRef.current || !leafletRef.current) return;
    const L = leafletRef.current;
    const pts: [number, number][] = [];
    for (const r of races) if (r.lat != null && r.lng != null) pts.push([r.lat, r.lng]);
    if (pts.length > 1) {
      mapRef.current.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 10 });
    } else {
      mapRef.current.setView(ITALY_CENTER, 5);
    }
  };

  return (
    <div className={`map-wrap${hidden ? " hidden" : ""}`} aria-hidden={hidden || undefined}>
      <div ref={containerRef} className="map-canvas" />
      {track && track.length > 1 && (
        <div className="track-banner">
          <span className="track-dot" />
          <span className="track-label">{trackLabel || "Traccia GPS"}</span>
          {onClearTrack && (
            <button type="button" className="track-close" onClick={onClearTrack} aria-label="Chiudi traccia">
              ×
            </button>
          )}
        </div>
      )}
      <div className="map-tools">
        <button type="button" className="map-reset" onClick={resetView} title="Inquadra le gare filtrate">
          Inquadra Italia
        </button>
        <button
          type="button"
          className="map-reset map-zone-btn"
          onClick={() => void downloadZone()}
          disabled={zone.status === "working"}
          title="Scarica la mappa dell'area visibile per usarla offline"
        >
          {zone.status === "working"
            ? `Scarico…${zone.total > 0 ? ` ${zone.done}/${zone.total}` : ""}`
            : "Scarica zona offline"}
        </button>
      </div>
      {zone.status !== "idle" && zone.message && (
        <div className={`map-zone-msg ${zone.status}`} role="status">
          {zone.message}
        </div>
      )}
    </div>
  );
}
