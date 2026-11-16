import {useEffect, useState} from "react";
import {apiFetch} from "../../api";
import {rotationOnDay, type Rotation} from "./rotationOnDay";

export function useDriverRotation(driver: number | null, day: string): "loading" | "work" | "rest" | "unknown" {
  const [status, setStatus] = useState<"loading" | "work" | "rest" | "unknown">("unknown");
  useEffect(() => {
    let active = true;
    if (!driver || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {setStatus("unknown"); return;}
    setStatus("loading");
    apiFetch<Rotation[]>(`/api/admin/transport/driver-rotations?driver_ids=${driver}&end_date=${day}`)
      .then(rows => {if (active) setStatus(rotationOnDay(rows, driver, day));})
      .catch(() => {if (active) setStatus("unknown");});
    return () => {active = false;};
  }, [driver, day]);
  return status;
}
