import {useEffect, useState} from "react";
import {apiFetch} from "../../api";
import {UnplannedResourceTrips, unplannedLoadError, type UnplannedResourceTrip} from "./UnplannedResourceTrips";
import {FactResourceAlerts} from "./FactResourceAlerts";
import {DeletedFactResources} from "./DeletedFactResources";

type Op = {tt_id: number; plan_start: string | null; plan_end: string | null; driver_name: string | null};
type Vehicle = {vehicle_num: string; operations: Op[]};
type FleetVehicle = {NUM: string; MARKA: string | null};
type Bar = {trip: number; start: number; end: number; driver: string};
type Line = {vehicle: string; bars: Bar[]};
const DAY = 1440, LABEL = 200, ROW = 42;
const dayAt = (day: string, n: number) => {const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);};
const minute = (stamp: string, first: string) => (Date.parse(`${stamp.slice(0, 10)}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 60000 + Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));

export function vehicleLines(rows: Vehicle[], firstDay: string, incomplete: ReadonlySet<number> = new Set()): Line[] {
  const lines = new Map<string, Line>();
  for (const vehicle of rows) for (const op of vehicle.operations) {
    if (!vehicle.vehicle_num || !op.plan_start || !op.plan_end || incomplete.has(op.tt_id)) continue;
    const start = minute(op.plan_start, firstDay), end = minute(op.plan_end, firstDay);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const line = lines.get(vehicle.vehicle_num) || {vehicle: vehicle.vehicle_num, bars: []};
    lines.set(line.vehicle, line);
    const bar = line.bars.find(item => item.trip === op.tt_id);
    if (bar) {bar.start = Math.min(bar.start, start); bar.end = Math.max(bar.end, end);}
    else line.bars.push({trip: op.tt_id, start, end, driver: op.driver_name || "Водитель не назначен"});
  }
  return [...lines.values()].sort((a, b) => a.vehicle.localeCompare(b.vehicle, "ru"));
}

export function VehicleWeekGantt({day, onOpenTrip}: {day: string; onOpenTrip?: (day: string, trip: number) => void}) {
  const [open, setOpen] = useState(false), [count, setCount] = useState(7), [text, setText] = useState(""), [search, setSearch] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[] | null>(null), [error, setError] = useState("");
  const [unplanned, setUnplanned] = useState<UnplannedResourceTrip[]>([]);
  const [factRows, setFactRows] = useState<Vehicle[]>([]);
  const [retry, setRetry] = useState(0);
  const width = count === 60 ? 112 : 240;
  useEffect(() => {
    if (!open || !day) return;
    let active = true; setLines(null); setUnplanned([]); setError("");
    Promise.all([
      apiFetch<Vehicle[]>(`/api/admin/transport/vehicles/gantt?gantt_date=${day}&days=${count}&include_envelope=true`),
      search === null ? Promise.resolve([]) : apiFetch<FleetVehicle[]>("/api/admin/transport/vehicles"),
      apiFetch<UnplannedResourceTrip[]>(`/api/admin/transport/gantt/unplanned-resources?start=${day}&days=${count}`),
      apiFetch<Vehicle[]>(`/api/admin/transport/gantt/segment-facts?start=${day}&days=${count}`),
    ]).then(([rows, fleet, unknown, segmentFacts]) => {
      if (!active) return;
      setFactRows([...rows, ...segmentFacts]);
      const grouped = vehicleLines(rows, day, new Set(unknown.map(item => item.trip_id))), needle = search?.toLocaleLowerCase("ru");
      for (const trip of unknown) if (trip.vehicle && !grouped.some(line => line.vehicle === trip.vehicle)) grouped.push({vehicle: trip.vehicle, bars: []});
      grouped.sort((a, b) => a.vehicle.localeCompare(b.vehicle, "ru"));
      setUnplanned(unknown);
      if (needle !== undefined) {
        const matches = fleet.filter(v => `${v.NUM} ${v.MARKA || ""}`.toLocaleLowerCase("ru").includes(needle)).slice(0, 50);
        const index = new Map(grouped.map(line => [line.vehicle, line]));
        setLines(matches.map(v => index.get(v.NUM) || {vehicle: v.NUM, bars: []}));
      } else setLines(grouped);
    }).catch(reason => {if (active) setError(unplannedLoadError(reason, "Не удалось загрузить план машин. Обновите экран."));});
    return () => {active = false;};
  }, [open, day, count, search, retry]);
  return <details className="driver-occupancy" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Гант машин на несколько дней</summary>
    <p>Полоса показывает плановый интервал рейса; красная рамка — пересечение рейсов одной машины. Отсутствие полосы не подтверждает готовность или местоположение машины.</p>
    <button type="button" onClick={() => setRetry(value => value + 1)}>Обновить факты и планы</button>
    {open && <DeletedFactResources refresh={retry} />}
    <label>Период машин <select value={count} onChange={event => setCount(Number(event.target.value))}>{[[1, "1 день"], [3, "3 дня"], [7, "7 дней"], [14, "14 дней"], [28, "28 дней"], [60, "60 дней"]].map(([n, label]) => <option key={n} value={n}>{label}</option>)}</select></label>
    <form onSubmit={event => {event.preventDefault(); setSearch(text.trim());}}><label>Номер или модель машины <input value={text} onChange={event => setText(event.target.value)}/></label> <button type="submit">Найти машины</button> <button type="button" onClick={() => {setText(""); setSearch(null);}}>Только с рейсами</button></form>
    {search !== null && <p>Показано не более 50 найденных машин.</p>}
    {error ? <div role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить загрузку</button></div> : open && !lines ? <div role="status">Загрузка периода…</div> : null}
    {lines && !lines.length && <div>{search === null ? "В периоде нет машин с плановыми рейсами." : "Машины не найдены."}</div>}
    {lines && <FactResourceAlerts rows={factRows} onOpen={onOpenTrip ? trip => onOpenTrip(day, trip) : undefined} />}
    {lines && <UnplannedResourceTrips trips={unplanned.filter(trip => trip.vehicle && lines.some(line => line.vehicle === trip.vehicle))} onOpenTrip={onOpenTrip} />}
    {lines && lines.length > 0 && <div className="driver-occupancy-scroll"><svg width={LABEL+count*width} height={38+lines.length*ROW} role="img" aria-label="Многодневный Гант машин">
      <rect width={LABEL+count*width} height={38} fill="#203b5d"/><text x={8} y={24} fill="white">Машина</text>
      {Array.from({length: count}, (_, i) => <g key={i}><text x={LABEL+i*width+8} y={24} fill="white">{dayAt(day, i)}</text><line x1={LABEL+i*width} x2={LABEL+i*width} y1={0} y2={38+lines.length*ROW} stroke="#b9c9dc"/></g>)}
      {lines.map((line, index) => {const y=38+index*ROW; return <g key={line.vehicle}><rect y={y} width={LABEL+count*width} height={ROW} fill={index%2?"#f2f7fc":"#fff"}/><text x={8} y={y+24} fontSize={12} fill="#15263c">{line.vehicle}</text>
        {line.bars.map(bar => {const a=Math.max(0,bar.start), b=Math.min(count*DAY,bar.end); if (a>=b) return null; const conflict=line.bars.some(peer => peer.trip!==bar.trip && bar.start<peer.end && peer.start<bar.end); const openTrip=()=>onOpenTrip?.(dayAt(day,Math.floor(a/DAY)),bar.trip); return <rect key={bar.trip} x={LABEL+a/DAY*width} y={y+5} width={Math.max(2,(b-a)/DAY*width)} height={ROW-10} rx={3} fill="#3478c7" stroke={conflict?"#d11818":"none"} strokeWidth={conflict?3:0} role="button" tabIndex={0} aria-label={`Рейс ${bar.trip} · ${line.vehicle}`} onClick={openTrip} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openTrip();}}}><title>Рейс {bar.trip} · {bar.driver}{conflict?" · пересечение рейсов":""}</title></rect>;})}
      </g>;})}
    </svg><div aria-hidden="true" style={{position:"sticky",left:0,width:LABEL,marginTop:-(38+lines.length*ROW),pointerEvents:"none"}}><div style={{height:38,background:"#203b5d",color:"white",padding:"11px 8px",boxSizing:"border-box"}}>Машина</div>{lines.map((line,index)=><div key={line.vehicle} style={{height:ROW,background:index%2?"#f2f7fc":"#fff",padding:"12px 8px",boxSizing:"border-box",overflow:"hidden",whiteSpace:"nowrap"}}>{line.vehicle}</div>)}</div></div>}
  </details>;
}
