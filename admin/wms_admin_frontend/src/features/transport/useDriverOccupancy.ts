import {useEffect, useState} from "react";
import {apiFetch} from "../../api";

type Operation = {tt_id: number; driver_id: number | null; plan_start: string | null; plan_end: string | null};
type Vehicle = {operations: Operation[]};
export type Occupancy = {driver: number; trip: number; start: number; end: number; incomplete: boolean};

export function occupancyFromRows(rows: Vehicle[]): Occupancy[] {
  const trips = new Map<string, Occupancy>();
  const incomplete = new Set<string>();
  for (const vehicle of rows) for (const op of vehicle.operations) {
    if (!("driver_id" in op)) throw new Error("Gantt driver data is unavailable");
    if (!op.driver_id) continue;
    const key = `${op.driver_id}:${op.tt_id}`;
    if (!op.plan_start || !op.plan_end) {incomplete.add(key); continue;}
    const start = Date.parse(op.plan_start.replace(" ", "T")), end = Date.parse(op.plan_end.replace(" ", "T"));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {incomplete.add(key); continue;}
    if (end === start) continue;
    const current = trips.get(key);
    if (current) {current.start = Math.min(current.start, start); current.end = Math.max(current.end, end);}
    else trips.set(key, {driver: op.driver_id, trip: op.tt_id, start, end, incomplete: false});
  }
  return [...trips.values()].map(row => ({...row, incomplete: incomplete.has(`${row.driver}:${row.trip}`)}));
}

export function driverOccupancyStatus(driver: number, tripIds: number[], rows: Occupancy[], moment: number): string {
  if (!Number.isFinite(moment)) return "Укажите время для проверки";
  const assigned = rows.filter(row => row.driver === driver);
  if (assigned.some(row => row.start <= moment && moment < row.end)) return "Занят по плану в это время";
  if (assigned.some(row => row.incomplete) || tripIds.some(id => !assigned.some(row => row.trip === id))) return "План рейса неполон или не загружен";
  return assigned.length || tripIds.length ? "Пересечений в загруженном плане нет" : "Нет рейсов в выборке";
}

export function useDriverOccupancy(day: string, enabled = true): {rows: Occupancy[]; ready: boolean; error: boolean} {
  const [value, setValue] = useState<{day: string; rows: Occupancy[]; ready: boolean; error: boolean}>({day: "", rows: [], ready: false, error: false});
  useEffect(() => {
    let active = true; setValue({day, rows: [], ready: false, error: false});
    if (enabled && /^\d{4}-\d{2}-\d{2}$/.test(day)) apiFetch<Vehicle[]>(`/api/admin/transport/vehicles/gantt?gantt_date=${day}&days=1&include_envelope=true`)
      .then(rows => {if (active) setValue({day, rows: occupancyFromRows(rows), ready: true, error: false});})
      .catch(() => {if (active) setValue({day, rows: [], ready: false, error: true});});
    return () => {active = false;};
  }, [day, enabled]);
  return value.day === day && enabled ? value : {rows: [], ready: false, error: false};
}
