import type { NearbyOrder, RoadLeg, SiteTiming } from "./manualNearby";

export const defaultSiteTiming: SiteTiming = { open: 0, close: 1440, lead: 60, documents: 0, unload: 30, returns: 0 };
export const siteKey = (order: NearbyOrder) => `${order.LAT}:${order.LON}`;
export type Interval = { from: number; to: number };
type Schedule = { status: "ready"; stops: { start: Interval; finish: Interval }[] } | { status: "incomplete" | "conflict"; reason: string };

function timestamp(day: string, value: string): number | null {
  const text = value.trim().replace(" ", "T");
  const full = /^\d{2}:\d{2}/.test(text) ? `${day}T${text}` : text;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(full)) return null;
  const date = Date.parse(`${full}Z`);
  return Number.isFinite(date) ? date / 60000 : null;
}

export function routeSchedule(orders: NearbyOrder[], legs: RoadLeg[], timings: Record<string, SiteTiming>, maxWait: number): Schedule {
  const ranges: Interval[] = [], durations: number[] = [], edges: Interval[] = [];
  if (!Number.isFinite(maxWait) || maxWait < 0) return { status: "incomplete", reason: "Не задан предел ожидания" };
  for (let i = 0; i < orders.length; i++) {
    const order = orders[i], timing = timings[siteKey(order)] || defaultSiteTiming, day = order.STDATE?.slice(0, 10);
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { status: "incomplete", reason: `Не задана дата точки ${i + 1}` };
    const midnight = timestamp(day, "00:00");
    if (midnight == null || [timing.open, timing.close, timing.lead, timing.documents, timing.unload, timing.returns].some(n => !Number.isFinite(n) || n < 0) || timing.open >= timing.close || timing.close > 1440) return { status: "incomplete", reason: `Некорректное время точки ${i + 1}` };
    const duration = timing.documents + timing.unload + timing.returns;
    const close = midnight + timing.close + (timing.open === 0 && timing.close === 1440 ? 1440 : 0);
    let from = midnight + timing.open, to = Math.min(midnight + 1440 - 1 / 60, close - duration);
    if (!!order.TIME_WINDOW_SOURCE_FROM !== !!order.TIME_WINDOW_SOURCE_TO) return { status: "incomplete", reason: `Неполный тайм-слот точки ${i + 1}` };
    if (order.TIME_WINDOW_SOURCE_FROM && order.TIME_WINDOW_SOURCE_TO) {
      const lower = timestamp(day, order.TIME_WINDOW_SOURCE_FROM), upper = timestamp(day, order.TIME_WINDOW_SOURCE_TO);
      if (lower == null || upper == null || lower >= upper) return { status: "incomplete", reason: `Некорректный тайм-слот точки ${i + 1}` };
      from = Math.max(from, lower); to = Math.min(to, upper);
    }
    if (order.ORDER_EXPECTED_TIME_DATE === day && order.ORDER_EXPECTED_TIME && order.ORDER_EXPECTED_TIME !== "23:59:59") {
      const expected = timestamp(day, order.ORDER_EXPECTED_TIME);
      if (expected == null) return { status: "incomplete", reason: `Некорректное время точки ${i + 1}` };
      from = Math.max(from, expected); to = Math.min(to, expected);
    }
    if (from > to || timing.lead > maxWait) return { status: "conflict", reason: `Ограничения точки ${i + 1} несовместимы` };
    ranges.push({ from, to }); durations.push(duration);
    if (i) {
      const leg = legs.find(item => item.from === orders[i - 1].ST_NUMBER && item.to === order.ST_NUMBER);
      if (!leg || !Number.isFinite(leg.minutes) || leg.minutes < 0) return { status: "incomplete", reason: `Не рассчитан переезд к точке ${i + 1}` };
      edges.push({ from: durations[i - 1] + leg.minutes + timing.lead, to: durations[i - 1] + leg.minutes + maxWait });
    }
  }
  for (let i = 1; i < ranges.length; i++) {
    ranges[i].from = Math.max(ranges[i].from, ranges[i - 1].from + edges[i - 1].from);
    ranges[i].to = Math.min(ranges[i].to, ranges[i - 1].to + edges[i - 1].to);
    if (ranges[i].from > ranges[i].to) return { status: "conflict", reason: `Точки ${i} и ${i + 1}: не совмещаются окна, дорога и ожидание` };
  }
  for (let i = ranges.length - 2; i >= 0; i--) {
    ranges[i].from = Math.max(ranges[i].from, ranges[i + 1].from - edges[i].to);
    ranges[i].to = Math.min(ranges[i].to, ranges[i + 1].to - edges[i].from);
    if (ranges[i].from > ranges[i].to) return { status: "conflict", reason: `Точки ${i + 1} и ${i + 2}: не совмещаются окна, дорога и ожидание` };
  }
  return { status: "ready", stops: ranges.map((start, i) => ({ start, finish: { from: start.from + durations[i], to: start.to + durations[i] } })) };
}

export function loadingWindow(order: NearbyOrder, first: Interval, originLeg: RoadLeg | null, timings: Record<string, SiteTiming>, maxWait: number, loadingMinutes: number | null) {
  if (!originLeg || originLeg.to !== order.ST_NUMBER || !Number.isFinite(originLeg.minutes) || originLeg.minutes < 0) return null;
  const timing = timings[siteKey(order)] || defaultSiteTiming, day = order.STDATE?.slice(0, 10);
  const midnight = day ? timestamp(day, "00:00") : null;
  if (midnight == null || timing.lead > maxWait) return null;
  const departure = { from: first.from - maxWait - originLeg.minutes, to: first.to - timing.lead - originLeg.minutes };
  if (departure.from > departure.to) return null;
  return { departure, loading: loadingMinutes == null ? null : { from: departure.from - loadingMinutes, to: departure.to - loadingMinutes } };
}
