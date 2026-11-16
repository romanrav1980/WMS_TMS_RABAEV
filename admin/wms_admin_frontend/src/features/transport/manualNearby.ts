export type NearbyOrder = { ST_NUMBER: string; STDATE?: string | null; LAT: number | null; LON: number | null; ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null };
export type SiteTiming = { open: number; close: number; lead: number; documents: number; unload: number; returns: number };
export type RoadLeg = { from: string; to: string; km: number; minutes: number };
export function shiftDay(value: string, days: number) { const d = new Date(`${value}T00:00:00Z`); if (Number.isNaN(d.getTime())) return value; d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }

export function straightDistance(a: NearbyOrder, b: NearbyOrder): number {
  const rad = Math.PI / 180, lat1 = a.LAT! * rad, lat2 = b.LAT! * rad;
  const x = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((b.LON! - a.LON!) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}

function timestamp(day: string, value?: string | null): number | null {
  if (!value) return null;
  const text = value.trim().replace(" ", "T");
  const full = /^\d{2}:\d{2}/.test(text) ? `${day}T${text}` : text;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(full)) return null;
  const parsed = Date.parse(`${full}Z`);
  return Number.isFinite(parsed) ? parsed / 60000 : null;
}

export function stopFinish(order: NearbyOrder, arrival: number | null, timing: SiteTiming, maxWait = 240): number | null {
  const day = order.STDATE?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || timing.open < 0 || timing.close > 1440 || timing.open >= timing.close || [timing.lead, timing.documents, timing.unload, timing.returns].some(n => !Number.isFinite(n) || n < 0)) return null;
  const midnight = timestamp(day, "00:00")!;
  const opening = midnight + timing.open, closing = midnight + timing.close + (timing.open === 0 && timing.close === 1440 ? 1440 : 0);
  const from = timestamp(day, order.TIME_WINDOW_SOURCE_FROM), to = timestamp(day, order.TIME_WINDOW_SOURCE_TO);
  if (!!order.TIME_WINDOW_SOURCE_FROM !== !!order.TIME_WINDOW_SOURCE_TO || (order.TIME_WINDOW_SOURCE_FROM && (from == null || to == null || from >= to))) return null;
  const expected = order.ORDER_EXPECTED_TIME_DATE === day && order.ORDER_EXPECTED_TIME && order.ORDER_EXPECTED_TIME !== "23:59:59" ? timestamp(day, order.ORDER_EXPECTED_TIME) : null;
  if (order.ORDER_EXPECTED_TIME_DATE === day && order.ORDER_EXPECTED_TIME && order.ORDER_EXPECTED_TIME !== "23:59:59" && expected == null) return null;
  const arrivalOpening = timing.open === 0 && timing.close === 1440 ? opening - 1440 : opening - timing.lead;
  const earliest = Math.max(arrival ?? Math.max(arrivalOpening, opening - timing.lead), arrivalOpening) + timing.lead;
  const start = expected ?? Math.max(earliest, from ?? opening);
  if (start < earliest || start < opening || start >= midnight + 1440 || (arrival != null && start - arrival > maxWait) || (from != null && start < from) || (to != null && start > to)) return null;
  const finish = start + timing.documents + timing.unload + timing.returns;
  return finish <= closing ? finish : null;
}

export function possibleNext(selected: NearbyOrder[], candidate: NearbyOrder, legs: RoadLeg[], timings: Record<string, SiteTiming>, maxWait = 240): boolean {
  if (!selected.length) return false;
  const day = candidate.STDATE?.slice(0, 10);
  if (!day || selected.some(order => order.STDATE?.slice(0, 10) !== day)) return false;
  return routeSchedule([...selected, candidate], legs, timings, maxWait).status === "ready";
}
import { routeSchedule, defaultSiteTiming, siteKey } from "./routeSchedule";
export { defaultSiteTiming, siteKey } from "./routeSchedule";
