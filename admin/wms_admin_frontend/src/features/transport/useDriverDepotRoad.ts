import { useEffect, useState } from "react";
import { apiFetch } from "../../api";

export function useDriverDepotRoad(origin: number | null, destination: number | null) {
  const key = origin && destination ? `${origin}:${destination}` : "";
  const [state, setState] = useState<{ key: string; result: { km: number; minutes: number; physical_sites_verified: boolean } | null; status: string }>({ key: "", result: null, status: "" });
  useEffect(() => {
    if (!origin || !destination) return;
    const controller = new AbortController();
    setState({ key, result: null, status: "Проверяем дорожный доезд…" });
    apiFetch<{ km: number; minutes: number; physical_sites_verified: boolean }>(`/api/transport/warehouse-depots/roads/between?origin=${origin}&destination=${destination}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setState({ key, result, status: "" }); })
      .catch(() => { if (!controller.signal.aborted) setState({ key, result: null, status: "Дорожный доезд не подтверждён." }); });
    return () => controller.abort();
  }, [origin, destination, key]);
  return state.key === key ? state : { key, result: null, status: key ? "Проверяем дорожный доезд…" : "" };
}
