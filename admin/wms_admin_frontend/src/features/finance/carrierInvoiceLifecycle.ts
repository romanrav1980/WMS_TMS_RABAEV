import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

type Action = "close" | "pay" | "reconcile";
type Snapshot = { order_id: number; num: string | null; company: string; total: string; snapshot_hash: string; closed: number; payed: number; trips: { trip_id: number; price: string }[] };
type Intent = { order_id: number; action: Action; operation_id: string; snapshot_hash: string; sent: boolean; expected_total?: string; reference?: string };

export class CarrierInvoiceRefreshError extends Error {}

function storageKey(invoice: number, user: string): string { return "carrier-invoice-lifecycle:" + JSON.stringify([API_BASE, user, invoice]); }

function read(invoice: number, user: string): Intent | null {
  const raw = localStorage.getItem(storageKey(invoice, user));
  if (raw === null) return null;
  try {
    const item = JSON.parse(raw) as Intent;
    if (item.order_id === invoice && (item.action === "close" || item.action === "pay" || (item.action === "reconcile" && typeof item.expected_total === "string" && typeof item.reference === "string")) && typeof item.sent === "boolean" && /^LIFE:[A-Za-z0-9-]{8,80}$/.test(item.operation_id) && /^[a-f0-9]{64}$/.test(item.snapshot_hash)) return item;
  } catch { /* damaged intent must block a new command */ }
  throw new Error("Сохранённая команда счёта повреждена; новая отправка заблокирована.");
}

export function pendingCarrierLifecycle(invoice: number): Action | "invalid" | null {
  try { return read(invoice, currentSessionCredentials().username)?.action || null; } catch { return "invalid"; }
}

export async function changeCarrierInvoiceState(invoice: number, action: Action): Promise<Snapshot | null> {
  const user = currentSessionCredentials().username;
  if (!navigator.locks) throw new Error("Браузер не поддерживает безопасную отправку счёта в нескольких вкладках.");
  return navigator.locks.request("carrier-invoice-lifecycle:" + JSON.stringify([API_BASE, user, invoice]), async () => {
    if (currentSessionCredentials().username !== user) throw new Error("Сеанс изменился; отправка отменена.");
    let intent = read(invoice, user);
    if (intent && intent.action !== action) throw new Error("Сначала повторите предыдущую незавершённую команду счёта.");
    if (!intent) {
      const snapshot = await apiFetch<Snapshot>(`/api/finance/carrier-invoices/${invoice}/lifecycle-preview`);
      const lines = snapshot.trips.map(row => `Рейс #${row.trip_id}: ${row.price} ₽`).join("\n");
      const expected_total = action === "reconcile" ? prompt("Введите сумму из документа сверки, используя точку для копеек:") : undefined;
      if (expected_total === null) return null;
      const reference = action === "reconcile" ? prompt("Укажите документ или основание сверки:") : undefined;
      if (reference === null) return null;
      if (!confirm(`${action === "close" ? "Закрыть" : action === "pay" ? "Отметить оплаченным" : "Подтвердить сверку старого закрытого счёта"} ${snapshot.num || `#${invoice}`}?\nПеревозчик: ${snapshot.company}\n${lines}\nИтого: ${snapshot.total} ₽${action === "reconcile" ? `\nСумма по документу: ${expected_total} ₽\nОснование: ${reference}` : ""}`)) return null;
      intent = { order_id: invoice, action, operation_id: "LIFE:" + crypto.randomUUID(), snapshot_hash: snapshot.snapshot_hash, sent: false, expected_total, reference };
    }
    const previouslySent = intent.sent, sent = { ...intent, sent: true }, key = storageKey(invoice, user), raw = JSON.stringify(sent);
    localStorage.setItem(key, raw);
    if (localStorage.getItem(key) !== raw) throw new Error("Команда счёта не сохранена; отправка заблокирована.");
    try {
      const path = action === "reconcile" ? `/api/finance/carrier-invoices/${invoice}/legacy-reconciliation` : `/api/admin/transport/billing/orders/${invoice}/${action}`;
      await apiFetch<Snapshot>(path, { method: action === "reconcile" ? "POST" : "PATCH", body: JSON.stringify({operation_id: sent.operation_id, snapshot_hash: sent.snapshot_hash, ...(action === "reconcile" ? {expected_total: sent.expected_total, reference: sent.reference} : {})}) });
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
      try { return await apiFetch<Snapshot>(`/api/finance/carrier-invoices/${invoice}/lifecycle-preview`); }
      catch { throw new CarrierInvoiceRefreshError("Команда выполнена, но состояние счёта не обновлено. Откройте счёт заново."); }
    } catch (error) {
      const detail = error instanceof ApiRequestError && error.detail && typeof error.detail === "object" ? error.detail as {code?: string} : null;
      if (!previouslySent && error instanceof ApiRequestError && (error.status === 409 || error.status === 422) && detail?.code !== "BILLING_LIFECYCLE_OPERATION_CONFLICT" && localStorage.getItem(key) === raw) localStorage.removeItem(key);
      throw error;
    }
  });
}
