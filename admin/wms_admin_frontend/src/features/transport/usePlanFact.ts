import { useCallback, useRef, useState } from "react";
import { apiFetch } from "../../api";

export function usePlanFact<T>() {
  const [planFact, setPlanFact] = useState<T[]>([]);
  const [pfLoading, setLoading] = useState(false);
  const [pfError, setError] = useState("");
  const sequence = useRef(0);
  const fetchPlanFact = useCallback(async (date: string) => {
    const request = ++sequence.current;
    setLoading(true); setError(""); setPlanFact([]);
    try {
      const data = await apiFetch<T[]>(`/api/admin/transport/plan-fact?date_from=${date}&date_to=${date}`);
      if (request === sequence.current) setPlanFact(data);
    } catch (e) {
      if (request === sequence.current) setError(`Не удалось загрузить план-факт: ${String(e)}`);
    } finally { if (request === sequence.current) setLoading(false); }
  }, []);
  return { planFact, pfLoading, pfError, fetchPlanFact };
}
