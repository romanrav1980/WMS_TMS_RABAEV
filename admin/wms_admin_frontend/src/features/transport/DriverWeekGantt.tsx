import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import { DriverDutyTemplates } from "./DriverDutyTemplates";
import { DriverRotation } from "./DriverRotation";
import { rotationForDay, rotationOnDay, type Rotation } from "./rotationOnDay";
import { adjacentDate, sleepIntervals } from "./sleepIntervals";
import { UnplannedResourceTrips, unplannedLoadError, type UnplannedResourceTrip } from "./UnplannedResourceTrips";
import { FactResourceAlerts } from "./FactResourceAlerts";
import { DeletedFactResources } from "./DeletedFactResources";

type Op = { tt_id: number; plan_start: string | null; plan_end: string | null; driver_id: number | null; driver_name: string | null };
type Vehicle = { vehicle_num: string; operations: Op[] };
type Duty = { driver_id: number; duty_date: string; sleep_start_min: number; sleep_end_min: number; assignment_version: number; template_id: number | null };
type Bar = { trip: number; vehicle: string; start: number; end: number };
type Line = { id: number; name: string; vehicle?: string; bars: Bar[] };
type Driver = { ID: number; FULL_NAME: string | null; TRANSPORT_NUM: string | null };
type Week = { days: string[]; lines: Line[]; allLines: Line[]; duties: Duty[][]; previousDuties: Duty[]; rotations: Rotation[]; unplanned: UnplannedResourceTrip[]; matchingDrivers?: number; factRows: Vehicle[] };
const DAY = 1440, LABEL = 210, ROW = 52;
const dateAt = (day: string, offset: number) => {
  const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + offset); return date.toISOString().slice(0, 10);
};
const minute = (stamp: string, first: string) => (Date.parse(`${stamp.slice(0, 10)}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 60000 + Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));

async function loadWeek(day: string, search: string | null, count: number): Promise<Week> {
  const days = Array.from({ length: count }, (_, index) => dateAt(day, index));
  const [period, unplanned, segmentFacts] = await Promise.all([
    apiFetch<Vehicle[]>(`/api/admin/transport/vehicles/gantt?gantt_date=${day}&days=${count}&include_envelope=true`),
    apiFetch<UnplannedResourceTrip[]>(`/api/admin/transport/gantt/unplanned-resources?start=${day}&days=${count}`),
    apiFetch<Vehicle[]>(`/api/admin/transport/gantt/segment-facts?start=${day}&days=${count}`),
  ]);
  const incomplete = new Set(unplanned.map(item => item.trip_id));
  if (period.some(vehicle => vehicle.operations.some(op => !("driver_id" in op)))) throw new Error("Gantt driver data is unavailable");
  const lines = new Map<number, Line>();
  for (const vehicle of period) for (const op of vehicle.operations) {
    if (!op.driver_id || !op.plan_start || !op.plan_end || incomplete.has(op.tt_id)) continue;
    const start = minute(op.plan_start, day), end = minute(op.plan_end, day);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const line = lines.get(op.driver_id) || { id: op.driver_id, name: op.driver_name || "Водитель", bars: [] };
    lines.set(line.id, line);
    const bar = line.bars.find(item => item.trip === op.tt_id);
    if (bar) { bar.start = Math.min(bar.start, start); bar.end = Math.max(bar.end, end); }
    else line.bars.push({ trip: op.tt_id, vehicle: vehicle.vehicle_num || "Машина не указана", start, end });
  }
  for (const trip of unplanned) if (trip.driver_id && !lines.has(trip.driver_id)) {
    lines.set(trip.driver_id, {id: trip.driver_id, name: trip.driver_name || `#${trip.driver_id}`, vehicle: trip.vehicle || undefined, bars: []});
  }
  const allLines = [...lines.values()];
  let matchingDrivers: number | undefined;
  if (search !== null) {
    const roster = await apiFetch<Driver[]>("/api/admin/transport/drivers");
    const text = search.toLocaleLowerCase("ru");
    const matches = roster.filter(d => `${d.FULL_NAME || ""} ${d.TRANSPORT_NUM || ""}`.toLocaleLowerCase("ru").includes(text));
    matchingDrivers = matches.length;
    const shown = matches.slice(0, 50);
    const selected = new Set(shown.map(driver => driver.ID));
    for (const id of lines.keys()) if (!selected.has(id)) lines.delete(id);
    for (const driver of shown) if (!lines.has(driver.ID)) lines.set(driver.ID, { id: driver.ID, name: driver.FULL_NAME || `#${driver.ID}`, vehicle: driver.TRANSPORT_NUM || undefined, bars: [] });
  }
  const ordered = [...lines.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  const driverIds = ordered.map(line => line.id);
  const chunks = Array.from({ length: Math.ceil(driverIds.length / 300) }, (_, i) => driverIds.slice(i * 300, (i + 1) * 300));
  const [datedGroups, previousGroups, rotationGroups] = await Promise.all([
    Promise.all(chunks.map(chunk => apiFetch<Duty[]>(`/api/admin/transport/driver-duty-assignments?driver_ids=${chunk.join(",")}&duty_date=${day}&end_date=${days[days.length - 1]}`))),
    Promise.all(chunks.map(chunk => apiFetch<Duty[]>(`/api/admin/transport/driver-duty-assignments?driver_ids=${chunk.join(",")}&duty_date=${adjacentDate(day, -1)}`))),
    Promise.all(chunks.map(chunk => apiFetch<Rotation[]>(`/api/admin/transport/driver-rotations?driver_ids=${chunk.join(",")}&end_date=${days[days.length - 1]}`))),
  ]);
  const dated = datedGroups.flat(), previousDuties = previousGroups.flat(), rotations = rotationGroups.flat();
  const duties = days.map(d => dated.filter(item => item.duty_date.slice(0, 10) === d));
  return { days, lines: ordered, allLines, duties, previousDuties, rotations, unplanned, matchingDrivers, factRows: [...period, ...segmentFacts] };
}

export function DriverWeekGantt({ day, onSelectDay, onOpenTrip }: { day: string; onSelectDay: (day: string) => void; onOpenTrip?: (day: string, trip: number) => void }) {
  const [open, setOpen] = useState(true), [week, setWeek] = useState<Week | null>(null), [error, setError] = useState("");
  const [query, setQuery] = useState(""), [search, setSearch] = useState<string | null>(null);
  const [count, setCount] = useState(7);
  const [retry, setRetry] = useState(0);
  const COLUMN = count === 60 ? 112 : 240;
  const [dutyDay, setDutyDay] = useState(day);
  useEffect(() => setDutyDay(day), [day]);
  useEffect(() => {
    if (!open || !day) return;
    let active = true; setWeek(null); setError("");
    loadWeek(day, search, count).then(value => { if (active) setWeek(value); }).catch(reason => { if (active) setError(unplannedLoadError(reason, "Не удалось загрузить весь период. Обновите экран или проверьте доступ к данным.")); });
    return () => { active = false; };
  }, [open, day, search, count, retry]);
  return <details className="driver-occupancy" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Гант водителей на несколько дней</summary>
    <p>Рейсы показаны вместе с машиной. Чёрным обозначен плановый сон, серой штриховкой — межвахтовый отдых, красной рамкой — пересечение рейсов или графика отдыха. Выберите дату для подробного Ганта или полосу для карточки рейса.</p>
    <p>Поиск показывает водителей с рейсами и без рейсов. Пустое место не подтверждает доступность, доезд или фактическое местоположение.</p>
    <button type="button" onClick={() => setRetry(value => value + 1)}>Обновить факты и планы</button>
    {open && <DeletedFactResources refresh={retry} />}
    {week && <FactResourceAlerts rows={week.factRows} onOpen={onOpenTrip ? trip => onOpenTrip(day, trip) : undefined} />}
    <label>Период <select value={count} onChange={event => setCount(Number(event.target.value))}><option value={1}>1 день</option><option value={3}>3 дня</option><option value={7}>7 дней</option><option value={14}>14 дней</option><option value={28}>28 дней</option><option value={60}>60 дней</option></select></label>
    <form onSubmit={event => { event.preventDefault(); setSearch(query.trim()); }}><label>Водитель или машина <input value={query} onChange={event => setQuery(event.target.value)} /></label> <button type="submit">Найти водителей</button> <button type="button" onClick={() => { setQuery(""); setSearch(null); }}>Только с рейсами</button></form>
    {week?.matchingDrivers !== undefined && <p>Найдено водителей: {week.matchingDrivers}; показано не более 50.</p>}
    {error && <div role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить загрузку</button></div>}{!week && !error && open && <div role="status">Загрузка периода…</div>}
    {week && !week.lines.length && <div>{search === null ? "В периоде нет водителей с плановыми рейсами." : "Водители не найдены."}</div>}
    {week && week.lines.length > 0 && <div className="driver-occupancy-scroll"><svg width={LABEL + count * COLUMN} height={38 + week.lines.length * ROW} role="img" aria-label="Многодневный Гант водителей">
      <defs><pattern id="driver-rotation-rest" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={8} height={8} fill="#d9dee5" /><line x1={0} y1={0} x2={0} y2={8} stroke="#97a1ae" strokeWidth={2} /></pattern></defs>
      <rect width={LABEL + count * COLUMN} height={38} fill="#203b5d" /><text x={8} y={24} fill="white">Водитель / машина</text>
      {week.days.map((d, i) => <g key={d} role="button" tabIndex={0} aria-label={`Открыть ${d}`} onClick={() => onSelectDay(d)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectDay(d); } }} style={{ cursor: "pointer" }}><text x={LABEL + i * COLUMN + 8} y={24} fill="white">{d}{count === 60 ? "" : " · 00 — 24"}</text><line x1={LABEL + i * COLUMN} x2={LABEL + i * COLUMN} y1={0} y2={38 + week.lines.length * ROW} stroke="#b9c9dc" /></g>)}
      {week.lines.map((line, index) => { const y = 38 + index * ROW, rotation = rotationForDay(week.rotations, line.id, day); return <g key={line.id}>
        <rect x={0} y={y} width={LABEL + count * COLUMN} height={ROW} fill={index % 2 ? "#f2f7fc" : "#fff"} />
        {week.days.map((d, i) => rotationOnDay(week.rotations, line.id, d) === "rest" && <rect key={d} x={LABEL + i * COLUMN} y={y} width={COLUMN} height={ROW} fill="url(#driver-rotation-rest)"><title>{d}: межвахтовый отдых</title></rect>)}
        <text x={8} y={y + 15} fontSize={12} fill="#15263c">{line.name}</text><text x={8} y={y + 28} fontSize={10} fill="#52677f">{([...new Set(line.bars.map(b => b.vehicle))].join(", ") || line.vehicle || "Машина не указана").slice(0, 24)}</text><text x={8} y={y + 43} fontSize={10} fill="#52677f">{rotation ? `График ${rotation.work_days}/${rotation.rest_days}` : "График не задан"}</text>
        {line.bars.map(bar => { const a = Math.max(0, bar.start), b = Math.min(count * DAY, bar.end); if (a >= b) return null; const resourceConflict = week.allLines.some(other => other.bars.some(peer => peer.trip !== bar.trip && (other.id === line.id || (bar.vehicle !== "Машина не указана" && peer.vehicle === bar.vehicle)) && bar.start < peer.end && peer.start < bar.end)); const restConflict = week.days.some((d, i) => rotationOnDay(week.rotations, line.id, d) === "rest" && bar.start < (i + 1) * DAY && bar.end > i * DAY); const conflict = resourceConflict || restConflict; const openTrip = () => { const target = dateAt(day, Math.floor(a / DAY)); if (onOpenTrip) onOpenTrip(target, bar.trip); else onSelectDay(target); }; return <rect key={bar.trip} x={LABEL + a / DAY * COLUMN} y={y + 5} width={Math.max(2, (b - a) / DAY * COLUMN)} height={ROW - 10} rx={3} fill="#3478c7" stroke={conflict ? "#d11818" : "none"} strokeWidth={conflict ? 3 : 0} role="button" tabIndex={0} aria-label={`Рейс ${bar.trip} · ${bar.vehicle}`} onClick={openTrip} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openTrip(); } }} style={{ cursor: "pointer" }}><title>Рейс {bar.trip} · {bar.vehicle}{resourceConflict ? " · пересечение ресурсов" : ""}{restConflict ? " · межвахтовый отдых" : ""}</title></rect>; })}
        {week.days.map((d, i) => { const duty = week.duties[i].find(item => item.driver_id === line.id), previous = (i ? week.duties[i - 1] : week.previousDuties).find(item => item.driver_id === line.id); const convert = (row?: Duty) => row && { start: row.sleep_start_min, end: row.sleep_end_min }; return sleepIntervals(convert(previous), convert(duty)).map(([start, end]) => <rect key={`${d}-${start}`} x={LABEL + i * COLUMN + start / DAY * COLUMN} y={y + 27} width={(end - start) / DAY * COLUMN} height={9} fill="#111827"><title>{d}: плановый сон</title></rect>); })}
      </g>; })}
    </svg><div aria-hidden="true" style={{position:"sticky", left:0, top:0, width:LABEL, marginTop:-(38+week.lines.length*ROW), pointerEvents:"none"}}>
      <div style={{height:38, background:"#203b5d", color:"white", padding:"11px 8px", boxSizing:"border-box"}}>Водитель / машина</div>
      {week.lines.map((line, index) => {const rotation = rotationForDay(week.rotations, line.id, day); return <div key={line.id} style={{height:ROW, background:index%2?"#f2f7fc":"#fff", padding:"2px 8px", boxSizing:"border-box", overflow:"hidden", color:"#15263c"}}>
        <div style={{fontSize:12, whiteSpace:"nowrap"}}>{line.name}</div><div style={{fontSize:10, color:"#52677f", whiteSpace:"nowrap"}}>{([...new Set(line.bars.map(b => b.vehicle))].join(", ") || line.vehicle || "Машина не указана").slice(0, 24)}</div><div style={{fontSize:10, color:"#52677f"}}>{rotation ? `График ${rotation.work_days}/${rotation.rest_days}` : "График не задан"}</div>
      </div>;})}</div></div>}
    {week && <UnplannedResourceTrips trips={week.unplanned.filter(trip => trip.driver_id != null && week.lines.some(line => line.id === trip.driver_id))} onOpenTrip={onOpenTrip || ((target) => onSelectDay(target))} />}
    {week && week.lines.length > 0 && <DriverRotation key={day} day={day} lines={week.lines} rotations={week.rotations} onSaved={row => setWeek(current => current ? { ...current, rotations: [...current.rotations.filter(item => !(item.driver_id === row.driver_id && item.start_date.slice(0, 10) === row.start_date.slice(0, 10))), row] } : current)} />}
    {week && week.lines.length > 0 && <><label>Дата режима <select value={dutyDay} onChange={event => setDutyDay(event.target.value)}>{week.days.map(d => <option key={d} value={d}>{d}</option>)}</select></label><DriverDutyTemplates key={dutyDay} day={dutyDay} lines={week.lines.map(line => ({ driverId: line.id, name: line.name }))} duties={Object.fromEntries((week.duties[week.days.indexOf(dutyDay)] || []).map(item => [item.driver_id, { start: item.sleep_start_min, end: item.sleep_end_min, version: item.assignment_version, isDefault: false, templateId: item.template_id }]))} onSaved={(id, value) => setWeek(current => { if (!current) return current; const index = current.days.indexOf(dutyDay); if (index < 0) return current; const duties = current.duties.map((rows, i) => i === index ? [...rows.filter(row => row.driver_id !== id), { driver_id: id, duty_date: dutyDay, sleep_start_min: value.start, sleep_end_min: value.end, assignment_version: value.version, template_id: value.templateId ?? null }] : rows); return { ...current, duties }; })} /></>}
  </details>;
}
