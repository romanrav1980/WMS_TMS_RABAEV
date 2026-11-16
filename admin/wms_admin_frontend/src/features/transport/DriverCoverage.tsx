type Trip = { DELETED: number | null; CONDITION: string | null; VODITEL_ID: number | null };

export function DriverCoverage({ tasks }: { tasks: Trip[] }) {
  const count = tasks.filter(t => !t.DELETED && t.CONDITION !== "Отгружен" && t.CONDITION !== "Отменён" && !t.VODITEL_ID).length;
  return <><span className="dispatch-ds-sep">·</span><span className="dispatch-ds-item" title="Активные рейсы из загруженного списка без назначенного водителя">
    <span className="dispatch-ds-label">Без водителя</span><span className="dispatch-ds-value">{count}</span>
  </span></>;
}
