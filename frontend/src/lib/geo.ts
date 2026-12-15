import type { PlotGeometry } from "./types";

const EARTH_RADIUS_M = 6378137;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes geodesic area in hectares for a GeoJSON Polygon using
 * the spherical excess (Chamberlain & Duquette) formula.
 */
export function calculatePolygonAreaHa(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  const closed =
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring
      : [...ring, ring[0]];

  let total = 0;
  for (let i = 0; i < closed.length - 1; i++) {
    const [lon1, lat1] = closed[i];
    const [lon2, lat2] = closed[i + 1];
    total += toRad(lon2 - lon1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }

  const areaSqMeters = Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  const ha = areaSqMeters / 10000;
  return Math.round(ha * 100) / 100;
}

export function getGeometryCentroid(geometry: PlotGeometry): { lat: number; lon: number } {
  if (geometry.type === "Point") {
    return { lon: geometry.coordinates[0], lat: geometry.coordinates[1] };
  }
  const ring = geometry.coordinates[0] || [];
  if (ring.length === 0) {
    return { lat: 9.03, lon: 38.74 };
  }
  // Exclude duplicate closing vertex if present
  const pts =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring;
  const sum = pts.reduce(
    (acc, [lon, lat]) => ({ lon: acc.lon + lon, lat: acc.lat + lat }),
    { lon: 0, lat: 0 }
  );
  return {
    lon: Math.round((sum.lon / pts.length) * 1000000) / 1000000,
    lat: Math.round((sum.lat / pts.length) * 1000000) / 1000000,
  };
}
