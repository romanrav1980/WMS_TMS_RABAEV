import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../api";
import { driverOccupancyStatus, useDriverOccupancy } from "./useDriverOccupancy";

type Driver = { ID: number; FULL_NAME: string | null; SOBSTVENNYY: number | null; TRANSPORT_NUM: string | null };
type Trip = { ID: number; VODITEL_ID: number | null; SHIPMENT_DATE: string | null; TEMP_REGION: string | null };

function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10);
}

export function DriverRoster({ date }: { date: string }) {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadedDate, setLoadedDate] = useState("");
  const [ownOnly, setOwnOnly] = useState(true);
  const [query, setQuery] = useState("");
  const [time, setTime] = useState("09:00");
  const [open, setOpen] = useState(false);
  const occupancy = useDriverOccupancy(date, open);
  useEffect(() => {
    let active = true;
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setDrivers([]); setTrips([]); setError(""); setLoadedDate(""); setLoading(true);
    Promise.all([
      apiFetch<Driver[]>("/api/admin/transport/drivers"),
      apiFetch<Trip[]>(`/api/admin/transport/tasks?date_from=${previousDay(date)}&date_to=${date}`),
    ]).then(([d, t]) => { if (active) { setDrivers(d); setTrips(t); setLoadedDate(date); } })
      .catch(() => { if (active) setError("Не удалось загрузить реестр ресурсов; обновите экран."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, open]);
  const candidates = useMemo(() => {
    const byDriver = new Map<number, Trip[]>();
    for (const trip of trips) if (trip.VODITEL_ID) byDriver.set(trip.VODITEL_ID, [...(byDriver.get(trip.VODITEL_ID) || []), trip]);
    const text = query.trim().toLocaleLowerCase("ru");
    return drivers.filter(d => !ownOnly || d.SOBSTVENNYY === 1).map(driver => {
      const assigned = byDriver.get(driver.ID) || [];
      const direction = assigned.find(t => t.TEMP_REGION)?.TEMP_REGION || "направление неизвестно";
      return { driver, direction, status: driverOccupancyStatus(driver.ID, assigned.map(trip => trip.ID), occupancy.rows, Date.parse(`${date}T${time}:00`)) };
    }).filter(x => !text || `${x.driver.FULL_NAME || ""} ${x.driver.TRANSPORT_NUM || ""} ${x.direction}`.toLocaleLowerCase("ru").includes(text))
      .sort((a, b) => Number(a.status === "Занят по плану в это время") - Number(b.status === "Занят по плану в это время") || Number(b.driver.SOBSTVENNYY === 1) - Number(a.driver.SOBSTVENNYY === 1));
  }, [drivers, trips, occupancy.rows, date, time, query, ownOnly]);
  return <details className="gantt-panel" onToggle={e => { setOpen(e.currentTarget.open); if (!e.currentTarget.open) setLoadedDate(""); }} style={{ maxHeight: 230, overflow: "auto", flex: "0 0 auto" }}>
    <summary title="Проверить плановые назначения собственных и внешних водителей">Кандидаты на дату · плановая занятость</summary>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "8px 0" }}>
      <label>Время <input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
      <label><input type="checkbox" checked={ownOnly} onChange={e => setOwnOnly(e.target.checked)} /> Только свои</label>
      <input placeholder="Водитель, машина или направление" value={query} onChange={e => setQuery(e.target.value)} aria-label="Поиск водителя, машины или направления" />
    </div>
    <div>Проверены загруженные плановые интервалы и рейсы за дату и предыдущий день. Направление рейса не подтверждает положение водителя; доезд и отдых не проверены.</div>
    {(loading || (!error && loadedDate !== date) || (!occupancy.ready && !occupancy.error)) && <div>Загрузка ресурсов и операций…</div>}{(error || occupancy.error) && <div role="alert">{error || "Не удалось загрузить интервалы рейсов; закройте и откройте реестр снова."}</div>}
    {!loading && !error && loadedDate === date && occupancy.ready && <><div>Найдено {candidates.length}; показаны первые 50. Уточните поиск для остальных.</div>
      <table><thead><tr><th>Водитель</th><th>Машина в справочнике</th><th>Направление рейса</th><th>План</th></tr></thead><tbody>
        {candidates.slice(0, 50).map(({ driver, direction, status }) => <tr key={driver.ID}>
          <td>{driver.FULL_NAME || `#${driver.ID}`}{driver.SOBSTVENNYY === 1 ? " · свой" : " · внешний / не указан"}</td>
          <td>{driver.TRANSPORT_NUM || "—"}</td><td>{direction}</td><td>{status}</td>
        </tr>)}
      </tbody></table></>}
  </details>;
}
