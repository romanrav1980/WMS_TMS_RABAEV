import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import { driverTripForecast, hasInvalidFinishFact } from "./driverTripForecast";
import { DeviationCandidates } from "./DeviationCandidates";

type Trip = { ID: number; VODITEL_ID: number | null; VODITEL_NAME: string | null; SHIPMENT_DATE: string | null; SHIPMENT_TIME: string | null; TEMP_REGION: string | null; TRANSPORT: string | null };
type Operation = {plan_end: string | null; fact_start: string | null; fact_end: string | null};

export function DriverNextTrips({ tripId, date, openTrip }: { tripId: number; date: string; openTrip?: (date: string, trip: number) => void }) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const forecast = driverTripForecast(operations, now);
  const [state, setState] = useState("Проверяем следующие назначения…");
  useEffect(() => setNotice(""), [tripId, date]);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    let active = true;
    const end = new Date(`${date}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + 59);
    setTrips([]); setOperations([]); setNow(Date.now()); setState("Проверяем следующие назначения…");
    const operationsRequest = apiFetch<Operation[]>(`/api/admin/transport/tasks/${tripId}/operations`)
      .then(value => ({value, error: null}), error => ({value: null, error}));
    apiFetch<Trip>(`/api/admin/transport/tasks/${tripId}`).then(async current => {
      if (!current.VODITEL_ID) { if (active) setState("Водитель не назначен."); return; }
      const [rows, operationResult] = await Promise.all([
        apiFetch<Trip[]>(`/api/admin/transport/tasks?date_from=${date}&date_to=${end.toISOString().slice(0, 10)}&driver_id=${current.VODITEL_ID}`),
        operationsRequest,
      ]);
      if (operationResult.error || !operationResult.value) throw operationResult.error || new Error("Операции недоступны");
      if (!active) return;
      const currentTime = current.SHIPMENT_TIME?.match(/(?:T|^)(\d{2}:\d{2})/)?.[1] || "";
      const currentStart = `${current.SHIPMENT_DATE?.slice(0, 10) || date}T${currentTime}`;
      const next = rows.filter(t => t.VODITEL_ID === current.VODITEL_ID && t.ID !== tripId &&
        (!currentTime || !t.SHIPMENT_TIME || `${t.SHIPMENT_DATE?.slice(0, 10) || ""}T${t.SHIPMENT_TIME.match(/(?:T|^)(\d{2}:\d{2})/)?.[1] || ""}` >= currentStart))
        .sort((a, b) => `${a.SHIPMENT_DATE || ""} ${a.SHIPMENT_TIME || "99"}`.localeCompare(`${b.SHIPMENT_DATE || ""} ${b.SHIPMENT_TIME || "99"}`));
      setTrips(next); setOperations(operationResult.value); setState(next.length ? "Следующие рейсы водителя на 60 дней:" : "Следующих рейсов в выборке на 60 дней нет.");
    }).catch(() => { if (active) setState("Не удалось проверить следующие назначения водителя."); });
    return () => { active = false; };
  }, [tripId, date, refresh]);
  return <div className="gantt-card-ops"><div className="gantt-card-ops-title">Следующие назначения</div><div>{state}</div>
    {notice && <div role="status">{notice}</div>}
    <button type="button" className="gantt-back-btn" onClick={() => setRefresh(value => value + 1)} title="Заново прочитать факты и следующие рейсы">Обновить факты и назначения</button>
    {hasInvalidFinishFact(operations, now) && <div role="alert">Оценка недоступна: время завершения операции указано неверно или находится в будущем. Проверьте факт и часы устройства.</div>}
    {forecast && <div>Оценка завершения текущего рейса: {new Date(forecast.finish).toLocaleString("ru-RU")} · учтено отклонение до +{forecast.delay} мин по завершённой или продолжающейся операции. Оценка без перерасчёта сна и окон; фактическое местоположение не подтверждено.</div>}
    {trips.map(t => {const time = t.SHIPMENT_TIME?.match(/(?:T|^)(\d{2}:\d{2})/)?.[1], start = t.SHIPMENT_DATE && time ? Date.parse(`${t.SHIPMENT_DATE.slice(0, 10)}T${time}:00`) : NaN;
      const conflict = forecast && Number.isFinite(start) && start < forecast.finish;
      return <div key={t.ID} className="gantt-card-op gantt-next-trip">
      <button type="button" className="gantt-back-btn" disabled={!openTrip} onClick={() => openTrip?.(t.SHIPMENT_DATE?.slice(0, 10) || date, t.ID)}>Рейс #{t.ID}</button>
      <span>{t.SHIPMENT_DATE?.slice(0, 10) || "Дата не указана"} · {t.SHIPMENT_TIME?.match(/(?:T|^)(\d{2}:\d{2})/)?.[1] || "время не указано"} · {t.TRANSPORT || "машина не указана"} · {t.TEMP_REGION || "направление не указано"}</span>
      {conflict && <strong>Пересекается с прогнозом завершения</strong>}
      {conflict && t.VODITEL_ID && <DeviationCandidates tripId={t.ID} driverId={t.VODITEL_ID} openTrip={openTrip} onAssigned={() => { setNotice("Водитель назначен сервером. Проверьте обновлённые назначения; доезд и отдых требуют отдельной проверки."); setRefresh(value => value + 1); }} />}
    </div>;})}
    {trips.length > 0 && <div>Откройте конкретный рейс и проверьте назначение; без времени порядок не определён. Назначение не снимается автоматически.</div>}
  </div>;
}
