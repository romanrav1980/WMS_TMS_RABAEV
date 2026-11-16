import { adminAuthorization } from "../api";
import { PlannerPreflight, PlannerMapHint } from "./PlannerPreflight";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AttributionControl, CircleMarker, FeatureGroup, MapContainer,
  Polygon, Polyline, Popup, TileLayer, useMap,
} from "react-leaflet";
import { EditControl } from "react-leaflet-draw";
import type { LatLngExpression } from "leaflet";
import { PlannerAnalyticsTab } from "./PlannerAnalyticsTab";
import { applyPlan, readApplyPending, resolveApplyPending, startSolveAsync, cancelSolve, waitJobResult, streamJob } from "../features/transport";
import { capacityMessage, VolumeSource, groupPlannerMapOrders, plannerPolygonContains, PlannerApplyStatus, PlannerDepot, PlannerWarehouseSearch, PlannerVariants, ProposalApply, QuantityOrigin, DateOrigin, SnsOrderTime, readProposalPending, SnsMapNotice, SnsEvidenceNotes, SnsVrpDemo, usePlannerMapData, usePlannerOrders, usePlannerFirstPoint, FirstPointNotice } from "../features/transport";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type PlannerOrder = {
  ST_NUMBER: string;
  ADDR: string | null;
  REGION: string | null;
  RAION: string | null;
  LAT: number | null;
  LON: number | null;
  PALLETS_COUNT: number;
  WEIGHT_KG: number | null; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null; BOXES_ORIGIN?: string | null;
  VOLUME_M3: number | null;
  WARE_ID: number;
  TRANSPORT_TYPE: string | null;
  NEEDS_HYDRO_BOARD: number;
  MAX_VEHICLE_TONS: number;
  TW_STRICT: number;
  VERIFY_PERC: number | null;
  STDATE: string | null; DATE_ORIGIN?: string | null; ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; ORDER_EXPECTED_TIME_SOURCE?: string | null; TIME_WINDOW_ORIGIN?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null;
};

type RoutingStatus = {
  provider: string;
  provider_available: boolean;
  total_addresses: number;
  geocoded_count: number;
  ungeocoded_count: number;
};

type TransportType = {
  TRANSPORTTYPE: string;
  NAME: string | null;
};

import { PlannerSchedule, PlannerStopTime, reorderPlannerStop, transferPlannerStop, type VrpRouteItem } from "./PlannerSchedule";
import { PlannerMethodSelect } from "./PlannerMethodSelect";
import { UnassignedMultidayPreview, PlannerStats } from "../features/transport";

type ExplainStep = {
  code: string;
  status: "pending" | "running" | "done" | "warning" | "error" | "skipped";
  label: string;
  message: string;
  elapsed_ms?: number | null;
};

type ExplainWarning = {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
  action?: string | null;
};

type VrpExplain = {
  input?: {
    plan_date?: string;
    orders_total?: number;
    orders_with_coords?: number;
    orders_skipped_no_coords?: number;
    ware_ids?: number[];
    transport_type?: string | null;
  };
  routing?: {
    requested_source?: string;
    active_provider?: string;
    used_provider?: string;
    fallback_used?: boolean;
    road_required?: boolean;
    matrix_pairs?: number;
    matrix_age_min?: number | null;
  };
  solver?: {
    requested_solver?: string;
    used_solver?: string;
    time_limit_s?: number;
    solve_time_ms?: number;
  };
  constraints?: Record<string, boolean | number | string | null>;
  fleet?: {
    vehicles_total?: number;
    vehicles_used?: number;
    target_routes_per_vehicle?: number;
    target_daily_routes?: number;
    planned_routes?: number;
    avg_utilization_pct?: number;
    min_utilization_pct?: number;
    max_utilization_pct?: number;
    low_utilization_routes?: number;
    over_capacity_routes?: number;
  };
  steps?: ExplainStep[];
  warnings?: ExplainWarning[];
};

type VrpPlan = {
  plan_id: number | null;
  routes: VrpRouteItem[];
  unassigned_sts: string[];
  total_km: number;
  fleet_utilization_pct: number;
  tw_violations: number;
  score: number;
  solver_used: string;
  solve_time_ms: number;
  explain?: VrpExplain | null;
};

type PlanTemplate = {
  plan_id: number;
  plan_date: string;
  score: number;
  jaccard: number;
  routes_count: number;
  matched_sts: number;
  total_current_sts: number;
};

// Cluster (grouped by RAION)
type OrderCluster = {
  raion: string;
  orders: PlannerOrder[];
  centroid: [number, number];
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8088";

function apiHeaders(): HeadersInit {
  return { Authorization: adminAuthorization(), "Content-Type": "application/json" };
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { headers: apiHeaders(), ...options });
  if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
  return res.json() as Promise<T>;
}

function todayIso(): string { return new Date().toISOString().slice(0, 10); }
function fmtDate(s: string | null): string { return s ? s.slice(0, 10) : "—"; }

// ---------------------------------------------------------------------------
// Color palettes
// ---------------------------------------------------------------------------

const WARE_COLORS: Record<number, string> = {
  5:    "#3b82f6",
  6:    "#22c55e",
  7:    "#f59e0b",
  9201: "#a855f7",
  9202: "#ef4444",
  9203: "#06b6d4",
};

const ROUTE_COLORS = [
  "#e11d48", "#2563eb", "#16a34a", "#d97706",
  "#7c3aed", "#0891b2", "#be185d", "#15803d",
];

// Cluster polygon colours (semi-transparent)
const CLUSTER_BG_COLORS = [
  "rgba(59,130,246,.12)", "rgba(34,197,94,.12)", "rgba(245,158,11,.12)",
  "rgba(168,85,247,.12)", "rgba(239,68,68,.12)", "rgba(6,182,212,.12)",
];

