import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

export type ReplacementIntent = { trip_id: number; expected_driver_id: number; driver_id: number; plan_start: string; plan_end: string };
const key = (trip: number) => "transport.driver-replacement.pending:" + JSON.stringify([API_BASE, currentSessionCredentials().username, trip]);

export function pendingReplacement(trip: number): ReplacementIntent | null {
  try {
    const raw = localStorage.getItem(key(trip));
    if (raw === null) return null;
    const value = JSON.parse(raw) as ReplacementIntent;
    if (value.trip_id === trip && Number.isSafeInteger(value.driver_id) && value.driver_id > 0) return value;
  } catch { /* An unreadable previous record is still unresolved. */ }
  return { trip_id: trip, expected_driver_id: 0, driver_id: 0, plan_start: "", plan_end: "" };
}

export function discardReplacement(trip: number): void {
  const storageKey = key(trip);
  localStorage.removeItem(storageKey);
  if (localStorage.getItem(storageKey) !== null) throw new Error("Сверка не завершена");
}

export async function submitReplacement(intent: ReplacementIntent): Promise<void> {
  if (pendingReplacement(intent.trip_id)) throw new Error("Сначала сверьте предыдущую попытку назначения.");
  const raw = JSON.stringify(intent), storageKey = key(intent.trip_id);
  try { localStorage.setItem(storageKey, raw); if (localStorage.getItem(storageKey) !== raw) throw new Error(); }
  catch { throw new Error("Не удалось сохранить запрос для сверки. Назначение не отправлено."); }
  try {
    await apiFetch("/api/transport/driver-replacements", { method: "POST", body: raw });
    if (localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
    if (localStorage.getItem(storageKey) !== null) throw new Error("Сверка сохранённой попытки не завершена");
  } catch (error) {
    if (error instanceof ApiRequestError && (error.status === 409 || error.status === 422)) {
      if (localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
      throw error;
    }
    throw new Error("Результат назначения не подтверждён. Сверьте текущий рейс перед повтором.");
  }
}
