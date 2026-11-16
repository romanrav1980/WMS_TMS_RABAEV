import {useState} from "react";
import {BillingWarehouseCosts} from "./BillingWarehouseCosts";
import {carrierInvoiceError} from "./carrierInvoiceError";

type BillingOrder = {order_id: number; num: string | null; company: string | null; date_from: string | null; date_to: string | null; closed: number; payed: number; num_plat?: string | null};
type BillingOrderTask = {tt_id: number; transport: string | null; status: string | null; price: number; shipment_date: string | null};

function exportOrderTasksCsv(order: BillingOrder, tasks: BillingOrderTask[]) {
  const BOM = "﻿";
  const header = "Рейс;Авто;Дата;Статус;Сумма ₽";
  const rows = tasks.map(t =>
    [t.tt_id, t.transport ?? "", t.shipment_date ?? "", t.status ?? "", t.price].join(";")
  );
  const total = tasks.reduce((s, t) => s + t.price, 0);
  rows.push(["", "", "", "ИТОГО", total].join(";"));
  const csv = BOM + [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `order-${order.num ?? order.order_id}-tasks.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function BillingOrderDetailPanel({
  order, tasks, loading, onClose, onDetachTask, status, download,
}: {
  order: BillingOrder;
  tasks: BillingOrderTask[];
  loading: boolean;
  onClose: () => void;
  onDetachTask?: (tt_id: number) => Promise<void>;
  status: {text: string; cls: string}; download: (path: string, filename: string) => Promise<void>;
}) {
  const [detachingId, setDetachingId] = useState<number | null>(null);
  const [detachError, setDetachError] = useState("");
  const [xlsxLoading, setXlsxLoading] = useState(false);
  const { text, cls } = status;
  const total = tasks.reduce((s, t) => s + t.price, 0);
  const canDetach = !order.closed && !order.payed && !!onDetachTask;

  async function handleDetach(tt_id: number) {
    if (!onDetachTask) return;
    if (!confirm(`Снять рейс #${tt_id} со счёта ${order.num ?? `#${order.order_id}`}?`)) return;
    setDetachingId(tt_id); setDetachError("");
    try { await onDetachTask(tt_id); } catch (error) {setDetachError(carrierInvoiceError(error));} finally { setDetachingId(null); }
  }

  async function handleDownloadXlsx() {
    setXlsxLoading(true);
    try { await download(`/api/admin/transport/billing/orders/${order.order_id}/export.xlsx`, `billing_${(order.num ?? `order_${order.order_id}`).replace(/[/\\]/g, "-")}.xlsx`); }
    catch (error) {setDetachError(carrierInvoiceError(error));} finally {setXlsxLoading(false);}
  }

  return (
    <div className="billing-detail-container">
      {detachError && <div role="alert" className="dispatch-avail-warn">{detachError}</div>}
      <div className="billing-detail-header">
        <span className="billing-detail-num">{order.num ?? `#${order.order_id}`}</span>
        <span className={`billing-order-status ${cls}`}>{text}</span>
        <button className="billing-detail-close-btn" onClick={onClose} title="Закрыть">✕</button>
      </div>
      <div className="billing-detail-meta">
        <span>{order.company ?? "—"}</span>
        <span>{order.date_from} – {order.date_to}</span>
        {order.num_plat && <span>№ плат.: {order.num_plat}</span>}
      </div>
      <BillingWarehouseCosts invoiceId={order.order_id} />
      {loading ? (
        <div className="billing-detail-loading">Загрузка…</div>
      ) : tasks.length === 0 ? (
        <div className="billing-detail-empty">Рейсов нет</div>
      ) : (
        <>
          <table className="billing-detail-table">
            <thead>
              <tr><th>ID</th><th>Авто</th><th>Дата</th><th className="billing-price-cell">Сумма ₽</th>{canDetach && <th />}</tr>
            </thead>
            <tbody>
              {tasks.map(t => (
                <tr key={t.tt_id}>
                  <td className="billing-detail-id">#{t.tt_id}</td>
                  <td>{t.transport ?? "—"}</td>
                  <td>{t.shipment_date ?? "—"}</td>
                  <td className="billing-price-cell">
                    {t.price > 0 ? t.price.toLocaleString("ru-RU") + " ₽" : "—"}
                  </td>
                  {canDetach && (
                    <td>
                      <button className="billing-detach-task-btn"
                        onClick={() => handleDetach(t.tt_id)}
                        disabled={detachingId === t.tt_id}
                        title="Снять рейс со счёта">
                        {detachingId === t.tt_id ? "…" : "✕"}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="billing-detail-total">
            Итого: <b>{total.toLocaleString("ru-RU")} ₽</b>
          </div>
          <div className="billing-detail-export-row">
            <button className="billing-xlsx-btn billing-detail-export-btn"
              onClick={handleDownloadXlsx} disabled={xlsxLoading}>
              {xlsxLoading ? "…" : "⬇ Excel"}
            </button>
            <button className="billing-csv-btn billing-detail-export-btn"
              onClick={() => exportOrderTasksCsv(order, tasks)}>
              ⬇ CSV
            </button>
          </div>
        </>
      )}
    </div>
  );
}

