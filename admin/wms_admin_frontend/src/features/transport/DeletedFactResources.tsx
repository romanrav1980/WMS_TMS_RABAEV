import {useEffect, useState} from "react";
import {apiFetch} from "../../api";

type DeletedFact = {trip_id: number; driver_id: number | null; vehicle: string | null; fact_start: string | null; fact_end: string | null; open_facts: number; test_fixture?: boolean};

export function DeletedFactResources({refresh}: {refresh: number}) {
  const [rows, setRows] = useState<DeletedFact[] | null>(null), [error, setError] = useState(false);
  useEffect(() => {
    let active = true; setRows(null); setError(false);
    apiFetch<DeletedFact[]>("/api/admin/transport/gantt/deleted-fact-resources")
      .then(data => {if (active) setRows(data);})
      .catch(() => {if (active) setError(true);});
    return () => {active = false;};
  }, [refresh]);
  if (error) return <div role="status">Не удалось проверить факты удалённых рейсов. Повторите обновление Ганта.</div>;
  if (!rows?.length) return null;
  const fixtures = rows.filter(row => row.test_fixture).length;
  return <details className="dispatch-avail-warn">
    <summary>Факты удалённых рейсов: {rows.length}{fixtures ? ` · учебных: ${fixtures}` : ""} · проверить ресурсы</summary>
    <p>Удаление рейса не отменяет факт. Учебные рейсы также учитываются при проверке ресурсов. Остальные записи не классифицированы; проверьте историю с ответственным диспетчером. Перечень доступен администратору.</p>
    {rows.map(row => <div key={row.trip_id}>{row.test_fixture && <strong>Учебный · </strong>}Рейс #{row.trip_id} · {row.vehicle || "машина не указана"} · {row.driver_id ? `водитель #${row.driver_id}` : "водитель не указан"} · факт {row.fact_start || "начало не подтверждено"} — {row.fact_end || "окончание не подтверждено"}{row.open_facts ? " · есть незавершённые операции" : ""}</div>)}
  </details>;
}
