"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { Crosshair, MapPin, Pentagon, Trash2, Check, Undo2 } from "lucide-react";
import { calculatePolygonAreaHa } from "@/lib/geo";
import type { PlotGeometry } from "@/lib/types";
import { useApp } from "./AppContext";

interface PlotMapProps {
  geometry: PlotGeometry;
  onGeometryChange: (geom: PlotGeometry, areaHa?: number) => void;
}

export default function PlotMap({ geometry, onGeometryChange }: PlotMapProps) {
  const { dict } = useApp();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [mode, setMode] = useState<"pin" | "polygon">("pin");
  const [polyPoints, setPolyPoints] = useState<[number, number][]>([]);
  const [polygonDone, setPolygonDone] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string>("");

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const polygonDoneRef = useRef(polygonDone);
  polygonDoneRef.current = polygonDone;
  const polyPointsRef = useRef(polyPoints);
  polyPointsRef.current = polyPoints;
  const onGeometryChangeRef = useRef(onGeometryChange);
  onGeometryChangeRef.current = onGeometryChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      geometry.type === "Point"
        ? [geometry.coordinates[1], geometry.coordinates[0]]
        : [9.03, 38.74];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on("click", (e: L.LeafletMouseEvent) => {
      const lon = Math.round(e.latlng.lng * 1000000) / 1000000;
      const lat = Math.round(e.latlng.lat * 1000000) / 1000000;

      if (modeRef.current === "pin") {
        onGeometryChangeRef.current({ type: "Point", coordinates: [lon, lat] });
      } else if (!polygonDoneRef.current) {
        const next = [...polyPointsRef.current, [lon, lat] as [number, number]];
        polyPointsRef.current = next;
        setPolyPoints(next);
        if (next.length >= 3) {
          const closed = [...next, next[0]];
          const area = calculatePolygonAreaHa(closed);
          onGeometryChangeRef.current({ type: "Polygon", coordinates: [closed] }, area);
        }
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render marker or polygon whenever geometry or polyPoints change
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (mode === "polygon" && polyPoints.length > 0) {
      for (const [lon, lat] of polyPoints) {
        L.circleMarker([lat, lon], {
          radius: 6,
          color: "#14532d",
          fillColor: "#84cc16",
          fillOpacity: 1,
        }).addTo(group);
      }
      if (polyPoints.length >= 2) {
        const latLngs = polyPoints.map(([lon, lat]) => [lat, lon] as [number, number]);
        if (polyPoints.length >= 3) {
          L.polygon(latLngs, { color: "#15803d", fillOpacity: 0.25 }).addTo(group);
        } else {
          L.polyline(latLngs, { color: "#15803d" }).addTo(group);
        }
      }
      return;
    }

    if (geometry.type === "Point") {
      const [lon, lat] = geometry.coordinates;
      L.circleMarker([lat, lon], {
        radius: 9,
        color: "#14532d",
        weight: 3,
        fillColor: "#22c55e",
        fillOpacity: 0.9,
      }).addTo(group);
    } else if (geometry.type === "Polygon") {
      const latLngs = geometry.coordinates[0].map(
        ([lon, lat]) => [lat, lon] as [number, number]
      );
      L.polygon(latLngs, { color: "#15803d", fillOpacity: 0.25 }).addTo(group);
    }
  }, [geometry, mode, polyPoints]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("GPS unavailable on this browser");
      return;
    }
    setGpsStatus(dict.app.loading);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lon = Math.round(pos.coords.longitude * 1000000) / 1000000;
        const lat = Math.round(pos.coords.latitude * 1000000) / 1000000;
        if (modeRef.current === "pin") {
          setPolyPoints([]);
          setPolygonDone(false);
          onGeometryChange({ type: "Point", coordinates: [lon, lat] });
        }
        mapRef.current?.setView([lat, lon], 16);
        setGpsStatus(`${lat.toFixed(4)}, ${lon.toFixed(4)}`);
      },
      () => {
        setGpsStatus("Location permission denied — tap map instead");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleUndoCorner = () => {
    setPolygonDone(false);
    const next = polyPointsRef.current.slice(0, -1);
    polyPointsRef.current = next;
    setPolyPoints(next);
    if (next.length >= 3) {
      const closed = [...next, next[0]];
      const area = calculatePolygonAreaHa(closed);
      onGeometryChange({ type: "Polygon", coordinates: [closed] }, area);
    } else {
      onGeometryChange({ type: "Point", coordinates: [38.9833, 8.75] });
    }
  };

  const handleClear = () => {
    setPolyPoints([]);
    setPolygonDone(false);
    onGeometryChange({ type: "Point", coordinates: [38.9833, 8.75] });
  };

  const summaryText =
    geometry.type === "Polygon"
      ? `${dict.register.modeBoundary}: ${Math.max(3, geometry.coordinates[0].length - 1)} ${dict.register.cornersCount}`
      : `${dict.register.modePin}: ${geometry.coordinates[1].toFixed(4)}, ${geometry.coordinates[0].toFixed(4)}`;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleUseGps}
          data-testid="map-gps-btn"
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900"
        >
          <Crosshair className="h-4 w-4" />
          <span>{dict.register.useGps}</span>
        </button>

        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => {
              setMode("pin");
              setPolyPoints([]);
              setPolygonDone(false);
            }}
            data-testid="map-mode-pin"
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold ${
              mode === "pin"
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-stone-300 bg-white text-stone-700"
            }`}
          >
            <MapPin className="h-4 w-4" />
            <span>{dict.register.modePin}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("polygon");
              setPolyPoints([]);
              setPolygonDone(false);
            }}
            data-testid="map-mode-boundary"
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-bold ${
              mode === "polygon"
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-stone-300 bg-white text-stone-700"
            }`}
          >
            <Pentagon className="h-4 w-4" />
            <span>{dict.register.modeBoundary}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-stone-600">
        <span>
          {mode === "pin"
            ? dict.register.dropPin
            : polyPoints.length < 3
            ? `${dict.register.drawBoundary} (${polyPoints.length}/3+)`
            : dict.register.drawBoundary}
        </span>
        {gpsStatus && <span className="font-mono text-[11px]">{gpsStatus}</span>}
      </div>

      <div
        ref={containerRef}
        data-testid="plot-map"
        className="h-56 w-full overflow-hidden rounded-2xl border border-stone-300 bg-stone-100"
      />

      <div className="flex items-center justify-between gap-2 text-xs">
        <span data-testid="map-geometry-summary" className="font-semibold text-emerald-900">
          {summaryText}
        </span>
        {mode === "polygon" && polyPoints.length > 0 && !polygonDone && polyPoints.length < 3 && (
          <span className="text-amber-700 font-semibold">{dict.register.boundaryNeedMore}</span>
        )}
      </div>

      {mode === "polygon" && polyPoints.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndoCorner}
              data-testid="map-undo-btn"
              className="flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-700"
            >
              <Undo2 className="h-4 w-4" />
              <span>{dict.register.undoCorner}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              data-testid="map-clear-btn"
              className="flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-bold text-stone-700"
            >
              <Trash2 className="h-4 w-4" />
              <span>{dict.register.clearMap}</span>
            </button>
          </div>
          {polyPoints.length >= 3 && !polygonDone && (
            <button
              type="button"
              onClick={() => setPolygonDone(true)}
              data-testid="map-finish-polygon-btn"
              className="flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white"
            >
              <Check className="h-4 w-4" />
              <span>{dict.register.finishPolygon}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
