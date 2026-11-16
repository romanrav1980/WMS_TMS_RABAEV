import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";

type Trip = { ID: number; VODITEL_ID: number | null; CONDITION: string | null; TEMP_REGION: string | null; PRIMECHANIE: string | null; TRANSPORT: string | null };
type Result = { from: string; to: string; trips: number; missing: number; directions: Array<[string, number]> };

export function DriverDirectionHistory({ driverId, date }: { driverId: number; date: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [state, setState] = useState("");
  const generation = useRef(0);
  useEffect(() => { generation.current++; setResult(null); setState(""); return () => { generation.current++; }; }, [driverId, date]);

  async function load() {
    const end = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(end.getTime())) { setState("Укажите дату рейса."); return; }
    end.setUTCDate(end.getUTCDate() - 1);
    const to = end.toISOString().slice(0, 10);
    end.setUTCDate(end.getUTCDate() - 27);
    const from = end.toISOString().slice(0, 10);
    const request = ++generation.current;
    setResult(null); setState("Загрузка истории…");
    const params = new URLSearchParams({ date_from: from, date_to: to, condition: "Отгружен" });
    try {
      const rows = await apiFetch<Trip[]>(`/api/admin/transport/tasks?${params}`);
      if (request !== generation.current) return;
      const selected = rows.filter(t => t.VODITEL_ID === driverId && t.CONDITION === "Отгружен" && !/SYNTHETIC|SNS DEMO/i.test(t.PRIMECHANIE || "") && !/^SNS-DEMO-/i.test(t.TRANSPORT || ""));
      const counts = new Map<string, number>();
      let missing = 0;
      for (const trip of selected) {
        const direction = (trip.TEMP_REGION || "").trim();
        if (!/[\p{L}\p{N}]/u.test(direction)) { missing++; continue; }
        counts.set(direction, (counts.get(direction) || 0) + 1);
      }
      setResult({ from, to, trips: selected.length, missing, directions: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru")) });
      setState("");
    } catch {
      if (request === generation.current) { setResult(null); setState("Не удалось загрузить историю. Проверьте доступ или сузьте период в реестре рейсов."); }
    }
  }

  return <div className="dispatch-avail-info">
    <button type="button" onClick={() => void load()} title="Показать направления в доступных отгруженных рейсах за предыдущие 28 дней">Показать историю направлений</button>
    {state && <span role="status"> {state}</span>}
    {result && <div>Доступные рейсы со статусом «Отгружен» за {result.from} — {result.to}: {result.trips}. {result.missing > 0 && `Без направления: ${result.missing}. `}
      {result.directions.length ? <ul>{result.directions.map(([name, count]) => <li key={name}>{name}: {count}</li>)}</ul> : "Направлений в доступной выборке нет."}{" "}
      Явно помеченные учебные рейсы исключены. Это сведения реестра, не подтверждение поездки, текущего положения или полной истории водителя.
    </div>}
  </div>;
}
