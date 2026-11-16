import { Fragment, useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { apiFetch } from "../../api";
import { ProposalApply } from "./ProposalApplyControls";
import { QuantityOrigin } from "./QuantityOrigin";
import { demoCapacityWarnings } from "./demoCapacity";
import { DateOrigin } from "./DateOrigin";

type Order = { id: string; city: string; address: string; source: string; lat: number; lon: number; weight: number; weightOrigin?: string | null; dateOrigin?: string | null; type: string };
type Route = Order[];
type Vehicle = { ID: number; NUM: string; TR_TYPE: string | null; MAX_WEIGHT_KG: number | null; MAX_VOLUME_M3?: number | null; VOLUME_SOURCE?: string | null; BLOCKED: number | null };
const colors = ["#2563eb", "#d97706", "#059669", "#be185d"];
const gfd = { lat: 51.528735, lon: 39.285079 };

function FitDemoMap({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => { if (points.length) map.fitBounds(points, { padding: [25, 25], maxZoom: 12 }); }, [map, points]);
  return null;
}

function distance(a: Order, b: Order): number {
  const rad = Math.PI / 180, dlat = (a.lat - b.lat) * rad, dlon = (a.lon - b.lon) * rad;
  const v = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dlon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(v)));
}

export function demoRoutes(input: Order[], limitKg: number, origin?: { lat: number; lon: number }): { routes: Route[]; skipped: Order[] } {
  const waiting = input.filter(o => o.weightOrigin !== "ESTIMATED_WITH_MISSING_BOXES" && Number.isFinite(o.weight) && o.weight > 0 && o.weight <= limitKg);
  const skipped = input.filter(o => o.weightOrigin === "ESTIMATED_WITH_MISSING_BOXES" || !Number.isFinite(o.weight) || o.weight <= 0 || o.weight > limitKg);
  if (!waiting.length) return { routes: [], skipped };
  const centroid = { ...waiting[0], lat: origin?.lat ?? waiting.reduce((s, o) => s + o.lat, 0) / waiting.length, lon: origin?.lon ?? waiting.reduce((s, o) => s + o.lon, 0) / waiting.length };
  const routes: Route[] = [];
  while (waiting.length) {
    const route: Route = []; let weight = 0, last = centroid;
    while (true) {
      let best = -1, bestDistance = Infinity;
      waiting.forEach((o, i) => { const d = distance(last, o); if (weight + o.weight <= limitKg && d < bestDistance) { best = i; bestDistance = d; } });
      if (best < 0) break;
      last = waiting.splice(best, 1)[0]; route.push(last); weight += last.weight;
    }
    routes.push(route);
  }
  return { routes, skipped };
}

