import { apiFetch } from "../../api";
import { resourceRefusal, type ResourceRefusalInfo } from "./ResourceRefusal";
import { vehicleChangeError } from "./VehicleChange";
import { saveTripEdit, type TripFields, type TripRow } from "./vehicleEditIntent";

export async function saveDispatchEdit<T extends TripRow>(trip: T | null, draft: TripFields, callbacks: {
  loading: (value: boolean) => void; issue: (value: ResourceRefusalInfo | null) => void;
  error: (value: string | null) => void; saved: (value: T) => void;
}): Promise<void> {
  if (!trip) return;
  callbacks.issue(null); callbacks.loading(true);
  try {
    await saveTripEdit(trip, draft);
    callbacks.saved(await apiFetch<T>(`/api/admin/transport/tasks/${trip.ID}`));
  } catch (error) {
    const issue = resourceRefusal(error);
    if (issue) { callbacks.error(null); callbacks.issue(issue); }
    else callbacks.error(vehicleChangeError(String(error)));
  } finally { callbacks.loading(false); }
}
