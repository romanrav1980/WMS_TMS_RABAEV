import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

type Intent = { trip: number; operation_id: string; sent: boolean };
type Invoice = { order_id: number; num: string; company: string; date_of_order: string;
  date_from: string; date_to: string; closed: number; payed: number };

const key = (trip: number) => "carrier-invoice:" + JSON.stringify([API_BASE, currentSessionCredentials().username, trip]);

function read(trip: number): Intent | null {
  const raw = localStorage.getItem(key(trip));
  if (raw === null) return null;
  let value: Intent;
  try { value = JSON.parse(raw) as Intent; } catch { throw new Error("Сохранённая команда счёта повреждена; новая отправка заблокирована."); }
  if (!value || value.trip !== trip || typeof value.sent !== "boolean" ||
      typeof value.operation_id !== "string" || !/^BILL:[A-Za-z0-9-]{8,80}$/.test(value.operation_id)) {
    throw new Error("Сохранённая команда счёта повреждена; новая отправка заблокирована.");
  }
  return value;
}

function write(intent: Intent): string {
  const raw = JSON.stringify(intent), storageKey = key(intent.trip);
  localStorage.setItem(storageKey, raw);
  if (localStorage.getItem(storageKey) !== raw) throw new Error("Команда счёта не сохранена; отправка заблокирована.");
  return raw;
}

function settle(trip: number, raw: string): void {
  if (localStorage.getItem(key(trip)) === raw) localStorage.removeItem(key(trip));
}

export function hasPendingCarrierInvoice(trip: number): boolean {
  try { return read(trip) !== null; } catch { return true; }
}

/** Persist the original intent before sending; retry it unchanged after an unknown outcome. */
export async function openCarrierInvoice(trip: number): Promise<Invoice> {
  const username = currentSessionCredentials().username;
  if (!username) throw new Error("Войдите в систему для выставления счёта.");
  if (!navigator.locks) throw new Error("Браузер не поддерживает безопасную отправку счёта в нескольких вкладках.");
  return navigator.locks.request("carrier-invoice-lock:" + JSON.stringify([API_BASE, username, trip]), () => {
    if (currentSessionCredentials().username !== username) throw new Error("Сеанс изменился; отправка счёта отменена.");
    if (localStorage.getItem("carrier-invoice-attach:" + JSON.stringify([API_BASE, username, trip])) !== null) throw new Error("Сначала повторите незавершённое добавление в счёт.");
    if (localStorage.getItem("carrier-invoice-detach:" + JSON.stringify([API_BASE, username, trip])) !== null) throw new Error("Сначала повторите незавершённое снятие со счёта.");
    return send(trip);
  });
}

async function send(trip: number): Promise<Invoice> {
  const prior = read(trip);
  const intent: Intent = prior ?? { trip, operation_id: "BILL:" + crypto.randomUUID(), sent: false };
  if (!prior) write(intent);
  const sent = { ...intent, sent: true }, raw = write(sent);
  try {
    const result = await apiFetch<Invoice>(`/api/finance/carrier-invoices/trips/${trip}/open`,
      { method: "POST", body: JSON.stringify({ operation_id: sent.operation_id }) });
    settle(trip, raw);
    return result;
  } catch (error) {
    const detail = error instanceof ApiRequestError && typeof error.detail === "object" && error.detail
      ? error.detail as { code?: string } : null;
    if (!intent.sent && error instanceof ApiRequestError && (error.status === 409 || error.status === 422)
        && detail?.code !== "BILLING_OPERATION_CONFLICT") settle(trip, raw);
    throw error;
  }
}
