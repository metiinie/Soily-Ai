"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { Crosshair, MapPin, Pentagon, Trash2, Check, Undo2 } from "lucide-react";
import { calculatePolygonAreaHa, getGeometryCentroid } from "@/lib/geo";
import type { PlotGeometry } from "@/lib/types";
import { useApp } from "./AppContext";

interface PlotMapProps {
  geometry: PlotGeometry;
  onGeometryChange: (geom: PlotGeometry, areaHa?: number) => void;
  heightClass?: string;
}

export default function PlotMap({
  geometry,
  onGeometryChange,
  heightClass = "h-72 sm:h-80",
}: PlotMapProps) {
  const { dict } = useApp();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [mode, setMode] = useState<"pin" | "polygon">("pin");
  const [polyPoints, setPolyPoints] = useState<[number, number][]>([]);
  const [polygonDone, setPolygonDone] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string>("");
  const centroidInit = getGeometryCentroid(geometry);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualLat, setManualLat] = useState(String(centroidInit.lat));
  const [manualLon, setManualLon] = useState(String(centroidInit.lon));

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

    const centroid = getGeometryCentroid(geometry);
    const initialCenter: [number, number] = [centroid.lat, centroid.lon];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 12,
      zoomControl: true,
    });

    if (geometry.type === "Polygon" && geometry.coordinates[0]?.length >= 3) {
      const bounds = L.latLngBounds(
        geometry.coordinates[0].map(([lon, lat]) => [lat, lon] as [number, number])
      );
      map.fitBounds(bounds, { padding: [20, 20], maxZoom: 16 });
    }

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    // Keep Leaflet tiles crisp whenever the user drags the panel wider or narrower
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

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
      ro.disconnect();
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
          color: "#123826",
          fillColor: "#a3e635",
          fillOpacity: 1,
        }).addTo(group);
      }
      if (polyPoints.length >= 2) {
        const latLngs = polyPoints.map(([lon, lat]) => [lat, lon] as [number, number]);
        if (polyPoints.length >= 3) {
          L.polygon(latLngs, { color: "#1a5338", fillOpacity: 0.25 }).addTo(group);
        } else {
          L.polyline(latLngs, { color: "#1a5338" }).addTo(group);
        }
      }
      return;
    }

    if (geometry.type === "Point") {
      const [lon, lat] = geometry.coordinates;
      L.circleMarker([lat, lon], {
        radius: 9,
        color: "#123826",
        weight: 3,
        fillColor: "#22c55e",
        fillOpacity: 0.9,
      }).addTo(group);
    } else if (geometry.type === "Polygon") {
      const latLngs = geometry.coordinates[0].map(
        ([lon, lat]) => [lat, lon] as [number, number]
      );
      L.polygon(latLngs, { color: "#1a5338", fillOpacity: 0.25 }).addTo(group);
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
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-[12px]">
          <button
            type="button"
            onClick={() => {
              setMode("pin");
              setPolyPoints([]);
              setPolygonDone(false);
            }}
            data-testid="map-mode-pin"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 font-medium transition ${
              mode === "pin"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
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
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 font-medium transition ${
              mode === "polygon"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Pentagon className="h-3.5 w-3.5" />
            <span>{dict.register.modeBoundary}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            data-testid="manual-coords-toggle"
            className="btn-outline inline-flex min-h-[36px] items-center px-2.5 text-[11.5px]"
          >
            Lat/Lon
          </button>
          <button
            type="button"
            onClick={handleUseGps}
            data-testid="map-gps-btn"
            className="btn-outline inline-flex min-h-[36px] items-center gap-1.5 px-3 text-[12px]"
          >
            <Crosshair className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{dict.register.useGps}</span>
          </button>
        </div>
      </div>

      {manualOpen && (
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-subtle)] p-2.5 text-[12px]">
          <input
            type="number"
            step="any"
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
            placeholder="Lat (e.g. 8.75)"
            aria-label="Latitude"
            data-testid="manual-lat-input"
            className="input-minimal h-9 px-2.5 tabular-nums"
          />
          <input
            type="number"
            step="any"
            value={manualLon}
            onChange={(e) => setManualLon(e.target.value)}
            placeholder="Lon (e.g. 38.98)"
            aria-label="Longitude"
            data-testid="manual-lon-input"
            className="input-minimal h-9 px-2.5 tabular-nums"
          />
          <button
            type="button"
            data-testid="manual-coords-apply"
            onClick={() => {
              const lat = Number(manualLat);
              const lon = Number(manualLon);
              if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                setGpsStatus("Enter valid lat (-90..90) and lon (-180..180)");
                return;
              }
              setMode("pin");
              setPolyPoints([]);
              setPolygonDone(false);
              onGeometryChange({ type: "Point", coordinates: [lon, lat] });
              mapRef.current?.setView([lat, lon], 15);
              setGpsStatus(`${lat.toFixed(4)}, ${lon.toFixed(4)}`);
            }}
            className="btn-primary h-9 px-3 text-[12px]"
          >
            {dict.app.save}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
        <span>
          {mode === "pin"
            ? dict.register.dropPin
            : polyPoints.length < 3
              ? `${dict.register.drawBoundary} (${polyPoints.length}/3+)`
              : dict.register.drawBoundary}
        </span>
        {gpsStatus && <span className="font-mono text-[10px] text-[var(--accent)]">{gpsStatus}</span>}
      </div>

      <div
        ref={containerRef}
        data-testid="plot-map"
        className={`${heightClass} w-full overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-subtle)]`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span
          data-testid="map-geometry-summary"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] tabular-nums"
        >
          <MapPin className="h-3 w-3 text-[var(--accent)]" />
          <span>{summaryText}</span>
        </span>
        {mode === "polygon" && polyPoints.length > 0 && !polygonDone && polyPoints.length < 3 && (
          <span className="text-[11px] font-medium text-[var(--warn)]">
            {dict.register.boundaryNeedMore}
          </span>
        )}
      </div>

      {mode === "polygon" && polyPoints.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndoCorner}
              data-testid="map-undo-btn"
              className="btn-outline inline-flex min-h-[34px] items-center gap-1 px-2.5 text-[12px]"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>{dict.register.undoCorner}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              data-testid="map-clear-btn"
              className="btn-outline inline-flex min-h-[34px] items-center gap-1 px-2.5 text-[12px]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{dict.register.clearMap}</span>
            </button>
          </div>
          {polyPoints.length >= 3 && !polygonDone && (
            <button
              type="button"
              onClick={() => setPolygonDone(true)}
              data-testid="map-finish-polygon-btn"
              className="btn-primary inline-flex min-h-[34px] items-center gap-1 px-3 text-[12px]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{dict.register.finishPolygon}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
