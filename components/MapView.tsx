"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, CircleMarker } from "leaflet";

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
};

const ITALY_CENTER: [number, number] = [42.4, 12.5];

export default function MapView({ races, selectedId, onSelect, focusNonce, today, fitKey }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastFitKeyRef = useRef<string | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const clusterRef = useRef<ClusterGroup | null>(null);
  const markersRef = useRef<Map<string, CircleMarker>>(new Map());
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [ready, setReady] = useState(false);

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
        attributionControl: true,
      });
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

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
          const color = c.getAllChildMarkers()[0]?.options?.fillColor ?? "#15803d";
          const size = count < 10 ? "small" : count < 50 ? "medium" : "large";
          const px = count < 10 ? 36 : count < 50 ? 42 : 48;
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
        radius: 7,
        weight: 2,
        color: "#070a1c",
        fillColor: isFuture ? "#ff7a18" : race.hasResults ? "#39ff14" : "#8b93b8",
        fillOpacity: 1,
        className: `pin ${cls}`,
        bubblingMouseEvents: false,
      });
      marker.on("click", () => onSelectRef.current(race.id));
      marker.bindTooltip(
        `<b>${race.name}</b><br/>${race.date.split("-").reverse().join("/")} · ${race.place}`,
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

  // Highlight selected marker.
  useEffect(() => {
    for (const [id, marker] of markersRef.current) {
      const isSel = id === selectedId;
      marker.setStyle({
        radius: isSel ? 10 : 7,
        weight: isSel ? 3 : 2,
        color: isSel ? "#ffe600" : "#070a1c",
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
    <div className="map-wrap">
      <div ref={containerRef} className="map-canvas" />
      <div className="map-legend">
        <span>
          <i className="dot dot-future" /> In programma
        </span>
        <span>
          <i className="dot dot-past-results" /> Con risultati
        </span>
        <span>
          <i className="dot dot-past" /> Senza risultati
        </span>
      </div>
      <button type="button" className="map-reset" onClick={resetView} title="Inquadra le gare filtrate">
        Inquadra Italia
      </button>
    </div>
  );
}
