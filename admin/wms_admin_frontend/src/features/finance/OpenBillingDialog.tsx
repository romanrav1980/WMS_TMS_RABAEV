import {useEffect, useState} from "react";
import {apiFetch} from "../../api";

type TransportTask = {ID: number; TRANSPORT: string | null; TK_NAME: string | null; SHIPMENT_DATE: string | null; PRICE: number | null};
type BillingOrder = {order_id: number; num: string | null; date_from: string | null; date_to: string | null; closed: number; payed: number};

export function OpenBillingDialog({
  task, loading, error, onConfirm, onClose,
}: {
  task: TransportTask;
  loading: boolean;
  error: string;
  onConfirm: (existingOrderId: number | null) => void;
  onClose: () => void;
}) {
  const [existingOrders, setExistingOrders] = useState<BillingOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);

  const company = task.TK_NAME ?? "";
  const shipDate = task.SHIPMENT_DATE?.slice(0, 10) || "—";

  useEffect(() => {
    setExistingOrders([]); setSelectedOrderId(null); setOrdersError("");
    if (!company) {setLoadingOrders(false); return;}
    let active = true; setLoadingOrders(true);
    apiFetch<BillingOrder[]>(
      `/api/admin/transport/billing/orders?company=${encodeURIComponent(company)}&closed=0&payed=0`
    )
      .then(orders => {if (active) setExistingOrders(orders.filter(o => !o.closed && !o.payed));})
      .catch(() => {if (active) setOrdersError("Не удалось загрузить счета перевозчика. Повторите открытие окна.");})
      .finally(() => {if (active) setLoadingOrders(false);});
    return () => {active = false;};
  }, [company]);

  return (
    <div className="dispatch-dialog-overlay">
      <div className="dispatch-dialog">
        <div className="dispatch-dialog-title">Выставить счёт</div>
        {error && <p className="dispatch-avail-warn" role="alert">{error}</p>}
        {!company && <p className="dispatch-avail-warn" role="alert">Для рейса не указан перевозчик.</p>}
        <div className="dispatch-dialog-field">
          <span>Рейс</span>
          <span>#{task.ID} · {task.TRANSPORT ?? "—"}</span>
        </div>
        <div className="dispatch-dialog-field">
          <span>Транспортная компания</span>
          <span className="billing-dialog-company">{company || "Неизвестная ТК"}</span>
        </div>
        <div className="dispatch-dialog-field">
          <span>Дата</span>
          <span>{shipDate}</span>
        </div>
        <div className="dispatch-dialog-field">
          <span>Цена рейса</span>
          <span>{task.PRICE != null ? task.PRICE.toLocaleString("ru-RU") + " ₽" : "—"}</span>
        </div>

        {loadingOrders && (
          <p className="billing-dialog-hint">Загружаю существующие счета…</p>
        )}
        {ordersError && <p className="dispatch-avail-warn" role="alert">{ordersError}</p>}
        {!loadingOrders && existingOrders.length > 0 && (
          <div className="billing-link-section">
            <div className="billing-link-label">Привязать к счёту:</div>
            <label className="billing-link-radio">
              <input type="radio" name="order_choice" value="new"
                checked={selectedOrderId === null}
                onChange={() => setSelectedOrderId(null)} />
              Создать новый счёт
            </label>
            {existingOrders.map(o => (
              <label key={o.order_id} className="billing-link-radio">
                <input type="radio" name="order_choice" value={o.order_id}
                  checked={selectedOrderId === o.order_id}
                  onChange={() => setSelectedOrderId(o.order_id)} />
                {o.num ?? `#${o.order_id}`}
                {o.date_from ? ` (${o.date_from}${o.date_to && o.date_to !== o.date_from ? ` – ${o.date_to}` : ""})` : ""}
              </label>
            ))}
          </div>
        )}

        {!loadingOrders && !ordersError && !!company && existingOrders.length === 0 && (
          <p className="billing-dialog-hint">
            Будет создан новый биллинг-заказ и рейс привязан к нему.
            После выставления счёта рейс нельзя расформировать.
          </p>
        )}

        <div className="dispatch-dialog-actions">
          <button className="dispatch-new-btn"
            onClick={() => onConfirm(selectedOrderId)} disabled={loading || loadingOrders || !!ordersError || !company}>
            {loading ? "…" : selectedOrderId ? "Добавить к счёту" : "Создать счёт"}
          </button>
          <button className="dispatch-cancel-edit-btn" onClick={onClose} disabled={loading}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}

