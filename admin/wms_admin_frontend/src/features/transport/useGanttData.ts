import { useCallback, useRef, useState } from "react";
import { API_BASE, adminAuthorization } from "../../api";

export function useGanttData<T>() {
  const [vehicles, setVehicles] = useState<T[]>([]);
  const [driverNames, setDriverNames] = useState<Record<number, string>>({});
  const [driverByTrip, setDriverByTrip] = useState<Record<number, { id: number | null; name: string }>>({});
  const [loading, setLoading] = useState(false);
  const [loadedFor, setLoadedFor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const fetchGantt = useCallback(async (date: string) => {
    const request = ++sequence.current;
    setLoading(true); setError(null);
    try {
      const headers = { Authorization: adminAuthorization() };
      const [gantt, tasks] = await Promise.all([
        fetch(`${API_BASE}/api/admin/transport/vehicles/gantt?gantt_date=${date}`, { headers }),
        fetch(`${API_BASE}/api/admin/transport/tasks?shipment_date=${date}`, { headers }),
      ]);
      if (!gantt.ok || !tasks.ok) throw new Error(`HTTP ${!gantt.ok ? gantt.status : tasks.status}`);
      const trips: Array<{ ID: number; VODITEL_ID: number | null; VODITEL_NAME: string | null }> = await tasks.json();
      const data: T[] = await gantt.json();
      if (request !== sequence.current) return;
      setDriverNames(Object.fromEntries(trips.map(t => [t.ID, t.VODITEL_NAME || "Водитель не назначен"])));
      setDriverByTrip(Object.fromEntries(trips.map(t => [t.ID, { id: t.VODITEL_ID, name: t.VODITEL_NAME || "Водитель не назначен" }])));
      setVehicles(data); setLoadedFor(date);
    } catch (e) {
      if (request !== sequence.current) return;
      setVehicles([]); setDriverNames({}); setDriverByTrip({}); setLoadedFor("");
      setError(e instanceof Error ? e.message : String(e));
    } finally { if (request === sequence.current) setLoading(false); }
  }, []);
  return { vehicles, driverNames, driverByTrip, loading, loadedFor, error, fetchGantt };
}