function wareColor(wareId: number): string { return WARE_COLORS[wareId] ?? "#94a3b8"; }
function routeColor(idx: number): string { return ROUTE_COLORS[idx % ROUTE_COLORS.length]; }
function markerRadius(pallets: number): number { return Math.max(6, Math.min(22, 5 + pallets * 1.4)); }
function fmtDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}ч ${m}м` : `${m}м`;
}

function fmtPct(value: number | undefined | null): string {
  return `${Number(value || 0).toFixed(1)}%`;
}

function explainStatusLabel(status: ExplainStep["status"]): string {
  return ({
    pending: "Ожидает",
    running: "В работе",
    done: "Готово",
    warning: "Внимание",
    error: "Ошибка",
    skipped: "Пропущено",
  })[status];
}

function buildFallbackExplain(
  plan: VrpPlan | null,
  orders: PlannerOrder[],
  status: RoutingStatus | null,
  filterDate: string,
  solverMode: string,
): VrpExplain | null {
  if (!plan) return null;
  const withCoords = orders.filter(o => o.LAT != null && o.LON != null).length;
  const routeUtils = plan.routes.map(r => r.utilization_pct);
  return {
    input: {
      plan_date: filterDate,
      orders_total: orders.length,
      orders_with_coords: withCoords,
      orders_skipped_no_coords: Math.max(0, orders.length - withCoords),
      transport_type: null,
      ware_ids: [],
    },
    routing: {
      requested_source: "auto",
      active_provider: status?.provider,
      used_provider: status?.provider,
      fallback_used: false,
      matrix_pairs: 0,
      matrix_age_min: null,
    },
    solver: {
      requested_solver: solverMode,
      used_solver: plan.solver_used,
      time_limit_s: 60,
      solve_time_ms: plan.solve_time_ms,
    },
    constraints: {
      capacity_pallets: true,
      capacity_weight: false,
      time_windows: true,
      vehicle_type: true,
      hydro_board: true,
    },
    fleet: {
      vehicles_total: plan.routes.length,
      vehicles_used: plan.routes.length,
      target_routes_per_vehicle: 4,
      target_daily_routes: plan.routes.length * 4,
      planned_routes: plan.routes.length,
      avg_utilization_pct: plan.fleet_utilization_pct,
      min_utilization_pct: routeUtils.length ? Math.min(...routeUtils) : 0,
      max_utilization_pct: routeUtils.length ? Math.max(...routeUtils) : 0,
      low_utilization_routes: routeUtils.filter(v => v < 60).length,
      over_capacity_routes: routeUtils.filter(v => v > 100).length,
    },
    steps: [
      { code: "orders_loaded", status: "done", label: "Заявки загружены", message: `Найдено ${orders.length} СТ, ${withCoords} с координатами` },
      { code: "optimization_done", status: "done", label: "Оптимизация завершена", message: `Построено ${plan.routes.length} рейсов, без рейса ${plan.unassigned_sts.length} СТ` },
    ],
    warnings: plan.unassigned_sts.length
      ? [{ code: "unassigned_sts", severity: "warning", message: `${plan.unassigned_sts.length} СТ не назначены в рейсы`, action: "Проверить ограничения" }]
      : [],
  };
}

function buildExplainReport(plan: VrpPlan | null, explain: VrpExplain | null): string {
  if (!plan || !explain) return "";
  const lines = [
    "Детали расчета MAP/VRP",
    `Дата: ${explain.input?.plan_date || "—"}`,
    `Заявок: ${explain.input?.orders_total ?? 0}, с координатами: ${explain.input?.orders_with_coords ?? 0}`,
    `Рейсов: ${plan.routes.length}, без рейса: ${plan.unassigned_sts.length}`,
    `Пробег: ${plan.total_km.toFixed(1)} км, загрузка: ${plan.fleet_utilization_pct.toFixed(1)}%`,
    `Provider: ${explain.routing?.used_provider || "—"}, solver: ${plan.solver_used}`,
    `Score: ${plan.score.toFixed(1)}, расчет: ${plan.solve_time_ms} мс`,
    "",
    "Ход расчета:",
    ...(explain.steps || []).map(s => `- ${explainStatusLabel(s.status)}: ${s.label} — ${s.message}`),
  ];
  const warnings = explain.warnings || [];
  if (warnings.length) {
    lines.push("", "Предупреждения:", ...warnings.map(w => `- ${w.message}${w.action ? ` (${w.action})` : ""}`));
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildClusters(orders: PlannerOrder[]): OrderCluster[] {
  const map = new Map<string, PlannerOrder[]>();
  for (const o of orders) {
    const raion = o.RAION || "(без района)";
    if (!map.has(raion)) map.set(raion, []);
    map.get(raion)!.push(o);
  }
  const result: OrderCluster[] = [];
  map.forEach((ords, raion) => {
    if (ords.length < 2) return;
    const lat = ords.reduce((s, o) => s + (o.LAT || 0), 0) / ords.length;
    const lon = ords.reduce((s, o) => s + (o.LON || 0), 0) / ords.length;
    result.push({ raion, orders: ords, centroid: [lat, lon] });
  });
  return result;
}

// ---------------------------------------------------------------------------
// MapBoundsAdjuster
// ---------------------------------------------------------------------------

function MapBoundsAdjuster({ orders }: { orders: PlannerOrder[] }) {
  const map = useMap();
  useEffect(() => {
    const pts = orders.filter(o => o.LAT && o.LON).map(o => [o.LAT!, o.LON!] as [number, number]);
    if (pts.length === 0) return;
    try { map.fitBounds(pts, { padding: [30, 30], maxZoom: 12 }); } catch { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders.length]);
  return null;
}

function TransportPlannerExplainDrawer({
  open,
  onClose,
  plan,
  explain,
  solving,
  solveError,
  matrixMessage,
  onCopy,
}: {
  open: boolean;
  onClose: () => void;
  plan: VrpPlan | null;
  explain: VrpExplain | null;
  solving: boolean;
  solveError: string | null;
  matrixMessage: string | null;
  onCopy: () => void;
}) {
  if (!open) return null;
  const warnings = explain?.warnings || [];
  const steps = explain?.steps || [];
  const fleet = explain?.fleet;
  const routing = explain?.routing;
  const solver = explain?.solver;
  const input = explain?.input;
  const statusLabel = solveError ? "Ошибка" : solving ? "Идет расчет" : plan ? "Готово" : "Нет плана";
  const targetRoutes = fleet?.target_daily_routes || 0;
  const plannedRoutes = fleet?.planned_routes || plan?.routes.length || 0;

  return (
    <aside className="planner-explain-drawer" aria-label="Детали расчета">
      <div className="planner-explain-header">
        <div>
          <h2>Детали расчета</h2>
          <span className={`planner-explain-status ${solveError ? "error" : solving ? "running" : "done"}`}>
            {statusLabel}
          </span>
        </div>
        <button className="planner-explain-close" onClick={onClose} title="Закрыть">×</button>
      </div>

      {solveError && (
        <div className="planner-explain-alert error">
          <b>Расчет остановлен</b>
          <span>{solveError}</span>
          <small>Проверьте причину и параметры расчёта.</small>
        </div>
      )}

      {matrixMessage && (
        <div className="planner-explain-alert info">
          <b>Матрица расстояний</b>
          <span>{matrixMessage}</span>
        </div>
      )}

      <section className="planner-explain-section">
        <h3>Обзор</h3>
        <div className="planner-explain-grid">
          <span>Дата</span><b>{input?.plan_date || "—"}</b>
          <span>Заявок</span><b>{input?.orders_total ?? "—"}</b>
          <span>С координатами</span><b>{input?.orders_with_coords ?? "—"}</b>
          <span>Рейсов</span><b>{plan?.routes.length ?? 0}</b>
          <span>Без рейса</span><b className={(plan?.unassigned_sts.length || 0) > 0 ? "warn" : ""}>{plan?.unassigned_sts.length ?? 0}</b>
          <span>Пробег</span><b>{plan ? `${plan.total_km.toFixed(0)} км` : "—"}</b>
          <span>Загрузка</span><b>{plan ? fmtPct(plan.fleet_utilization_pct) : "—"}</b>
          <span>Окна</span><b className={(plan?.tw_violations || 0) > 0 ? "warn" : ""}>{plan?.tw_violations ?? 0}</b>
          <span>Score</span><b>{plan ? plan.score.toFixed(1) : "—"}</b>
          <span>Расчет</span><b>{plan ? `${plan.solve_time_ms} мс` : "—"}</b>
        </div>
      </section>

      <section className="planner-explain-section">
        <h3>Параметры</h3>
        <div className="planner-explain-grid">
          <span>Provider</span><b>{routing?.used_provider || routing?.active_provider || "—"}</b>
          <span>Запрошен</span><b>{routing?.requested_source || "—"}</b>
          <span>Fallback</span><b className={routing?.fallback_used ? "warn" : ""}>{routing?.fallback_used ? "да" : "нет"}</b>
          <span>Пар матрицы</span><b>{routing?.matrix_pairs ?? "—"}</b>
          <span>Решатель</span><b>{solver?.used_solver || plan?.solver_used || "—"}</b>
          <span>Режим</span><b>{solver?.requested_solver || "—"}</b>
          <span>Лимит</span><b>{solver?.time_limit_s ? `${solver.time_limit_s} с` : "—"}</b>
          <span>Окна</span><b>{explain?.constraints?.fallback_time_windows ? "часть fallback" : "Oracle/fallback"}</b>
        </div>
      </section>

      <section className="planner-explain-section">
        <h3>Ход расчета</h3>
        <div className="planner-step-list">
          {steps.length === 0 && <div className="planner-explain-empty">Расчет еще не запускался.</div>}
          {steps.map(step => (
            <div key={`${step.code}-${step.label}`} className={`planner-step ${step.status}`}>
              <span>{explainStatusLabel(step.status)}</span>
              <b>{step.label}</b>
              <small>{step.message}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="planner-explain-section">
        <h3>Загрузка автомобилей</h3>
        <div className="planner-explain-grid">
          <span>Машин всего</span><b>{fleet?.vehicles_total ?? "—"}</b>
          <span>Использовано</span><b>{fleet?.vehicles_used ?? "—"}</b>
          <span>Цель 4 рейса/маш.</span><b>{targetRoutes || "—"}</b>
          <span>План требует</span><b className={plannedRoutes > targetRoutes && targetRoutes > 0 ? "warn" : ""}>{plannedRoutes || "—"}</b>
          <span>Средняя</span><b>{fmtPct(fleet?.avg_utilization_pct ?? plan?.fleet_utilization_pct)}</b>
          <span>Минимум</span><b>{fmtPct(fleet?.min_utilization_pct)}</b>
          <span>Максимум</span><b>{fmtPct(fleet?.max_utilization_pct)}</b>
          <span>Низкая загрузка</span><b className={(fleet?.low_utilization_routes || 0) > 0 ? "warn" : ""}>{fleet?.low_utilization_routes ?? 0}</b>
          <span>Перегруз</span><b className={(fleet?.over_capacity_routes || 0) > 0 ? "error" : ""}>{fleet?.over_capacity_routes ?? 0}</b>
        </div>
        <div className="planner-car-list">
          {(plan?.routes || []).slice(0, 150).map(route => (
            <div key={`${route.vehicle_id}-${route.vehicle_num}`} className="planner-car-row">
              <div>
                <b>{route.vehicle_num}</b>
                <span>{route.vehicle_type || "тип не задан"} · {route.stops.length} адресов</span>
              </div>
              <div className="planner-car-load">
                <span>{route.stops.some(s => !s.st_number.startsWith("SNSD-")) ? `${route.total_pallets}/${route.max_pallets} пал · ` : ""}{route.total_kg} кг · {route.total_volume_m3 == null ? "объём не подтверждён" : `${route.total_volume_m3.toFixed(2)} / ${route.max_volume_m3 ?? "—"} м³`}<VolumeSource source={route.volume_source} value={route.max_volume_m3} /></span>
                <i><em style={{ width: !route.capacity_status || route.capacity_status === "unknown" ? "0%" : `${Math.min(100, route.utilization_pct)}%` }} /></i>
                <strong className={route.utilization_pct > 100 ? "error" : route.utilization_pct < 60 ? "warn" : ""}>
                  {!route.capacity_status || route.capacity_status === "unknown" ? "Не подтверждено" : `${route.capacity_status === "training" ? "Учебная оценка: " : ""}${route.utilization_pct.toFixed(0)}%`}
                </strong>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="planner-explain-section">
        <h3>Предупреждения</h3>
        {warnings.length === 0 ? (
          <div className="planner-explain-empty">Критичных предупреждений нет.</div>
        ) : (
          <div className="planner-warning-list">
            {warnings.map(w => (
              <div key={`${w.code}-${w.message}`} className={`planner-warning ${w.severity}`}>
                <b>{w.message}</b>
                {w.action && <span>{w.action}</span>}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="planner-explain-actions">
        <button onClick={onCopy} disabled={!plan}>Скопировать отчет</button>
        <button onClick={onClose}>Открыть план на карте</button>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function TransportPlannerPage({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<RoutingStatus | null>(null);
  const [transportTypes, setTransportTypes] = useState<TransportType[]>([]);
  // Filters
  const [filterDate, setFilterDate] = useState(() => { const value = new URLSearchParams(window.location.search).get("date") || ""; return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`)) ? value : todayIso(); });
  const [trTypeFilter, setTrTypeFilter] = useState("");
  const [solverMode, setSolverMode] = useState<"auto" | "cluster" | "savings" | "attention_model">("auto");
  const [roadSource, setRoadSource] = useState<"auto" | "osrm" | "valhalla">("auto");
  // Map layers
  const [showClusters, setShowClusters] = useState(false);
  // Selected marker & polygon selection
  const [selectedSt, setSelectedSt] = useState<PlannerOrder | null>(null);
  const [polygonSelection, setPolygonSelection] = useState<Set<string>>(new Set());
  const [plannerWarehouse, setPlannerWarehouse] = useState<number | null>(null); const [warehouseChosen, setWarehouseChosen] = useState(false);
  const [depotReady, setDepotReady] = useState(false);
  const onOrdersLoaded = useCallback(() => setPolygonSelection(new Set()), []);
  const { orders, loading, error, setError, loadOrders } = usePlannerOrders<PlannerOrder>(filterDate, trTypeFilter, plannerWarehouse, onOrdersLoaded, warehouseChosen);
  // VRP plan state
  const [plan, setPlan] = useState<VrpPlan | null>(null);
  const [planShipmentDate, setPlanShipmentDate] = useState<string | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [solveElapsed, setSolveElapsed] = useState(0);
  const solveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [explainOpen, setExplainOpen] = useState(false);
  const [matrixMessage, setMatrixMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // Apply plan state
  const [applying, setApplying] = useState(false);
  const [applyDone, setApplyDone] = useState<{ tasks_created: number } | null>(null);
  const [applyPending, setApplyPending] = useState<{ plan_id: number; shipment_date: string } | null>(null);
  useEffect(() => { setApplyPending(readApplyPending()); }, []);
  // Templates
  const [templates, setTemplates] = useState<PlanTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  // Tab: 'map' | 'analytics'
  const [activeTab, setActiveTab] = useState<"map" | "analytics">("map");
  // Sprint 111 — GPS live positions
  const [vehiclePositions, setVehiclePositions] = useState<{vehicle_id:number;num_plat:string;lat:number;lon:number;speed_kmh:number;last_seen:string}[]>([]);
  useEffect(() => {
    const loadPositions = () =>
      apiFetch<typeof vehiclePositions>("/api/admin/transport/vehicles/positions")
        .then(setVehiclePositions).catch(() => {});
    loadPositions();
    const timer = setInterval(loadPositions, 30000);
    return () => clearInterval(timer);
  }, []); // eslint-disable-line
  // Drag-and-drop editing of plan routes (Sprint 24)
  const [localRoutes, setLocalRoutes] = useState<VrpRouteItem[] | null>(null);
  const [expandedRouteIdx, setExpandedRouteIdx] = useState<number | null>(null);
  const dragSrc = useRef<{ routeIdx: number; stopIdx: number } | null>(null);
  const { hasSns, hiddenSns, visibleOrders, noCoords, placeFor, sourceFor, evidenceFor, inferredCount, matrixBlocked, proofReady } = usePlannerMapData(orders, plannerWarehouse, warehouseChosen, filterDate);
  const plannerWarehouses = [...new Set(visibleOrders.map(o => o.WARE_ID).filter(id => id > 0))].sort((a, b) => a - b);
  const firstPoint = usePlannerFirstPoint(visibleOrders, plannerWarehouse, warehouseChosen && proofReady && !loading, setPolygonSelection); const scopedOrders = visibleOrders.filter(o => o.WARE_ID === plannerWarehouse && (polygonSelection.size ? polygonSelection.has(o.ST_NUMBER) : !firstPoint.handoff));
  const clusters = buildClusters(visibleOrders);
  useEffect(() => {
    apiFetch<RoutingStatus>("/api/admin/transport/routing/status")
      .then(setStatus).catch(() => setStatus(null));
    apiFetch<TransportType[]>("/api/admin/transport/types")
      .then(setTransportTypes).catch(() => setTransportTypes([]));
  }, []);
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const data = await apiFetch<PlanTemplate[]>(
        `/api/admin/transport/planner/templates?plan_date=${filterDate}&lookback_days=90&min_jaccard=0.5`,
      );
      setTemplates(data);
    } catch {
      setTemplates([]);
    } finally { setLoadingTemplates(false); }
  }, [filterDate]);

  // ---------------------------------------------------------------------------
  // Polygon selection
  // ---------------------------------------------------------------------------

  const handlePolygonCreated = useCallback((e: any) => {
    const layer = e.layer;
    const rings = layer?.getLatLngs?.();
    if (!Array.isArray(rings) || !rings.every(Array.isArray)) return;
    const selected = new Set<string>();
    for (const o of visibleOrders) {
      if (o.LAT != null && o.LON != null && plannerPolygonContains({lat: o.LAT, lng: o.LON}, rings)) selected.add(o.ST_NUMBER);
    }
    setPolygonSelection(selected);
  }, [visibleOrders]);

  const handleClusterClick = useCallback((cluster: OrderCluster) => {
    const stNums = new Set(cluster.orders.map(o => o.ST_NUMBER));
    setPolygonSelection(prev => {
      // Toggle: if all selected → deselect, else select all
      const allSelected = cluster.orders.every(o => prev.has(o.ST_NUMBER));
      if (allSelected) {
        const next = new Set(prev);
        stNums.forEach(s => next.delete(s));
        return next;
      }
      return new Set([...prev, ...stNums]);
    });
  }, []);

  // ---------------------------------------------------------------------------
  // VRP solve
  // ---------------------------------------------------------------------------

  // Guard against a stale solve overwriting a newer one (defensive; the button
  // is already disabled while solving, so this is a second line of defense).
  const solveGenRef = useRef(0);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const jobAbortRef = useRef<AbortController | null>(null);

  const handleCancelSolve = useCallback(async () => {
    const jobId = activeJobId;
    if (!jobId) return;
    jobAbortRef.current?.abort();
    setActiveJobId(null);
    setSolving(false);
    if (solveTimerRef.current) clearInterval(solveTimerRef.current);
    try { await cancelSolve(jobId); } catch { /* already cancelled/absent */ }
  }, [activeJobId]);

  const handleSolve = useCallback(async () => {
    const gen = ++solveGenRef.current;
    setSolving(true); setSolveError(null); setPlan(null); setPlanShipmentDate(null); setApplyDone(null);
    setMatrixMessage(null);
    setExplainOpen(true);
    setSolveElapsed(0);
    if (solveTimerRef.current) clearInterval(solveTimerRef.current);
    solveTimerRef.current = setInterval(() => setSolveElapsed(s => s + 1), 1000);
    const request = {
      plan_date: filterDate, ...(plannerWarehouse ? { ware_ids: [plannerWarehouse] } : {}), ...(hasSns ? { st_numbers: scopedOrders.map(o => o.ST_NUMBER).sort() } : polygonSelection.size ? { st_numbers: Array.from(polygonSelection).sort() } : {}),
      transport_type: trTypeFilter || null,
      time_limit_s: 60,
      source: roadSource,
      solver: solverMode,
    };
    const controller = new AbortController();
    jobAbortRef.current = controller;
    try {
      const job = await startSolveAsync(request);
      if (gen !== solveGenRef.current) return;
      setActiveJobId(job.job_id);
      const outcome: { kind: "done" | "cancelled" | "error" } = { kind: "done" };
      let errorDetail = "";
      await streamJob(job.job_id, ev => {
        if (ev.type === "error") { outcome.kind = "error"; errorDetail = String(ev.detail ?? "VRP error"); }
        else if (ev.type === "cancelled") { outcome.kind = "cancelled"; }
      }, controller.signal);
      if (gen !== solveGenRef.current) return;
      if (outcome.kind === "cancelled") {
        setExplainOpen(true); // отмена не загружает другой план и не показывает успех
        return;
      }
      if (outcome.kind === "error") throw new Error(errorDetail);
      const jobRes = await waitJobResult<VrpPlan>(job.job_id, controller.signal);
      if (jobRes.error) throw new Error(jobRes.error);
      if (!jobRes.result || !Array.isArray(jobRes.result.routes)) {
        throw new Error("Сервер не вернул маршруты расчёта по задаче. Повторите расчёт.");
      }
      setPlan(jobRes.result);
      setPlanShipmentDate(request.plan_date);
      setLocalRoutes(JSON.parse(JSON.stringify(jobRes.result.routes)));
      setExpandedRouteIdx(null);
      setExplainOpen(true);
    } catch (e) {
      if (gen !== solveGenRef.current) return;
      if (e instanceof DOMException && e.name === "AbortError") return; // отмена пользователем
      setSolveError(capacityMessage(e));
      setExplainOpen(true);
    } finally {
      if (gen === solveGenRef.current) {
        setSolving(false);
        setActiveJobId(null);
        jobAbortRef.current = null;
        if (solveTimerRef.current) clearInterval(solveTimerRef.current);
      }
    }
  }, [filterDate, trTypeFilter, solverMode, roadSource, polygonSelection, hasSns, plannerWarehouse, scopedOrders]);

  // Снять таймер решения и прервать поток при размонтировании страницы.
  useEffect(() => () => {
    if (solveTimerRef.current) clearInterval(solveTimerRef.current);
    jobAbortRef.current?.abort();
  }, []);

  const handleApplyPlan = useCallback(async () => {
    if (!plan?.plan_id || plan.routes.length === 0 || applying) return;
    if (localRoutes && JSON.stringify(localRoutes.map(r => r.stops.map(s => s.st_number))) !== JSON.stringify(plan.routes.map(r => r.stops.map(s => s.st_number)))) { setSolveError("Изменённый состав не сохранён на сервере. Верните исходный вариант или скорректируйте рейс после создания."); return; }
    const shipmentDate = planShipmentDate ?? filterDate;
    if (!window.confirm(`${(plan.explain?.warnings?.some(w => w.code === "SNS_GLOBAL_MEDIAN_BOXES") || visibleOrders.some(o => o.BOXES_ORIGIN === "ESTIMATED_GLOBAL_MEDIAN" && plan.routes.some(r => r.stops.some(s => s.st_number === o.ST_NUMBER)))) ? "Короба, вес и объём части заявок — оценка по общей выборке, не подтверждено. Проверьте грузоподъёмность и габариты.\n\n" : plan.explain?.warnings?.some(w => w.code === "SNS_ESTIMATED_WEIGHT") ? "Вес части заявок расчётный. Проверьте грузоподъёмность и габариты.\n\n" : ""}Создать ${plan.routes.length} рейсов на ${shipmentDate}? Это действие нельзя отменить.`)) return;
    setApplying(true);
    try {
      const result = await applyPlan<{ tasks_created: number }>(plan.plan_id, shipmentDate);
      setApplyDone(result);
    } catch (e) {
      setSolveError(capacityMessage(e));
    } finally {
      setApplying(false);
      setApplyPending(readApplyPending());
    }
  }, [plan, planShipmentDate, filterDate, applying, localRoutes, visibleOrders]);

  const handleRebuildMatrix = useCallback(async () => {
    try {
      const res = await apiFetch<{
        pairs: number;
        computed_pairs?: number;
        skipped_pairs?: number;
        source: string;
        addresses: number;
        cached?: boolean;
      }>(
        "/api/admin/transport/distance-matrix/rebuild?source=auto",
        { method: "POST" },
      );
      const computed = res.computed_pairs ?? res.pairs;
      const cachedText = res.cached ? "использован свежий кэш" : `обновлено ${computed} пар`;
      const msg = `Матрица расстояний: ${cachedText}, всего ${res.pairs} пар, провайдер ${res.source}`;
      setMatrixMessage(msg);
      setToastMessage(msg);
      setExplainOpen(true);
      apiFetch<RoutingStatus>("/api/admin/transport/routing/status").then(setStatus).catch(() => null);
    } catch (e) {
      const msg = `Ошибка пересчета матрицы: ${e}`;
      setMatrixMessage(msg);
      setSolveError(msg);
      setExplainOpen(true);
    }
  }, []);

  const handleApplyTemplate = useCallback(async (tmpl: PlanTemplate) => {
    if (applying) return;
    if (!window.confirm(`Применить шаблон от ${tmpl.plan_date} (Jaccard ${(tmpl.jaccard * 100).toFixed(0)}%)?`)) return;
    setApplying(true);
    try {
      const result = await applyPlan<{ tasks_created: number }>(tmpl.plan_id, filterDate);
      setApplyDone(result);
    } catch (e) {
      setSolveError(capacityMessage(e));
    } finally {
      setApplying(false);
      setApplyPending(readApplyPending());
    }
  }, [filterDate, applying]);

  // ---------------------------------------------------------------------------
  // Drag-and-drop route editing (Sprint 24)
  // ---------------------------------------------------------------------------

  function handleDragStart(routeIdx: number, stopIdx: number) {
    dragSrc.current = { routeIdx, stopIdx };
  }

  function handleDrop(targetRouteIdx: number) {
    const src = dragSrc.current;
    if (!src || !localRoutes) return;
    if (src.routeIdx === targetRouteIdx) { dragSrc.current = null; return; }
    setLocalRoutes(transferPlannerStop(localRoutes, src.routeIdx, src.stopIdx, targetRouteIdx));
    dragSrc.current = null;
  }

  function resetLocalRoutes() {
    if (plan) setLocalRoutes(JSON.parse(JSON.stringify(plan.routes)));
  }

  const displayRoutes = localRoutes ?? plan?.routes ?? [];
  const snsPlan = !!plan && plan.routes.some(r => r.stops.some(s => s.st_number.startsWith("SNSD-"))); const snsPlanBlocked = snsPlan && !(plan.explain?.routing?.road_required && ["osrm", "valhalla"].includes(plan.explain.routing.used_provider || "") && !plan.explain.routing.fallback_used);
  const pendingEndpoint = readProposalPending()?.endpoint ?? "planner/apply-edited";
  const routesModified = localRoutes !== null && plan !== null &&
    JSON.stringify(localRoutes.map(r => r.stops.map(s => s.st_number))) !==
    JSON.stringify(plan.routes.map(r => r.stops.map(s => s.st_number)));

  // Polylines for plan routes
  const routePolylines = displayRoutes.map(route =>
    route.stops.filter(s => s.lat && s.lon).map(s => [s.lat!, s.lon!] as [number, number])
  );
  const currentExplain = plan?.explain || buildFallbackExplain(plan, orders, status, filterDate, solverMode);

  const copyExplainReport = useCallback(async () => {
    const report = buildExplainReport(plan, currentExplain);
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setToastMessage("Отчет расчета скопирован");
    } catch {
      setToastMessage("Не удалось скопировать отчет");
    }
  }, [plan, currentExplain]);

  return (
    <div className="planner-shell">
      {/* Topbar */}
      <header className="planner-topbar">
        <button className="dispatch-back" onClick={onBack}>◄</button>
        <div className="dispatch-title">
          <h1>Планировщик маршрутов</h1>
          <span className="dispatch-subtitle">Карта + VRP + Аналитика · Sprint 10</span>
        </div>
        <div className="planner-tabs">
          <button className={`planner-tab ${activeTab === "map" ? "active" : ""}`}
            onClick={() => setActiveTab("map")}>Карта</button>
          <button className={`planner-tab ${activeTab === "analytics" ? "active" : ""}`}
            onClick={() => setActiveTab("analytics")}>Аналитика</button>
        </div>
        {(loading || solving) && <span className="dispatch-spinner">●</span>}
        {solving && <span className="planner-solve-timer">Решаем... {solveElapsed}с</span>}
        {solving && activeJobId && (
          <button className="planner-cancel-solve-btn" onClick={handleCancelSolve} title="Остановить оптимизатор">
            ✕ Отмена
          </button>
        )}
        {polygonSelection.size > 0 && (
          <span className="planner-polygon-badge">
            ▣ {polygonSelection.size} СТ выделено
          </span>
        )}
        {(error || solveError) && (
          <span className="dispatch-error" title={error || solveError!}
            onClick={() => { setError(null); setSolveError(null); }} style={{ cursor: "pointer" }}>
            ⚠ {(error || solveError)!.slice(0, 100)}
          </span>
        )}
        {status && status.ungeocoded_count > 0 && (
          <span className="planner-nogeo-warn">⚠ {status.ungeocoded_count} адресов без координат</span>
        )}
      </header>
      {hasSns && <SnsMapNotice hidden={hiddenSns} inferred={inferredCount} proofReady={proofReady} />}
      {!hasSns && matrixBlocked && <div role="status" className="planner-nogeo-warn">Глобальное обновление матрицы отключено: проверьте географию СНС и исходные точки.</div>}

      {activeTab === "analytics" && (
        <div className="planner-analytics-wrap">
          <PlannerAnalyticsTab targetDate={filterDate} />
        </div>
      )}

      <div className="planner-workspace" style={{ display: activeTab === "map" ? "flex" : "none" }}>
        {/* ---- Left filter panel ---- */}
        <aside className="planner-left-panel">
          <div className="dispatch-fp-label">Дата СТ</div>
          <input className="dispatch-fp-input" type="date" value={filterDate} disabled={solving || applying}
            onChange={e => { setFilterDate(e.target.value); setPlan(null); setPlanShipmentDate(null); setLocalRoutes(null); setApplyDone(null); }} />

          <div className="dispatch-fp-label">Тип ТС</div>
          <select className="dispatch-fp-select" value={trTypeFilter} disabled={solving || applying}
            onChange={e => { setTrTypeFilter(e.target.value); setPlan(null); setPlanShipmentDate(null); setLocalRoutes(null); setApplyDone(null); }}>
            <option value="">Все</option>
            {transportTypes.map(t => (
              <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>
                {t.TRANSPORTTYPE}{t.NAME ? ` — ${t.NAME}` : ""}
              </option>
            ))}
          </select>

          <PlannerMethodSelect solver={solverMode} source={roadSource} onSolver={setSolverMode} onSource={setRoadSource} />
          <PlannerWarehouseSearch selected={plannerWarehouse} chosen={warehouseChosen} suggested={firstPoint.handoff?.warehouse} disabled={solving || applying} onSelect={id => { setWarehouseChosen(true); setPlannerWarehouse(id); setPlan(null); setPlanShipmentDate(null); setLocalRoutes(null); setApplyDone(null); setPolygonSelection(new Set()); }} />
          <UnassignedMultidayPreview warehouse={plannerWarehouse} day={filterDate} orders={scopedOrders} />
          {(hasSns || !!error || !!plannerWarehouse) && <PlannerDepot warehouses={plannerWarehouses} warehouse={plannerWarehouse} disabled={solving || applying} onWarehouse={id => { setPlannerWarehouse(id); setPlan(null); setPlanShipmentDate(null); setLocalRoutes(null); setApplyDone(null); setPolygonSelection(new Set()); }} onReady={setDepotReady} />}{firstPoint.handoff && <FirstPointNotice number={firstPoint.handoff.number} count={firstPoint.handoff.numbers.length} valid={firstPoint.handoff.valid} found={firstPoint.found} clear={firstPoint.clear} />}
          {hasSns && <div role="status" className="planner-hint">В расчёт войдут {scopedOrders.length} видимых заявок выбранного склада{polygonSelection.size ? " внутри выделения" : ""}. Скрытые точки не включаются; оценочные точки отображены на карте.</div>}
          <div className="planner-layer-toggle">
            <label>
              <input type="checkbox" checked={showClusters} onChange={e => setShowClusters(e.target.checked)} />
              &nbsp;Слой кластеров (по RAION)
            </label>
          </div>

          <button className="dispatch-refresh-btn planner-reload-btn" onClick={loadOrders}>⟳ Обновить</button>

          <div className="dispatch-fp-sep" />

          <PlannerStats ordersCount={orders.length} orders={visibleOrders} hasSns={hasSns} missingCoordinates={noCoords.length} selected={polygonSelection.size} />

          {polygonSelection.size > 0 && <div role="status" className="planner-hint">Автоплан рассчитает только выделенные заявки. За один раз — не более 500.</div>}

          <div className="dispatch-fp-sep" />

          <button
            className="planner-solve-btn"
            onClick={handleSolve}
            disabled={loading || solving || visibleOrders.length === 0 || (!!firstPoint.handoff && (!firstPoint.found || firstPoint.handoff.numbers.some(number => !polygonSelection.has(number)))) || (hasSns && (!plannerWarehouse || !depotReady || scopedOrders.length === 0 || scopedOrders.length > 500 || solverMode !== "auto"))}
            title={hasSns ? "Выберите склад, проверьте точку отправления и заявки; используйте решатель auto" : undefined}
          >
            {solving ? "⏳ Решаем..." : "⚡ Авто-план"}
          </button>
          {hasSns && <SnsVrpDemo key={`${filterDate}|${trTypeFilter}`} shipmentDate={filterDate} applyBlocked={!!applyPending} onApplied={count => { setToastMessage(`Создано учебных рейсов: ${count}`); loadOrders(); }} orders={visibleOrders.filter(o => o.ST_NUMBER.startsWith("SNSD-") && evidenceFor(o)?.confidence !== "inferred" && o.LAT != null && o.LON != null).map(o => ({ id:o.ST_NUMBER, city:placeFor(o)?.city || "", address:placeFor(o)?.address || "Адрес не указан", source:sourceFor(o), lat:o.LAT!, lon:o.LON!, weight:o.WEIGHT_KG ?? NaN, weightOrigin:o.WEIGHT_ORIGIN, dateOrigin:o.DATE_ORIGIN, type:o.TRANSPORT_TYPE || "" }))} />}
          <button
            className="planner-explain-open-btn"
            onClick={() => setExplainOpen(true)}
            disabled={!plan && !solving && !matrixMessage && !solveError}
          >
            Детали расчета
          </button>

          {plan && !applyDone && !snsPlan && ( /* SNS: only the warehouse-scoped proposal path below, with explicit departures */
            <button
              className="planner-apply-btn"
              onClick={handleApplyPlan}
              disabled={loading || applying || !plan.plan_id || plan.routes.length === 0 || snsPlanBlocked || routesModified || planShipmentDate !== filterDate || !!(applyPending && (applyPending.plan_id !== plan.plan_id || applyPending.shipment_date !== planShipmentDate))}
              title={routesModified ? "Изменённый состав не сохранён: верните исходный вариант" : applyPending && applyPending.plan_id !== plan.plan_id ? "Сначала сверьте исход предыдущего применения" : plan.routes.length === 0 ? "Нет маршрутов для применения" : "Создать рейсы из сохранённого варианта"}
            >
              {applying ? "⏳ Создаём..." : `✓ Применить план (${displayRoutes.length} рейсов)`}
            </button>
          )}

          <PlannerApplyStatus done={applyDone} pending={applyPending} onResolve={() => { resolveApplyPending(); setApplyPending(null); }} />
          <ProposalApply endpoint={pendingEndpoint} estimatedCount={visibleOrders.filter(o => (o.WEIGHT_ORIGIN?.startsWith("ESTIMATED") || o.VOLUME_ORIGIN?.startsWith("ESTIMATED")) && displayRoutes.some(r => r.stops.some(s => s.st_number === o.ST_NUMBER))).length} coarseCount={visibleOrders.filter(o => o.BOXES_ORIGIN === "ESTIMATED_GLOBAL_MEDIAN" && displayRoutes.some(r => r.stops.some(s => s.st_number === o.ST_NUMBER))).length} draft={pendingEndpoint === "planner/apply-edited" && plan?.plan_id && (routesModified || snsPlan) ? {source_plan_id: plan.plan_id, shipment_date: planShipmentDate ?? filterDate, dock: null, routes: displayRoutes.map(r => ({vehicle_id:r.vehicle_id, vehicle_num:r.vehicle_num, stops:r.stops.map(s => s.st_number)}))} : null} disabled={loading || applying || !!applyDone || !!applyPending || (pendingEndpoint === "planner/apply-edited" && (snsPlanBlocked || displayRoutes.some(r => !r.stops.length)))} onApplied={setApplyDone} />

          <PlannerVariants key={`${filterDate}|${trTypeFilter}`} plan={planShipmentDate === filterDate ? plan : null} disabled={loading || solving || applying || !!applyDone} onSelect={candidate => { if (routesModified && !window.confirm("Отменить несохранённые изменения маршрута и выбрать другой вариант?")) return; setPlan(candidate); setPlanShipmentDate(filterDate); setLocalRoutes(JSON.parse(JSON.stringify(candidate.routes))); setExpandedRouteIdx(null); }} />

          <div className="dispatch-fp-sep" />

          {plan && (
            <div className="planner-metrics-block" onClick={() => setExplainOpen(true)} title="Открыть детали расчета">
              <div className="dispatch-fp-label">Метрики плана</div>
              <div className="planner-stat-row"><span>Рейсов</span><b>{plan.routes.length}</b></div>
              <div className="planner-stat-row"><span>Пробег, км</span><b>{plan.total_km.toFixed(0)}</b></div>
              <div className="planner-stat-row">
                <span>Утилизация</span><b>{plan.fleet_utilization_pct.toFixed(1)}%</b>
              </div>
              <div className="planner-stat-row">
                <span>Нарушений окон</span>
                <b className={plan.tw_violations > 0 ? "planner-warn-val" : ""}>{plan.tw_violations}</b>
              </div>
              <div className="planner-stat-row"><span>Score</span><b>{plan.score.toFixed(1)}</b></div>
              <div className="planner-stat-row planner-solver-row">
                <span>Решатель</span>
                <b className="planner-solver-badge">{plan.solver_used}</b>
              </div>
              <div className="planner-stat-row"><span>Расчёт</span><b>{plan.solve_time_ms} мс</b></div>
              {plan.unassigned_sts.length > 0 && (
                <div className="planner-stat-row planner-stat-warn">
                  <span>Без рейса</span><b>{plan.unassigned_sts.length}</b>
                </div>
              )}
            </div>
          )}

          <div className="dispatch-fp-sep" />

          <PlannerPreflight planId={plan?.plan_id} request={apiFetch} />
          {/* Warehouse legend */}
          <div className="dispatch-fp-label">Легенда складов</div>
          {Object.entries(WARE_COLORS).map(([wareId, color]) => (
            <div key={wareId} className="planner-legend-row">
              <span className="planner-legend-dot" style={{ background: color }} />
              <span>Склад {wareId}</span>
            </div>
          ))}
          <div className="planner-legend-row">
            <span className="planner-legend-dot" style={{ background: "#94a3b8" }} />
            <span>Прочие</span>
          </div>

          <div className="dispatch-fp-sep" />
          <PlannerMapHint />

          {status && (
            <div className="planner-provider-badge">
              Геокодинг: <b>{status.provider.toUpperCase()}</b>
              <br />{status.geocoded_count} из {status.total_addresses} имеют координаты в базе; источник не проверен этим счётчиком
              <button className="planner-matrix-btn" onClick={handleRebuildMatrix} disabled={loading || matrixBlocked} title={matrixBlocked ? "Глобальная матрица затрагивает SNS; требуется проверка географии" : "Обновить матрицу"}>⟳ Матрица</button>
            </div>
          )}
        </aside>

        {/* ---- Map ---- */}
        <div className="planner-map-wrap">
          {orders.length === 0 && !loading && !solving && (
            <div className="planner-no-data">Нет данных. Проверьте дату и фильтры.</div>
          )}
          <MapContainer
            center={[55.75, 37.62]}
            zoom={9}
            style={{ height: "100%", width: "100%" }}
            scrollWheelZoom
            attributionControl={false}
          >
            <AttributionControl
              position="bottomright"
              prefix={false}
            />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapBoundsAdjuster orders={visibleOrders} />

            {/* Cluster polygons */}
            {showClusters && clusters.map((cluster, idx) => {
              const pts: LatLngExpression[] = cluster.orders
                .filter(o => o.LAT && o.LON)
                .map(o => [o.LAT!, o.LON!]);
              if (pts.length < 3) return null;
              return (
                <Polygon
                  key={cluster.raion}
                  positions={pts}
                  pathOptions={{
                    color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
                    fillColor: CLUSTER_BG_COLORS[idx % CLUSTER_BG_COLORS.length],
                    fillOpacity: 1,
                    weight: 1.5,
                    dashArray: "5 3",
                  }}
                  eventHandlers={{ click: () => handleClusterClick(cluster) }}
                >
                  <Popup>
                    <div style={{ fontSize: 12 }}>
                      <b>{cluster.raion}</b><br />
                      {cluster.orders.length} СТ<br />
                      <button onClick={() => handleClusterClick(cluster)}
                        style={{ marginTop: 4, fontSize: 11 }}>
                        Выделить все
                      </button>
                    </div>
                  </Popup>
                </Polygon>
              );
            })}

            {/* Route polylines */}
            {routePolylines.map((positions, idx) =>
              positions.length > 1 ? (
                <Polyline
                  key={idx}
                  positions={positions}
                  pathOptions={{ color: routeColor(idx), weight: 3, opacity: 0.75 }}
                />
              ) : null
            )}

            {/* Polygon draw tool */}
            <FeatureGroup>
              <EditControl
                position="topright"
                onCreated={handlePolygonCreated}
                draw={{
                  rectangle: false,
                  circle: false,
                  circlemarker: false,
                  marker: false,
                  polyline: false,
                  polygon: { allowIntersection: false },
                }}
                edit={{ edit: false, remove: true }}
              />
            </FeatureGroup>

            {/* Order markers */}
            {groupPlannerMapOrders(visibleOrders).map(group => {
              const o = group.find(item => item.ST_NUMBER === selectedSt?.ST_NUMBER) || group[0];
              const isSelected = group.some(item => polygonSelection.has(item.ST_NUMBER));
              const place = placeFor(o);
              const info = evidenceFor(o);
              const groupInferred = group.some(item => evidenceFor(item)?.confidence === "inferred");
              return (
                <CircleMarker
                  key={group[0].ST_NUMBER}
                  center={[o.LAT!, o.LON!]}
                  radius={o.ST_NUMBER.startsWith("SNSD-") ? 7 : markerRadius(o.PALLETS_COUNT)}
                  pathOptions={{
                    color: groupInferred ? "#a21caf" : isSelected ? "#f97316" : wareColor(o.WARE_ID),
                    fillColor: groupInferred ? "#e879f9" : isSelected ? "#f97316" : wareColor(o.WARE_ID),
                    fillOpacity: (isSelected || o === selectedSt) ? 1.0 : 0.72,
                    weight: o.TW_STRICT ? 3 : (isSelected ? 2.5 : 1.5),
                    dashArray: groupInferred ? "5 3" : o.TW_STRICT ? "4 2" : undefined,
                  }}
                  eventHandlers={{ click: () => setSelectedSt(o) }}
                >
                  <Popup>
                    <div className="planner-popup">
                      <div className="planner-popup-title">СТ {o.ST_NUMBER}</div>
                      {group.length > 1 && <details><summary>Совпадают координаты · заявок: {group.length}</summary><div style={{ maxHeight: 160, overflowY: "auto" }}>{group.map(item => <button key={item.ST_NUMBER} type="button" onClick={() => setSelectedSt(item)}>{item.ST_NUMBER}{evidenceFor(item)?.confidence === "inferred" ? " · по сопоставлению источников" : ""}</button>)}</div></details>}
                      <div>{place ? (place.receiver || "Получатель не указан") : (o.REGION ?? o.ADDR ?? "—")}</div>
                      {place ? <div className="planner-popup-muted">{[place.city, place.district, place.address].filter(Boolean).join(" · ") || "Справочный адрес не указан"}</div> : o.RAION && <div className="planner-popup-muted">{o.RAION}</div>}
                      {place && <div className="planner-popup-muted"><a href={sourceFor(o)} target="_blank" rel="noreferrer">Источник координат</a>; въезд не проверен</div>}
                      {info && <SnsEvidenceNotes info={info} />}
                      <div className="planner-popup-sep" />
                      <div>{!o.ST_NUMBER.startsWith("SNSD-") && <><b>{o.PALLETS_COUNT}</b> пал · </>}<b><QuantityOrigin value={o.WEIGHT_KG == null ? "нет данных" : o.WEIGHT_KG.toFixed(0)} origin={o.WEIGHT_ORIGIN} /></b> кг</div>
                      {o.VOLUME_M3 != null && <div>{o.VOLUME_M3.toFixed(2)} м³</div>}
                      <div>Дата: {fmtDate(o.STDATE)}{o.ST_NUMBER.startsWith("SNSD-") && <DateOrigin origin={o.DATE_ORIGIN} />}</div>{o.ST_NUMBER.startsWith("SNSD-") && <SnsOrderTime info={o} />}
                      {o.TRANSPORT_TYPE && o.TRANSPORT_TYPE !== "0" && (
                        <div>Тип ТС: {o.TRANSPORT_TYPE}</div>
                      )}
                      {o.TW_STRICT === 1 && (!o.ST_NUMBER.startsWith("SNSD-") || o.TIME_WINDOW_ORIGIN === "ORACLE") && <div className="planner-popup-strict">⏰ Жёсткое окно</div>}
                      {o.NEEDS_HYDRO_BOARD === 1 && <div>♿ Нужен гидроборт</div>}
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}
            {/* Sprint 111 — GPS vehicle positions */}
            {vehiclePositions.filter(p => p.lat && p.lon).map(p => (
              <CircleMarker
                key={`gps-${p.vehicle_id}`}
                center={[p.lat, p.lon]}
                radius={7}
                pathOptions={{ color: "#f59e0b", fillColor: "#fbbf24", fillOpacity: 0.9, weight: 2 }}
              >
                <Popup>
                  <div><b>🚛 {p.num_plat}</b></div>
                  <div>{p.speed_kmh} км/ч · {p.last_seen?.slice(11,16)}</div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>

        {/* ---- Right plan panel ---- */}
        {(plan && displayRoutes.length > 0) || templates.length > 0 ? (
          <aside className="planner-right-panel">
            {/* Routes list */}
            {plan && displayRoutes.length > 0 && (
              <>
                <div className="planner-rp-title">
                  Рейсов: {displayRoutes.length}
                  {plan.unassigned_sts.length > 0 && (
                    <span className="planner-rp-unassigned"> · {plan.unassigned_sts.length} без рейса</span>
                  )}
                  {routesModified && (
                    <button className="planner-reset-btn" onClick={resetLocalRoutes} title="Сбросить изменения">↺</button>
                  )}
                </div>
                {routesModified && (
                  <div className="planner-modified-hint">Пробег и расписание изменённых рейсов не рассчитаны. Применение доступно только после серверной проверки состава и машин.</div>
                )}
                <div className="planner-rp-list">
                  {displayRoutes.map((route, idx) => (
                    <div className="planner-rp-route"
                      key={route.vehicle_id}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => handleDrop(idx)}>
                      <div className="planner-rp-vehicle"
                        onClick={() => setExpandedRouteIdx(expandedRouteIdx === idx ? null : idx)}
                        style={{ cursor: "pointer" }}>
                        <span className="planner-rp-dot" style={{ background: routeColor(idx) }} />
                        <b>{route.vehicle_num}</b>
                        <span className="planner-rp-type">{route.vehicle_type}</span>
                        <span className="planner-rp-expand-icon">{expandedRouteIdx === idx ? "▲" : "▼"}</span>
                      </div>
                      <div className="planner-rp-stats">
                        <span>{route.stops.some(s => !s.st_number.startsWith("SNSD-")) ? `${route.total_pallets} пал / ${route.max_pallets} · ` : ""}{route.total_kg} кг · {route.total_volume_m3 == null ? "объём не подтверждён" : `${route.total_volume_m3.toFixed(2)} / ${route.max_volume_m3 ?? "—"} м³`}<VolumeSource source={route.volume_source} value={route.max_volume_m3} /></span>
                        <span>{route.schedule_status === "STALE_AFTER_ROUTE_EDIT" ? "Пробег не рассчитан" : `${route.total_km.toFixed(0)} км`}</span>
                        <span>{route.schedule_status === "STALE_AFTER_ROUTE_EDIT" ? "Время не рассчитано" : fmtDuration(route.total_duration_min)}</span>
                      </div>
                      <div className="planner-rp-bar">
                        <div
                          className="planner-rp-bar-fill"
                          style={{
                            width: !route.capacity_status || route.capacity_status === "unknown" ? "0%" : `${Math.min(100, route.utilization_pct)}%`,
                            background: route.utilization_pct >= 85 ? "#22c55e"
                              : route.utilization_pct >= 60 ? "#f59e0b" : "#ef4444",
                          }}
                        />
                      </div>
                      <div className="planner-rp-util">{!route.capacity_status || route.capacity_status === "unknown" ? "Не подтверждено" : `${route.capacity_status === "training" ? "Учебная оценка: " : ""}${route.utilization_pct.toFixed(0)}%`}</div>
                      <PlannerSchedule route={route} />
                      <div className="planner-rp-stops">{route.stops.length} адресов</div>
                      {expandedRouteIdx === idx && (
                        <div className="planner-rp-stop-list">
                          {route.stops.map((stop, si) => (
                            <div key={stop.st_number}
                              className="planner-rp-stop-item"
                              draggable
                              onDragStart={() => handleDragStart(idx, si)}>
                              <span className="planner-rp-stop-dot" style={{ background: wareColor(stop.ware_id) }} />
                              <span className="planner-rp-stop-st">{stop.st_number}</span>
                              <span className="planner-rp-stop-addr">{stop.addr ?? "—"}</span>
                              <button type="button" disabled={si === 0} title="Переместить остановку выше" aria-label={`Переместить ${stop.st_number} выше`} onClick={() => setLocalRoutes(current => current && reorderPlannerStop(current, idx, si, -1))}>↑</button>
                              <button type="button" disabled={si === route.stops.length - 1} title="Переместить остановку ниже" aria-label={`Переместить ${stop.st_number} ниже`} onClick={() => setLocalRoutes(current => current && reorderPlannerStop(current, idx, si, 1))}>↓</button>
                              <PlannerStopTime stop={stop} />
                              <span className="planner-rp-stop-pal">{stop.pallets}пал</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Templates */}
            <div className="planner-rp-sep" />
            <div className="planner-rp-title">
              Похожие маршруты
              <button className="planner-tmpl-load-btn" onClick={loadTemplates} disabled={loadingTemplates}>
                {loadingTemplates ? "..." : "⟳"}
              </button>
            </div>
            {templates.length === 0 && !loadingTemplates && (
              <div className="planner-tmpl-empty">Нажмите ⟳ для поиска</div>
            )}
            {templates.map(tmpl => (
              <div className="planner-tmpl-item" key={tmpl.plan_id}>
                <div className="planner-tmpl-date">{tmpl.plan_date}</div>
                <div className="planner-tmpl-meta">
                  {tmpl.routes_count} рейсов · Jaccard {(tmpl.jaccard * 100).toFixed(0)}%
                </div>
                <div className="planner-tmpl-meta planner-tmpl-match">
                  {tmpl.matched_sts} из {tmpl.total_current_sts} СТ совпадают
                </div>
                <button className="planner-tmpl-apply-btn" disabled={loading || hasSns} onClick={() => handleApplyTemplate(tmpl)} title={hasSns ? "Для СНС сначала необходимо подтвердить географию и матрицу" : undefined}>
                  Применить шаблон
                </button>
              </div>
            ))}
          </aside>
        ) : null}
        <TransportPlannerExplainDrawer
          open={explainOpen}
          onClose={() => setExplainOpen(false)}
          plan={plan}
          explain={currentExplain}
          solving={solving}
          solveError={solveError}
          matrixMessage={matrixMessage}
          onCopy={copyExplainReport}
        />
        {toastMessage && (
          <div className="planner-toast" onClick={() => setToastMessage(null)}>
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}
