const reasons: Record<string, string> = {
  PLAN_VEHICLE_VOLUME_REQUIRED: "Укажите полезный объём машины в карточке транспорта.",
  PLAN_DECLARED_VOLUME_REQUIRED: "Укажите объём всех заявок в рейсе.",
  PLAN_VOLUME_CAPACITY_EXCEEDED: "Общий объём заявок превышает полезный объём машины.",
  PLAN_DECLARED_WEIGHT_REQUIRED: "Укажите массу всех заявок в рейсе.",
  PLAN_WEIGHT_CAPACITY_EXCEEDED: "Общая масса заявок превышает грузоподъёмность машины.",
  PLAN_ACTIVE_VEHICLE_CAPACITY_REQUIRED: "Проверьте состояние машины, тип транспорта и её грузоподъёмность.",
  PLAN_VEHICLE_PALLET_CAPACITY_REQUIRED: "Для обычных паллет укажите паллетную вместимость машины.",
  PLAN_PALLET_CAPACITY_EXCEEDED: "Число обычных паллет превышает вместимость машины.",
};

const permissions: Record<string, string> = {
  transport_dispatch_view: "просмотр транспорта",
  transport_dispatch_edit: "изменение рейсов",
};

export function capacityMessage(error: unknown): string {
  const raw=String(error);
  const permission = /403\b.*Permission required: (\w+)/.exec(raw)?.[1];
  if (permission) return `Нет права «${permissions[permission] ?? permission}» для этого действия. Обратитесь к администратору.`;
  return Object.entries(reasons).find(([code]) => raw.includes(code))?.[1] || raw;
}
