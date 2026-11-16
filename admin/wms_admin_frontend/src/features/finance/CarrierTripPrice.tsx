import type {FormEvent} from "react";
import {hasPendingCarrierInvoice} from "./carrierInvoiceIntent";
import {pendingCarrierAttach} from "./carrierInvoiceAttachIntent";
import {pendingCarrierDetach} from "./carrierInvoiceDetachIntent";

export function CarrierTripPrice({task, opening, recalcLoading, priceLoading, manualPrice, onOpen, onRetryDetach, onRecalculate, onSubmit, onPriceChange}: {
  task: {ID: number; PRICE: number | null; PAY_ORDER_ID: number | null}; opening: boolean; recalcLoading: boolean; priceLoading: boolean;
  manualPrice: string; onOpen: (id: number | null) => void; onRetryDetach: (invoice: number) => void; onRecalculate: () => void;
  onSubmit: (event: FormEvent) => void; onPriceChange: (value: string) => void;
}) {
  const pending = pendingCarrierAttach(task.ID), detach = pendingCarrierDetach(task.ID), billed = !!task.PAY_ORDER_ID;
  return <div className="price-section">
    {hasPendingCarrierInvoice(task.ID) && <button type="button" disabled={opening} onClick={() => onOpen(null)}>Повторить отправку счёта</button>}
    {pending === -1 ? <span role="alert">Команда добавления повреждена; отправка заблокирована.</span> : pending !== null && <button type="button" disabled={opening} onClick={() => onOpen(pending)}>Повторить добавление в счёт</button>}
    {detach === -1 ? <span role="alert">Команда снятия повреждена; отправка заблокирована.</span> : detach !== null && <button type="button" disabled={opening} onClick={() => onRetryDetach(detach)}>Повторить снятие со счёта</button>}
    <span className="price-label">Цена рейса:</span><span className="price-value">{(task.PRICE ?? 0) > 0 ? (task.PRICE ?? 0).toLocaleString("ru-RU") + " ₽" : "—"}</span>
    {billed && <span className="dispatch-avail-info">Цена зафиксирована в счёте.</span>}
    <button className="price-recalc-btn" onClick={onRecalculate} disabled={recalcLoading || billed} title={billed ? "Цена зафиксирована в счёте" : "Пересчитать стоимость по тарифу"}>{recalcLoading ? "…" : "⟳ Пересчитать"}</button>
    <form className="price-manual-form" onSubmit={onSubmit}><input type="number" className="price-input" value={manualPrice} onChange={event => onPriceChange(event.target.value)} disabled={billed} min={0} step={0.01} placeholder="Сумма ₽"/>
      <button type="submit" className="price-save-btn" disabled={priceLoading || !manualPrice || billed}>Сохранить</button></form>
  </div>;
}