export function SnsVrpDemo({ orders, shipmentDate, applyBlocked, onApplied }: { orders: Order[]; shipmentDate: string; applyBlocked: boolean; onApplied: (count: number) => void }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const o of orders) { if (!o.city || !o.type) continue; const key = `${o.city} · тип ${o.type}`; map.set(key, [...(map.get(key) || []), o]); }
    return [...map.entries()].filter(([, rows]) => rows.length >= 2).sort((a, b) => {
      const distinct = (rows: Order[]) => new Set(rows.map(o => `${o.lat}:${o.lon}`)).size;
      return distinct(b[1]) - distinct(a[1]) || a[0].localeCompare(b[0], "ru");
    });
  }, [orders]);
  const [group, setGroup] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(20);
  const [base, setBase] = useState<"virtual" | "gfd">("virtual");
  const [result, setResult] = useState<{ routes: Route[]; skipped: Order[]; signature: string } | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleError, setVehicleError] = useState("");
  const [selectedVehicles, setSelectedVehicles] = useState<Record<number, number>>({});
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    apiFetch<Vehicle[]>("/api/admin/transport/vehicles", { signal: abort.signal }).then(data => { setVehicles(data.filter(v => !v.BLOCKED && !!v.ID && !!v.NUM)); setVehicleError(""); })
      .catch(() => { if (!abort.signal.aborted) { setVehicles([]); setVehicleError("Не удалось загрузить машины"); } });
    return () => abort.abort();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const currentGroup = groups.find(([name]) => name === group) || groups[0];
  const rows = currentGroup?.[1] || [];
  const chosen = rows.filter(o => !excluded.has(o.id));
  const signature = JSON.stringify([limit, base, chosen]);
  const current = result?.signature === signature ? result : null;
  const selected = current?.routes.map((route, i) => ({ route, vehicle: vehicles.find(v => v.ID === selectedVehicles[i]) })) || [];
  const warnings = demoCapacityWarnings(selected, limit);
  const ready = selected.length > 0 && warnings.length === 0 && selected.every(x => x.route.length && x.vehicle) && new Set(selected.map(x => x.vehicle?.ID)).size === selected.length;
  const draft = ready ? { shipment_date: shipmentDate, dock: null, calculation_basis: "STRAIGHT_LINE_TRAINING" as const,
    routes: selected.map(x => ({vehicle_id:x.vehicle!.ID, vehicle_num:x.vehicle!.NUM, stops:x.route.map(o => o.id)})) } : null;
  const setChoice = (id: string, selected: boolean) => { setExcluded(prev => { const next = new Set(prev); selected ? next.delete(id) : next.add(id); return next; }); setResult(null); };
  const move = (source: number, destination: number, id: string) => {
    if (!current || source === destination || current.routes[source].length < 2) return;
    const routes = current.routes.map(route => [...route]);
    const index = routes[source].findIndex(order => order.id === id);
    if (index < 0) return;
    routes[destination].push(...routes[source].splice(index, 1));
    setResult({ ...current, routes });
  };
  if (!groups.length) return null;
  return <>
    <button className="planner-explain-open-btn" onClick={() => setOpen(true)}>Демо маршрутизации СНС</button>
    {open && <div role="dialog" aria-modal="true" aria-label="Демо маршрутизации СНС" style={{position:"fixed", inset:0, background:"#0009", zIndex:3000, display:"flex", justifyContent:"center", alignItems:"center", padding:12}}>
      <section style={{background:"#fff", color:"#17243a", width:1000, maxWidth:"100%", maxHeight:"95vh", overflow:"auto", padding:20, borderRadius:10}}>
        <div style={{display:"flex", justifyContent:"space-between", gap:12}}><h2 style={{marginTop:0}}>Демо маршрутизации СНС</h2><button autoFocus onClick={() => setOpen(false)} aria-label="Закрыть демо">✕</button></div>
        <p role="status">Только подтверждённые точки доставки. Общий склад этих заявок не установлен: у них могут быть разные склады отправления. Группировка учебная; часть весов расчётная. Это не дорожный маршрут; время, объём машины, окна и отдых не проверены. До создания рейсов данные не изменяются.</p>
        <label>Город и тип машины <select value={currentGroup?.[0] || ""} onChange={e => {setGroup(e.target.value); setExcluded(new Set()); setResult(null);}}>{groups.map(([name, items]) => <option key={name} value={name}>{name} · {items.length} заявок</option>)}</select></label>{" "}
        <label>Условная грузоподъёмность, т <select value={limit} onChange={e => {setLimit(Number(e.target.value)); setResult(null);}}><option value={10}>10</option><option value={20}>20</option></select></label>
        <div style={{margin:"12px 0"}}><label>Начальная точка примера <select value={base} onChange={e => {setBase(e.target.value as "virtual" | "gfd"); setResult(null);}}><option value="virtual">Условный центр выбранных доставок</option><option value="gfd">Учебная база — завод «Глобальные напитки»</option></select></label>
          {base === "gfd" && <p role="status"><b>Учебная подстановка.</b> По информации пользователя завод «Глобальные напитки» находится в индустриальном парке «Масловский», 1-я Парковая, 1. Метка 51.528735, 39.285079 соответствует объекту GFD на карте; её соответствие номеру 1 не подтверждено. На сайте производителя указан номер 5. Сопоставление с SAP-точкой TRG0 и выбранными заявками не подтверждено; грузовой въезд неизвестен. SAP-точка HUB_GFD HGK0 отличается от TRG0; связь с техническим складом 9201 не установлена. <a href="https://gfdrinks.ch/ru/production" target="_blank" rel="noreferrer">Адрес производителя</a> · <a href="https://www.openstreetmap.org/way/1452933309" target="_blank" rel="noreferrer">Объект на карте</a></p>}
        </div>
        <div style={{maxHeight:180, overflow:"auto", margin:"12px 0", border:"1px solid #ccd8e6", padding:8}}>{rows.map(o => <div key={o.id} style={{padding:3}}><label><input type="checkbox" checked={!excluded.has(o.id)} onChange={e => setChoice(o.id, e.target.checked)} /> {o.id} · {o.address} · <QuantityOrigin value={Number.isFinite(o.weight) ? o.weight.toLocaleString("ru-RU") : "нет данных"} origin={o.weightOrigin} /> кг</label><DateOrigin origin={o.dateOrigin} />{o.source && <> · <a href={o.source} target="_blank" rel="noreferrer">Источник точки</a></>}</div>)}</div>
        <button disabled={!chosen.length} onClick={() => { setSelectedVehicles({}); setResult({...demoRoutes(chosen, limit * 1000, base === "gfd" ? gfd : undefined), signature}); }}>Построить учебный вариант</button>
        {result && !current && <p role="status">Данные изменились. Постройте вариант заново.</p>}
        {current && <div aria-live="polite"><p><b>Вариантов рейса: {current.routes.length}; без рейса: {current.skipped.length}.</b> Порядок — ближайшая точка по прямой, ограничение только по условному весу. Водитель, доступность и дорожный маршрут не проверены.</p>
          {vehicleError && <div role="alert">{vehicleError}</div>}
          {current.routes.map((route, i) => <div key={i} style={{borderLeft:`4px solid ${colors[i % colors.length]}`, paddingLeft:10, marginBottom:8}}><b>Учебный рейс {i+1} · <QuantityOrigin value={route.reduce((s, o) => s + o.weight, 0).toLocaleString("ru-RU")} origin={route.find(o => o.weightOrigin?.startsWith("ESTIMATED"))?.weightOrigin} /> кг</b>
            <div><label>Машина для рейса {i+1} <select value={selectedVehicles[i] || ""} onChange={e => setSelectedVehicles(prev => ({...prev,[i]:Number(e.target.value)}))}><option value="">Выберите машину</option>{vehicles.filter(v => String(v.TR_TYPE || "") === String(route[0]?.type || "")).map(v => <option key={v.ID} value={v.ID}>{v.NUM} · {v.MAX_WEIGHT_KG != null ? `${v.MAX_WEIGHT_KG} кг` : "грузоподъёмность не указана"} · {v.MAX_VOLUME_M3 == null ? "объём не указан" : `${v.MAX_VOLUME_M3} м³${v.VOLUME_SOURCE === "SNS_DEMO" ? " (учебное значение)" : v.VOLUME_SOURCE === "USER_ENTERED" ? " (введено пользователем)" : " (источник не указан)"}`}</option>)}</select></label></div>
            <ol>{route.map(o => <li key={o.id}>{o.id} · {o.address} {current.routes.length > 1 && <label>Переместить <select value={i} disabled={route.length < 2} onChange={e => move(i, Number(e.target.value), o.id)} title={route.length < 2 ? "В каждом рейсе должна остаться заявка" : "Перенести заявку в другой учебный рейс"}>{current.routes.map((_, j) => <option key={j} value={j}>Рейс {j+1}</option>)}</select></label>}</li>)}</ol></div>)}
          {!ready && current.routes.length > 0 && <p>Выберите отдельную машину для каждого рейса. Сервер проверит её и состав заявок при создании.</p>}
          {warnings.length > 0 && <div role="alert">{warnings.map(warning => <div key={warning}>⚠ {warning}</div>)} Исправьте состав или выберите другую машину.</div>}
          {current.skipped.length > 0 && <p>Не вошли из-за отсутствующего или ненадёжного веса, неизвестного числа коробов либо превышения условной грузоподъёмности: {current.skipped.map(o => o.id).join(", ")}.</p>}
          {current.routes.length > 0 && <MapContainer key={currentGroup[0] + base} center={[current.routes[0][0].lat, current.routes[0][0].lon]} zoom={9} style={{height:320, width:"100%"}}><TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" /><FitDemoMap points={[...(base === "gfd" ? [[gfd.lat, gfd.lon] as [number, number]] : []), ...current.routes.flatMap(route => route.map(o => [o.lat, o.lon] as [number, number]))]} />{base === "gfd" && <CircleMarker center={[gfd.lat, gfd.lon]} radius={9} pathOptions={{color:"#b91c1c", fillOpacity:0.9}}><Popup>Учебная база — завод «Глобальные напитки». Адрес по информации пользователя: 1-я Парковая, 1; соответствие метки этому номеру и въезд не подтверждены. HGK0 — отдельная SAP-точка.</Popup></CircleMarker>}{current.routes.map((route, i) => <Fragment key={i}>{(route.length > 1 || base === "gfd") && <Polyline positions={[...(base === "gfd" ? [[gfd.lat, gfd.lon] as [number, number]] : []), ...route.map(o => [o.lat, o.lon] as [number, number])]} pathOptions={{color:colors[i % colors.length], dashArray:"6 6"}} />}{route.map((o, j) => <CircleMarker key={o.id} center={[o.lat, o.lon]} radius={7} pathOptions={{color:colors[i % colors.length]}}><Popup>Учебный рейс {i+1}, точка {j+1}<br />{o.address}<br />{o.id}</Popup></CircleMarker>)}</Fragment>)}</MapContainer>}
        </div>}
        <ProposalApply endpoint="sns-demo/apply" draft={draft} estimatedCount={current?.routes.flat().filter(o => o.weightOrigin?.startsWith("ESTIMATED")).length || 0} coarseCount={current?.routes.flat().filter(o => o.weightOrigin === "ESTIMATED_GLOBAL_MEDIAN_BOXES").length || 0} visible={!!current?.routes.length} disabled={applyBlocked} onApplied={response => { setResult(null); onApplied(response.tasks_created); }} />
      </section>
    </div>}
  </>;
}
