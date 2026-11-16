import {API_BASE, ApiRequestError, apiFetch, currentSessionCredentials} from "../../api";

type Intent = {trip: number; invoice: number; operation_id: string; sent: boolean};
type Result = {order_id: number; tt_ids: number[]; operation_id: string};
const key = (trip: number) => "carrier-invoice-attach:" + JSON.stringify([API_BASE, currentSessionCredentials().username, trip]);

function read(trip: number): Intent | null {
  const raw = localStorage.getItem(key(trip));
  if (raw === null) return null;
  let intent: Intent;
  try {intent = JSON.parse(raw) as Intent;} catch {throw new Error("Сохранённая команда повреждена; новая отправка заблокирована.");}
  if (!intent || intent.trip !== trip || !Number.isSafeInteger(intent.invoice) || intent.invoice <= 0 || typeof intent.sent !== "boolean"
      || typeof intent.operation_id !== "string" || !/^BILLATT:[A-Za-z0-9-]{8,80}$/.test(intent.operation_id)) throw new Error("Сохранённая команда повреждена; новая отправка заблокирована.");
  return intent;
}

export function pendingCarrierAttach(trip: number): number | null {
  try {return read(trip)?.invoice ?? null;} catch {return -1;}
}

export async function attachCarrierInvoice(trip: number, invoice: number): Promise<Result> {
  const username = currentSessionCredentials().username;
  if (!username || !navigator.locks) throw new Error("Войдите в систему и используйте браузер с поддержкой безопасной отправки.");
  return navigator.locks.request("carrier-invoice-lock:" + JSON.stringify([API_BASE, username, trip]), async () => {
    if (currentSessionCredentials().username !== username) throw new Error("Сеанс изменился; отправка отменена.");
    if (localStorage.getItem("carrier-invoice:" + JSON.stringify([API_BASE, username, trip])) !== null) throw new Error("Сначала повторите незавершённое создание счёта.");
    if (localStorage.getItem("carrier-invoice-detach:" + JSON.stringify([API_BASE, username, trip])) !== null) throw new Error("Сначала повторите незавершённое снятие со счёта.");
    const prior = read(trip);
    if (prior && prior.invoice !== invoice) throw new Error(`Сначала повторите незавершённое добавление в счёт #${prior.invoice}.`);
    const intent = {...(prior ?? {trip, invoice, operation_id: "BILLATT:" + crypto.randomUUID(), sent: false}), sent: true};
    const raw = JSON.stringify(intent), storageKey = key(trip);
    localStorage.setItem(storageKey, raw);
    if (localStorage.getItem(storageKey) !== raw) throw new Error("Команда не сохранена; отправка заблокирована.");
    try {
      const result = await apiFetch<Result>(`/api/finance/carrier-invoices/${invoice}/trips`, {method: "POST", body: JSON.stringify({operation_id: intent.operation_id, tt_ids: [trip]})});
      if (result.operation_id !== intent.operation_id || result.order_id !== invoice || result.tt_ids.length !== 1 || result.tt_ids[0] !== trip) throw new Error("Результат не совпал с командой; повторите исходную отправку.");
      if (localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
      return result;
    } catch (error) {
      const detail = error instanceof ApiRequestError && typeof error.detail === "object" && error.detail ? error.detail as {code?: string} : null;
      if (!prior?.sent && error instanceof ApiRequestError && [400, 403, 404, 409, 422].includes(error.status) && detail?.code !== "BILLING_ATTACH_OPERATION_CONFLICT" && localStorage.getItem(storageKey) === raw) localStorage.removeItem(storageKey);
      throw error;
    }
  });
}
