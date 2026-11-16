import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Marker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon } from "leaflet";
import { apiFetch } from "../../api";
import { usePlannerMapData } from "./SnsMapGuard";
import { SnsOrderTime } from "./SnsOrderTime";
import { DispatchOrderDetails } from "./DispatchOrderDetails";
import { matchesSupplyChain, SupplyChainSelect, SupplyHubs, type SupplyChain, type MapSource } from "./SnsSupplyMap";
import { mapCargoLoad, palletIcon } from "./MapCargoIcon";
import { retailNetwork } from "./retailNetwork";
import { possibleNext, siteKey, straightDistance, type RoadLeg, type SiteTiming } from "./manualNearby";
import { ManualNearbyControls, SiteTimingEditor } from "./ManualNearbyControls";
import { ManualRouteArrows } from "./ManualRouteArrows";
import { DispatchRoutePanel } from "./DispatchRoutePanel";
import { useOriginRoadLeg } from "./useOriginRoadLeg";
import { useRoadPrefetch } from "./useRoadPrefetch";
import { SnsNormsControl, snsDefaultTiming, useSnsOperationNorms } from "./SnsOperationNorms";
import "leaflet/dist/leaflet.css";
import "./DispatchOrderMap.css";

type Order = { ST_NUMBER: string; ADDR: string | null; LAT: number | null; LON: number | null; WEIGHT_KG: number | null; VOLUME_M3: number | null; WARE_ID?: number | null; STDATE?: string | null; CARGO_CATEGORY?: string | null; SNS_SOURCE_KINDS?: string[]; BOXES_COUNT?: number | null; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null; BOXES_ORIGIN?: string | null; ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; ORDER_EXPECTED_TIME_SOURCE?: string | null; TIME_WINDOW_ORIGIN?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null };
const quantity = (value: number | null | undefined, unit: string, origin?: string | null) => value == null ? "нет данных" : `${origin?.startsWith("ESTIMATED") ? "≈" : ""}${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ${unit}`;

function DispatchPlannerLink({ orders, count, sameDay, date }: { orders: Order[]; count: number; sameDay: boolean; date: string }) {
  const warehouse = orders[0]?.WARE_ID;
  const valid = count > 0 && count <= 50 && orders.length === count && sameDay && !!warehouse && orders.every(order => order.WARE_ID === warehouse);
  if (!valid) return count > 1 ? <span role="status">Для передачи выберите до 50 видимых заявок одной даты и одного склада.</span> : null;
  const params = new URLSearchParams({ page: "planner", date: orders[0].STDATE?.slice(0, 10) || date, warehouse: String(warehouse) });
  orders.forEach(order => params.append("st", order.ST_NUMBER));
  return <a className="manual-source-link" href={`?${params}`} title="Передать выбранные заявки на один склад и дату в планировщик">{count === 1 ? "Выбрать склад для точки" : `Планировать выбранные заявки (${count})`} →</a>;
}
type Row = { ST_NUMBER: string; WARE_ID: number | null; STDATE?: string | null; DATE_ORIGIN?: string | null; BOXES_COUNT?: number | null; BOXES_ORIGIN?: string | null };

function useGroupVisuals(groups: Order[][], data: ReturnType<typeof usePlannerMapData<Order>>) {
  return useMemo(() => new Map(groups.map(group => [group[0].ST_NUMBER, {
    lighter: group.some(order => order.ST_NUMBER.startsWith("SNSD-LIG-") || /^(55\b|зажигалк)/i.test(order.CARGO_CATEGORY || "")),
    inferred: group.some(order => data.evidenceFor(order)?.confidence === "inferred"),
    load: mapCargoLoad(group),
    brands: [...new Map(group.map(order => retailNetwork(data.placeFor(order)?.receiver || order.ADDR || "")).filter(brand => brand != null).map(brand => [brand.name, brand])).values()],
  }])), [groups, data.evidenceFor, data.placeFor]);
}

function useNeighbors(points: Order[]) {
  return useMemo(() => {
    const cache = new Map<string, { order: Order; distance: number }[]>();
    return (origin: Order) => {
      let found = cache.get(origin.ST_NUMBER);
      if (!found) {
        found = points.filter(order => order.ST_NUMBER !== origin.ST_NUMBER && siteKey(order) !== siteKey(origin) && order.STDATE?.slice(0, 10) === origin.STDATE?.slice(0, 10)).map(order => ({ order, distance: straightDistance(origin, order) })).sort((a, b) => a.distance - b.distance);
        cache.set(origin.ST_NUMBER, found);
      }
      return found;
    };
  }, [points]);
}

