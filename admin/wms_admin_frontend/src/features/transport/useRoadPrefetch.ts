import { useEffect } from "react";
import { apiFetch } from "../../api";

/** Warm only likely next legs; selection and recommendations never wait for this work. */
export function useRoadPrefetch(requests: string[]) {
  const key = JSON.stringify(requests);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      for (const body of JSON.parse(key) as string[]) {
        if (controller.signal.aborted) break;
        try { await apiFetch("/api/admin/transport/planner/nearby-road-times", { method: "POST", body, signal: controller.signal }); }
        catch { /* A later foreground request will report any routing failure. */ }
      }
    }, 1500);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key]);
}
