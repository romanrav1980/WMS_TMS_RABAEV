import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../api";
import type { VehicleAvail } from "./useVehicleAvailability";
import { depotStraightLineKm, plannedGapMinutes, previousDriverTrip, selectedWarehouse, type VerifiedDepot } from "./depotForecast";
import { DriverDirectionHistory } from "./DriverDirectionHistory";
import { useDriverOccupancy } from "./useDriverOccupancy";
import { useDriverRotation } from "./useDriverRotation";
import { useDriverHistory } from "./useDriverHistory";
import { useDriverDepotRoad } from "./useDriverDepotRoad";
import { DriverChoices } from "./DriverChoices";

export type DriverChoice = { ID: number; FULL_NAME: string | null; SOBSTVENNYY: number | null; DOVERENNOST_OT: string | null; TRANSPORT_NUM?: string | null };
type Trip = { ID: number; VODITEL_ID: number | null; SHIPMENT_DATE: string | null; SHIPMENT_TIME: string | null; TEMP_REGION: string | null; TRANSPORT: string | null };
type PreviousPlan = { id: number; end: string | null; destination: string | null; warehouse: number | null; hasReturn: boolean };
type SnsPlace = { city?: string; district?: string; address?: string };

export function DriverSelect({ drivers, value, onChange, date, time, availability, onPairedVehicle, excludeTripId, warehouseId, snsAddresses }: {
  drivers: DriverChoice[]; value: number | null; onChange: (value: number | null) => void; date: string; time: string; availability: VehicleAvail[]; onPairedVehicle?: (number: string | null) => void; excludeTripId?: number; warehouseId?: number | null; snsAddresses: Record<string, SnsPlace>;
}) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [state, setState] = useState("Загрузка назначений…");
  const [previousPlan, setPreviousPlan] = useState<PreviousPlan | null>(null);
  const [planError, setPlanError] = useState("");
  const history = useDriverHistory(value, date);
  const [depotDistance, setDepotDistance] = useState<{ trip: number; warehouse: number; km: number } | null>(null);
  const occupancy = useDriverOccupancy(date);
  const rotation = useDriverRotation(value, date);
  useEffect(() => {
    let active = true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setTrips([]); setState("Укажите дату рейса"); return; }
    const previous = new Date(`${date}T12:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 1);
    setTrips([]); setState("Загрузка назначений…");
    apiFetch<Trip[]>(`/api/admin/transport/tasks?date_from=${previous.toISOString().slice(0, 10)}&date_to=${date}`)
      .then(rows => { if (active) { setTrips(rows); setState(""); } })
      .catch(() => { if (active) { setTrips([]); setState("Не удалось загрузить назначения водителей"); } });
    return () => { active = false; };
  }, [date]);
  const byDriver = useMemo(() => {
    const map = new Map<number, Trip[]>();
    for (const trip of trips) if (trip.VODITEL_ID && trip.ID !== excludeTripId) map.set(trip.VODITEL_ID, [...(map.get(trip.VODITEL_ID) || []), trip]);
    return map;
  }, [trips, excludeTripId]);
  const selected = drivers.find(d => d.ID === value);
  const selectedTrips = value ? byDriver.get(value) || [] : [];
  const previousTrip = previousDriverTrip(history.rows, date, time, excludeTripId);
  useEffect(() => {
    let active = true; setPreviousPlan(null); setPlanError("");
    if (!previousTrip) return;
    Promise.all([
      apiFetch<Array<{ operation_code: string; plan_end: string | null }>>(`/api/admin/transport/tasks/${previousTrip.ID}/operations`),
      apiFetch<Array<{ ST_NUMBER: string; ADDR: string | null; REGION: string | null; RAION: string | null; ORD: number | null; WARE_ID: number | null }>>(`/api/admin/transport/tasks/${previousTrip.ID}/sts`),
    ]).then(([ops, stops]) => {
      if (!active) return;
      const ends = ops.map(o => o.plan_end).filter((x): x is string => !!x).sort((a, b) => Date.parse(a.replace(" ", "T")) - Date.parse(b.replace(" ", "T")));
      const ordered = stops.filter(s => s.ORD != null).sort((a, b) => (b.ORD ?? 0) - (a.ORD ?? 0));
      const last = ordered[0];
      const ambiguous = last && ordered.some(s => s.ORD === last.ORD && s.ADDR !== last.ADDR);
      const snsAddress = last?.ST_NUMBER.startsWith("SNSD-") ? snsAddresses[last.ST_NUMBER] : undefined;
      const destination = last?.ST_NUMBER.startsWith("SNSD-") ? (snsAddress ? [snsAddress.city, snsAddress.district, snsAddress.address].filter(Boolean).join(", ") : "адрес СНС не подтверждён") : last ? [last.REGION, last.RAION, last.ADDR].filter(Boolean).join(", ") : "";
      const movements = ops.filter(o => ["DRIVE", "DRIVE_BACK", "DEPART"].includes(o.operation_code) && o.plan_end).sort((a, b) => Date.parse(b.plan_end!.replace(" ", "T")) - Date.parse(a.plan_end!.replace(" ", "T")));
      const complete = ops.length > 0 && ops.every(op => !!op.plan_end && Number.isFinite(Date.parse(op.plan_end.replace(" ", "T"))));
      setPreviousPlan({ id: previousTrip.ID, end: complete ? ends[ends.length - 1] : null, destination: last && !ambiguous ? destination || null : null, warehouse: selectedWarehouse(stops, stops.length), hasReturn: complete && movements[0]?.operation_code === "DRIVE_BACK" && !ops.some(o => o.operation_code === "DRIVER_CHANGE") });
    }).catch(() => { if (active) setPlanError("Не удалось загрузить план предыдущего рейса."); });
    return () => { active = false; };
  }, [previousTrip?.ID, snsAddresses]);
  useEffect(() => {
    let active = true; setDepotDistance(null);
    if (!warehouseId || !previousPlan?.warehouse || !previousPlan.hasReturn) return;
    Promise.all([apiFetch<VerifiedDepot>(`/api/transport/warehouse-depots/${previousPlan.warehouse}`), apiFetch<VerifiedDepot>(`/api/transport/warehouse-depots/${warehouseId}`)])
      .then(([from, to]) => { const km = depotStraightLineKm(from, to); if (active && km != null) setDepotDistance({ trip: previousPlan.id, warehouse: warehouseId, km }); })
      .catch(() => { if (active) setDepotDistance(null); });
    return () => { active = false; };
  }, [previousPlan?.warehouse, previousPlan?.hasReturn, warehouseId]);
  const currentDayTrips = (id: number) => (byDriver.get(id) || []).filter(t => t.SHIPMENT_DATE?.slice(0, 10) === date);
  const startAt = /^\d{2}:\d{2}$/.test(time) ? Date.parse(`${date}T${time}:00`) : NaN;
  const occupied = (id: number) => occupancy.rows.filter(row => row.driver === id && row.trip !== excludeTripId && row.start <= startAt && row.end > startAt);
  const incomplete = (id: number) => occupancy.rows.some(row => row.driver === id && row.trip !== excludeTripId && row.incomplete)
    || currentDayTrips(id).some(trip => !occupancy.rows.some(row => row.driver === id && row.trip === trip.ID));
  const sorted = [...drivers].sort((a, b) => Number(occupied(a.ID).length > 0) - Number(occupied(b.ID).length > 0) || Number(incomplete(a.ID)) - Number(incomplete(b.ID)) || Number(b.SOBSTVENNYY === 1) - Number(a.SOBSTVENNYY === 1) || Number(currentDayTrips(a.ID).length > 0) - Number(currentDayTrips(b.ID).length > 0));
  const paired = selected?.TRANSPORT_NUM ? availability.find(v => v.vehicle_num === selected.TRANSPORT_NUM) : undefined;
  const visiblePlan = previousPlan?.id === previousTrip?.ID ? previousPlan : null;
  const road = useDriverDepotRoad(visiblePlan?.hasReturn ? visiblePlan.warehouse : null, warehouseId || null);
  const visibleDistance = depotDistance && depotDistance.trip === visiblePlan?.id && depotDistance.warehouse === warehouseId ? depotDistance.km : null;
  const gap = plannedGapMinutes(visiblePlan?.end || null, date, time);
  return <><DriverChoices drivers={sorted} value={value} onChange={id => { onChange(id); onPairedVehicle?.(drivers.find(d => d.ID === id)?.TRANSPORT_NUM || null); }} label={d => `${d.FULL_NAME ?? `#${d.ID}`} · ${d.SOBSTVENNYY === 1 ? "свой" : "внешний / не указан"}${occupied(d.ID).length ? " · занят по плану" : ""}${occupancy.ready && incomplete(d.ID) ? " · план неполный" : ""}${currentDayTrips(d.ID).length ? ` · рейсов на дату: ${currentDayTrips(d.ID).length}` : ""}`} />
    <div className="dispatch-dialog-field">
    {state && <span className="dispatch-avail-warn">{state}</span>}
    {selected && !state && <span className="dispatch-avail-info">
      {currentDayTrips(selected.ID).length ? `На дату назначено рейсов: ${currentDayTrips(selected.ID).length}. ` : occupied(selected.ID).length ? "На дату продолжается ранее назначенный рейс. " : "В выборке за дату рейсов нет. "}
      {selectedTrips.length ? `Направление рейса в выборке: ${selectedTrips[0].TEMP_REGION || "не указано"}. ` : ""}
      {visiblePlan && `Рейс #${visiblePlan.id}: ${visiblePlan.end ? `план завершения ${visiblePlan.end}` : "окончание не рассчитано"}${visiblePlan.destination ? `, последняя точка доставки ${visiblePlan.destination}` : ""}. `}
      {gap != null && gap >= 0 && `Промежуток до начала нового рейса по плану: ${gap} мин. `}
      {planError && `${planError} `}
      {history.error && `${history.error} `}
      {history.loading ? "Загрузка предыдущих рейсов… " : !history.error && !previousTrip ? "Предыдущий рейс с известным временем в доступной выборке за 60 дней не определён. " : ""}
      {history.rows.some(trip => trip.ID !== excludeTripId && !trip.SHIPMENT_TIME) && "В истории есть рейсы без времени; порядок и местоположение могут быть неполными. "}
      {road.result ? `По плану дорожный доезд между настроенными точками: ${road.result.km.toFixed(1)} км, ${Math.ceil(road.result.minutes)} мин. ${road.result.physical_sites_verified ? "" : "Расположение баз и въезды не подтверждены. "}` : visibleDistance != null ? `По плану между подтверждёнными базами ${visibleDistance} км по прямой. ${road.status} ` : `Расстояние между базами не рассчитано: нужны настроенные точки и план возврата. ${road.status} `}
      {selected.TRANSPORT_NUM ? `Машина в справочнике: ${selected.TRANSPORT_NUM}${paired ? `, ${paired.detail}` : ""}. ` : "Связанная машина не указана. "}
      Местоположение, доезд и отдых не подтверждены; наличие свободного времени необходимо проверить по Ганту.
    </span>}
    {selected && !state && gap != null && gap < 0 && <span className="dispatch-avail-warn" role="alert">⚠ Предыдущий рейс по плану заканчивается на {-gap} мин позже начала нового.</span>}
    {selected && !state && gap != null && gap >= 0 && road.result && road.result.minutes > gap && <span className="dispatch-avail-warn" role="alert">⚠ Предварительный дорожный доезд занимает больше доступного промежутка. Проверьте точки и назначение.</span>}
    {selected && occupancy.ready && occupied(selected.ID).length > 0 && <span className="dispatch-avail-warn" role="alert">⚠ На начало рейса водитель занят по плану в рейсах: {occupied(selected.ID).map(row => `#${row.trip}`).join(", ")}.</span>}
    {selected && (!occupancy.ready || !Number.isFinite(startAt) || incomplete(selected.ID)) && <span className="dispatch-avail-warn">Занятость на начало рейса не подтверждена: проверьте план операций.</span>}
    {selected && rotation === "rest" && <span className="dispatch-avail-warn" role="alert">⚠ На выбранную дату у водителя межвахтовый отдых. Назначение будет отклонено.</span>}
    {selected && rotation === "unknown" && <span className="dispatch-avail-warn">График работы на выбранную дату не задан или не прочитан.</span>}
  </div>{selected && <DriverDirectionHistory driverId={selected.ID} date={date} />}</>;
}
