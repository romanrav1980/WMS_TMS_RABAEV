import {useEffect, useRef, useState} from "react";

export function TransportRouteSuggestion({tripId, apiBase, headers, zone, disabled, previous, refreshToken, onSuggest}: {
  tripId: number; apiBase: string; headers: HeadersInit; zone: string; disabled: boolean;
  previous?: {drive_min: number; drive_back_min: number};
  refreshToken: object;
  onSuggest: (drive: number, back: number) => void;
}) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [orderBusy, setOrderBusy] = useState(false), [orderMessage, setOrderMessage] = useState("");
  const generation = useRef(0);
  const orderStatus = useRef<HTMLParagraphElement>(null);
  useEffect(() => { generation.current++; setBusy(false); setMessage(""); setOrderBusy(false); setOrderMessage(""); return () => { generation.current++; }; }, [tripId, apiBase, zone, refreshToken]);
  useEffect(() => { if (orderMessage) orderStatus.current?.scrollIntoView({block:"nearest"}); }, [orderMessage]);
  async function suggestOrder() {
    if (!zone) return;
    const token = generation.current; setOrderBusy(true); setOrderMessage("");
    try {
      const response = await fetch(`${apiBase}/api/transport/preflight/trips/${tripId}/multiday-order?${new URLSearchParams({time_zone:zone})}`, {headers, cache:"no-store"});
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail?.message || "Не удалось предложить порядок точек.");
      const returnAt = new Intl.DateTimeFormat("ru-RU", {dateStyle:"short", timeStyle:"short", timeZone:zone}).format(new Date(result.best.return_at));
      if (token === generation.current) setOrderMessage(`Предварительный порядок: ${result.best.addresses.join(" → ")}. Возврат: ${returnAt}. ${result.best.default_sleep_used ? "Для дней без назначения использован базовый сон. " : ""}${result.best.rotation_known ? "" : "Рабочий цикл водителя не задан. "}${result.best.outside_current_plan ? "Выходит за текущий план: уточните длительность и заново проверьте ресурсы." : "Проверьте ресурсы и маршрут перед утверждением."} Порядок автоматически не сохранён. Для изменения откройте рейс у логиста и пересчитайте маршрут.`);
    } catch (error) { if (token === generation.current) setOrderMessage(error instanceof Error ? error.message : "Ошибка расчёта порядка."); }
    finally { if (token === generation.current) setOrderBusy(false); }
  }
  async function suggest() {
    if (!zone) return;
    const token = ++generation.current; setBusy(true); setMessage("");
    try {
      const [r, operationsResponse] = await Promise.all([
        fetch(`${apiBase}/api/transport/preflight/trips/${tripId}/delivery-windows?${new URLSearchParams({time_zone:zone})}`, {headers}),
        fetch(`${apiBase}/api/admin/transport/tasks/${tripId}/operations`, {headers}),
      ]);
      const b = await r.json();
      if (!r.ok) throw new Error(b.detail?.message || "Не удалось рассчитать маршрут");
      if (!operationsResponse.ok) throw new Error("Не удалось прочитать план операций рейса.");
      const operations: {operation_code: string; duration_min: number | null}[] = await operationsResponse.json();
      const issues: string[] = (b.issues || []).map((item: {code: string}) => item.code);
      if (issues.some(code => code !== "ROUTE_EXCEEDS_PLANNED_RESOURCE_ENVELOPE")) throw new Error("Маршрут содержит препятствия. Проверьте расчёт маршрута и устраните их.");
      const stop = b.stops?.at(-1), segments = b.segments || [];
      const leave = segments.filter((item: {address?: string; code: string}) => item.address === stop?.address && item.code !== "DRIVE")
        .map((item: {finish_at: string}) => item.finish_at).sort().at(-1);
      const minutes = (a: string, z: string) => Math.ceil((Date.parse(z) - Date.parse(a)) / 60000);
      const plannedStop = operations.filter(op => ["UNLOAD", "LOAD_RETURNS"].includes(op.operation_code)).reduce((sum, op) => sum + Number(op.duration_min ?? 0), 0);
      const outward = Math.max(minutes(b.departure_at, stop?.arrival_at), previous?.drive_min || 0);
      const returning = Math.max(minutes(leave, b.return_at) + Math.max(0, minutes(stop?.arrival_at, leave) - plannedStop), previous?.drive_back_min || 0);
      if (!Number.isFinite(outward) || !Number.isFinite(returning) || outward <= 0 || returning <= 0 || outward + returning > 44640) throw new Error("Недостаточно данных для оценки длительности. Проверьте дорожные плечи и окна доставки.");
      if (token === generation.current) {
        onSuggest(outward, returning);
        setMessage("Подставлено время с ожиданием, перерывами и сном. Укажите основание, сохраните и повторно проверьте расчёт маршрута.");
      }
    } catch (e) {if (token === generation.current) setMessage(e instanceof Error ? e.message : "Ошибка расчёта");}
    finally {if (token === generation.current) setBusy(false);}
  }
  return <><button disabled={busy || orderBusy || disabled || !zone} type="button" onClick={() => void suggest()}>Подставить время с отдыхом</button>
    <p>Сначала сохраните дорожное время, затем подставьте расчёт с перерывами и сном и проверьте окна доставки.</p>
    {message && <p role="status">{message}</p>}
    <button disabled={busy || orderBusy || disabled || !zone} type="button" title="Сравнить порядок точек без изменения рейса" data-help-id="transport.multiday_order_preview" onClick={() => void suggestOrder()}>Предложить порядок точек</button>
    <p>Для рейса с водителем и двумя–четырьмя точками система сравнит порядок с учётом окон и планового режима сна.</p>
    {orderMessage && <p ref={orderStatus} role="status" style={{scrollMarginBottom:80}}>{orderMessage}</p>}</>;
}