function RoutePopup({ children }: { children: ReactNode }) {
  const map = useMap();
  const panelWidth = map.getContainer().parentElement?.querySelector<HTMLElement>(".dispatch-route-panel")?.offsetWidth ?? 510;
  const right = window.innerWidth <= 700 ? 20 : Math.max(20, Math.min(panelWidth + 10, map.getSize().x - 320));
  return <Popup autoPanPaddingBottomRight={[right, 20]}>{children}</Popup>;
}

function FitOrders({ orders }: { orders: Order[] }) {
  const map = useMap();
  const positions = orders.map(o => `${o.LAT},${o.LON}`).sort().join(";");
  useEffect(() => {
    map.invalidateSize();
    if (orders.length) map.fitBounds(orders.map(o => [o.LAT!, o.LON!]), { padding: [30, 30], maxZoom: 12 });
  }, [map, positions]);
  return null;
}

type DispatchOrderMapProps = {
  date: string; warehouse: string; rows: Row[]; selected: Set<string>; onToggle: (id: string) => void; hasMore: boolean; adjacentDays: boolean; onAdjacentDays: (value: boolean) => void;
};

export function DispatchOrderMap(props: DispatchOrderMapProps) {
  const [selected, setSelected] = useState(props.selected);
  const pending = useRef(0);
  useEffect(() => { if (!pending.current) setSelected(props.selected); }, [props.selected]);
  const toggle = (id: string) => {
    setSelected(previous => { const next = new Set(previous); next.has(id) ? next.delete(id) : next.add(id); return next; });
    pending.current++;
    let committed = false;
    const commit = () => { if (!committed) { committed = true; pending.current--; props.onToggle(id); } };
    requestAnimationFrame(() => window.setTimeout(commit, 0));
    window.setTimeout(commit, 250);
  };
  return <DispatchOrderMapView {...props} selected={selected} onToggle={toggle} />;
}

