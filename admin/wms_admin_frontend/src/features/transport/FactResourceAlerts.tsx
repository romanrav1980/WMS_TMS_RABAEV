type Operation = {tt_id: number; driver_id?: number | null; plan_start: string | null; plan_end: string | null; fact_start?: string | null; fact_end?: string | null};
type Vehicle = {vehicle_num: string; operations: Operation[]};
type Plan = {trip: number; vehicle: string; driver: number | null; start: number; end: number};
type Finding = {factTrip: number; planTrip: number; kind: string; resource: string; uncertain: boolean};

const time = (value: string | null | undefined): number => value ? Date.parse(value.replace(" ", "T")) : NaN;

export function factResourceConflicts(rows: Vehicle[]): {findings: Finding[]; incomplete: boolean} {
  const plans = new Map<number, Plan>(), facts: {trip: number; start: number; end: number; uncertain: boolean}[] = [];
  for (const vehicle of rows) for (const op of vehicle.operations) {
    const start = time(op.plan_start), end = time(op.plan_end);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const plan = plans.get(op.tt_id);
      if (plan) {plan.start = Math.min(plan.start, start); plan.end = Math.max(plan.end, end);}
      else plans.set(op.tt_id, {trip: op.tt_id, vehicle: vehicle.vehicle_num || "", driver: op.driver_id || null, start, end});
    }
    const actualStart = time(op.fact_start), actualEnd = time(op.fact_end);
    if (Number.isFinite(actualStart)) facts.push({trip: op.tt_id, start: actualStart, end: Number.isFinite(actualEnd) ? actualEnd : Infinity, uncertain: !Number.isFinite(actualEnd)});
  }
  const findings: Finding[] = [], seen = new Set<string>(); let checks = 0, incomplete = false;
  for (const fact of facts) {
    const source = plans.get(fact.trip); if (!source) continue;
    for (const plan of plans.values()) {
      if (++checks > 100000) {incomplete = true; break;}
      if (plan.trip === source.trip || fact.start >= plan.end || fact.end <= plan.start) continue;
      const kind = source.vehicle && source.vehicle === plan.vehicle ? "машина" : source.driver && source.driver === plan.driver ? "водитель" : "";
      if (!kind) continue;
      const resource = kind === "машина" ? source.vehicle : String(source.driver);
      const key = `${fact.trip}:${plan.trip}:${kind}`;
      if (!seen.has(key)) {seen.add(key); findings.push({factTrip: fact.trip, planTrip: plan.trip, kind, resource, uncertain: fact.uncertain});}
    }
    if (incomplete) break;
  }
  return {findings, incomplete};
}

export function FactResourceAlerts({rows, onOpen}: {rows: Vehicle[]; onOpen?: (trip: number) => void}) {
  const {findings, incomplete} = factResourceConflicts(rows);
  if (!findings.length && !incomplete) return null;
  return <div className="driver-occupancy-conflict" role="alert">
    <strong>Факт и план ресурса: требуется решение диспетчера</strong>
    <p>Проверьте рейсы и скорректируйте будущий план. Открытый факт показывает возможное пересечение, пока окончание операции не зафиксировано. Показаны только доступные рейсы загруженного периода.</p>
    <ul>{findings.slice(0, 30).map(item => <li key={`${item.factTrip}:${item.planTrip}:${item.kind}`}>
      {item.uncertain ? "Возможное пересечение" : "Пересечение"}: {item.kind} {item.resource}, факт рейса {item.factTrip} и план рейса {item.planTrip}. {onOpen && <><button type="button" onClick={() => onOpen(item.factTrip)}>Открыть факт</button> <button type="button" onClick={() => onOpen(item.planTrip)}>Открыть план</button></>}
    </li>)}</ul>
    {(incomplete || findings.length > 30) && <p>Показаны не все совпадения: сузьте период или поиск и повторите проверку.</p>}
  </div>;
}
