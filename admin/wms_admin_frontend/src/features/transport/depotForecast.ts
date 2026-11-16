export type VerifiedDepot = { configured: boolean; physical_site_verified: boolean; latitude: number | null; longitude: number | null };

export function previousDriverTrip<T extends { ID: number; SHIPMENT_DATE: string | null; SHIPMENT_TIME: string | null; DELETED?: number | null; CONDITION?: string | null }>(trips: T[], date: string, time: string, excludeId?: number): T | undefined {
  const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const validTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!validDay(date) || !validTime(time)) return undefined;
  const start = (trip: T) => {
    const day = trip.SHIPMENT_DATE?.slice(0, 10) || "";
    const clock = trip.SHIPMENT_TIME?.match(/(?:T| |^)(\d{2}:\d{2})/)?.[1];
    return validDay(day) && clock && validTime(clock) ? `${day}T${clock}` : "";
  };
  const candidates = trips.filter(trip => trip.ID !== excludeId && !trip.DELETED && trip.CONDITION !== "Отменён" && (!validDay(trip.SHIPMENT_DATE?.slice(0, 10) || "") || trip.SHIPMENT_DATE!.slice(0, 10) <= date));
  if (candidates.some(trip => !start(trip))) return undefined;
  const ordered = candidates.filter(trip => start(trip) <= `${date}T${time}`).sort((a, b) => start(b).localeCompare(start(a)));
  return ordered.length > 1 && start(ordered[0]) === start(ordered[1]) ? undefined : ordered[0];
}

export function selectedWarehouse(rows: Array<{ WARE_ID: number | null }>, expected: number): number | null {
  if (!expected || rows.length !== expected || rows.some(r => !r.WARE_ID)) return null;
  const ids = new Set(rows.map(r => r.WARE_ID));
  return ids.size === 1 ? rows[0].WARE_ID : null;
}

export function depotStraightLineKm(a: VerifiedDepot, b: VerifiedDepot): number | null {
  if (!a.configured || !a.physical_site_verified || !b.configured || !b.physical_site_verified ||
      a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null ||
      ![a.latitude, a.longitude, b.latitude, b.longitude].every(Number.isFinite) ||
      Math.abs(a.latitude) > 90 || Math.abs(b.latitude) > 90 || Math.abs(a.longitude) > 180 || Math.abs(b.longitude) > 180) return null;
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians, dLon = (b.longitude - a.longitude) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h))) * 10) / 10;
}

export function plannedGapMinutes(end: string | null, date: string, time: string): number | null {
  if (!end || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const finish = new Date(end.replace(" ", "T")).getTime();
  const start = new Date(`${date}T${time}:00`).getTime();
  return Number.isFinite(finish) && Number.isFinite(start) ? Math.round((start - finish) / 60000) : null;
}
