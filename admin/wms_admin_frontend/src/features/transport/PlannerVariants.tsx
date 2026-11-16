import { useEffect, useState } from "react";

type Plan = {
  plan_id: number | null; routes: unknown[]; unassigned_sts: string[]; total_km: number;
  fleet_utilization_pct: number; tw_violations: number; solver_used: string;
  explain?: { routing?: { used_provider?: string; fallback_used?: boolean }; solver?: { requested_solver?: string } } | null;
};

export function PlannerApplyStatus({ done, pending, onResolve }: { done: {tasks_created: number} | null; pending: {plan_id: number; shipment_date: string} | null; onResolve: () => void }) {
  if (done) return <div className="planner-apply-done">✅ Создано рейсов: {done.tasks_created}</div>;
  if (!pending) return null;
  return <div className="planner-apply-done planner-apply-warn">⚠ Применение плана #{pending.plan_id} (на {pending.shipment_date}) не подтверждено. Проверьте список рейсов. <button className="dispatch-cancel-edit-btn" onClick={onResolve}>Сверено</button></div>;
}

/** Compare only actual persisted server results from the same planning scope. */
export function PlannerVariants<T extends Plan>({ plan, disabled, onSelect }: {
  plan: T | null; disabled: boolean; onSelect: (plan: T) => void;
}) {
  const [variants, setVariants] = useState<T[]>([]);
  useEffect(() => {
    if (!plan?.plan_id) return;
    setVariants(previous => previous.some(item => item.plan_id === plan.plan_id) ? previous : [...previous, plan]);
  }, [plan]);
  if (!variants.length) return null;
  return <section aria-label="Сравнение вариантов" style={{ margin: "12px 0", borderTop: "1px solid #ccd8e6", paddingTop: 8 }}>
    <b>Варианты расчёта</b>
    <p className="planner-hint">Повторите расчёт с другим решателем для сравнения. Показаны результаты сервера; дорожные данные зависят от источника расчёта.</p>
    {variants.map((item, i) => <div key={item.plan_id} style={{ padding: "8px 0", borderTop: "1px solid #e2e8f0" }}>
      <div><b>Вариант {i + 1}</b> · запрошен {item.explain?.solver?.requested_solver || "не указан"}, использован {item.solver_used} · {item.plan_id === plan?.plan_id ? "выбран" : "сохранён"}</div>
      <div className="planner-hint">{item.routes.length} рейсов · {item.unassigned_sts.length} без рейса · {item.tw_violations} нарушений окон</div>
      <div className="planner-hint">{item.total_km.toFixed(0)} км · загрузка {item.fleet_utilization_pct.toFixed(1)}% · источник: {item.explain?.routing?.used_provider || "не указан"}{item.explain?.routing?.fallback_used ? " (расчётный)" : ""}</div>
      <button type="button" disabled={disabled || item.plan_id === plan?.plan_id} onClick={() => onSelect(item)} title="Показать сохранённый результат расчёта на карте">Выбрать вариант</button>
    </div>)}
  </section>;
}
