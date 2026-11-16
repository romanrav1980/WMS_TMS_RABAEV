import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { RoadLeg } from "./manualNearby";

export function useOriginRoadLeg(request: string, retry: number) {
  const [leg, setLeg] = useState<RoadLeg | null>(null), [status, setStatus] = useState("");
  useEffect(() => {
    const controller = new AbortController(); setLeg(null); setStatus("");
    if (!request) return () => controller.abort();
    setStatus("Расчёт от источника…");
    apiFetch<{ origin_leg?: RoadLeg; origin_error?: string }>("/api/admin/transport/planner/nearby-road-times", { method: "POST", body: request, signal: controller.signal }).then(result => { if (!controller.signal.aborted) { setLeg(result.origin_leg || null); setStatus(result.origin_error || ""); } }).catch(() => { if (!controller.signal.aborted) setStatus("Переезд от источника недоступен или заявка изменилась"); });
    return () => controller.abort();
  }, [request, retry]);
  return { leg, status };
}
