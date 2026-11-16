import { apiFetch } from "../../api";
import { capacityMessage } from "./capacityMessage";

/** Directories are permissioned separately: a refused one must not hide the others (e.g. scoped drivers). */
export async function loadResourceDirectories<V, D, T>(): Promise<{ vehicles: V[]; drivers: D[]; types: T[]; error: string | null }> {
  const [vehicles, drivers, types] = await Promise.allSettled([
    apiFetch<V[]>("/api/admin/transport/vehicles"),
    apiFetch<D[]>("/api/admin/transport/drivers"),
    apiFetch<T[]>("/api/admin/transport/types"),
  ]);
  const failed = ([[vehicles, "машины"], [drivers, "водители"], [types, "типы транспорта"]] as const).filter(([result]) => result.status === "rejected");
  return {
    vehicles: vehicles.status === "fulfilled" ? vehicles.value : [],
    drivers: drivers.status === "fulfilled" ? drivers.value : [],
    types: types.status === "fulfilled" ? types.value : [],
    error: failed.length ? `Справочники не загружены (${failed.map(([, name]) => name).join(", ")}): ${capacityMessage((failed[0][0] as PromiseRejectedResult).reason)}` : null,
  };
}
