import type { ReactNode } from "react";

export function QuantityOrigin({ value, origin }: { value: ReactNode; origin?: string | null }) {
  if (origin === "STALE_UNVERIFIED" || origin === "UNREGISTERED") return <span title="Происхождение показателя требует повторной проверки" aria-label={`${String(value)}; происхождение требует повторной проверки`}>?{value}</span>;
  if (origin === "STALE_UNVERIFIED" || origin === "UNREGISTERED") return <span title="Происхождение показателя требует повторной проверки" aria-label={`${String(value)}; происхождение требует повторной проверки`}>?{value}</span>;
  if (origin === "MISSING_SOURCE") return <span title="В исходной выгрузке количество коробов отсутствует; единица в базе — техническая заглушка">нет данных</span>;
  if (origin?.startsWith("ESTIMATED")) {
    const title = origin === "ESTIMATED_GLOBAL_MEDIAN" || origin === "ESTIMATED_GLOBAL_MEDIAN_BOXES" ? "Оценка по общей выборке табачных заказов, не подтверждено; проверьте перед выполнением" : origin === "ESTIMATED_WITH_MISSING_BOXES"
      ? "Расчёт по коэффициенту категории и технической заглушке 1 короб; исходное число коробов неизвестно, значение ненадёжно"
      : "Расчёт по среднему коэффициенту категории, не фактическое измерение";
    return <span title={title} aria-label={`${String(value)}; ${title}`}>≈{value}</span>;
  }
  return <span title={origin === "NOT_MARKED_ESTIMATED" ? "В примечании выгрузки нет отметки о расчёте; фактическое измерение отдельно не подтверждено" : undefined}>{value}</span>;
}
