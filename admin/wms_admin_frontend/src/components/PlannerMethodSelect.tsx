export type PlannerSolver = "auto" | "cluster" | "savings" | "attention_model";
export type PlannerRoadSource = "auto" | "osrm" | "valhalla";

export function PlannerMethodSelect({ solver, source, onSolver, onSource }: {
  solver: PlannerSolver; source: PlannerRoadSource;
  onSolver: (value: PlannerSolver) => void; onSource: (value: PlannerRoadSource) => void;
}) {
  return <>
    <div className="dispatch-fp-label">Решатель</div>
    <select className="dispatch-fp-select" value={solver} onChange={e => onSolver(e.target.value as PlannerSolver)}>
      <option value="auto">auto (OR-Tools / CW)</option><option value="cluster">cluster (DBSCAN)</option>
      <option value="savings">savings (Clarke-Wright)</option><option value="attention_model">🤖 AI (Attention Model)</option>
    </select>
    <label className="dispatch-fp-label" htmlFor="planner-road-source">Источник расстояний</label>
    <select id="planner-road-source" className="dispatch-fp-select" value={source} onChange={e => onSource(e.target.value as PlannerRoadSource)}>
      <option value="auto">Авто (для СНС — дорожный сервис)</option>
      <option value="osrm">OSRM — дорожный расчёт</option><option value="valhalla">Valhalla — дорожный расчёт</option>
    </select>
    {source !== "auto" && <div className="planner-hint">Для дорожного расчёта нужен настроенный склад и решатель auto.</div>}
  </>;
}
