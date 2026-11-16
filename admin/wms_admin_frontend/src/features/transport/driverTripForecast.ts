type Operation = {plan_end: string | null; fact_end: string | null; fact_start?: string | null};

export function hasInvalidFinishFact(operations: Operation[], now: number): boolean {
  return operations.some(op => op.fact_end && (!Number.isFinite(Date.parse(op.fact_end.replace(" ", "T"))) || Date.parse(op.fact_end.replace(" ", "T")) > now));
}

/** A simple planning projection, never a confirmed driver position or actual completion. */
export function driverTripForecast(operations: Operation[], now = Date.now()): {finish: number; delay: number} | null {
  if (!operations.length || operations.some(op => !op.plan_end || !Number.isFinite(Date.parse(op.plan_end.replace(" ", "T"))))) return null;
  if (hasInvalidFinishFact(operations, now)) return null;
  const facts = operations.filter(op => op.fact_end && Number.isFinite(Date.parse(op.fact_end.replace(" ", "T"))))
    .sort((a, b) => Date.parse(b.fact_end!.replace(" ", "T")) - Date.parse(a.fact_end!.replace(" ", "T")));
  const ongoing = operations.filter(op => op.fact_start && !op.fact_end && Number.isFinite(Date.parse(op.fact_start.replace(" ", "T"))) && Date.parse(op.fact_start.replace(" ", "T")) <= now);
  if (!facts.length && !ongoing.length) return null;
  const last = facts[0], completedDelay = last ? Math.round((Date.parse(last.fact_end!.replace(" ", "T")) - Date.parse(last.plan_end!.replace(" ", "T"))) / 60000) : 0;
  const delay = Math.max(0, completedDelay, ...ongoing.map(op => Math.floor((now - Date.parse(op.plan_end!.replace(" ", "T"))) / 60000)));
  const finish = Math.max(...operations.map(op => Date.parse(op.plan_end!.replace(" ", "T")))) + delay * 60000;
  return {finish, delay};
}
