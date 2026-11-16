import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../api";
import "../../components/TransportGantt.css";
import { DriverDutyTemplates } from "./DriverDutyTemplates";
import { adjacentDate, sleepIntervals } from "./sleepIntervals";

type Operation = { op_id: number; tt_id: number; plan_start: string | null; plan_end: string | null };
type Vehicle = { vehicle_num: string; operations: Operation[] };
type Assignment = { id: number | null; name: string };
type Segment = { tripId: number; vehicle: string; start: number; end: number; conflict: boolean };
type DriverLine = { key: string; driverId: number; name: string; segments: Segment[] };
type DutyRow = { driver_id: number; template_id: number | null; sleep_start_min: number; sleep_end_min: number; assignment_version: number };
type Duty = { start: number; end: number; version: number; isDefault: boolean; templateId?: number | null };

const WIDTH = 1440, LABEL_W = 230, ROW_H = 42, HEADER_H = 36;
const px = (minute: number) => LABEL_W + minute;
const timeValue = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function minuteAt(stamp: string, day: string): number | null {
  if (Number.isNaN(Date.parse(stamp.replace(" ", "T")))) return null;
  const date = stamp.slice(0, 10);
  if (date < day) return 0;
  if (date > day) return 1440;
  const time = stamp.match(/(?:T|\s)(\d{2}):(\d{2})/);
  return time ? Number(time[1]) * 60 + Number(time[2]) : null;
}

