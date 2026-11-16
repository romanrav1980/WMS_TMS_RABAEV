import { useEffect, useState } from "react";
import { apiFetch } from "../../api";

type Trip = { ID: number; VODITEL_ID: number | null; SHIPMENT_DATE: string | null; SHIPMENT_TIME: string | null; TEMP_REGION: string | null; TRANSPORT: string | null; DELETED?: number | null; CONDITION?: string | null };

export function useDriverHistory(driver: number | null, date: string) {
  const [history, setHistory] = useState<{ key: string; rows: Trip[] }>({ key: "", rows: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true; setHistory({ key: "", rows: [] }); setError(""); setLoading(false);
    if (!driver || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) return;
    const from = new Date(`${date}T12:00:00Z`); from.setUTCDate(from.getUTCDate() - 59);
    setLoading(true);
    apiFetch<Trip[]>(`/api/admin/transport/tasks?date_from=${from.toISOString().slice(0, 10)}&date_to=${date}&driver_id=${driver}`)
      .then(rows => { if (active) setHistory({ key: `${driver}:${date}`, rows }); })
      .catch(() => { if (active) setError("Не удалось проверить предыдущие рейсы водителя за 60 дней."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [driver, date]);
  return { rows: history.key === `${driver}:${date}` ? history.rows : [], error, loading };
}