function DispatchOrderMapView({ date, warehouse, rows, selected, onToggle, hasMore, adjacentDays, onAdjacentDays }: DispatchOrderMapProps) {
  const [orders, setOrders] = useState<Order[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [tiles, setTiles] = useState<"loading" | "ready" | "unavailable">("loading");
  const [retry, setRetry] = useState(0), [roadRetry, setRoadRetry] = useState(0);
  const [openPoint, setOpenPoint] = useState<string | null>(null);
  const [chain, setChain] = useState<SupplyChain>("all");
  const [source, setSource] = useState<MapSource | null>(null);
  const [radius, setRadius] = useState(50);
  const [maxWait, setMaxWait] = useState(240);
  const [siteTimings, setSiteTimings] = useState<Record<string, SiteTiming>>(() => { try { const parsed = JSON.parse(localStorage.getItem("tms_manual_site_timing") || "{}"); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; } });
  const norms = useSnsOperationNorms();
  useEffect(() => { try { localStorage.setItem("tms_manual_site_timing", JSON.stringify(siteTimings)); } catch { /* browser storage is optional */ } }, [siteTimings]);
  const [roadLegs, setRoadLegs] = useState<RoadLeg[]>([]), [roadStatus, setRoadStatus] = useState("");
  const markerCache = useRef(new Map<string, { html: string; icon: ReturnType<typeof divIcon>; lat: number; lon: number; position: [number, number] }>());
  const markerAppearance = (key: string, html: string, lat: number, lon: number) => {
    const cached = markerCache.current.get(key);
    if (cached && cached.html === html && cached.lat === lat && cached.lon === lon) return cached;
    const entry = { html, lat, lon, position: [lat, lon] as [number, number], icon: divIcon({ className: "dispatch-star-icon", html, iconSize: [34, 34], iconAnchor: [17, 17] }) };
    markerCache.current.set(key, entry);
    return entry;
  };
  const warehouseId = /^\d+$/.test(warehouse) && Number(warehouse) > 0 ? Number(warehouse) : null;
  const warehouseKey = [...new Set(rows.map(row => row.WARE_ID).filter((id): id is number => id != null && id > 0))].sort((a, b) => a - b).join(",");
  const dateKey = [...new Set(rows.map(row => row.STDATE?.slice(0, 10)).filter((day): day is string => !!day && /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort().join(",");
  useEffect(() => {
    const controller = new AbortController(); setOrders([]); setLoading(true); setError("");
    const ids = warehouseId ? [warehouseId] : warehouseKey ? warehouseKey.split(",").map(Number) : [];
    if (!ids.length || ids.length > 200) { setLoading(false); setError(!warehouseKey && !warehouseId ? "Нет загруженных заявок с указанным складом." : "Выберите склад, чтобы показать заявки на карте."); return () => controller.abort(); }
    const days = dateKey ? dateKey.split(",") : [date];
    if (days.length > 31) { setLoading(false); setError("Для карты выберите период не более 31 дня с заявками."); return () => controller.abort(); }
    const load = async () => { const result: Order[] = []; for (let i = 0; i < days.length; i += 4) { const parts = await Promise.all(days.slice(i, i + 4).map(day => { const query = new URLSearchParams({ date: day }); ids.forEach(id => query.append("ware_ids", String(id))); return apiFetch<Order[]>(`/api/admin/transport/planner/orders?${query}`, { signal: controller.signal }); })); result.push(...parts.flat()); } return [...new Map(result.map(order => [order.ST_NUMBER, order])).values()]; };
    load().then(data => { if (!controller.signal.aborted) setOrders(data); })
      .catch(() => { if (!controller.signal.aborted) setError("Не удалось загрузить координаты заявок. Обновите карту или проверьте доступ."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, dateKey, warehouseId, warehouseKey, retry]);
  const visibleRows = useMemo(() => new Map(rows.map(row => [row.ST_NUMBER, row])), [rows]);
  const filtered = useMemo(() => orders.filter(order => visibleRows.has(order.ST_NUMBER)).map(order => ({ ...order, WARE_ID: visibleRows.get(order.ST_NUMBER)?.WARE_ID, STDATE: visibleRows.get(order.ST_NUMBER)?.STDATE, DATE_ORIGIN: visibleRows.get(order.ST_NUMBER)?.DATE_ORIGIN, BOXES_COUNT: visibleRows.get(order.ST_NUMBER)?.BOXES_COUNT, BOXES_ORIGIN: visibleRows.get(order.ST_NUMBER)?.BOXES_ORIGIN })), [orders, visibleRows]);
  const chainOrders = useMemo(() => filtered.filter(order => matchesSupplyChain(order, chain)), [filtered, chain]);
  const mapData = usePlannerMapData(chainOrders, warehouseId, true, dateKey.includes(",") ? undefined : (dateKey || date));
  const points = mapData.visibleOrders;
  const effectiveTimings = useMemo(() => norms.values ? { ...Object.fromEntries(points.map(order => [siteKey(order), snsDefaultTiming(norms.values!)])), ...siteTimings } : siteTimings, [points, norms.values, siteTimings]);
  const groups = useMemo(() => { const byPoint = new Map<string, Order[]>(); for (const order of points) { const key = `${order.LAT}:${order.LON}`; const group = byPoint.get(key) || []; group.push(order); byPoint.set(key, group); } return [...byPoint.values()]; }, [points]);
  const visualData = useGroupVisuals(groups, mapData);
  const neighbors = useNeighbors(points);
  useEffect(() => { const keys = new Set(groups.map(group => group[0].ST_NUMBER)); for (const key of markerCache.current.keys()) if (!keys.has(key)) markerCache.current.delete(key); }, [groups]);
  const missing = chain === "all" ? rows.length - points.length : chainOrders.length - points.length;
  const hiddenSelected = filtered.filter(order => selected.has(order.ST_NUMBER) && !matchesSupplyChain(order, chain)).length;
  const selectedOrders = [...selected].flatMap(id => { const order = points.find(point => point.ST_NUMBER === id); return order ? [order] : []; });
  const lastSelected = selectedOrders[selectedOrders.length - 1];
  const selectedSameDay = !!lastSelected?.STDATE && selectedOrders.every(order => order.STDATE?.slice(0, 10) === lastSelected.STDATE?.slice(0, 10));
  const near = lastSelected && selectedSameDay ? neighbors(lastSelected).filter(item => item.distance <= radius && !selected.has(item.order.ST_NUMBER)).map(item => item.order) : [];
  const roadRequest = lastSelected && selectedOrders.length === selected.size && selectedOrders.length <= 10 && (near.length > 0 || selectedOrders.length > 1) ? JSON.stringify({ day: date, adjacent_days: adjacentDays, warehouses: warehouseId ? [warehouseId] : warehouseKey.split(",").filter(Boolean).map(Number), sources: selectedOrders.map(order => order.ST_NUMBER), candidates: near.slice(0, 50).map(order => order.ST_NUMBER) }) : "";
  const originRequest = source && selectedOrders.length === selected.size && selectedOrders.length ? JSON.stringify({ day: date, adjacent_days: adjacentDays, warehouses: warehouseId ? [warehouseId] : warehouseKey.split(",").filter(Boolean).map(Number), sources: [selectedOrders[0].ST_NUMBER], candidates: [], origin: { lat: source.position[0], lon: source.position[1] } }) : "";
  const { leg: originLeg, status: originStatus } = useOriginRoadLeg(originRequest, roadRetry);
  useEffect(() => {
    const controller = new AbortController(); setRoadLegs([]);
    if (!roadRequest) { setRoadStatus(selected.size > 10 ? "Для подбора выберите не более 10 заявок." : selectedOrders.length !== selected.size ? "Часть выбранных заявок недоступна на карте." : ""); return () => controller.abort(); }
    setRoadStatus("Проверка дорожного времени…");
    apiFetch<{ legs: RoadLeg[] }>("/api/admin/transport/planner/nearby-road-times", { method: "POST", body: roadRequest, signal: controller.signal }).then(result => { if (!controller.signal.aborted) { setRoadLegs(result.legs); setRoadStatus(""); } }).catch(() => { if (!controller.signal.aborted) setRoadStatus("Дорожное время недоступно или заявки изменились; подбор не подтверждён."); });
    return () => controller.abort();
  }, [roadRequest, roadRetry]);
  const recommended = new Set(norms.values ? near.slice(0, 50).filter(order => possibleNext(selectedOrders, order, roadLegs, effectiveTimings, maxWait)).map(order => order.ST_NUMBER) : []);
  useRoadPrefetch(near.filter(order => recommended.has(order.ST_NUMBER)).slice(0, 2).map(order => JSON.stringify({ day: date, adjacent_days: adjacentDays, warehouses: warehouseId ? [warehouseId] : warehouseKey.split(",").filter(Boolean).map(Number), sources: [order.ST_NUMBER], candidates: neighbors(order).filter(item => item.distance <= radius && !selected.has(item.order.ST_NUMBER)).slice(0, 20).map(item => item.order.ST_NUMBER) })).filter(body => JSON.parse(body).candidates.length > 0));
  return <section className="dispatch-order-map" aria-label="Карта заявок">
    <div className="dispatch-order-map-info"><strong>Заявки на карте</strong><SupplyChainSelect value={chain} onChange={setChain} /><ManualNearbyControls adjacent={adjacentDays} setAdjacent={onAdjacentDays} radius={radius} setRadius={setRadius} maxWait={maxWait} setMaxWait={setMaxWait} /><SnsNormsControl norms={norms} /><span>{dateKey.includes(",") ? "Выбранный период" : dateKey || date} · {points.length} из {chain === "all" ? rows.length : chainOrders.length}{hasMore ? " · есть ещё" : ""}</span>
      <details className="dispatch-map-help"><summary title="Пояснения к точкам и отсутствующим заявкам">{missing > 0 ? `Не показано: ${missing} · ` : ""}ⓘ О карте</summary><div>
        <p>Звезда — хаб, паллеты — заявки клиента. Левый щелчок выбирает заявку, правый открывает карточку. При нескольких заявках левый щелчок выбирает первую подходящую; состав можно проверить в карточке. Тёмно-зелёный круг и стрелка — выбранные точки; оранжевые стрелка и пунктир — предварительный вариант. Линии условные, дорожное время рассчитывается отдельно. ≈ — оценка, «—» — нет данных.</p>
        <p>Проценты: напитки — от 20 т, сигареты — от 58,4 м³ (73% учебной фуры 80 м³), прочие — от 80 м³. Н, С и О разделяют категории в общей точке. Картинки паллет не означают число физических паллет.</p>
        <p>±1 день: предыдущий день красный, следующий серый. После выбора заявок переливающийся пунктир показывает предварительно подходящие точки той же даты в радиусе; учитываются дорожное время, окно, предельное ожидание и настройки операций. Общие нормативы хранятся в ТМС; изменения отдельных точек — в этом браузере.</p>
        {missing > 0 && <p>Не показано: {missing}. Заявка может не иметь даты или проверенных координат либо быть недоступной в планировщике.</p>}
        {hasMore && <p>Загрузите остальные заявки в списке, чтобы показать их на карте.</p>}
      </div></details>
      {loading && <span role="status">Загрузка…</span>}
      <DispatchPlannerLink orders={selectedOrders} count={selected.size} sameDay={selectedSameDay} date={date} />
      {roadStatus && <span role="status">{roadStatus}</span>}{(roadStatus.startsWith("Дорожное время недоступно") || originStatus.startsWith("Переезд от источника")) && <button type="button" onClick={() => setRoadRetry(value => value + 1)} title="Повторить расчёт дороги для выбранных заявок и источника">Повторить расчёт дороги</button>}
      {selectedOrders.length > 1 && !selectedSameDay && <span role="status">Выбраны разные даты; подбор доступен для одной даты.</span>}
      {lastSelected && selectedSameDay && !roadStatus && !near.length && <span role="status">В радиусе нет загруженных заявок той же даты.</span>}
      {lastSelected && !roadStatus && near.length > 0 && roadLegs.length > 0 && !recommended.size && <span role="status">Подходящих точек по заданным временным условиям нет.</span>}
      {near.length > 50 && <span role="status">Проверяются ближайшие 50 из {near.length} заявок.</span>}
      {hiddenSelected > 0 && <span role="status">Вне цепочки остаются выбранными: {hiddenSelected}</span>}
      {!mapData.proofReady && filtered.some(o => o.ST_NUMBER.startsWith("SNSD-")) && <span role="status">Проверка координат…</span>}
    </div>
    {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
    {tiles === "unavailable" && <p role="status">Подложка OpenStreetMap недоступна. Проверьте интернет; точки заявок видны.</p>}
    <div className="dispatch-route-map-wrap"><MapContainer center={[55.75, 37.62]} zoom={4} scrollWheelZoom className="dispatch-order-map-canvas" aria-label="Карта доставок">
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" eventHandlers={{ tileload: () => setTiles("ready"), tileerror: () => setTiles(value => value === "ready" ? value : "unavailable") }} />
      <FitOrders orders={points} />
      {rows.some(row => row.ST_NUMBER.startsWith("SNSD-")) && <SupplyHubs chain={chain} day={date} onSelectSource={setSource} />}
      <ManualRouteArrows selected={selectedOrders} candidates={near.filter(order => recommended.has(order.ST_NUMBER))} />
      {chain === "branch" && filtered.some(order => order.ST_NUMBER.startsWith("SNSD-") && order.SNS_SOURCE_KINDS === undefined) && <div className="leaflet-top leaflet-right"><div className="leaflet-control dispatch-source-warning" role="status">Признак филиала недоступен. Обновите сервер данных.</div></div>}
      {groups.map(group => { const { lighter, inferred, load, brands } = visualData.get(group[0].ST_NUMBER)!; const chosen = group.some(order => selected.has(order.ST_NUMBER)); const recommend = group.some(order => recommended.has(order.ST_NUMBER)); const days = new Set(group.map(order => order.STDATE?.slice(0, 10)).filter(Boolean)); const onlyDay = days.size === 1 ? [...days][0] : undefined; const dayStyle = adjacentDays && onlyDay ? (onlyDay < date ? "previous" : onlyDay > date ? "next" : "") : ""; const dayLabels = adjacentDays ? `${[...days].some(day => day! < date) ? '<span class="manual-day-previous">−1</span>' : ""}${[...days].some(day => day! > date) ? '<span class="manual-day-next">+1</span>' : ""}` : ""; const badges = brands.map(brand => `<span class="dispatch-network-badge dispatch-network-${brand.style}" aria-hidden="true">${brand.label}</span>`).join(""); const appearance = markerAppearance(group[0].ST_NUMBER, `<span class="dispatch-star-ring ${inferred ? "inferred" : ""} ${chosen ? "selected" : ""} ${recommend ? "recommended" : ""} ${dayStyle}"><span class="dispatch-client-icon">${palletIcon(load.count)}</span>${lighter ? '<span class="dispatch-campfire" aria-hidden="true">🔥</span>' : ""}<span class="map-cargo-percent">${load.text}</span>${badges ? `<span class="map-network-badges">${badges}</span>` : ""}${dayLabels ? `<span class="manual-day-labels">${dayLabels}</span>` : ""}</span>`, group[0].LAT!, group[0].LON!); return <Marker key={group[0].ST_NUMBER} position={appearance.position} eventHandlers={{ click: e => { const target = group.find(order => recommended.has(order.ST_NUMBER)) || group.find(order => selected.has(order.ST_NUMBER)) || group.find(order => order.STDATE?.slice(0, 10) === date) || (group.length === 1 ? group[0] : null); if (target) { onToggle(target.ST_NUMBER); if (e.originalEvent instanceof MouseEvent && e.originalEvent.detail > 0) setTimeout(() => e.target.closePopup(), 0); } }, contextmenu: e => { e.originalEvent.preventDefault(); setOpenPoint(group[0].ST_NUMBER); e.target.openPopup(); } }} title={`${group.length === 1 ? "Левый щелчок — выбор; правый — карточка · " : "Левый щелчок — первая подходящая заявка; правый — состав · "}${recommend ? "Предварительно подходит · " : ""}${brands.map(brand => brand.name).join(", ")}${brands.length ? " · " : ""}Заявок: ${group.length} · ${load.title}${inferred ? " · оценочные координаты" : ""}`} icon={appearance.icon}>
        <RoutePopup>{openPoint === group[0].ST_NUMBER && <><strong>Заявок в точке: {group.length}</strong>{norms.values && <SiteTimingEditor value={effectiveTimings[siteKey(group[0])]} onChange={timing => setSiteTimings(old => ({ ...old, [siteKey(group[0])]: timing }))} onReset={() => setSiteTimings(old => { const next = { ...old }; delete next[siteKey(group[0])]; return next; })} />}<div className="dispatch-order-map-orders">{group.map(order => <div key={order.ST_NUMBER}><strong>{order.ST_NUMBER}</strong>{recommended.has(order.ST_NUMBER) && <span className="manual-order-recommended"> · подходит по времени</span>}<p>{[mapData.placeFor(order)?.receiver, mapData.placeFor(order)?.address || order.ADDR || "Адрес не указан"].filter(Boolean).join(" · ")}</p>{mapData.evidenceFor(order)?.confidence === "inferred" && <p>Расположение оценочное; вход не подтверждён.</p>}<p>{quantity(order.WEIGHT_KG, "кг", order.WEIGHT_ORIGIN)} · {quantity(order.VOLUME_M3, "м³", order.VOLUME_ORIGIN)}{order.BOXES_COUNT != null ? ` · ${quantity(order.BOXES_COUNT, "коробов", order.BOXES_ORIGIN)}` : ""}</p><SnsOrderTime info={order} />{order.ST_NUMBER.startsWith("SNSD-") && <DispatchOrderDetails number={order.ST_NUMBER} warehouse={order.WARE_ID} day={order.STDATE} />}<button type="button" onClick={() => onToggle(order.ST_NUMBER)}>{selected.has(order.ST_NUMBER) ? "Снять выбор" : "Выбрать заявку"}</button></div>)}</div></>}</RoutePopup>
      </Marker>; })}
    </MapContainer><DispatchRoutePanel orders={selectedOrders} totalSelected={selected.size} source={source} clearSource={() => setSource(null)} chain={chain} selectSource={setSource} legs={roadLegs} originLeg={originLeg} status={roadStatus} originStatus={originStatus} timings={effectiveTimings} maxWait={maxWait} norms={norms.values} normsError={norms.error} refreshNorms={norms.refresh} remove={onToggle} place={order => [mapData.placeFor(order)?.receiver, mapData.placeFor(order)?.address || order.ADDR].filter(Boolean).join(" · ") || "Адрес не указан"} /></div>
    <details className="dispatch-order-map-list"><summary>Заявки на карте · выбрать из списка ({points.length})</summary><div>{points.map(order => <label key={order.ST_NUMBER}><input type="checkbox" checked={selected.has(order.ST_NUMBER)} onChange={() => onToggle(order.ST_NUMBER)} /> <span><strong>{order.ST_NUMBER}</strong> · {[mapData.placeFor(order)?.receiver, mapData.placeFor(order)?.address || order.ADDR || "Адрес не указан"].filter(Boolean).join(" · ")}</span></label>)}</div></details>
  </section>;
}
