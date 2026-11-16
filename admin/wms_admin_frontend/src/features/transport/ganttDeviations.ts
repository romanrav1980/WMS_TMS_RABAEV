type TimedOperation = { fact_start: string | null; fact_end: string | null; plan_end: string | null; delta_min: number | null };

export function ganttDeviationColor(delta: number | null): string {
  return delta === null ? "#e2e8f0" : Math.abs(delta) <= 15 ? "#16a34a" : Math.abs(delta) <= 60 ? "#d97706" : "#dc2626";
}

/** Completed facts use the server delta; an ongoing fact may already exceed its plan. */
export function ganttDeviations<T extends TimedOperation>(rows: Array<{ vehicle_num: string; operations: T[] }>, day: string, today: string, now: Date) {
  const result: Array<{ vehicle_num: string; op: T; delta: number; ongoing: boolean }> = [];
  for (const row of rows) for (const op of row.operations) {
    if (op.delta_min != null && op.delta_min !== 0) result.push({ vehicle_num: row.vehicle_num, op, delta: op.delta_min, ongoing: false });
    else if (day === today && op.fact_start && !op.fact_end && op.plan_end) {
      const started = new Date(op.fact_start.replace(" ", "T")).getTime();
      const plannedEnd = new Date(op.plan_end.replace(" ", "T")).getTime();
      const delta = Math.floor((now.getTime() - plannedEnd) / 60000);
      if (Number.isFinite(started) && started <= now.getTime() && Number.isFinite(delta) && delta > 0)
        result.push({ vehicle_num: row.vehicle_num, op, delta, ongoing: true });
    }
  }
  return result.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}
