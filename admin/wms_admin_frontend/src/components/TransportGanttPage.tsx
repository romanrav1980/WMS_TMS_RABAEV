import { adminAuthorization, adminBasicAuth, apiFetch } from "../api";
import { StoreCasesPanel } from "../features/delivery";
import { useCallback, useEffect, useRef, useState } from "react";
import { TransportTimePreflight } from "./TransportTimePreflight";
import { CHART_W, GanttOffAxis, GridLines, HEADER_H, minToPx, OpBlock, ROW_H, TimeAxisRow, useInitialGanttScroll } from "./TransportGanttAxis";
import { localDayIso, planText, scrollTargetMin, spanOf, stampText, upcomingOps } from "./TransportGanttTime";
import { DriverNextTrips, DriverOccupancyGantt, DriverWeekGantt, VehicleWeekGantt, DriverRoster, capacityMessage, ganttDeviations, ganttDeviationColor, useGanttData, usePlanFact } from "../features/transport";
// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8088";
function apiHeaders(extra: HeadersInit = {}): HeadersInit {
  return { Authorization: adminAuthorization(), ...extra };
}

// ---------------------------------------------------------------------------
// Operation colour groups (§10.6.3)
// ---------------------------------------------------------------------------
const OP_COLOR: Record<string, string> = {
  DOCK_ASSIGN: "#4A90D9", WAIT_LOAD: "#4A90D9", LOADING: "#4A90D9",
  CLOSE_GATE: "#4A90D9",  DOCUMENTS: "#4A90D9", DEPART: "#4A90D9",
  DRIVE: "#52C41A",       DRIVE_BACK: "#52C41A",
  UNLOAD: "#FAAD14",
  LOAD_RETURNS: "#9254DE", RETURN_HANDOVER: "#9254DE", CLEAN_RETURNS: "#9254DE",
  REST: "#BFBFBF",
  DRIVER_CHANGE: "#FF4D4F",
};

const OP_LABEL: Record<string, string> = {
  DOCK_ASSIGN: "Ворота", WAIT_LOAD: "Ожидание", LOADING: "Погрузка",
  CLOSE_GATE: "Закрытие", DOCUMENTS: "Документы", DEPART: "Выезд",
  DRIVE: "Переезд", DRIVE_BACK: "Возврат",
  UNLOAD: "Разгрузка",
  LOAD_RETURNS: "Возвраты", RETURN_HANDOVER: "Сдача", CLEAN_RETURNS: "Уборка",
  REST: "Перерыв", DRIVER_CHANGE: "Смена",
};

const LEGEND_GROUPS = [
  { label: "Склад",      color: "#4A90D9" },
  { label: "Переезд",    color: "#52C41A" },
  { label: "Разгрузка",  color: "#FAAD14" },
  { label: "Возвраты",   color: "#9254DE" },
  { label: "Перерыв",    color: "#BFBFBF" },
  { label: "Смена",      color: "#FF4D4F" },
];

// ---------------------------------------------------------------------------
// Status from current active operation
// ---------------------------------------------------------------------------
const OP_STATUS: Record<string, string> = {
  DOCK_ASSIGN: "Погрузка", WAIT_LOAD: "Погрузка", LOADING: "Погрузка",
  CLOSE_GATE: "Погрузка",  DOCUMENTS: "Погрузка",
  DEPART: "В рейсе",       DRIVE: "В рейсе",      UNLOAD: "В рейсе",
  DRIVE_BACK: "Возвраты",  LOAD_RETURNS: "Возвраты", RETURN_HANDOVER: "Возвраты",
  CLEAN_RETURNS: "Возвраты",
  REST: "Отдых",
};

