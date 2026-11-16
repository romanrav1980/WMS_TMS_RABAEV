import { useEffect, useState } from "react";
import { ApiRequestError, apiFetch } from "../../api";

type Problem = "overlap" | "plan" | "completion";
export type ResourceRefusalInfo = { problem: Problem; resource: "водитель" | "машина" | "ресурс"; blockerId: number | null };
type Trip = { ID: number; SHIPMENT_DATE: string | null };
type Op = { operation_code: string; plan_start: string | null; plan_end: string | null; fact_start: string | null; fact_end: string | null };

/** Do not expose raw server text: it can contain identifiers outside the actor's scope. */
export function resourceRefusal(error: unknown): ResourceRefusalInfo | null {
  if (!(error instanceof ApiRequestError) || error.status !== 409 || !error.detail || typeof error.detail !== "object") return null;
  const detail = error.detail as Record<string, unknown>;
  const value = [detail.code, detail.message].filter(v => typeof v === "string").join(" ");
  const problem: Problem | null = /TT_RESOURCE_OVERLAP/.test(value) ? "overlap"
    : /TT_RESOURCE_(?:PEER_INTERVAL_UNKNOWN|INTERVAL_REQUIRED)/.test(value) ? "plan"
    : /TT_RESOURCE_(?:COMPLETION_UNKNOWN|FACT_UNKNOWN)/.test(value) ? "completion" : null;
  if (!problem) return null;
  const resource = detail.resource === "driver" ? "водитель" : detail.resource === "vehicle" ? "машина" : "ресурс";
  const blocker = detail.blocker && typeof detail.blocker === "object" ? detail.blocker as Record<string, unknown> : null;
  const id = blocker?.accessible === true && typeof blocker.trip_id === "number" && Number.isSafeInteger(blocker.trip_id) && blocker.trip_id > 0 ? blocker.trip_id : null;
  return { problem, resource, blockerId: id };
}

export function ResourceRefusal({ info, onOpen, onRetry, busy }: { info: ResourceRefusalInfo; onOpen: (trip: Trip) => void; onRetry: () => void; busy: boolean }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [operations, setOperations] = useState<Op[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true; setTrip(null); setOperations(null);
    if (info.blockerId) Promise.all([
      apiFetch<Trip>(`/api/admin/transport/tasks/${info.blockerId}`),
      apiFetch<Op[]>(`/api/admin/transport/tasks/${info.blockerId}/operations`),
    ]).then(([value, ops]) => { if (active && value.ID === info.blockerId) { setTrip(value); setOperations(ops); } })
      .catch(() => { if (active) { setTrip(null); setOperations(null); } });
    return () => { active = false; };
  }, [info.blockerId, tick]);
  const title = info.problem === "overlap" ? "Обнаружено пересечение планов" : info.problem === "plan" ? "План ресурса неполный" : "Завершение рейса не подтверждено";
  return <section role="alert" aria-label="Назначение не сохранено">
    <strong>{title}{info.resource === "ресурс" ? "" : `: ${info.resource}`}. Назначение не сохранено.</strong>
    {info.problem === "plan" && <div>У машины или водителя этого назначения есть рейс с неполным планом или неподтверждённым фактом.</div>}
    {trip && operations ? <>
      <div>Проблемный рейс №{trip.ID}.</div>
      <button type="button" onClick={() => onOpen(trip)}>Открыть рейс</button>
      <details><summary>Операции рейса</summary><ul>{operations.map((op, index) => <li key={index}>{op.operation_code}: план {op.plan_start || "начало не указано"} — {op.plan_end || "окончание не указано"}; факт {op.fact_start || "начало не подтверждено"} — {op.fact_end || "окончание не подтверждено"}</li>)}</ul></details>
      {operations.length === 0 ? <div>Операции отсутствуют. Откройте рейс и рассчитайте план, если это допустимо.</div> : <ul>{operations.filter(op => !op.plan_start || !op.plan_end || (info.problem === "completion" && (!op.fact_start || !op.fact_end))).map((op, index) => <li key={index}>{op.operation_code}: {!op.plan_start || !op.plan_end ? "не заполнены границы плана" : "нет подтверждённого факта начала или окончания"}</li>)}</ul>}
      {info.problem === "completion" && <div>Проверьте фактические операции или обратитесь к ответственному диспетчеру. Факт не создаётся автоматически.</div>}
    </> : <div>Подробности недоступны. Проверьте план текущего рейса или обратитесь к ответственному диспетчеру для проверки другого рейса.</div>}
    <div>После исправления обновите рейс и повторите назначение; сервер проверит его заново.</div>
    <button type="button" onClick={() => setTick(n => n + 1)}>Обновить сведения</button>
    <button type="button" disabled={busy} onClick={onRetry}>Повторить проверку и назначение</button>
  </section>;
}
