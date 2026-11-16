import { useEffect, useState } from "react";
import { ApiRequestError, apiFetch } from "../../api";
import { occupancyFromRows } from "./useDriverOccupancy";
import { rotationOnDay, type Rotation } from "./rotationOnDay";
import { pendingReplacement, discardReplacement, submitReplacement, type ReplacementIntent } from "./replacementIntent";
import { ResourceRefusal, resourceRefusal, type ResourceRefusalInfo } from "./ResourceRefusal";

type Driver = { ID: number; FULL_NAME: string | null; SOBSTVENNYY: number | null; TRANSPORT_NUM: string | null };
type PlanOperation = { plan_start: string | null; plan_end: string | null };
type Operation = PlanOperation & { tt_id: number; driver_id: number | null };
type Vehicle = { operations: Operation[] };
type Assignment = { ID: number; VODITEL_ID: number | null };
type Candidate = { driver: Driver; unknownRotation: boolean; planStart: string; planEnd: string };

const dayOffset = (day: string, offset: number) => {
  const value = new Date(`${day}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};
const timestamp = (value: string | null) => value ? Date.parse(value.replace(" ", "T")) : NaN;

export async function findCandidates(tripId: number, excludedDriver: number): Promise<Candidate[]> {
  const context = await apiFetch<{ source: { driver_id: number | null; operations: PlanOperation[] } }>(`/api/transport/preflight/trips/${tripId}/time-context`);
  if (context.source.driver_id !== excludedDriver) throw new Error("Водитель рейса изменился. Обновите Гант и повторите подбор.");
  const operations = context.source.operations;
  if (!operations.length || operations.some(op => !Number.isFinite(timestamp(op.plan_start)) || !Number.isFinite(timestamp(op.plan_end)) || timestamp(op.plan_end) < timestamp(op.plan_start))) {
    throw new Error("У следующего рейса нет полного плана операций; подбор по Ганту невозможен.");
  }
  const start = Math.min(...operations.map(op => timestamp(op.plan_start)));
  const end = Math.max(...operations.map(op => timestamp(op.plan_end)));
  if (end <= start) throw new Error("Интервал следующего рейса не определён.");
  const first = operations.map(op => op.plan_start!.slice(0, 10)).sort()[0];
  const ends = operations.map(op => op.plan_end!.slice(0, 10)).sort();
  const last = ends[ends.length - 1];
  const days = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400000) + 1;
  if (days < 1 || days > 60) throw new Error("План рейса выходит за доступный период Ганта в 60 дней.");
  const [drivers, gantt, assignments] = await Promise.all([
    apiFetch<Driver[]>("/api/admin/transport/drivers"),
    apiFetch<Vehicle[]>(`/api/admin/transport/vehicles/gantt?gantt_date=${first}&days=${days}&include_envelope=true`),
    apiFetch<Assignment[]>(`/api/admin/transport/tasks?date_from=${first}&date_to=${last}`),
  ]);
  const occupancy = occupancyFromRows(gantt);
  const unknown = new Set(assignments.filter(t => t.ID !== tripId && t.VODITEL_ID && !occupancy.some(o => o.trip === t.ID && o.driver === t.VODITEL_ID)).map(t => t.VODITEL_ID));
  const possible = drivers.filter(d => d.ID !== excludedDriver && !unknown.has(d.ID) && !occupancy.some(o => o.driver === d.ID && o.trip !== tripId && (o.incomplete || (o.start < end && start < o.end))));
  const chunks = Array.from({ length: Math.ceil(possible.length / 300) }, (_, i) => possible.slice(i * 300, (i + 1) * 300));
  const rotations = (await Promise.all(chunks.map(chunk => apiFetch<Rotation[]>(`/api/admin/transport/driver-rotations?driver_ids=${chunk.map(d => d.ID).join(",")}&end_date=${last}`)))).flat();
  const dates = Array.from({ length: days }, (_, i) => dayOffset(first, i));
  return possible.map(driver => ({ driver, statuses: dates.map(day => rotationOnDay(rotations, driver.ID, day)) }))
    .filter(row => !row.statuses.includes("rest"))
    .map(row => ({ driver: row.driver, unknownRotation: row.statuses.includes("unknown"), planStart: operations.map(op => op.plan_start!).sort()[0], planEnd: operations.map(op => op.plan_end!).sort().slice(-1)[0] }))
    .sort((a, b) => Number(b.driver.SOBSTVENNYY === 1) - Number(a.driver.SOBSTVENNYY === 1) || Number(a.unknownRotation) - Number(b.unknownRotation) || (a.driver.FULL_NAME || "").localeCompare(b.driver.FULL_NAME || "", "ru"));
}

export function DeviationCandidates({ tripId, driverId, openTrip, onAssigned }: { tripId: number; driverId: number; openTrip?: (date: string, trip: number) => void; onAssigned?: () => void }) {
  const [requested, setRequested] = useState(false);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<Candidate[] | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [pending, setPending] = useState<ReplacementIntent | null>(() => pendingReplacement(tripId));
  const [currentDriver, setCurrentDriver] = useState<{ id: number; name: string | null } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(30);
  const [refusal, setRefusal] = useState<ResourceRefusalInfo | null>(null);
  useEffect(() => {
    if (!requested) return;
    let active = true;
    setRows(null); setSelected(null); setError(""); setVisibleCount(30);
    findCandidates(tripId, driverId).then(value => { if (active) setRows(value); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Не удалось загрузить кандидатов."); });
    return () => { active = false; };
  }, [tripId, driverId, requested, revision]);
  async function reconcile() {
    setBusy(true); setCurrentDriver(undefined);
    try { const trip = await apiFetch<{ VODITEL_ID: number | null; VODITEL_NAME?: string | null }>(`/api/admin/transport/tasks/${tripId}`); setCurrentDriver(trip.VODITEL_ID === null ? null : { id: trip.VODITEL_ID, name: trip.VODITEL_NAME ?? null }); }
    catch { setMessage("Нет доступа к актуальному рейсу или его не удалось прочитать. Исход остаётся неподтверждённым."); }
    finally { setBusy(false); }
  }
  async function assign() {
    if (!selected || pending) return;
    const intent = { trip_id: tripId, expected_driver_id: driverId, driver_id: selected.driver.ID, plan_start: selected.planStart, plan_end: selected.planEnd };
    setBusy(true); setError(""); setMessage(""); setRefusal(null);
    try {
      await submitReplacement(intent);
      setMessage("Водитель назначен сервером после проверки пересечений. Обновите Гант; доезд и отдых требуют отдельной проверки.");
      setDone(true);
      setRows(null); setSelected(null); setRequested(false);
      onAssigned?.();
    } catch (error) {
      const refusal = resourceRefusal(error);
      setPending(pendingReplacement(tripId));
      if (refusal) setRefusal(refusal);
      else setError(error instanceof ApiRequestError ? "Сервер отклонил назначение. Обновите рейс и повторите подбор." : error instanceof Error ? error.message : "Назначение не подтверждено.");
    } finally { setBusy(false); }
  }
  const matches = rows?.filter(row => `${row.driver.FULL_NAME || ""} ${row.driver.ID}`.toLocaleLowerCase("ru").includes(search.trim().toLocaleLowerCase("ru"))) || [];
  return <div>
    {message && <div role="status">{message}</div>}
    {refusal && <ResourceRefusal info={refusal} busy={busy} onRetry={() => void assign()} onOpen={trip => openTrip?.(trip.SHIPMENT_DATE?.slice(0, 10) || selected?.planStart.slice(0, 10) || "", trip.ID)} />}
    {pending && <div role="alert">Предыдущая попытка не подтверждена. <button type="button" disabled={busy} onClick={() => void reconcile()}>Сверить текущий рейс</button>
      {currentDriver !== undefined && <div>Сейчас назначен водитель {currentDriver === null ? "не указан" : currentDriver.name ? `${currentDriver.name} (№${currentDriver.id})` : `№${currentDriver.id}`}. Это чтение не подтверждает исход прежней попытки. <button type="button" onClick={() => { try { discardReplacement(tripId); setPending(null); setCurrentDriver(undefined); setSelected(null); setRevision(n => n + 1); } catch { setMessage("Не удалось завершить сверку в этом браузере."); } }}>Завершить сверку и обновить подбор</button></div>}
    </div>}
    {!requested && !done && <button type="button" className="gantt-back-btn" onClick={() => setRequested(true)}>Показать кандидатов замены</button>}
    {requested && !rows && !error && <span role="status">Проверяем план и графики кандидатов…</span>}
    {error && <div role="alert">{error} <button type="button" onClick={() => setRevision(value => value + 1)}>Повторить</button></div>}
    {rows && <div>
      <label>Найти водителя <input value={search} onChange={event => { setSearch(event.target.value); setVisibleCount(30); setSelected(null); }} placeholder="Имя или номер" /></label>
      <div>Без выявленных пересечений в доступной области: {rows.length}; совпадений: {matches.length}, показано: {Math.min(visibleCount, matches.length)}. Свои — сначала. При назначении сервер проверит занятость заново.</div>
      <div>Данные на момент запроса. Местоположение, доезд, фактическая доступность и отдых не подтверждены. Проверьте кандидата и машину в карточке рейса перед назначением.</div>
      <button type="button" className="gantt-back-btn" onClick={() => setRevision(value => value + 1)}>Обновить подбор</button>
      {matches.slice(0, visibleCount).map(row => <div key={row.driver.ID}>{row.driver.FULL_NAME || `Водитель #${row.driver.ID}`} · {row.driver.SOBSTVENNYY === 1 ? "свой" : "внешний / принадлежность не указана"} · {row.driver.TRANSPORT_NUM ? `машина в справочнике ${row.driver.TRANSPORT_NUM}` : "машина не указана"}{row.unknownRotation ? " · график не подтверждён" : " · по графику рабочие дни"} <button type="button" disabled={busy || !!pending} onClick={() => setSelected(row)}>Выбрать {row.driver.FULL_NAME || `водителя №${row.driver.ID}`}</button></div>)}
      {visibleCount < matches.length && <button type="button" onClick={() => setVisibleCount(count => count + 30)}>Показать ещё</button>}
      {selected && <div>Назначить {selected.driver.FULL_NAME || `водителя №${selected.driver.ID}`} на рейс №{tripId}? Местоположение, доезд и отдых не подтверждены. <button type="button" disabled={busy || !!pending} onClick={() => void assign()}>Подтвердить назначение</button></div>}
    </div>}
  </div>;
}
