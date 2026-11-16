type Point = { lat: number; lng: number };

// Leaflet polygons contain an exterior ring followed by optional holes.
function ringContains(point: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    const cross = (point.lng - a.lng) * (b.lat - a.lat) - (point.lat - a.lat) * (b.lng - a.lng);
    if (Math.abs(cross) < 1e-10 && point.lng >= Math.min(a.lng, b.lng) && point.lng <= Math.max(a.lng, b.lng) && point.lat >= Math.min(a.lat, b.lat) && point.lat <= Math.max(a.lat, b.lat)) return true;
    if ((a.lat > point.lat) !== (b.lat > point.lat) && point.lng < (b.lng - a.lng) * (point.lat - a.lat) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

export function plannerPolygonContains(point: Point, rings: Point[][]): boolean {
  return rings.length > 0 && rings[0].length >= 3 && ringContains(point, rings[0]) && !rings.slice(1).some(ring => ring.length >= 3 && ringContains(point, ring));
}
