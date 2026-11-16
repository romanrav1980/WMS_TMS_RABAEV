import { useState } from "react";
import { apiFetch } from "../../api";

export function TripOperationButton({ taskId, disabled, hasResources }: { taskId: number; disabled: boolean; hasResources: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function calculate() {
    setBusy(true); setMessage("");
    try {
      const ops = await apiFetch<Array<{ operation_code: string; duration_min: number | null; plan_start: string | null; plan_end: string | null }>>(`/api/admin/transport/tasks/${taskId}/plan-operations`, { method: "POST" });
      const unknownRoad = ops.some(op => ["DRIVE", "DRIVE_BACK"].includes(op.operation_code) && !(Number(op.duration_min) > 0));
      const starts = ops.map(op => op.plan_start).filter((value): value is string => !!value).sort();
      const ends = ops.map(op => op.plan_end).filter((value): value is string => !!value).sort();
      const complete = ops.length > 0 && starts.length === ops.length && ends.length === ops.length && ops.every(op => Date.parse((op.plan_start || "").replace(" ", "T")) <= Date.parse((op.plan_end || "").replace(" ", "T"))) && Date.parse(starts[0].replace(" ", "T")) < Date.parse(ends[ends.length - 1].replace(" ", "T"));
      setMessage(!complete
        ? "Интервал не определён полностью. Назначение ресурса нельзя считать проверенным."
        : `Предварительный интервал на момент расчёта: ${starts[0]} — ${ends[ends.length - 1]}. После изменения состава или времени рассчитайте его снова. ${unknownRoad ? "Время дороги не определено; требуется дорожный расчёт. " : "Дорожное время и маршрут требуют проверки. "}При назначении сервер проверяет пересечения ресурсов.`);
    } catch (e) { setMessage(`Не удалось рассчитать: ${String(e)}`); }
    finally { setBusy(false); }
  }
  return <span><button className="dispatch-new-btn" disabled={disabled || busy || hasResources} onClick={calculate}
    title={hasResources ? "Для безопасного предварительного расчёта снимите назначение ресурсов" : "Рассчитать предварительный интервал по действующим нормативам"}>Рассчитать интервал</button>
    {hasResources && <span> Для предварительного расчёта снимите назначение водителя и машины.</span>}
    {message && <span role="status"> {message}</span>}</span>;
}