const STATUS_COLOR: Record<string, string> = {
  "Погрузка": "#d97706", "В рейсе": "#16a34a",
  "Возвраты": "#7c3aed", "Отдых": "#6b7280", "Нет операции": "#2563eb", "План": "#2563eb",
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type Operation = {
  op_id: number;
  tt_id: number;
  operation_code: string;
  ord: number;
  duration_min: number;
  plan_start: string | null;
  plan_end: string | null;
  fact_start: string | null;
  fact_end: string | null;
  delta_min: number | null;
  note: string | null;
};

type VehicleGantt = {
  vehicle_id: number;
  vehicle_num: string;
  vehicle_type: string;
  operations: Operation[];
};

type Tooltip = {
  x: number; y: number;
  op: Operation;
};

type TaskCard = {
  tt_id: number;
  vehicle_num: string;
  operations: Operation[];
};

type PlanFactItem = {
  tt_id: number;
  vehicle: string;
  shipment_date: string;
  status: string;
  operations: Operation[];
  total_delta_min: number;
  rest_violations: number;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function fmtDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return localDayIso(d);
}

// Статус по абсолютному времени: операции считаются от 00:00 сегодняшней даты, а не по HH:mm выбранной.
function getVehicleStatus(ops: Operation[], nowMin: number): string {
  const today = localDayIso();
  for (const op of ops) {
    const span = spanOf(op, today);
    if (span && nowMin >= span.start && nowMin <= span.end) {
      return OP_STATUS[op.operation_code] || "В рейсе";
    }
  }
  return "Нет операции";
}

function vehicleInitials(num: string): string {
  return num.slice(0, 2).toUpperCase();
}

// ---------------------------------------------------------------------------
// Fact mark modal
// ---------------------------------------------------------------------------
function FactMarkModal({
  op, onClose, onSave,
}: {
  op: Operation;
  onClose: () => void;
  onSave: (op_id: number, fact_start: string, fact_end: string) => Promise<void>;
}) {
  const [factStart, setFactStart] = useState(op.fact_start?.slice(0, 16) ?? ""); // never pre-fill the plan: one click saved it as a fact
  const [factEnd,   setFactEnd]   = useState(op.fact_end?.slice(0, 16) ?? "");
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState("");

  const label = OP_LABEL[op.operation_code] || op.operation_code;

  const handleSave = async () => {
    if (!factStart) return;
    setSaving(true);
    setError("");
    try { await onSave(op.op_id, factStart.replace("T", " "), factEnd.replace("T", " ")); }
    catch (e) { setError(`Не удалось сохранить факт: ${capacityMessage(e)}`); }
    finally { setSaving(false); }
  };

  return (
    <div className="gantt-card-overlay" onClick={onClose}>
      <div className="gantt-card" onClick={e => e.stopPropagation()}>
        <div className="gantt-card-title">Отметить факт · {label}</div>
        {error && <div role="alert" className="gantt-error">{error}</div>}
        <div className="gantt-card-row">
          <span>План:</span>
          <span>{planText(op, op.plan_start?.slice(0, 10) ?? "")}</span>
        </div>
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ fontSize: 12, color: "#64748b" }}>
            Факт начало
            <input type="datetime-local" value={factStart.replace(" ", "T")}
              onChange={e => setFactStart(e.target.value)}
              style={{ display: "block", marginTop: 4, width: "100%", fontSize: 13 }} />
          </label>
          <label style={{ fontSize: 12, color: "#64748b" }}>
            Факт конец
            <input type="datetime-local" value={factEnd.replace(" ", "T")}
              onChange={e => setFactEnd(e.target.value)}
              style={{ display: "block", marginTop: 4, width: "100%", fontSize: 13 }} />
          </label>
        </div>
        <div className="gantt-card-actions">
          <button className="gantt-card-close-btn" onClick={onClose}>Отмена</button>
          <button
            style={{ padding: "6px 14px", border: 0, borderRadius: 6, background: "#2563eb", color: "#fff", fontSize: 12, cursor: "pointer" }}
            onClick={handleSave} disabled={saving || !factStart} title={factStart ? undefined : "Укажите фактическое начало"} className={!factStart ? "gantt-fact-save-disabled" : undefined}
          >
            {saving ? "Сохранение…" : "Сохранить"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------
export function TransportGanttPage({ onBack, initialDate, onOpenDispatch }: { onBack: () => void; initialDate?: string; onOpenDispatch?: (date: string, trip?: number) => void }) {
  const [ganttDate, setGanttDate]         = useState(() => {
    const date = initialDate || new URLSearchParams(window.location.search).get("date") || "";
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00`)) ? date : localDayIso();
  });
  const { vehicles, driverNames, driverByTrip, loading, loadedFor, error, fetchGantt } = useGanttData<VehicleGantt>();
  const [nowMin, setNowMin]               = useState(() => {
    const n = new Date(); return n.getHours() * 60 + n.getMinutes();
  });
  const [tooltip, setTooltip]             = useState<Tooltip | null>(null);
  const [taskCard, setTaskCard]           = useState<TaskCard | null>(null);
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [activeTab, setActiveTab]         = useState<"gantt" | "analytics">("gantt");
  const [ctxMenu, setCtxMenu]             = useState<{ x: number; y: number; op: Operation } | null>(null);
  const [factModal, setFactModal]         = useState<{ op: Operation } | null>(null);
  const { planFact, pfLoading, pfError, fetchPlanFact } = usePlanFact<PlanFactItem>();
  const scrollRef                         = useRef<HTMLDivElement>(null);
  // Tick current-time line every minute
  useEffect(() => {
    const id = setInterval(() => {
      const n = new Date(); setNowMin(n.getHours() * 60 + n.getMinutes());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => { fetchGantt(ganttDate); }, [ganttDate, fetchGantt]);

  useEffect(() => {
    if (activeTab === "analytics") fetchPlanFact(ganttDate);
  }, [activeTab, ganttDate, fetchPlanFact]);

  // CSV export
  const exportCsv = useCallback(() => {
    const rows: string[] = ["Рейс;Машина;Дата;Операция;План начало;План конец;Факт начало;Факт конец;Δ мин"];
    for (const item of planFact) {
      for (const op of item.operations) {
        rows.push([
          item.tt_id, item.vehicle, item.shipment_date,
          OP_LABEL[op.operation_code] || op.operation_code,
          op.plan_start ?? "", op.plan_end ?? "",
          op.fact_start ?? "", op.fact_end ?? "",
          op.delta_min ?? "",
        ].join(";"));
      }
    }
    const blob = new Blob(["﻿" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `plan-fact-${ganttDate}.csv`; a.click();
    URL.revokeObjectURL(url);
  }, [planFact, ganttDate]);

  // Filtered vehicle list
  const filtered = vehicles.filter(
    (v) => !vehicleFilter || v.vehicle_num.toLowerCase().includes(vehicleFilter.toLowerCase())
  );

  // Summary counts
  const summary = filtered.reduce(
    (acc, v) => {
      const st = v.vehicle_num ? (ganttDate === localDayIso() ? getVehicleStatus(v.operations, nowMin) : "План") : "Не назначен";
      acc.total++;
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    },
    { total: 0 } as Record<string, number>
  );

  // Tooltip handlers
  const handleOpHover = useCallback((e: React.MouseEvent<SVGRectElement>, op: Operation) => {
    const rect = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    setTooltip({ x: rect.left + rect.width / 2, y: rect.top - 8, op });
  }, []);
  const handleOpLeave = useCallback(() => setTooltip(null), []);

  const handleOpClick = useCallback((op: Operation) => {
    // Find which vehicle this op belongs to
    const v = filtered.find(vv => vv.operations.some(o => o.op_id === op.op_id));
    if (!v) return;
    setTaskCard({ tt_id: op.tt_id, vehicle_num: v.vehicle_num, operations: v.operations.filter(item => item.tt_id === op.tt_id) });
  }, [filtered]);

  const handleOpContextMenu = useCallback((e: React.MouseEvent, op: Operation) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, op });
  }, []);

  // SVG height
  const svgH = HEADER_H + filtered.length * ROW_H + 2;
  const nowX = minToPx(nowMin);
  const showNowLine = ganttDate === localDayIso();
  useInitialGanttScroll(scrollRef, ganttDate, !loading && loadedFor === ganttDate, useCallback(() => scrollTargetMin(ganttDate, filtered.flatMap((v) => v.operations)), [ganttDate, filtered]));

  // Upcoming trips (next 5 operations that haven't started yet)
  const upcoming = upcomingOps(filtered, nowMin);

  // Actual deviations (operations with delta)
  const deviations = ganttDeviations(filtered, ganttDate, localDayIso(), new Date());

  return (
    <div className="gantt-page">
      {/* ---- Topbar ---- */}
      <header className="gantt-topbar">
        <button className="gantt-back-btn" onClick={onBack}>← Назад</button>
        <h2 className="gantt-title">АРМ транспортного диспетчера · Гант</h2>
        <span title="Статусы основаны на плановых операциях, фактическая геопозиция не подтверждена">Статусы — по плану</span>
        <button className="gantt-back-btn" onClick={() => onOpenDispatch?.(ganttDate)} disabled={!onOpenDispatch} title="Вернуться к заявкам и рейсам на выбранную дату">← АРМ логиста</button>

        {/* Date navigation */}
        <div className="gantt-date-nav">
          <button className="gantt-nav-btn" onClick={() => setGanttDate(d => addDays(d, -1))}>◄</button>
          <input
            type="date" className="gantt-date-input" value={ganttDate}
            onChange={e => setGanttDate(e.target.value)}
          />
          <button className="gantt-nav-btn" onClick={() => setGanttDate(d => addDays(d, 1))}>►</button>
          <button className="gantt-today-btn" onClick={() => setGanttDate(localDayIso())}>Сегодня</button>
        </div>

        <span className="gantt-date-label">{fmtDate(ganttDate)}</span>

        {/* Vehicle filter */}
        <input
          className="gantt-veh-filter"
          placeholder="Фильтр по машине…"
          value={vehicleFilter}
          onChange={e => setVehicleFilter(e.target.value)}
        />

        {/* Tab switcher */}
        <div className="gantt-tab-group">
          <button
            className={`gantt-tab-btn${activeTab === "gantt" ? " active" : ""}`}
            onClick={() => setActiveTab("gantt")}
          >Ганта</button>
          <button
            className={`gantt-tab-btn${activeTab === "analytics" ? " active" : ""}`}
            onClick={() => setActiveTab("analytics")}
          >Аналитика</button>
        </div>

        <button
          className="gantt-refresh-btn"
          onClick={() => { fetchGantt(ganttDate); if (activeTab === "analytics") fetchPlanFact(ganttDate); }}
          disabled={loading || pfLoading}
        >
          {(loading || pfLoading) ? "…" : "⟳"}
        </button>
      </header>

      {error && <div className="gantt-error">{error}</div>}
      {filtered.some(v => v.vehicle_num?.startsWith("SNS-DEMO-")) && <div role="status" className="gantt-error">Ресурсы и плановые интервалы SNS-DEMO учебные; склад погрузки и дорожные расстояния не подтверждены.</div>}
      {filtered.some(v => v.operations.some(op => op.note?.includes("SNS DEMO - SYNTHETIC FACT"))) && <div role="status" className="gantt-error">Демонстрационные данные: отмеченные учебные факты и отклонения не отражают реальную доставку.</div>}

      {/* ---- Main body (hidden on analytics tab) ---- */}
      <div className="gantt-body" style={{ display: activeTab === "analytics" ? "none" : "flex" }}>
        {/* Left: vehicle info column */}
        <div className="gantt-left-col">
          {/* Header placeholder */}
          <div className="gantt-left-header" style={{ height: HEADER_H }}>Машина / Водитель</div>

          {filtered.length === 0 && !loading && (
            <div className="gantt-empty">Нет рейсов на {ganttDate}</div>
          )}
          {loading && <div className="gantt-loading">Загрузка…</div>}

          {filtered.map((v) => {
            const status = v.vehicle_num ? (ganttDate === localDayIso() ? getVehicleStatus(v.operations, nowMin) : "План") : "Не назначен";
            const statusColor = STATUS_COLOR[status] || "#64748b";
            return (
              <div key={v.vehicle_id || v.vehicle_num} className="gantt-veh-row" style={{ height: ROW_H }}>
                <div className="gantt-veh-avatar">{vehicleInitials(v.vehicle_num)}</div>
                <div className="gantt-veh-info">
                  <span className="gantt-veh-num">{v.vehicle_num || "Машина не назначена"}</span>
                  <span className="gantt-veh-type">{v.vehicle_type || "—"}</span>
                  <span className="gantt-veh-type">{[...new Set(v.operations.map(op => driverNames[op.tt_id]).filter(Boolean))].join(", ") || "Водитель: нет данных на дату"}</span>
                </div>
                <span className="gantt-status-badge" style={{ background: statusColor }}>{status}</span>
              </div>
            );
          })}
        </div>

        {/* Right: scrollable SVG chart */}
        <div className="gantt-chart-wrap" ref={scrollRef}>
          <svg
            width={CHART_W}
            height={svgH}
            style={{ display: "block", fontFamily: "inherit" }}
          >
            {/* Background grid */}
            <GridLines rowCount={filtered.length} />

            {/* Time axis */}
            <rect x={0} y={0} width={CHART_W} height={HEADER_H} fill="#f8fafc" />
            <TimeAxisRow />

            {/* Operation blocks */}
            {filtered.map((v, vi) => {
              const rowY = HEADER_H + vi * ROW_H;
              return (
                <g key={v.vehicle_id || v.vehicle_num}>
                  {v.operations.map((op) => (
                    <OpBlock
                      key={op.op_id}
                      op={op} day={ganttDate} color={OP_COLOR[op.operation_code] || "#94a3b8"} label={OP_LABEL[op.operation_code] || op.operation_code}
                      rowY={rowY}
                      onHover={handleOpHover}
                      onLeave={handleOpLeave}
                      onClick={handleOpClick}
                      onContextMenu={handleOpContextMenu}
                    />
                  ))}
                </g>
              );
            })}

            {/* Current time line */}
            {showNowLine && (
              <g>
                <line
                  x1={nowX} y1={0} x2={nowX} y2={svgH}
                  stroke="#2563eb" strokeWidth={2} strokeDasharray="4,3"
                />
                <polygon
                  points={`${nowX - 5},0 ${nowX + 5},0 ${nowX},8`}
                  fill="#2563eb"
                />
              </g>
            )}
          </svg>
        </div>
      </div>

      {activeTab === "gantt" && <GanttOffAxis rows={filtered} day={ganttDate} labelOf={(c) => OP_LABEL[c] || c} onOpen={handleOpClick} />}
      {activeTab === "gantt" && <><DriverWeekGantt day={ganttDate} onSelectDay={setGanttDate} onOpenTrip={onOpenDispatch} /><VehicleWeekGantt day={ganttDate} onOpenTrip={onOpenDispatch} /><DriverOccupancyGantt day={ganttDate} rows={filtered} driverByTrip={driverByTrip} ready={!loading && loadedFor === ganttDate} onOpenTrip={(tripId) => { const vehicle = filtered.find(item => item.operations.some(operation => operation.tt_id === tripId)); const operations = vehicle?.operations.filter(operation => operation.tt_id === tripId) || []; if (vehicle && operations.length) setTaskCard({ tt_id: tripId, vehicle_num: vehicle.vehicle_num, operations }); }} /></>}
      {activeTab === "gantt" && <DriverRoster date={ganttDate} />}
      {/* ---- Legend (hidden on analytics) ---- */}
      <div className="gantt-legend" style={{ display: activeTab === "analytics" ? "none" : "flex" }}>
        {LEGEND_GROUPS.map((g) => (
          <span key={g.label} className="gantt-legend-item">
            <span className="gantt-legend-swatch" style={{ background: g.color }} />
            {g.label}
          </span>
        ))}
      </div>

      {/* ---- Summary row (hidden on analytics) ---- */}
      <div className="gantt-summary" style={{ display: activeTab === "analytics" ? "none" : "flex" }}>
        <div className="gantt-sum-item">
          <span className="gantt-sum-count">{summary.total}</span>
          <span className="gantt-sum-label">Строк графика</span>
        </div>
        {(["В рейсе", "Погрузка", "Возвраты", "Отдых", "Нет операции", "План", "Не назначен"] as const).map((st) => {
          const cnt = summary[st] || 0;
          const pct = summary.total ? Math.round((cnt / summary.total) * 100) : 0;
          return (
            <div key={st} className="gantt-sum-item">
              <span className="gantt-sum-count" style={{ color: STATUS_COLOR[st] }}>{cnt}</span>
              <span className="gantt-sum-label">{st}</span>
              <span className="gantt-sum-pct">{pct}%</span>
            </div>
          );
        })}
      </div>

      {/* ---- Bottom panels (hidden on analytics) ---- */}
      <div className="gantt-panels" style={{ display: activeTab === "analytics" ? "none" : "flex" }}>
        {/* Upcoming */}
        <div className="gantt-panel">
          <div className="gantt-panel-title">Ближайшие операции</div>
          {upcoming.length === 0
            ? <div className="gantt-panel-empty">Нет предстоящих операций</div>
            : upcoming.slice(0, 5).map((u, i) => (
              <div key={i} className="gantt-panel-row">
                <span className="gantt-panel-veh">{u.vehicle_num}</span>
                <span className="gantt-panel-time">{stampText(u.op.plan_start, ganttDate)}</span>
                <span
                  className="gantt-panel-op"
                  style={{ color: OP_COLOR[u.op.operation_code] || "#64748b" }}
                >
                  {OP_LABEL[u.op.operation_code] || u.op.operation_code}
                </span>
              </div>
            ))}
        </div>

        {/* Deviations */}
        <div className="gantt-panel">
          <div className="gantt-panel-title">Фактические отклонения · от 60 мин — внимание</div>
          {deviations.length === 0
            ? <div className="gantt-panel-empty">Нет зафиксированных отклонений</div>
            : deviations.slice(0, 5).map((d, i) => {
              const delta = d.delta;
              const color = ganttDeviationColor(delta);
              return (
                <button key={i} type="button" className="gantt-panel-row" style={{ width: "100%", textAlign: "left", background: "none", border: 0, cursor: "pointer" }} title="Открыть рейс и проверить следующие назначения" onClick={() => handleOpClick(d.op)}>
                  <span className="gantt-panel-veh">{d.vehicle_num}</span>
                  <span className="gantt-panel-op">{OP_LABEL[d.op.operation_code] || d.op.operation_code}{d.ongoing ? " · ещё не завершена" : ""}</span>
                  <span className="gantt-panel-delta" style={{ color }}>
                    {delta > 0 ? "+" : ""}{delta} мин{Math.abs(delta) >= 60 ? " ⚠" : ""}
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      {/* ---- Analytics tab ---- */}
      {activeTab === "analytics" && (
        <div className="gantt-analytics">
          <StoreCasesPanel request={apiFetch} />
          <div className="gantt-analytics-toolbar">
            <span className="gantt-analytics-title">План-факт анализ · {ganttDate}</span>
            <button className="gantt-csv-btn" onClick={exportCsv} disabled={planFact.length === 0}>
              ⬇ Экспорт CSV
            </button>
          </div>
          {pfLoading && <div className="gantt-loading">Загрузка…</div>}
          {pfError && <div className="gantt-error" role="alert">{pfError}</div>}
          {!pfLoading && !pfError && planFact.length === 0 && (
            <div className="gantt-empty">Нет рейсов с операциями за {ganttDate}</div>
          )}
          {planFact.map(item => (
            <div key={item.tt_id} className="gantt-pf-task">
              <div className="gantt-pf-task-header">
                <span className="gantt-pf-task-id">Рейс #{item.tt_id}</span>
                <span className="gantt-pf-task-veh">{item.vehicle}</span>
                <span className="gantt-pf-task-status">{item.status}</span>
                {item.rest_violations > 0 && (
                  <span className="gantt-pf-violations">⚠ {item.rest_violations} нар. отдыха</span>
                )}
                <span className="gantt-pf-delta-total">
                  Σ Δ: {item.total_delta_min > 0 ? "+" : ""}{item.total_delta_min} мин
                </span>
              </div>
              <table className="gantt-pf-table">
                <thead>
                  <tr>
                    <th>Операция</th>
                    <th>Длит.</th>
                    <th>План</th>
                    <th>Факт</th>
                    <th>Δ мин</th>
                    <th style={{ width: 120 }}>Отклонение</th>
                  </tr>
                </thead>
                <tbody>
                  {item.operations.map(op => {
                    const delta = op.delta_min;
                    const barColor = ganttDeviationColor(delta);
                    const barWidth = delta === null ? 0 : Math.min(Math.abs(delta) / 120 * 100, 100);
                    return (
                      <tr key={op.op_id}>
                        <td>
                          <span className="gantt-pf-op-dot"
                            style={{ background: OP_COLOR[op.operation_code] || "#94a3b8" }} />
                          {OP_LABEL[op.operation_code] || op.operation_code}
                        </td>
                        <td>{Math.round(op.duration_min)} мин</td>
                        <td>{planText(op, ganttDate)}</td>
                        <td>{op.fact_start ? `${stampText(op.fact_start, ganttDate)} – ${op.fact_end ? stampText(op.fact_end, ganttDate) : "…"}` : "—"}</td>
                        <td style={{ color: barColor, fontWeight: 600 }}>
                          {delta !== null ? `${delta > 0 ? "+" : ""}${delta}` : "—"}
                        </td>
                        <td>
                          <div className="gantt-pf-bar-wrap">
                            <div className="gantt-pf-bar"
                              style={{ width: `${barWidth}%`, background: barColor }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* ---- Context menu ---- */}
      {ctxMenu && (
        <div className="gantt-ctx-overlay" onClick={() => setCtxMenu(null)}>
          <div className="gantt-ctx-menu" style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onClick={e => e.stopPropagation()}>
            <div className="gantt-ctx-item" onClick={() => {
              const v = filtered.find(vv => vv.operations.some(o => o.op_id === ctxMenu.op.op_id));
              if (v) setTaskCard({ tt_id: ctxMenu.op.tt_id, vehicle_num: v.vehicle_num, operations: v.operations.filter(item => item.tt_id === ctxMenu.op.tt_id) });
              setCtxMenu(null);
            }}>Открыть рейс</div>
            <div className="gantt-ctx-item" onClick={() => { setFactModal({ op: ctxMenu.op }); setCtxMenu(null); }}>
              Отметить факт
            </div>
          </div>
        </div>
      )}

      {/* ---- Fact marking modal ---- */}
      {factModal && (
        <FactMarkModal
          op={factModal.op}
          onClose={() => setFactModal(null)}
          onSave={async (op_id, fact_start, fact_end) => {
            const response = await fetch(`${API_BASE}/api/admin/transport/operations/${op_id}/fact`, {
              method: "PATCH",
              headers: apiHeaders({ "Content-Type": "application/json" }),
              body: JSON.stringify({ fact_start, fact_end }),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
            setFactModal(null);
            fetchGantt(ganttDate);
          }}
        />
      )}

      {/* ---- Task card modal ---- */}
      {taskCard && (
        <div className="gantt-card-overlay" onClick={() => setTaskCard(null)}>
          <div className="gantt-card" onClick={e => e.stopPropagation()}>
            <div className="gantt-card-title">Рейс #{taskCard.tt_id} · {taskCard.vehicle_num}</div>
            <div className="gantt-card-ops">
              <div className="gantt-card-ops-title">Цепочка операций</div>
              {taskCard.operations.map(op => (
                <div key={op.op_id} className="gantt-card-op">
                  <span className="gantt-card-op-dot"
                    style={{ background: OP_COLOR[op.operation_code] || "#94a3b8" }} />
                  <span style={{ minWidth: 90, fontSize: 11 }}>{OP_LABEL[op.operation_code] || op.operation_code}</span>
                  <span style={{ color: "#64748b", fontSize: 11 }}>
                    {planText(op, ganttDate)}
                  </span>
                  {op.fact_start && (
                    <span style={{ color: "#16a34a", fontSize: 10, marginLeft: 4 }}>
                      ✓ {stampText(op.fact_start, ganttDate)}
                    </span>
                  )}
                  {op.delta_min !== null && (
                    <span style={{
                      fontSize: 10, marginLeft: 4,
                      color: ganttDeviationColor(op.delta_min)
                    }}>
                      {op.delta_min > 0 ? "+" : ""}{op.delta_min}м
                    </span>
                  )}
                </div>
              ))}
            </div>
            <DriverNextTrips tripId={taskCard.tt_id} date={ganttDate} openTrip={onOpenDispatch} />
            <div className="gantt-card-body"><TransportTimePreflight key={taskCard.tt_id} tripId={taskCard.tt_id} apiBase={API_BASE} headers={apiHeaders()} actor={adminBasicAuth().split(":")[0]} /></div><div className="gantt-card-actions">
              <button className="gantt-back-btn" disabled={!onOpenDispatch} onClick={() => onOpenDispatch?.(ganttDate, taskCard.tt_id)} title="Открыть рейс у транспортного логиста для проверки и изменения назначения">Открыть рейс у логиста</button>
              <button className="gantt-card-close-btn" onClick={() => setTaskCard(null)}>Закрыть</button>
            </div>
          </div>
        </div>
      )}

      {tooltip && (
        <div
          className="gantt-tooltip"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className="gantt-tt-title">{OP_LABEL[tooltip.op.operation_code] || tooltip.op.operation_code}</div>
          <div className="gantt-tt-row">
            <span>План:</span>
            <span>{planText(tooltip.op, ganttDate)}</span>
          </div>
          {tooltip.op.fact_start && (
            <div className="gantt-tt-row">
              <span>Факт:</span>
              <span>{stampText(tooltip.op.fact_start, ganttDate)} – {tooltip.op.fact_end ? stampText(tooltip.op.fact_end, ganttDate) : "…"}</span>
            </div>
          )}
          {tooltip.op.delta_min !== null && (
            <div className="gantt-tt-row gantt-tt-delta"
              style={{ color: ganttDeviationColor(tooltip.op.delta_min) }}>
              <span>Δ:</span>
              <span>{tooltip.op.delta_min > 0 ? "+" : ""}{tooltip.op.delta_min} мин</span>
            </div>
          )}
          <div className="gantt-tt-row">
            <span>Длит.:</span>
            <span>{Math.round(tooltip.op.duration_min)} мин</span>
          </div>
        </div>
      )}
    </div>
  );
}
