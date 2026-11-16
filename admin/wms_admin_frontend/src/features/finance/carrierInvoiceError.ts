import {ApiRequestError} from "../../api";
import {hasPendingCarrierInvoice} from "./carrierInvoiceIntent";
import {pendingCarrierAttach} from "./carrierInvoiceAttachIntent";

export function carrierInvoiceError(error: unknown): string {
  if (error instanceof ApiRequestError && error.detail && typeof error.detail === "object" && "message" in error.detail && typeof error.detail.message === "string") return error.detail.message;
  return error instanceof Error ? error.message : "Не удалось выполнить операцию со счётом.";
}

export function ensureCompatibleInvoiceIntent(trip: number, existingOrderId: number | null): void {
  if (existingOrderId && hasPendingCarrierInvoice(trip)) throw new Error("Сначала повторите незавершённое создание счёта.");
  if (!existingOrderId && pendingCarrierAttach(trip) !== null) throw new Error("Сначала повторите незавершённое добавление в счёт.");
}
