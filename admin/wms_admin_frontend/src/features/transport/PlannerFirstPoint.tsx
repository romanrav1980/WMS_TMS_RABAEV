import { useEffect, useRef, useState } from "react";

type Handoff = { number: string; numbers: string[]; warehouse: string; valid: boolean } | null;
export function usePlannerFirstPoint(orders: Array<{ ST_NUMBER: string; WARE_ID: number }>, warehouse: number | null, ready: boolean, setSelection: (value: Set<string>) => void) {
  const [handoff, setHandoff] = useState<Handoff>(() => {
    const params = new URLSearchParams(window.location.search), numbers = params.getAll("st"), id = params.get("warehouse") || "";
    if (!numbers.length) return null;
    const valid = numbers.length <= 50 && new Set(numbers).size === numbers.length && numbers.every(number => number.length > 0 && number.length <= 100) && /^[1-9]\d{0,9}$/.test(id);
    return { number: numbers[0], numbers, warehouse: valid ? id : "", valid };
  });
  const handled = useRef(false);
  const found = !!handoff?.valid && !!warehouse && String(warehouse) === handoff.warehouse && handoff.numbers.every(number => orders.some(order => order.ST_NUMBER === number && order.WARE_ID === warehouse));
  useEffect(() => {
    if (handoff && ready && !found) handled.current = false;
    if (!handoff || !ready || !found || handled.current) return;
    handled.current = true;
    setSelection(new Set(handoff.numbers));
  }, [handoff, ready, found, setSelection]);
  return { handoff, found, clear: () => { const url = new URL(window.location.href); url.searchParams.delete("st"); url.searchParams.delete("warehouse"); window.history.replaceState(null, "", url); setHandoff(null); setSelection(new Set()); } };
}

export function FirstPointNotice({ number, count, found, valid, clear }: { number: string; count: number; found: boolean; valid: boolean; clear: () => void }) {
  return <div role="status" className="planner-hint">Первая заявка: {number}. {count > 1 && `Всего передано: ${count}. `}{!valid ? "Некорректный набор заявок или склад; отмените выбор и повторите передачу." : found ? "Все переданные заявки найдены на выбранном складе." : "Выберите предложенный склад и дождитесь проверки всех заявок."} Точка погрузки и порядок маршрута из карты не переданы; проверьте точку склада и рассчитанный маршрут. <button type="button" onClick={clear} title="Отменить выбор переданных заявок">Отменить выбор</button></div>;
}