export function driverOccupancyLines(day: string, rows: Vehicle[], driverByTrip: Record<number, Assignment>): DriverLine[] {
  const byDriver = new Map<string, DriverLine>();
  for (const vehicle of rows) for (const operation of vehicle.operations) {
    const assignment = driverByTrip[operation.tt_id];
    const start = operation.plan_start ? minuteAt(operation.plan_start, day) : null, end = operation.plan_end ? minuteAt(operation.plan_end, day) : null;
    if (!assignment?.id || start == null || end == null || end <= start || end <= 0 || start >= 1440) continue;
    const key = String(assignment.id), line = byDriver.get(key) || { key, driverId: assignment.id, name: assignment.name, segments: [] };
    byDriver.set(key, line);
    const segment = line.segments.find(item => item.tripId === operation.tt_id);
    if (segment) { segment.start = Math.min(segment.start, start); segment.end = Math.max(segment.end, end); }
    else line.segments.push({ tripId: operation.tt_id, vehicle: vehicle.vehicle_num || "Машина не указана", start, end, conflict: false });
  }
  for (const line of byDriver.values()) {
    line.segments.sort((a, b) => a.start - b.start || a.tripId - b.tripId);
    for (let i = 1; i < line.segments.length; i++) if (line.segments[i].start < line.segments[i - 1].end) { line.segments[i].conflict = true; line.segments[i - 1].conflict = true; }
  }
  return [...byDriver.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

export function DriverOccupancyGantt({ day, rows, driverByTrip, ready, onOpenTrip }: { day: string; rows: Vehicle[]; driverByTrip: Record<number, Assignment>; ready: boolean; onOpenTrip: (tripId: number) => void }) {
  const [open, setOpen] = useState(false), [duties, setDuties] = useState<Record<number, Duty>>({}), [previousDuties, setPreviousDuties] = useState<Record<number, Duty>>({}), [message, setMessage] = useState(""), [dutyLoaded, setDutyLoaded] = useState(false);
  const lines = useMemo(() => driverOccupancyLines(day, rows, driverByTrip), [day, rows, driverByTrip]);
  const driverIds = lines.map(line => line.driverId).sort((a, b) => a - b).join(",");
  const conflicts = lines.flatMap(line => line.segments).filter(segment => segment.conflict).length, height = HEADER_H + Math.max(lines.length, 1) * ROW_H + 1;
  useEffect(() => { if (!open || !ready || !driverIds) return; let active = true; setDutyLoaded(false); setDuties({}); setPreviousDuties({}); setMessage("Загружаем режимы водителей…"); const load = (date: string) => apiFetch<DutyRow[]>(`/api/admin/transport/driver-duty-assignments?driver_ids=${driverIds}&duty_date=${date}`); const map = (rows: DutyRow[]) => Object.fromEntries(rows.map(row => [row.driver_id, { start: row.sleep_start_min, end: row.sleep_end_min, version: row.assignment_version, isDefault: false, templateId: row.template_id }])); Promise.all([load(adjacentDate(day, -1)), load(day)]).then(([previous, current]) => { if (active) { setMessage(""); setPreviousDuties(map(previous)); setDuties(map(current)); setDutyLoaded(true); } }).catch(() => { if (active) setMessage("Не удалось загрузить режимы водителей. Сон и настройки недоступны; обновите экран."); }); return () => { active = false; }; }, [open, ready, driverIds, day]);
  const sleepConflicts = dutyLoaded ? lines.flatMap(line => line.segments.filter(segment => sleepIntervals(previousDuties[line.driverId], duties[line.driverId]).some(([start, end]) => segment.start < end && segment.end > start))) : [];
  return <details className="driver-occupancy" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Занятость водителей · интервалы рейсов {ready ? `(${lines.length})` : ""}</summary>
    <p>Чёрная полоса — плановый сон. Если персональный режим не задан, сон считается с 22:00 до 05:00, остальное время свободно. Цветная полоса — интервал рейса; красный контур означает пересечение рейсов одного водителя.</p>
    {!ready && <div>Загрузка операций…</div>}{message && <div role="status">{message}</div>}
    {ready && lines.length === 0 && <div>На эту дату нет водителей с назначенными рейсами и полным плановым интервалом.</div>}
    {ready && lines.length > 0 && <div className="driver-occupancy-scroll"><svg width={WIDTH + LABEL_W} height={height} role="img" aria-label="Гант занятости водителей">
      <rect x={0} y={0} width={WIDTH + LABEL_W} height={HEADER_H} fill="#203b5d" /><text x={12} y={23} fill="#fff" fontSize={12} fontWeight={700}>Водитель</text>
      {Array.from({ length: 25 }, (_, hour) => <g key={hour}><line x1={px(hour * 60)} y1={0} x2={px(hour * 60)} y2={height} stroke={hour % 2 ? "#e1e8f1" : "#b9c9dc"} strokeDasharray={hour % 2 ? "2 3" : undefined} /><text x={px(hour * 60) + (hour === 24 ? -4 : 4)} y={23} fill="#fff" fontSize={11}>{String(hour).padStart(2, "0")}:00</text></g>)}
      {lines.map((line, index) => { const y = HEADER_H + index * ROW_H; return <g key={line.key}><rect x={0} y={y} width={WIDTH + LABEL_W} height={ROW_H} fill={index % 2 ? "#f8fbff" : "#fff"} /><text x={12} y={y + 17} fill="#15263c" fontSize={12} fontWeight={600}>{line.name}</text><text x={12} y={y + 33} fill="#52677f" fontSize={10}>{[...new Set(line.segments.map(segment => segment.vehicle))].join(", ")}</text>{line.segments.map(segment => <g key={segment.tripId}><rect x={px(segment.start)} y={y + 7} width={Math.max(4, segment.end - segment.start)} height={ROW_H - 14} rx={4} fill={segment.conflict ? "#f97316" : "#3478c7"} stroke={segment.conflict ? "#b91c1c" : "#174f91"} strokeWidth={segment.conflict ? 3 : 1} style={{ cursor: "pointer" }} onClick={() => onOpenTrip(segment.tripId)}><title>Рейс {segment.tripId} · {segment.vehicle} · {timeValue(segment.start)}–{timeValue(segment.end)}</title></rect>{segment.end - segment.start >= 70 && <text x={px(segment.start) + 7} y={y + 26} fontSize={11} fill="#fff" pointerEvents="none">#{segment.tripId}</text>}</g>)}{dutyLoaded && sleepIntervals(previousDuties[line.driverId], duties[line.driverId]).map(([start, end]) => <g key={`${start}-${end}`}><rect x={px(start)} y={y + 28} width={Math.max(3, end - start)} height={9} rx={3} fill="#111827"><title>Плановый сон {timeValue(start)}–{timeValue(end)}</title></rect>{end - start >= 60 && <text x={px(start) + 6} y={y + 26} fontSize={10} fill="#fff" pointerEvents="none">Сон</text>}</g>)}</g>; })}
    </svg></div>}
    {ready && conflicts > 0 && <div className="driver-occupancy-conflict" role="alert">Пересекающихся интервалов: {conflicts}. Проверьте назначение водителя.</div>}
    {ready && sleepConflicts.length > 0 && <div role="status">Рейсов, продолжающихся во время планового сна: {sleepConflicts.length}. Проверьте операции: сон может быть запланирован внутри длительного рейса.</div>}
    {ready && dutyLoaded && lines.length > 0 && <DriverDutyTemplates day={day} lines={lines} duties={duties} onSaved={(id, duty) => setDuties(current => ({ ...current, [id]: duty }))} />}
  </details>;
}
