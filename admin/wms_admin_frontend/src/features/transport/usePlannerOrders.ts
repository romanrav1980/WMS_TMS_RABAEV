import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";

export function usePlannerOrders<T>(date: string, transportType: string, warehouse: number | null, onLoaded: () => void, enabled = true) {
  const [data, setData] = useState<{ key: string; rows: T[] }>({ key: "", rows: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const key = `${date}|${transportType}|${warehouse ?? ""}`;
  const loadOrders = useCallback(async () => {
    const request = ++sequence.current;
    if (!enabled) { setData({ key, rows: [] }); setError(null); setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ date });
      if (transportType) params.set("transport_type", transportType);
      if (warehouse) params.append("ware_ids", String(warehouse));
      const rows = await apiFetch<T[]>(`/api/admin/transport/planner/orders?${params}`);
      if (request !== sequence.current) return;
      setData({ key, rows }); onLoaded();
    } catch (e) {
      if (request !== sequence.current) return;
      setData({ key, rows: [] }); setError(String(e));
    } finally { if (request === sequence.current) setLoading(false); }
  }, [date, transportType, warehouse, key, onLoaded, enabled]);
  useEffect(() => { void loadOrders(); return () => { sequence.current++; }; }, [loadOrders]);
  return { orders: enabled && data.key === key ? data.rows : [], loading: enabled && (loading || data.key !== key), error: enabled ? error : null, setError, loadOrders };
}
