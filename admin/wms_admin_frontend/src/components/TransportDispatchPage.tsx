import { adminAuthorization, adminBasicAuth, currentSessionCredentials, ApiRequestError } from "../api";
import { useTripDeepLink, useAvailableStPages, useWarehouseCatalog, useVisibleSelection, availableStQuery, stRowKey, StPagesBar, VehicleChange, saveDispatchEdit, summarizeAvailableSts, submitCluster, settleClusterPending, createTrip, usePendingTripCreate, TripCreateUncertain, useVehicleAvailability, shiftDay, loadResourceDirectories, type VehicleAvail } from "../features/transport";
import { TransportStPlaceRemoval } from "./TransportStPlaceRemoval";
import { localDayIso } from "./TransportGanttTime";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual"; // Sprint 102
import { BillingWarehouseCosts, BillingOrderDetailPanel, OpenBillingDialog, CarrierTripPrice, openCarrierInvoice, attachCarrierInvoice, detachCarrierInvoice, carrierInvoiceError, ensureCompatibleInvoiceIntent, changeCarrierInvoiceState, pendingCarrierLifecycle, CarrierInvoiceRefreshError } from "../features/finance";
import { DispatchGeography, RetailNetworkBadge, geography, useSnsAddresses, useDispatchSort, type DispatchAddress } from "./DispatchGeography";
import { dispatchQuantities, clusterCapacityPallets, taskPalletCount, taskPalletTotal, QuantityOrigin, DateOrigin, SnsOrderTime, DriverCoverage, DispatchCoverageWeek, DispatchOrderMap, DriverSelect, EditDriverSelect, selectedWarehouse, TripOperationButton, ResourceRefusal, type ResourceRefusalInfo } from "../features/transport";
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TransportTask = {
  ID: number;
  TRANSPORT: string | null;
  TRANSTYPE: string | null;
  CONDITION: string | null;
  SHIPMENT_DATE: string | null;
  VODITEL_ID: number | null;
  VODITEL_NAME: string | null;
  VODITEL_TEL: string | null;
  TK_NAME: string | null;
  IS_OWN_DRIVER: number | null;
  PRIMECHANIE: string | null;
  DOCK: string | null;
  SHIPMENT_TIME: string | null;
  TEMP_REGION: string | null;
  REGIONS: string | null;
  TEMP_WEIGHT: number | null;
  PRICE: number | null;
  VOLUME_M3: number | null;
  LOGIST: string | null;
  PAY_ORDER_ID: number | null;
  PALLET_COUNT: number; PHYSICAL_PALLET_COUNT?: number; SNS_ST_COUNT?: number;
  ST_COUNT: number;
  DELETED: number | null;
  READY_PERC: number | null;
  UNREADY_COUNT: number | null;
};

type TaskUpdateDraft = {
  transport?: string | null;
  voditel_id?: number | null;
  dock?: string | null;
  shipment_time?: string | null;
  shipment_date?: string | null;
  transtype?: string | null;
  primechanie?: string | null;
};

type TaskSt = {
  ST_NUMBER: string;
  ADDR: string | null;
  REGION: string | null;
  RAION: string | null;
  ORD: number | null;
  PALLETS_COUNT: number;
  BOXES_COUNT?: number | null; BOXES_ORIGIN?: string | null; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null;
  WEIGHT_KG: number;
  STDATE: string | null; DATE_ORIGIN?: string | null; ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; ORDER_EXPECTED_TIME_SOURCE?: string | null; TIME_WINDOW_ORIGIN?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null;
  ZONE: string | null;
  TIME_FROM: string | null;
  TIME_TO: string | null;
  LOAD_TYPE: string | null;
  WARE_ID: number | null;
  VERIFY_PERC: number | null;
  VOLUME_M3: number | null;
};

type AvailableSt = {
  ST_NUMBER: string;
  ADDR: string | null;
  REGION: string | null;
  RAION: string | null;
  PALLETS_COUNT: number;
  BOXES_COUNT?: number | null; BOXES_ORIGIN?: string | null; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null;
  WEIGHT_KG: number;
  VOLUME_M3: number | null;
  STDATE: string | null; DATE_ORIGIN?: string | null; ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; ORDER_EXPECTED_TIME_SOURCE?: string | null; TIME_WINDOW_ORIGIN?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null;
  DATE_LOAD: string | null;
  TRANSTASK_ID: number | null;
  TRANSPORT_TYPE: string | null;
  NEEDS_HYDRO_BOARD: number;
  STOL: number;
  PRIM1: string | null;
  NAPR: string | null;
  WARE_ID: number;
  VERIFY_PERC: number | null;
  SUGAR: number;
};

type Vehicle = {
  ID: number;
  NUM: string;
  TR_TYPE: string | null;
  MARKA: string | null;
  PALLETS: number | null;
  GIDROBORT: number;
};

type Driver = {
  ID: number;
  FULL_NAME: string | null;
  TEL: string | null;
  SOBSTVENNYY: number | null;
  DOVERENNOST_OT: string | null;
  TRANSPORT_NUM?: string | null;
};

type TransportType = {
  TRANSPORTTYPE: string;
  NAME: string | null;
};

type TransportCluster = {
  RAION: string;
  ST_COUNT: number;
  PALLET_COUNT: number;
  WEIGHT_KG: number;
  VOLUME_M3: number;
  STS: AvailableSt[];
};

type StPalletRow = {
  PALLET_UID: string;
  ZONE: string | null;
  LOAD_TYPE: string | null;
  ORD: number | null;
  ARTICUL: string | null;
  ORDER_WEIGHT: number; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null; BOXES_ORIGIN?: string | null;
  PACK_COUNT: number;
  ROW_VOLUME_M3: number;
};

type BillingOrder = {
  order_id: number;
  num: string | null;
  company: string | null;
  date_of_order: string | null;
  date_from: string | null;
  date_to: string | null;
  closed: number;
  payed: number;
  task_count?: number | null;
  total_price?: number | null; total_exact?: string;
  num_plat?: string | null;
};

type BillingOrderTask = {
  tt_id: number;
  transport: string | null;
  status: string | null;
  price: number;
  shipment_date: string | null;
};

// ---------------------------------------------------------------------------
// Config / API
// ---------------------------------------------------------------------------

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8088";
const ST_ROW_HEIGHT = 27;
const ST_ROW_HEIGHT_DENSE = 22;
function apiHeaders(): HeadersInit {
  return { Authorization: adminAuthorization(), "Content-Type": "application/json" };
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers: apiHeaders() });
  if (!res.ok) {
    let detail = res.statusText;
    try { const b = await res.json(); detail = typeof b?.detail === "object" && b.detail ? JSON.stringify(b.detail) : b?.detail || detail; } catch { /* */ }
    throw new Error(`${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

async function downloadBlob(path: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: adminAuthorization() },
  });
  if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function todayIso(): string { return localDayIso(); }
function shiftDate(iso: string, days: number): string {
  return shiftDay(iso.slice(0, 10), days);
}
function fmtDate(s: string | null): string { return s ? s.slice(0, 10) : "—"; }
function fmtTime(s: string | null): string {
  if (!s) return "";
  const t = s.includes("T") ? s.slice(11, 16) : s.slice(0, 5);
  return t || "";
}


function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function TransportDispatchPage({ onBack, initialDate, initialTrip, onOpenGantt }: { onBack: () => void; initialDate?: string; initialTrip?: number; onOpenGantt?: (date: string) => void }) {
  const [resourceIssue, setResourceIssue] = useState<ResourceRefusalInfo | null>(null);
  const [tasks, setTasks] = useState<TransportTask[]>([]);
  const [selectedTask, setSelectedTask] = useState<TransportTask | null>(null);
  const [taskSts, setTaskSts] = useState<TaskSt[]>([]);
  const stSectionRef = useRef<HTMLDivElement | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [transportTypes, setTransportTypes] = useState<TransportType[]>([]);

  const [stDenseMode, setStDenseMode] = useState(false);

  const [wareIdFilter, setWareIdFilter] = useState("");

  const [fpCollapsed, setFpCollapsed] = useState(() => lsGet("tms_fpCollapsed", "0") === "1");

  // Sprint 47 — localStorage persistence helpers
  function lsGet(key: string, fallback: string): string {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }

  const linkedDate = initialDate || new URLSearchParams(window.location.search).get("date") || "";
  const initialLinkedDate = /^\d{4}-\d{2}-\d{2}$/.test(linkedDate) && !Number.isNaN(Date.parse(`${linkedDate}T00:00:00`)) ? linkedDate : "";
  const [filterDate, setFilterDate] = useState(() => initialLinkedDate || lsGet("tms_filterDate", todayIso()));
  const [stDate, setStDate] = useState(() => initialLinkedDate || lsGet("tms_stDate", todayIso()));
  const [selectedStNums, setSelectedStNums] = useState<Set<string>>(new Set());
  const [showOrderMap, setShowOrderMap] = useState(false), [adjacentDays, setAdjacentDays] = useState(false);
  const [viewMode, setViewMode] = useState<"flat" | "clusters" | "geography">(
    () => (lsGet("tms_viewMode", "flat") as "flat" | "clusters" | "geography")
  );
  const [clusters, setClusters] = useState<TransportCluster[]>([]);
  const [expandedRaions, setExpandedRaions] = useState<Set<string>>(new Set());

  // Filters (Sprint 78: checkbox filters persisted in localStorage)
  const [addrMask, setAddrMask] = useState("");
  const [raionFilter, setRaionFilter] = useState("");
  const [stMask, setStMask] = useState("");
  const [stMaskExclude, setStMaskExclude] = useState(false);
  const [assembledOnly, setAssembledOnly] = useState(() => lsGet("tms_assembledOnly", "0") === "1");
  const [notAssembledOnly, setNotAssembledOnly] = useState(() => lsGet("tms_notAssembledOnly", "0") === "1");
  const [unassignedOnly, setUnassignedOnly] = useState(() => lsGet("tms_unassignedOnly", "1") === "1");
  const [dateTo, setDateTo] = useState<string>(() => lsGet("tms_dateTo", ""));
  const [maxWeightKg, setMaxWeightKg] = useState<number | null>(null);
  const [maxVolM3, setMaxVolM3] = useState<number | null>(null);
  const [trTypeFilter, setTrTypeFilter] = useState("");
  const [articulFilter, setArticulFilter] = useState("");

  const debouncedAddrMask = useDebounce(addrMask, 300);
  const debouncedRaion = useDebounce(raionFilter, 300);
  const debouncedStMask = useDebounce(stMask, 300);
  const debouncedMaxWeight = useDebounce(maxWeightKg, 500);
  const debouncedMaxVol = useDebounce(maxVolM3, 500);
  const debouncedArticul = useDebounce(articulFilter, 400);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sprint 42 — toast notifications
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  function showToast(msg: string) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3000);
  }
  const [createDialog, setCreateDialog] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState<TaskUpdateDraft>({});
  const editRef = useRef(editDraft);
  const refreshTask = useCallback((t: TransportTask) => { setSelectedTask(t); setTasks(prev => prev.map(x => x.ID === t.ID ? t : x)); }, []);
  editRef.current = editDraft;
  const lastClickedIdxRef = useRef<number | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefreshAt, setLastRefreshAt] = useState<string>("");

  const [editingTranstypeId, setEditingTranstypeId] = useState<number | null>(null);
  const [palletStNum, setPalletStNum] = useState<string | null>(null);
  const [stPallets, setStPallets] = useState<StPalletRow[]>([]);
  const [palletLoading, setPalletLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"tasks" | "routes" | "billing">(
    () => (lsGet("tms_activeTab", "tasks") as "tasks" | "routes" | "billing")
  );
  const [routeShipDate, setRouteShipDate] = useState(() => lsGet("tms_routeShipDate", todayIso()));
  const [routeTaskId, setRouteTaskId] = useState("");
  const [routeCarMask, setRouteCarMask] = useState("");
  const [routeCompanyMask, setRouteCompanyMask] = useState("");
  const [routeDateTo, setRouteDateTo] = useState("");
  const [routeNoPayments, setRouteNoPayments] = useState(false);
  const [routesXlsxLoading, setRoutesXlsxLoading] = useState(false);
  const [routeBriefMode, setRouteBriefMode] = useState(false);
  const [selectedTripStNums, setSelectedTripStNums] = useState<Set<string>>(new Set());
  // Sprint 72 — inline filter within trip detail STs
  const [tripStFilter, setTripStFilter] = useState("");
  // Sprint 74 — collapse trip detail STs section
  const [tripDetailCollapsed, setTripDetailCollapsed] = useState(false);
  // Sprint 89 — show only unready STs in trip detail
  const [tripStUnreadyOnly, setTripStUnreadyOnly] = useState(false);
  // Sprint 91 — sort trip detail STs by time window
  const [tripStSortByTime, setTripStSortByTime] = useState(false);
  // Sprint 92 — copy all ST numbers to clipboard
  const [tripStsCopied, setTripStsCopied] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [billingDialog, setBillingDialog] = useState(false);
  const [openingBilling, setOpeningBilling] = useState(false);
  const [clusterCreateRaion, setClusterCreateRaion] = useState<string | null>(null);
  const [clusterCreateLoading, setClusterCreateLoading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  // Наличие незавершённого (intent/unknown) создания обычного рейса для предупреждения в диалоге.
  const pendingCreate = usePendingTripCreate(createDialog, createLoading);

  const closeCreateDialog = useCallback(() => {
    if (createLoading) return;
    // pending/unknown не удаляется при закрытии: разрешение требует фактической сверки (resolveTripCreatePending).
    setCreateDialog(false);
  }, [createLoading]);

  const closeClusterDialog = useCallback(() => {
    if (clusterCreateLoading) return;
    // Кластерный intent не снимается при закрытии: он идемпотентен, повтор с тем же operation_id продолжит рейс.
    setClusterCreateRaion(null);
  }, [clusterCreateLoading]);
  const [billingOrder, setBillingOrder] = useState<BillingOrder | null>(null);
  const [billingActionLoading, setBillingActionLoading] = useState(false);

  // Price management (Sprint 18)
  const [priceRecalcLoading, setPriceRecalcLoading] = useState(false);
  const [priceLoading, setPriceLoading] = useState(false);
  const [manualPrice, setManualPrice] = useState("");

  // Billing registry (Sprint 17)
  const [billingOrders, setBillingOrders] = useState<BillingOrder[]>([]);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingDateFrom, setBillingDateFrom] = useState(() => {
    const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10);
  });
  const [billingDateTo, setBillingDateTo] = useState(todayIso());
  const [billingCompany, setBillingCompany] = useState("");
  const [billingStatus, setBillingStatus] = useState<"all" | "open" | "closed" | "paid">("all");

  // Billing order detail panel (Sprint 23)
  const [selectedBillingOrder, setSelectedBillingOrder] = useState<BillingOrder | null>(null);
  const [billingOrderTasks, setBillingOrderTasks] = useState<BillingOrderTask[]>([]);
  const [billingOrderTasksLoading, setBillingOrderTasksLoading] = useState(false);
  const debouncedRouteTaskId = useDebounce(routeTaskId, 300);
  const debouncedRouteCarMask = useDebounce(routeCarMask, 300);
  const debouncedRouteCompany = useDebounce(routeCompanyMask, 300);

  // ------------------------------------------------------------------
  // Sprint 96 — WebSocket real-time sync
  // ------------------------------------------------------------------
  const wsRef = useRef<WebSocket | null>(null);
  const wsReconnectDelay = useRef(1000); const wsStopped = useRef(false);
  const [wsStatus, setWsStatus] = useState<"connected" | "connecting" | "disconnected">("disconnected");

  const connectWS = useCallback(() => {
    if (wsStopped.current) return;
    setWsStatus("connecting");
    const apiUrl = new URL(API_BASE);
    const proto = apiUrl.protocol === "https:" ? "wss" : "ws";
    const {username: u, password: p} = currentSessionCredentials();
    const url = `${proto}://${apiUrl.host}/api/admin/transport/ws/dispatch?u=${encodeURIComponent(u)}&p=${encodeURIComponent(p)}`;
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { return; }
    wsRef.current = ws;
    ws.onopen = () => {
      setWsStatus("connected");
      wsReconnectDelay.current = 1000;
    };
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as { type: string; payload?: Record<string, unknown> };
        const tid = (msg.payload as { task_id?: number })?.task_id;
        switch (msg.type) {
          case "task_created":
          case "task_updated":
          case "task_closed":
          case "task_cancelled":
            // будет вызвано loadTasks ниже через ref
            wsTasksNeedReload.current = true;
            break;
          case "sts_assigned":
          case "st_unassigned":
          case "sts_bulk_unassigned":
            wsTasksNeedReload.current = true;
            wsStsNeedReload.current = true;
            wsAffectedTaskId.current = typeof tid === "number" ? tid : null;
            break;
        }
        // Короткий debounce чтобы не слать по 5 запросов при пачке событий
        if (wsReloadTimer.current) clearTimeout(wsReloadTimer.current);
        wsReloadTimer.current = window.setTimeout(() => {
          if (wsTasksNeedReload.current) { loadTasksRef.current?.(); wsTasksNeedReload.current = false; }
          if (wsStsNeedReload.current) { loadStsRef.current?.(); wsStsNeedReload.current = false; }
          if (wsStsNeedReload.current && wsAffectedTaskId.current) {
            const affId = wsAffectedTaskId.current;
            loadTaskStsRef.current?.(affId);
            wsAffectedTaskId.current = null;
          }
        }, 300);
      } catch { /* ignore */ }
    };
    ws.onclose = () => {
      clearInterval(ping); setWsStatus("disconnected");
      if (wsStopped.current) return; // leaving the page closes the socket; no reconnect loop may outlive it
      const delay = wsReconnectDelay.current;
      wsReconnectDelay.current = Math.min(delay * 2, 30000);
      setTimeout(connectWS, delay);
    };
    ws.onerror = () => { ws.close(); };
    // ping каждые 25 сек чтобы не закрылось
    const ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("ping"); }, 25000);
  }, []); // eslint-disable-line

  // Refs для стабильных ссылок на fetch-функции (устанавливаются ниже)
  const loadTasksRef = useRef<(() => void) | null>(null);
  const loadStsRef = useRef<(() => void) | null>(null);
  const loadTaskStsRef = useRef<((id: number) => void) | null>(null);
  const wsTasksNeedReload = useRef(false);
  const wsStsNeedReload = useRef(false);
  const wsAffectedTaskId = useRef<number | null>(null);
  const wsReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { wsStopped.current = false; connectWS(); return () => { wsStopped.current = true; wsRef.current?.close(); }; }, [connectWS]);

  // ------------------------------------------------------------------
  // Load reference data once
  // ------------------------------------------------------------------
  useEffect(() => {
    loadResourceDirectories<Vehicle, Driver, TransportType>().then(r => { setVehicles(r.vehicles); setDrivers([...r.drivers].sort((a, b) => Number(b.SOBSTVENNYY === 1) - Number(a.SOBSTVENNYY === 1))); setTransportTypes(r.types); if (r.error) setError(r.error); });
  }, []);

  // ------------------------------------------------------------------
  // Load tasks
  // ------------------------------------------------------------------
  const loadTasks = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      let url: string;
      if (activeTab === "routes") {
        const p = new URLSearchParams({ include_readiness: "true" });
        if (routeShipDate) p.set("shipment_date", routeShipDate);
        if (debouncedRouteTaskId) p.set("task_id", debouncedRouteTaskId);
        if (debouncedRouteCarMask) p.set("transport_mask", debouncedRouteCarMask);
        if (debouncedRouteCompany) p.set("company_mask", debouncedRouteCompany);
        if (routeDateTo) p.set("date_to", routeDateTo);
        if (routeNoPayments) p.set("no_payments_only", "true");
        url = `/api/admin/transport/tasks?${p}`;
      } else {
        url = `/api/admin/transport/tasks?shipment_date=${filterDate}&include_readiness=true`;
      }
      const data = await apiFetch<TransportTask[]>(url);
      setTasks(data);
    } catch (e) {
      setError(String(e));
      setTasks([]);
    } finally { setLoading(false); }
  }, [activeTab, filterDate, routeShipDate, debouncedRouteTaskId, debouncedRouteCarMask,
      debouncedRouteCompany, routeDateTo, routeNoPayments]);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  // Sprint 96 — держим актуальную ссылку на loadTasks для WS-обработчика
  useEffect(() => { loadTasksRef.current = loadTasks; }, [loadTasks]);

  const resetTaskDateToToday = useCallback(async () => {
    const nextDate = todayIso();
    setFilterDate(nextDate);
    setLoading(true); setError(null);
    try {
      const data = await apiFetch<TransportTask[]>(
        `/api/admin/transport/tasks?shipment_date=${nextDate}&include_readiness=true`
      );
      setTasks(data);
    } catch (e) {
      setError(String(e));
      setTasks([]);
    } finally { setLoading(false); }
  }, []);

  const resetRouteDateToToday = useCallback(async () => {
    const nextDate = todayIso();
    setRouteShipDate(nextDate);
    setLoading(true); setError(null);
    try {
      const p = new URLSearchParams({ include_readiness: "true", shipment_date: nextDate });
      if (debouncedRouteTaskId) p.set("task_id", debouncedRouteTaskId);
      if (debouncedRouteCarMask) p.set("transport_mask", debouncedRouteCarMask);
      if (debouncedRouteCompany) p.set("company_mask", debouncedRouteCompany);
      if (routeDateTo) p.set("date_to", routeDateTo);
      if (routeNoPayments) p.set("no_payments_only", "true");
      const data = await apiFetch<TransportTask[]>(`/api/admin/transport/tasks?${p}`);
      setTasks(data);
    } catch (e) {
      setError(String(e));
      setTasks([]);
    } finally { setLoading(false); }
  }, [debouncedRouteTaskId, debouncedRouteCarMask, debouncedRouteCompany, routeDateTo, routeNoPayments]);

  // ------------------------------------------------------------------
  // Load billing orders (Sprint 17)
  // ------------------------------------------------------------------
  const loadBillingOrders = useCallback(async () => {
    setBillingLoading(true);
    try {
      const p = new URLSearchParams();
      if (billingDateFrom) p.set("date_from", billingDateFrom);
      if (billingDateTo)   p.set("date_to", billingDateTo);
      if (billingCompany)  p.set("company", billingCompany);
      if (billingStatus === "open")   { p.set("closed", "0"); p.set("payed", "0"); }
      if (billingStatus === "closed") { p.set("closed", "1"); p.set("payed", "0"); }
      if (billingStatus === "paid")   { p.set("payed", "1"); }
      const data = await apiFetch<BillingOrder[]>(`/api/admin/transport/billing/orders?${p}`);
      setBillingOrders(data);
    } catch { setBillingOrders([]); } finally { setBillingLoading(false); }
  }, [billingDateFrom, billingDateTo, billingCompany, billingStatus]);

  useEffect(() => {
    if (activeTab === "billing") loadBillingOrders();
  }, [activeTab, loadBillingOrders]);

  // ------------------------------------------------------------------
  // Load billing order detail tasks (Sprint 23)
  // ------------------------------------------------------------------
  async function handleBillingOrderSelect(order: BillingOrder) {
    if (selectedBillingOrder?.order_id === order.order_id) {
      setSelectedBillingOrder(null);
      setBillingOrderTasks([]);
      return;
    }
    setSelectedBillingOrder(order);
    setBillingOrderTasksLoading(true);
    try {
      const data = await apiFetch<BillingOrderTask[]>(
        `/api/admin/transport/billing/orders/${order.order_id}/tasks`
      );
      setBillingOrderTasks(data);
    } catch { setBillingOrderTasks([]); } finally { setBillingOrderTasksLoading(false); }
  }

  // ------------------------------------------------------------------
  // Load available STs
  // ------------------------------------------------------------------
  // NI02.2 (C-0018): фильтры и склад уходят на сервер; страницы по 200 загружает useAvailableStPages.
  // При ошибке показывается ошибка и повтор — демоданные не подставляются.
  const stQuery = useMemo(() => availableStQuery({ stDate: adjacentDays && showOrderMap ? shiftDay(stDate, -1) : stDate, dateTo: adjacentDays && showOrderMap ? shiftDay(stDate, 1) : dateTo, wareId: wareIdFilter, unassignedOnly: adjacentDays && showOrderMap ? true : unassignedOnly, addrMask: debouncedAddrMask, raion: debouncedRaion, stMask: debouncedStMask, stMaskExclude,
    trType: trTypeFilter, assembledOnly, notAssembledOnly, maxWeight: debouncedMaxWeight, maxVol: debouncedMaxVol, articul: debouncedArticul }),
  [stDate, dateTo, adjacentDays, showOrderMap, wareIdFilter, debouncedAddrMask, debouncedRaion, debouncedStMask, stMaskExclude, trTypeFilter,
      assembledOnly, notAssembledOnly, unassignedOnly, debouncedMaxWeight, debouncedMaxVol, debouncedArticul]);
  const stPages = useAvailableStPages<AvailableSt>(stQuery);
  const availableSts = stPages.rows;
  const { addresses: snsAddresses, error: snsAddressError } = useSnsAddresses();
  const wareCatalog = useWarehouseCatalog();
  // Обновление после назначения/WS/автообновления перечитывает уже загруженные страницы того же запроса.
  const reloadStPages = stPages.reload;
  const loadAvailableSts = useCallback(async () => { await reloadStPages(); }, [reloadStPages]);
  // Выбор живёт только среди видимых СТ (в режиме районов — и среди СТ ответа /clusters).
  useVisibleSelection([...availableSts.map(s => s.ST_NUMBER), ...(viewMode === "clusters" ? clusters.flatMap(c => c.STS.map(s => s.ST_NUMBER)) : [])], setSelectedStNums);
  // Sprint 96 — держим актуальную ссылку на loadAvailableSts для WS-обработчика
  useEffect(() => { loadStsRef.current = loadAvailableSts; }, [loadAvailableSts]);

  // ------------------------------------------------------------------
  // Load clusters
  // ------------------------------------------------------------------
  const loadClusters = useCallback(async () => {
    try {
      const params = new URLSearchParams({ stdate: stDate });
      const data = await apiFetch<TransportCluster[]>(`/api/admin/transport/clusters?${params}`);
      setClusters(data);
    } catch (reason) {
      setClusters([]); setError(`Кластеры не загружены: ${String(reason)}`);
    }
  }, [stDate]);

  useEffect(() => {
    if (viewMode === "clusters") loadClusters();
  }, [viewMode, loadClusters]);

  // ------------------------------------------------------------------
  // Sprint 47 — persist key state to localStorage
  useEffect(() => { try { localStorage.setItem("tms_filterDate",   filterDate);   } catch { /* */ } }, [filterDate]);
  useEffect(() => { try { localStorage.setItem("tms_routeShipDate", routeShipDate); } catch { /* */ } }, [routeShipDate]);
  useEffect(() => { try { localStorage.setItem("tms_viewMode",     viewMode);     } catch { /* */ } }, [viewMode]);
  useEffect(() => { try { localStorage.setItem("tms_activeTab",    activeTab);    } catch { /* */ } }, [activeTab]);
  useEffect(() => { try { localStorage.setItem("tms_fpCollapsed",  fpCollapsed ? "1" : "0"); } catch { /* */ } }, [fpCollapsed]);
  // Sprint 78 — persist filter checkbox state
  useEffect(() => { try { localStorage.setItem("tms_unassignedOnly",    unassignedOnly    ? "1" : "0"); } catch { /* */ } }, [unassignedOnly]);
  useEffect(() => { try { localStorage.setItem("tms_assembledOnly",     assembledOnly     ? "1" : "0"); } catch { /* */ } }, [assembledOnly]);
  useEffect(() => { try { localStorage.setItem("tms_notAssembledOnly",  notAssembledOnly  ? "1" : "0"); } catch { /* */ } }, [notAssembledOnly]);
  // Sprint 82 — persist ST date and date-to filter
  useEffect(() => { try { localStorage.setItem("tms_stDate",  stDate);  } catch { /* */ } }, [stDate]);
  useEffect(() => { try { localStorage.setItem("tms_dateTo",  dateTo);  } catch { /* */ } }, [dateTo]);

  // Sprint 44 — global Escape handler
  // Sprint 68 — Ctrl+Enter: assign selected STs to current trip
  // Sprint 69 — Delete: bulk-unassign selected trip STs
  // ------------------------------------------------------------------
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      const inputType = tag === "INPUT" ? ((target as HTMLInputElement).type || "text") : "";
      const inTextInput = tag === "TEXTAREA"
        || tag === "SELECT"
        || (tag === "INPUT" && !["checkbox", "radio", "button", "submit"].includes(inputType));
      // Ctrl+Enter → add selected STs to trip
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        if (inTextInput) return;
        if (selectedStNums.size > 0 && selectedTask && activeTab === "tasks") {
          e.preventDefault();
          handleAssign();
        }
        return;
      }
      // Delete → unassign selected trip STs
      if (e.key === "Delete") {
        if (inTextInput) return;
        if (selectedTripStNums.size > 0 && selectedTask && activeTab === "tasks") {
          e.preventDefault();
          handleBulkUnassign();
        }
        return;
      }
      if (e.key !== "Escape") return;
      if (inTextInput) return;
      if (createDialog) { closeCreateDialog(); return; }
      if (clusterCreateRaion) { closeClusterDialog(); return; }
      if (editMode) { setEditMode(false); return; }
      if (selectedStNums.size > 0) { setSelectedStNums(new Set()); return; }
      if (selectedTripStNums.size > 0) { setSelectedTripStNums(new Set()); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [createDialog, clusterCreateRaion, editMode, selectedStNums, selectedTripStNums, selectedTask, activeTab, closeCreateDialog, closeClusterDialog]);

  // ------------------------------------------------------------------
  // Auto-refresh every 60 s (Sprint 37)
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      if (loading || createDialog || editMode || clusterCreateRaion || billingDialog) return;
      loadAvailableSts();
      loadTasks();
      if (viewMode === "clusters") loadClusters();
      setLastRefreshAt(new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }));
    }, 60_000);
    return () => clearInterval(id);
  }, [autoRefresh, loading, createDialog, editMode, clusterCreateRaion, billingDialog,
      loadAvailableSts, loadTasks, loadClusters, viewMode]);

  // ------------------------------------------------------------------
  // Select task
  // ------------------------------------------------------------------
  // Sprint 96 — WS ref для загрузки СТ выбранного рейса
  const reloadSelectedTaskSts = useCallback(async (taskId: number) => {
    try {
      const data = await apiFetch<TaskSt[]>(`/api/admin/transport/tasks/${taskId}/sts`);
      setTaskSts(data);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { loadTaskStsRef.current = reloadSelectedTaskSts; }, [reloadSelectedTaskSts]);

  async function selectTask(task: TransportTask) {
    setResourceIssue(null);
    setSelectedTask(task);
    setEditMode(false);
    setNoteText(task.PRIMECHANIE ?? "");
    setPalletStNum(null);
    setStPallets([]);
    setBillingOrder(null);
    setSelectedTripStNums(new Set());
    setTripStFilter(""); // Sprint 72: reset filter on task switch
    setTripDetailCollapsed(false); // Sprint 74: expand detail on task switch
    setTripStUnreadyOnly(false); // Sprint 89: reset unready-only toggle on task switch
    setTripStSortByTime(false); // Sprint 91: reset time-sort on task switch
    setTripStsCopied(false); // Sprint 92: reset copy feedback on task switch
    try {
      const data = await apiFetch<TaskSt[]>(`/api/admin/transport/tasks/${task.ID}/sts`);
      setTaskSts(data);
    } catch { setTaskSts([]); }
    if (task.PAY_ORDER_ID) {
      try {
        const bo = await apiFetch<BillingOrder>(
          `/api/admin/transport/billing/orders/${task.PAY_ORDER_ID}`
        );
        setBillingOrder(bo);
      } catch { setBillingOrder(null); }
    }
  }

  async function handleRecalculatePrice() {
    if (!selectedTask) return;
    setPriceRecalcLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ task_id: number; price: number }>(
        `/api/admin/transport/tasks/${selectedTask.ID}/recalculate-price`,
        { method: "POST" }
      );
      setSelectedTask(prev => prev ? { ...prev, PRICE: res.price } : prev);
      setTasks(prev => prev.map(t => t.ID === selectedTask.ID ? { ...t, PRICE: res.price } : t));
    } catch (e) { setError(carrierInvoiceError(e)); } finally { setPriceRecalcLoading(false); }
  }

  async function handleSetPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask || !manualPrice) return;
    const price = parseFloat(manualPrice);
    if (isNaN(price) || price < 0) return;
    setPriceLoading(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/transport/tasks/${selectedTask.ID}/price`, {
        method: "PATCH",
        body: JSON.stringify({ price }),
      });
      setSelectedTask(prev => prev ? { ...prev, PRICE: price } : prev);
      setTasks(prev => prev.map(t => t.ID === selectedTask.ID ? { ...t, PRICE: price } : t));
      setManualPrice("");
    } catch (e) { setError(carrierInvoiceError(e)); } finally { setPriceLoading(false); }
  }

  async function handleShowPallets(stNum: string) {
    if (palletStNum === stNum) { setPalletStNum(null); return; }
    setPalletStNum(stNum);
    setPalletLoading(true);
    try {
      const data = await apiFetch<StPalletRow[]>(
        `/api/admin/transport/sts/${encodeURIComponent(stNum)}/pallets`
      );
      setStPallets(data);
    } catch { setStPallets([]); } finally { setPalletLoading(false); }
  }

  // ------------------------------------------------------------------
  // Assign STs
  // ------------------------------------------------------------------
  // Sprint 57 — quick add ST by number
  const [quickAddInput, setQuickAddInput] = useState("");

  async function handleQuickAddSt() {
    const num = quickAddInput.trim();
    if (!selectedTask || !num) return;
    setLoading(true);
    try {
      const result = await apiFetch<{ assigned: number; warnings: string[] }>(
        `/api/admin/transport/tasks/${selectedTask.ID}/sts`,
        { method: "POST", body: JSON.stringify({ st_numbers: [num] }) }
      );
      if (result.warnings.length > 0) setError(result.warnings.join("; "));
      setQuickAddInput("");
      const reloads: Promise<void>[] = [selectTask(selectedTask), loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      showToast(`СТ ${num} добавлен в рейс #${selectedTask.ID}. Проверьте и пересчитайте операции.`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  async function handleAssign() {
    if (!selectedTask || selectedStNums.size === 0 || stPages.switching) return; // NI02.2: не по устаревшему набору
    setLoading(true);
    try {
      const result = await apiFetch<{ assigned: number; warnings: string[] }>(
        `/api/admin/transport/tasks/${selectedTask.ID}/sts`,
        { method: "POST", body: JSON.stringify({ st_numbers: Array.from(selectedStNums) }) }
      );
      if (result.warnings.length > 0) setError(result.warnings.join("; "));
      setSelectedStNums(new Set());
      const reloads: Promise<void>[] = [selectTask(selectedTask), loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      showToast(`${result.assigned} СТ добавлено в рейс #${selectedTask.ID}. Проверьте и пересчитайте операции.`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  // ------------------------------------------------------------------
  // Unassign ST
  // ------------------------------------------------------------------
  async function handleUnassign(stNumber: string) {
    if (!selectedTask) return;
    setLoading(true);
    try {
      await apiFetch(
        `/api/admin/transport/tasks/${selectedTask.ID}/sts/${encodeURIComponent(stNumber)}`,
        { method: "DELETE" }
      );
      const reloads: Promise<void>[] = [selectTask(selectedTask), loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      showToast(`СТ снята с рейса #${selectedTask.ID}. Проверьте и пересчитайте операции.`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  async function handleBulkUnassign() {
    if (!selectedTask || selectedTripStNums.size === 0) return;
    if (!confirm(`Снять ${selectedTripStNums.size} СТ с рейса #${selectedTask.ID}?`)) return;
    setLoading(true);
    try {
      await Promise.all(
        Array.from(selectedTripStNums).map(st =>
          apiFetch(
            `/api/admin/transport/tasks/${selectedTask.ID}/sts/${encodeURIComponent(st)}`,
            { method: "DELETE" }
          )
        )
      );
      const unassignedCount = selectedTripStNums.size;
      setSelectedTripStNums(new Set());
      const reloads: Promise<void>[] = [selectTask(selectedTask), loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      showToast(`${unassignedCount} СТ снято с рейса #${selectedTask.ID}. Проверьте и пересчитайте операции.`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  async function handleSetLoadType(stNumber: string, loadType: string) {
    if (!selectedTask) return;
    try {
      await apiFetch(
        `/api/admin/transport/tasks/${selectedTask.ID}/sts/${encodeURIComponent(stNumber)}/load-type`,
        { method: "PATCH", body: JSON.stringify({ load_type: loadType }) }
      );
      setTaskSts(prev => prev.map(s => s.ST_NUMBER === stNumber ? { ...s, LOAD_TYPE: loadType || null } : s));
    } catch (e) { setError(String(e)); }
  }

  async function handleSetOrder(stNumber: string, ord: number) {
    if (!selectedTask) return;
    try {
      await apiFetch(
        `/api/admin/transport/tasks/${selectedTask.ID}/sts/${encodeURIComponent(stNumber)}/order`,
        { method: "PATCH", body: JSON.stringify({ ord }) }
      );
      setTaskSts(prev => prev.map(s => s.ST_NUMBER === stNumber ? { ...s, ORD: ord } : s));
      showToast("Порядок изменён. Проверьте и пересчитайте операции рейса.");
    } catch (e) { setError(String(e)); }
  }

  async function handleCreate(params: {
    transtype: string; shipment_date: string; shipment_time: string;
    vehicle: string; driver_id: number | null; dock: string;
  }) {
    setCreateLoading(true);
    try {
      const res = await createTrip(params, Array.from(selectedStNums));
      if (res.warnings.length > 0) setError(res.warnings.join("; "));
      setSelectedStNums(new Set());
      setCreateDialog(false);
      const reloads: Promise<unknown>[] = [loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      const newTask = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${res.task_id}`);
      selectTask(newTask);
      showToast(`Рейс #${res.task_id} создан`);
    } catch (e) {
      if (e instanceof TripCreateUncertain) {
        // Потерян ответ начального POST: обновить список для сверки, без слепого повтора.
        await loadTasks();
      }
      setError(String(e));
    } finally { setCreateLoading(false); }
  }

  async function handleCreateFromCluster(params: {
    raion: string; transtype: string; shipment_time: string; vehicle: string; driver_id: number | null; dock: string;
  }) {
    const scope = { api: API_BASE, actor: adminBasicAuth().split(":", 1)[0] };
    setClusterCreateLoading(true);
    try {
      const res = await submitCluster(apiFetch, scope, params.raion, {
        stdate: stDate, transtype: params.transtype, vehicle: params.vehicle || null,
        driver_id: params.driver_id, dock: params.dock || null, ware_ids: null, shipment_time: params.shipment_time,
      });
      if (res.warnings.length > 0) setError(res.warnings.join("; "));
      try {
        await apiFetch(`/api/admin/transport/tasks/${res.task_id}`, {
          method: "PATCH",
          body: JSON.stringify({ shipment_time: params.shipment_time }),
        });
      } catch (e) {
        // Intent сохраняется: повтор с тем же operation_id продолжит этот рейс, а не создаст новый.
        throw new Error(`Рейс #${res.task_id} создан, но время не сохранено. Повторите сохранение или сверьте рейс. (${String(e)})`);
      }
      settleClusterPending(scope);
      setClusterCreateRaion(null);
      await Promise.all([loadTasks(), loadClusters(), loadAvailableSts()]);
      const newTask = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${res.task_id}`);
      setActiveTab("tasks");
      selectTask(newTask);
      showToast(`Рейс #${res.task_id} создан из кластера «${params.raion}», ${res.st_count} СТ`);
    } catch (e) { setError(String(e)); } finally { setClusterCreateLoading(false); }
  }

  const handleSaveEdit = () => saveDispatchEdit(selectedTask, editRef.current, {
    loading: setLoading, issue: setResourceIssue, error: setError,
    saved: updated => { setEditMode(false); setSelectedTask(updated); setTasks(prev => prev.map(t => t.ID === updated.ID ? updated : t)); },
  });

  async function handleClose() {
    if (!selectedTask) return;
    // Sprint 87 — warn if any trip STs are not fully assembled
    const unreadyCount = taskSts.filter(s => s.VERIFY_PERC !== null && s.VERIFY_PERC < 100).length;
    const confirmMsg = unreadyCount > 0
      ? `⚠ ${unreadyCount} из ${taskSts.length} СТ не полностью собраны.\nЗакрыть рейс #${selectedTask.ID} как отгруженный?`
      : `Закрыть рейс #${selectedTask.ID} как отгруженный?`;
    if (!confirm(confirmMsg)) return;
    const closedId = selectedTask.ID;
    setLoading(true);
    try {
      await apiFetch(`/api/admin/transport/tasks/${closedId}/close`, { method: "POST" });
      setSelectedTask(null); setTaskSts([]);
      await loadTasks();
      showToast(`Рейс #${closedId} закрыт`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  async function handleCancel() {
    if (!selectedTask) return;
    if (!confirm(`Отменить рейс #${selectedTask.ID}? Это действие необратимо.`)) return;
    const cancelledId = selectedTask.ID;
    setLoading(true);
    try {
      await apiFetch(`/api/admin/transport/tasks/${cancelledId}/cancel`, { method: "POST" });
      setSelectedTask(null); setTaskSts([]);
      await loadTasks();
      showToast(`Рейс #${cancelledId} отменён`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  // Sprint 88 — reschedule trip to next day
  async function handleRescheduleNextDay() {
    if (!selectedTask) return;
    const newDate = shiftDate(selectedTask.SHIPMENT_DATE ?? todayIso(), 1);
    if (!confirm(`Перенести рейс #${selectedTask.ID} на ${newDate}?`)) return;
    setLoading(true);
    try {
      await apiFetch(
        `/api/admin/transport/tasks/${selectedTask.ID}`,
        { method: "PATCH", body: JSON.stringify({ shipment_date: newDate }) }
      );
      const updated = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${selectedTask.ID}`);
      setSelectedTask(updated);
      setTasks(prev => prev.map(t => t.ID === updated.ID ? updated : t));
      showToast(`Рейс #${selectedTask.ID} перенесён на ${newDate}`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  // Sprint 38 — copy trip
  function handlePrintRoute() {
    if (!selectedTask || taskSts.length === 0) return;
    const task = selectedTask;
    const sts = taskSts;
    const date = task.SHIPMENT_DATE ?? "";
    const rows = sts.map((s, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${s.ORD ?? "—"}</td>
        <td>${s.ADDR ?? ""}</td>
        <td>${s.RAION ?? ""}</td>
        <td>${dispatchQuantities([s]) || "—"}</td>
        <td>${s.WEIGHT_KG.toFixed(0)}</td>
        <td style="min-width:80px">&nbsp;</td>
      </tr>`).join("");
    const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
      <title>Маршрутный лист №${task.ID}</title>
      <style>
        body { font: 12px Arial, sans-serif; margin: 20px; }
        h2 { font-size: 14px; margin-bottom: 4px; }
        .meta { font-size: 12px; margin-bottom: 12px; border: 1px solid #aaa; padding: 6px 10px; }
        .meta span { margin-right: 24px; }
        table { border-collapse: collapse; width: 100%; }
        th, td { border: 1px solid #888; padding: 4px 6px; font-size: 11px; }
        th { background: #f0f0f0; }
        tfoot td { font-weight: bold; }
        @media print { @page { size: A4 portrait; margin: 15mm; } }
      </style></head><body>
      <h2>Маршрутный лист — Рейс #${task.ID}</h2>
      <div class="meta">
        <span>Дата: <b>${date}</b></span>
        <span>Машина: <b>${task.TRANSPORT ?? "—"}</b>${task.TRANSTYPE ? ` (${task.TRANSTYPE})` : ""}</span>
        <span>Водитель: <b>${task.VODITEL_NAME ?? "—"}</b></span>
        <span>Док: <b>${task.DOCK ?? "—"}</b></span>
        <span>Статус: <b>${task.CONDITION ?? "Новый"}</b></span>
      </div>
      <table>
        <thead><tr>
          <th>#</th><th>Пор.</th><th>Адрес</th><th>Район</th>
          <th>Короба / паллеты</th><th>Вес кг</th><th>Подпись</th>
        </tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr>
          <td colspan="4">ИТОГО</td>
          <td>${dispatchQuantities(sts) || "—"}</td>
          <td>${sts.reduce((s, x) => s + x.WEIGHT_KG, 0).toFixed(0)}</td>
          <td></td>
        </tr></tfoot>
      </table>
      <script>window.onload=()=>{window.print();}<\/script>
      </body></html>`;
    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); }
  }

  async function handleCopyTask() {
    if (!selectedTask) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ task_id: number }>(
        "/api/admin/transport/tasks",
        { method: "POST", body: JSON.stringify({ transtype: selectedTask.TRANSTYPE, shipment_date: selectedTask.SHIPMENT_DATE }) }
      );
      const taskId = res.task_id;
      const patch: Record<string, string | number | null> = {};
      if (selectedTask.TRANSPORT)   patch.transport   = selectedTask.TRANSPORT;
      if (selectedTask.VODITEL_ID)  patch.voditel_id  = selectedTask.VODITEL_ID;
      if (selectedTask.DOCK)        patch.dock        = selectedTask.DOCK;
      if (selectedTask.SHIPMENT_TIME) patch.shipment_time = selectedTask.SHIPMENT_TIME;
      if (Object.keys(patch).length > 0) {
        await apiFetch(`/api/admin/transport/tasks/${taskId}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
      }
      const reloads: Promise<unknown>[] = [loadTasks(), loadAvailableSts()];
      if (viewMode === "clusters") reloads.push(loadClusters());
      await Promise.all(reloads);
      const newTask = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${taskId}`);
      setActiveTab("tasks");
      selectTask(newTask);
      showToast(`Рейс #${taskId} создан как копия рейса #${selectedTask.ID}`);
    } catch (e) { setError(String(e)); } finally { setLoading(false); }
  }

  async function handleUpdateTranstype(taskId: number, transtype: string) {
    setEditingTranstypeId(null);
    try {
      await apiFetch(`/api/admin/transport/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ transtype: transtype || null }),
      });
      setTasks(prev => prev.map(t => t.ID === taskId ? { ...t, TRANSTYPE: transtype || null } : t));
      if (selectedTask?.ID === taskId) setSelectedTask(prev => prev ? { ...prev, TRANSTYPE: transtype || null } : prev);
    } catch (e) { setError(String(e)); }
  }

  async function handleSaveNote() {
    if (!selectedTask) return;
    try {
      await apiFetch(`/api/admin/transport/tasks/${selectedTask.ID}`, {
        method: "PATCH",
        body: JSON.stringify({ primechanie: noteText }),
      });
      setSelectedTask(prev => prev ? { ...prev, PRIMECHANIE: noteText } : prev);
      setTasks(prev => prev.map(t => t.ID === selectedTask.ID ? { ...t, PRIMECHANIE: noteText } : t));
    } catch (e) { setError(String(e)); }
  }

  async function handleOpenBilling(existingOrderId: number | null) {
    if (!selectedTask) return;
    setOpeningBilling(true); setError("");
    try {
      let order: BillingOrder;
      ensureCompatibleInvoiceIntent(selectedTask.ID, existingOrderId);
      if (existingOrderId) {
        await attachCarrierInvoice(selectedTask.ID, existingOrderId);
        order = await apiFetch<BillingOrder>(
          `/api/admin/transport/tasks/${selectedTask.ID}/billing`
        );
        if (order.order_id !== existingOrderId) throw new Error("Состав счёта изменился после отправки. Обновите данные.");
      } else {
        const receipt = await openCarrierInvoice(selectedTask.ID);
        order = await apiFetch<BillingOrder>(`/api/admin/transport/tasks/${selectedTask.ID}/billing`);
        if (order.order_id !== receipt.order_id) throw new Error("Сохранённый результат не совпадает с текущим счётом рейса. Обновите данные.");
      }
      const updated = { ...selectedTask, PAY_ORDER_ID: order.order_id };
      setSelectedTask(updated);
      setTasks(prev => prev.map(t => t.ID === updated.ID ? updated : t));
      setBillingOrder(order);
      setBillingDialog(false);
    } catch (e) { setError(carrierInvoiceError(e)); } finally { setOpeningBilling(false); }
  }

  async function handleDetachFromBilling(retryInvoice?: number) {
    if (!selectedTask || (!retryInvoice && !billingOrder)) return;
    if (!retryInvoice && (billingOrder?.closed || billingOrder?.payed)) {
      setError("Нельзя снять рейс с закрытого или оплаченного счёта");
      return;
    }
    const invoiceId = retryInvoice || billingOrder!.order_id;
    if (!retryInvoice && !confirm(`Снять рейс #${selectedTask.ID} со счёта ${billingOrder?.num ?? `#${invoiceId}`}?`)) return;
    setBillingActionLoading(true);
    try {
      await detachCarrierInvoice(selectedTask.ID, invoiceId);
      const updated = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${selectedTask.ID}`);
      setSelectedTask(updated);
      setTasks(prev => prev.map(t => t.ID === updated.ID ? updated : t));
      setBillingOrder(null);
      if (updated.PAY_ORDER_ID) setError("Рейс снова включён в счёт. Обновите данные перед дальнейшими действиями.");
    } catch (e) { setError(carrierInvoiceError(e)); } finally { setBillingActionLoading(false); }
  }

  async function handleRoutesXlsx() {
    setRoutesXlsxLoading(true);
    try {
      const p = new URLSearchParams();
      if (routeShipDate) p.set("shipment_date", routeShipDate);
      if (routeDateTo) p.set("date_to", routeDateTo);
      if (routeTaskId) p.set("task_id", routeTaskId);
      if (routeCarMask) p.set("transport_mask", routeCarMask);
      if (routeCompanyMask) p.set("company_mask", routeCompanyMask);
      if (routeNoPayments) p.set("no_payments_only", "true");
      await downloadBlob(
        `/api/admin/transport/tasks/export.xlsx?${p}`,
        `transport_tasks_${routeShipDate || "all"}.xlsx`,
      );
    } catch (e) { setError(String(e)); } finally { setRoutesXlsxLoading(false); }
  }

  async function handleBillingState(action: "close" | "pay" | "reconcile") {
    if (!billingOrder) return;
    setError(""); setBillingActionLoading(true);
    try {
      const updated = await changeCarrierInvoiceState(billingOrder.order_id, action);
      if (updated) setBillingOrder({ ...billingOrder, closed: updated.closed, payed: updated.payed, total_exact: updated.total, task_count: updated.trips.length });
    } catch (e) { if (e instanceof CarrierInvoiceRefreshError || (e instanceof ApiRequestError && [401, 403, 404].includes(e.status))) setBillingOrder(null); setError(carrierInvoiceError(e)); } finally { setBillingActionLoading(false); }
  }

  useTripDeepLink<TransportTask>(task => {
    setActiveTab(initialTrip ? "tasks" : "routes"); setRouteTaskId(String(task.ID));
    if (task.SHIPMENT_DATE) setRouteShipDate(task.SHIPMENT_DATE.slice(0, 10));
    void selectTask(task);
  }, reason => setError(reason), initialTrip);

  // Sprint 45 — jump from assigned ST to its trip in the routes tab
  async function handleGotoTrip(taskId: number) {
    setActiveTab("routes");
    const found = tasks.find(t => t.ID === taskId);
    if (found) { selectTask(found); return; }
    try {
      const task = await apiFetch<TransportTask>(`/api/admin/transport/tasks/${taskId}`);
      setRouteShipDate(task.SHIPMENT_DATE ?? routeShipDate);
      await loadTasks();
      selectTask(task);
    } catch { /* ignore */ }
  }

  // ------------------------------------------------------------------
  // Toggle helpers
  // ------------------------------------------------------------------
  function toggleSt(stNum: string) {
    setSelectedStNums(prev => {
      const next = new Set(prev);
      next.has(stNum) ? next.delete(stNum) : next.add(stNum);
      return next;
    });
  }

  // Sprint 61 → NI02.2: склад фильтруется на сервере, строки уже отфильтрованы запросом.
  const wareFilteredSts = availableSts;
  const { field: stSortField, dir: stSortDir, toggle: toggleStSort, sorted: sortedSts } = useDispatchSort(wareFilteredSts, snsAddresses);

  // Sprint 102 — @tanstack/react-virtual: заменяет пагинацию и ручную виртуализацию
  // sortedSts = все видимые СТ (без пагинации); virtualizer рендерит только видимые строки
  const stVirtualRowHeight = stDenseMode ? ST_ROW_HEIGHT_DENSE : ST_ROW_HEIGHT;
  const stRowVirtualizer = useVirtualizer({
    count: viewMode === "flat" ? sortedSts.length : 0,  // кластерный режим не виртуализируется
    getScrollElement: () => stSectionRef.current,
    estimateSize: () => stVirtualRowHeight,
    overscan: 10,
  });
  const virtualItems = stRowVirtualizer.getVirtualItems();
  const stTotalVirtualHeight = stRowVirtualizer.getTotalSize();
  // visiblePagedSts: в flat-режиме только виртуализированные строки
  const visiblePagedSts = viewMode === "flat"
    ? virtualItems.map(vi => ({ ...sortedSts[vi.index], _vi: vi }))
    : sortedSts;
  const stVirtualTopPad = viewMode === "flat" && virtualItems.length > 0 ? virtualItems[0].start : 0;
  const stVirtualBottomPad = viewMode === "flat" && stTotalVirtualHeight > 0
    ? stTotalVirtualHeight - (virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].end : 0)
    : 0;

  function handleStToggle(stNum: string, idx: number) {
    lastClickedIdxRef.current = idx;
    toggleSt(stNum);
  }

  function handleShiftClick(idx: number) {
    const last = lastClickedIdxRef.current;
    if (last === null) { handleStToggle(sortedSts[idx].ST_NUMBER, idx); return; }
    const [a, b] = [Math.min(last, idx), Math.max(last, idx)];
    const range = sortedSts.slice(a, b + 1).map(s => s.ST_NUMBER);
    setSelectedStNums(prev => {
      const next = new Set(prev);
      const allSel = range.every(n => next.has(n));
      range.forEach(n => allSel ? next.delete(n) : next.add(n));
      return next;
    });
    lastClickedIdxRef.current = idx;
  }

  function handleSelectByField(field: "RAION" | "REGION", value: string | null) {
    if (!value) return;
    setSelectedStNums(prev => {
      const next = new Set(prev);
      availableSts.filter(s => s[field] === value).forEach(s => next.add(s.ST_NUMBER));
      return next;
    });
  }

  function toggleRaion(raion: string) {
    setExpandedRaions(prev => {
      const next = new Set(prev);
      next.has(raion) ? next.delete(raion) : next.add(raion);
      return next;
    });
  }

  // ------------------------------------------------------------------
  // Sprint 39 — active filter count + reset
  // ------------------------------------------------------------------
  const activeFilterCount = [
    addrMask,
    raionFilter,
    stMask,
    stMaskExclude,
    assembledOnly,
    notAssembledOnly,
    !unassignedOnly,
    dateTo,
    maxWeightKg != null,
    maxVolM3 != null,
    trTypeFilter,
    articulFilter,
  ].filter(Boolean).length;

  function handleResetFilters() {
    setAddrMask("");
    setRaionFilter("");
    setStMask("");
    setStMaskExclude(false);
    setAssembledOnly(false);
    setNotAssembledOnly(false);
    setUnassignedOnly(true);
    setDateTo("");
    setMaxWeightKg(null);
    setMaxVolM3(null);
    setTrTypeFilter("");
    setArticulFilter("");
  }

  const selectedStSummary = useMemo(
    () => summarizeAvailableSts(availableSts, selectedStNums),
    [availableSts, selectedStNums],
  );
  const selSts = selectedStSummary.rows;
  const selM = selectedStSummary.weight;
  const selV = selectedStSummary.volume;

  const visibleStSummary = useMemo(() => summarizeAvailableSts(wareFilteredSts), [wareFilteredSts]);
  const allM = visibleStSummary.weight;
  const allV = visibleStSummary.volume;
  const tripP = taskSts.filter(x => !x.ST_NUMBER.startsWith("SNSD-")).reduce((s, x) => s + (x.PALLETS_COUNT || 0), 0);
  const tripM = taskSts.reduce((s, x) => s + (x.WEIGHT_KG || 0), 0);
  const tripV = taskSts.reduce((s, x) => s + (x.VOLUME_M3 || 0), 0);

  // Sprint 72 — filter within trip detail STs
  // Sprint 89 — also filter by unready-only toggle
  // Sprint 91 — also sort by TIME_FROM when toggled
  const filteredTaskSts = (() => {
    let sts = taskSts;
    if (tripStFilter) {
      const q = tripStFilter.toLowerCase();
      sts = sts.filter(s =>
        s.ST_NUMBER.toLowerCase().includes(q)
        || (s.ADDR ?? "").toLowerCase().includes(q)
        || (s.REGION ?? "").toLowerCase().includes(q)
      );
    }
    if (tripStUnreadyOnly) {
      sts = sts.filter(s => s.VERIFY_PERC !== null && s.VERIFY_PERC < 100);
    }
    if (tripStSortByTime) {
      sts = [...sts].sort((a, b) => {
        const fa = fmtTime(a.TIME_FROM) || "99:99";
        const fb = fmtTime(b.TIME_FROM) || "99:99";
        return fa.localeCompare(fb);
      });
    }
    return sts;
  })();

  const selectedVehicle = vehicles.find(v => v.NUM === selectedTask?.TRANSPORT);

  // Sprint 40 — day summary (computed from already-loaded tasks list)
  const dayTotalTasks   = tasks.length;
  const dayTotalPallets = taskPalletTotal(tasks);
  const dayTotalWeight  = tasks.reduce((s, t) => s + (t.TEMP_WEIGHT  || 0), 0);
  const dayClosedTasks  = tasks.filter(t => t.CONDITION === "Отгружен").length;
  // Sprint 93 — empty trips warning (active trips with 0 STs/pallets)
  const dayEmptyTasks = tasks.filter(
    t => t.CONDITION !== "Отгружен" && t.CONDITION !== "Отменён" && !(t.ST_COUNT > 0)
  ).length;

  // Sprint 43 — sortable trips table (tasks tab)
  const [tasksSortField, setTasksSortField] = useState<string | null>(null);
  const [tasksSortDir, setTasksSortDir]   = useState<"asc" | "desc">("asc");

  function toggleTasksSort(field: string) {
    if (tasksSortField === field) {
      setTasksSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setTasksSortField(field);
      setTasksSortDir("asc");
    }
  }

  const sortedTasks = tasksSortField
    ? [...tasks].sort((a, b) => {
        const vaRaw = tasksSortField === "PALLET_COUNT" ? taskPalletCount(a) : (a as Record<string, unknown>)[tasksSortField];
        const vbRaw = tasksSortField === "PALLET_COUNT" ? taskPalletCount(b) : (b as Record<string, unknown>)[tasksSortField];
        const aEmpty = vaRaw == null || vaRaw === "";
        const bEmpty = vbRaw == null || vbRaw === "";
        if (aEmpty && bEmpty) return 0;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        const va = typeof vaRaw === "string" ? vaRaw.toLowerCase() : vaRaw;
        const vb = typeof vbRaw === "string" ? vbRaw.toLowerCase() : vbRaw;
        const cmp = va < vb ? -1 : va > vb ? 1 : 0;
        return tasksSortDir === "asc" ? cmp : -cmp;
      })
    : tasks;

  // Sprint 41 — client-side status filter for routes tab
  const [routeCondFilter, setRouteCondFilter] = useState<"all" | "active" | "closed" | "cancelled">("all");
  const routeCondCounts = {
    active:    tasks.filter(t => t.CONDITION !== "Отгружен" && t.CONDITION !== "Отменён").length,
    closed:    tasks.filter(t => t.CONDITION === "Отгружен").length,
    cancelled: tasks.filter(t => t.CONDITION === "Отменён").length,
  };
  const filteredRouteTasks = routeCondFilter === "all"       ? tasks
    : routeCondFilter === "active"    ? tasks.filter(t => t.CONDITION !== "Отгружен" && t.CONDITION !== "Отменён")
    : routeCondFilter === "closed"    ? tasks.filter(t => t.CONDITION === "Отгружен")
    : tasks.filter(t => t.CONDITION === "Отменён");

  // Sprint 59 — quick search in routes tab
  const [routeSearchQuery, setRouteSearchQuery] = useState("");
  const searchedRouteTasks = routeSearchQuery.trim()
    ? filteredRouteTasks.filter(t => {
        const q = routeSearchQuery.trim().toLowerCase();
        return (
          String(t.ID).includes(q) ||
          (t.TRANSPORT ?? "").toLowerCase().includes(q) ||
          (t.VODITEL_NAME ?? "").toLowerCase().includes(q) ||
          (t.REGIONS ?? "").toLowerCase().includes(q) ||
          (t.TK_NAME ?? "").toLowerCase().includes(q)
        );
      })
    : filteredRouteTasks;

  // Sprint 85 — routes tab summary (visible trips aggregate)
  const routeTotalPallets = taskPalletTotal(searchedRouteTasks);
  const routeTotalWeight  = searchedRouteTasks.reduce((s, t) => s + (t.TEMP_WEIGHT  || 0), 0);
  const routeClosedCount  = searchedRouteTasks.filter(t => t.CONDITION === "Отгружен").length;

  // Sprint 81 — ↑/↓ keyboard navigation between trips
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const list = activeTab === "tasks" ? sortedTasks : searchedRouteTasks;
      if (list.length === 0) return;
      e.preventDefault();
      const idx = selectedTask ? list.findIndex(t => t.ID === selectedTask.ID) : -1;
      const next = e.key === "ArrowDown"
        ? (list[idx + 1] ?? list[0])
        : (list[idx - 1] ?? list[list.length - 1]);
      if (next) selectTask(next);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeTab, sortedTasks, searchedRouteTasks, selectedTask]);

  // Sprint 81 — scroll selected trip row into view on keyboard navigation
  useEffect(() => {
    if (!selectedTask) return;
    document.querySelector(`[data-taskid="${selectedTask.ID}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedTask]);

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------
  return (
    <div className="dispatch-shell">
      {/* Topbar */}
      <header className="dispatch-topbar">
        <button className="dispatch-back" onClick={onBack}>◄</button>
        <div className="dispatch-title">
          <h1>АРМ транспортного логиста</h1>
          <span className="dispatch-subtitle">Заявки, маршруты и назначение ресурсов</span>
        </div>
        <button className="dispatch-back" onClick={() => onOpenGantt?.(filterDate)} disabled={!onOpenGantt} title="Открыть занятость водителей и машин на дату рейсов">АРМ диспетчера · Гант →</button>
        {loading && <span className="dispatch-spinner">●</span>}
        {/* Sprint 96 — WS connection status */}
        <span
          className={`dispatch-ws-indicator dispatch-ws-${wsStatus}`}
          title={wsStatus === "connected" ? "Синхронизация активна" : wsStatus === "connecting" ? "Подключение…" : "Нет синхронизации"}
        >
          ● WS
        </span>
        {error && (
          <span className="dispatch-error" title={error} onClick={() => setError(null)} style={{ cursor: "pointer" }}>
            ⚠ {error.slice(0, 120)}
          </span>
        )}
      </header>

      {/* Sprint 42 — toast notification */}
      {toastMsg && (
        <div className="dispatch-toast" onClick={() => setToastMsg(null)}>
          ✓ {toastMsg}
        </div>
      )}

      <div className="dispatch-workspace">
        {/* ============================================================
            LEFT — Cluster sidebar (Sprint 31, visible when clusters mode)
            ============================================================ */}
        {viewMode === "clusters" && activeTab === "tasks" && (
          <ClusterSidebar
            clusters={clusters}
            expandedRaions={expandedRaions}
            onToggle={toggleRaion}
            onCreateTask={raion => setClusterCreateRaion(raion)}
          />
        )}

        {/* ============================================================
            CENTER
            ============================================================ */}
        <div className="dispatch-center">

          {/* ---- Tab bar ---- */}
          <div className="dispatch-tabs">
            <button
              className={`dispatch-tab${activeTab === "tasks" ? " active" : ""}`}
              onClick={() => { setActiveTab("tasks"); setSelectedTask(null); setTaskSts([]); }}>
              Заявки
              {/* Sprint 65 — selection count badge */}
              {selectedStNums.size > 0 && (
                <span className="dispatch-tab-badge">{selectedStNums.size}</span>
              )}
            </button>
            <button
              className={`dispatch-tab${activeTab === "routes" ? " active" : ""}`}
              onClick={() => { setActiveTab("routes"); setSelectedTask(null); setTaskSts([]); }}>
              Маршруты
            </button>
            <button
              className={`dispatch-tab${activeTab === "billing" ? " active" : ""}`}
              onClick={() => { setActiveTab("billing"); setSelectedTask(null); setTaskSts([]); }}>
              Биллинг
            </button>
          </div>

          {activeTab === "tasks" && <>

          {/* ---- ST toolbar ---- */}
          <div className="dispatch-st-toolbar">
            <label className="dispatch-tbl-label">
              Дата СТ:
              <input type="date" value={stDate}
                onChange={e => { setStDate(e.target.value); setSelectedStNums(new Set()); }} />
            </label>
            <div className="dispatch-vmtoggle" role="group" aria-label="Представление заявок"><button type="button" className={!showOrderMap ? "active" : ""} aria-pressed={!showOrderMap} title="Показать заявки в таблице" onClick={() => setShowOrderMap(false)}>Список</button><button type="button" className={showOrderMap ? "active" : ""} aria-pressed={showOrderMap} title="Показать загруженные заявки на карте" onClick={() => setShowOrderMap(true)}>Карта</button></div>
            <div className="dispatch-vmtoggle" style={{display: showOrderMap ? "none" : undefined}}>
              <button className={viewMode === "flat" ? "active" : ""} onClick={() => setViewMode("flat")}>По СТ</button>
              <button className={viewMode === "geography" ? "active" : ""} onClick={() => setViewMode("geography")} title="Группировать загруженные заявки по городу и району">Город / район</button>
              <button className={viewMode === "clusters" ? "active" : ""} onClick={() => setViewMode("clusters")} disabled={!!addrMask || !!raionFilter} title={addrMask || raionFilter ? "При географическом фильтре используйте список или группировку по городу и району" : "Открыть серверные кластеры для создания рейса"}>Кластеры</button>
            </div>
            {!showOrderMap && viewMode === "clusters" && (
              <div className="dispatch-cluster-expand-btns">
                <button className="dispatch-cluster-exp-btn" title="Развернуть все районы"
                  onClick={() => setExpandedRaions(new Set(clusters.map(c => c.RAION)))}>⊞ Все</button>
                <button className="dispatch-cluster-exp-btn" title="Свернуть все районы"
                  onClick={() => setExpandedRaions(new Set())}>⊟ Нет</button>
              </div>
            )}
            <span className="dispatch-pmv dispatch-pmv-all" title="Итоги по загруженным СТ (не по всем СТ периода)">
              {dispatchQuantities(wareFilteredSts) && <>{dispatchQuantities(wareFilteredSts)}&nbsp;·&nbsp;</>}<QuantityOrigin value={allM.toFixed(0)} origin={wareFilteredSts.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} />&nbsp;кг&nbsp;·&nbsp;<QuantityOrigin value={allV.toFixed(1)} origin={wareFilteredSts.find(s => s.VOLUME_ORIGIN?.startsWith("ESTIMATED"))?.VOLUME_ORIGIN} />&nbsp;м³ {wareFilteredSts.some(s => s.BOXES_ORIGIN === "ESTIMATED_GLOBAL_MEDIAN") && <span role="status"> · ≈ оценка по общей выборке, не подтверждено</span>}
            </span>
            {snsAddressError && <span className="dispatch-address-secondary" role="status">Справочник адресов SNS недоступен</span>}
            {viewMode === "geography" && <span className="dispatch-pmv-all" title="Загружайте следующие страницы, чтобы увидеть остальные заявки">Группировка по загруженным заявкам{stPages.hasMore ? " · есть ещё" : ""}</span>}
            {selectedStNums.size > 0 && selectedTask && (
              <button className="dispatch-add-btn" onClick={handleAssign} disabled={loading || stPages.switching}
                title="Ctrl+Enter">
                Добавить в рейс #{selectedTask.ID}
              </button>
            )}
            {selectedStNums.size > 0 && !selectedTask && (
              <span className="dispatch-hint">↓ Выберите рейс</span>
            )}
            <button className="dispatch-refresh-btn"
              onClick={() => { loadAvailableSts(); if (viewMode === "clusters") loadClusters(); }}
              title="Обновить список СТ">⟳</button>
            <label className="dispatch-autorefresh-toggle" title="Автообновление каждые 60 сек">
              <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} />
              Авто
            </label>
            {autoRefresh && lastRefreshAt && <span className="dispatch-last-refresh">{lastRefreshAt}</span>}
            {/* Sprint 61 → NI02.2 — серверный фильтр склада по справочнику складов */}
            {wareCatalog.items
              ? <select className="dispatch-ware-select" aria-label="Склад СТ"
                  value={wareIdFilter}
                  onChange={e => { setWareIdFilter(e.target.value); setSelectedStNums(new Set()); }}
                  title="Фильтр по складу выполняется на сервере">
                  <option value="">Все склады</option>
                  {wareIdFilter && !wareCatalog.items.some(w => String(w.id) === wareIdFilter) && <option value={wareIdFilter}>Скл. {wareIdFilter}</option>}
                  {wareCatalog.items.map(w => (
                    <option key={w.id} value={String(w.id)}>Скл. {w.id}{w.name ? " · " + w.name : ""}</option>
                  ))}
                </select>
              : <input className="dispatch-ware-select" aria-label="Номер склада СТ" inputMode="numeric" placeholder="Склад №"
                  defaultValue={wareIdFilter} key={"ware-input-" + wareIdFilter}
                  title={"Фильтр по складу на сервере; " + (wareCatalog.reason || "справочник загружается")}
                  onKeyDown={e => { if (e.key === "Enter") { const v = e.currentTarget.value.trim(); if (v === "" || /^[1-9][0-9]{0,9}$/.test(v)) { setWareIdFilter(v); setSelectedStNums(new Set()); } } }}
                  onBlur={e => { const v = e.currentTarget.value.trim(); if ((v === "" || /^[1-9][0-9]{0,9}$/.test(v)) && v !== wareIdFilter) { setWareIdFilter(v); setSelectedStNums(new Set()); } }} />}
            <StPagesBar rows={availableSts.length} pages={stPages.pages} hasMore={stPages.hasMore} loading={stPages.loading} error={stPages.error}
              period={adjacentDays && showOrderMap ? shiftDay(stDate, -1) + " — " + shiftDay(stDate, 1) : dateTo && dateTo !== stDate ? stDate + " — " + dateTo : stDate}
              onMore={() => { void stPages.loadMore(); }} onRetry={() => { void stPages.retry(); }} />
            {/* Sprint 63 — not-assembled badge; Sprint 64 — click to select */}
            {(() => {
              const notReadySts = wareFilteredSts.filter(s => s.VERIFY_PERC != null && s.VERIFY_PERC < 100);
              return notReadySts.length > 0
                ? <button className="dispatch-notready-badge dispatch-notready-select-btn"
                    title="Выделить все несобранные среди загруженных СТ"
                    onClick={() => setSelectedStNums(prev => {
                      const next = new Set(prev);
                      notReadySts.forEach(s => next.add(s.ST_NUMBER));
                      return next;
                    })}>
                    ⚠ {notReadySts.length} не собрано
                  </button>
                : null;
            })()}
            {/* Sprint 49 — dense mode toggle */}
            <label className="dispatch-dense-toggle" title="Компактный режим: уменьшить отступы в таблице СТ">
              <input type="checkbox" checked={stDenseMode} onChange={e => setStDenseMode(e.target.checked)} />
              Компактно
            </label>
          </div>

          {/* ---- Available STs table ---- */}
          {showOrderMap && <DispatchOrderMap date={stDate} warehouse={wareIdFilter} rows={sortedSts} selected={selectedStNums} onToggle={toggleSt} hasMore={stPages.hasMore} adjacentDays={adjacentDays} onAdjacentDays={setAdjacentDays} />}
          {!showOrderMap && <div
            className="dispatch-st-section"
            ref={stSectionRef}
            data-virtualized={viewMode === "flat" ? "true" : "false"}
          >
            <table className={`dispatch-grid${stDenseMode ? " dispatch-grid-dense" : ""}`}>
              <thead>
                <tr>
                  <th style={{ width: 22 }}>
                    {viewMode === "flat" && sortedSts.length > 0 && (
                      <input
                        type="checkbox"
                        title={`Выделить / снять все загруженные СТ (${sortedSts.length})`}
                        checked={sortedSts.length > 0 && sortedSts.every(s => selectedStNums.has(s.ST_NUMBER))}
                        onChange={() => {
                          const allSelected = sortedSts.every(s => selectedStNums.has(s.ST_NUMBER));
                          if (allSelected) {
                            setSelectedStNums(new Set());
                          } else {
                            setSelectedStNums(new Set(sortedSts.map(s => s.ST_NUMBER)));
                          }
                        }}
                      />
                    )}
                  </th>
                  <th className="dispatch-sortable-th" title="Склад" onClick={() => toggleStSort("WARE_ID")}>Скл{stSortField === "WARE_ID" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th title="Сигареты СНС: короба; напитки СНС: —; остальные заявки: паллеты">Кор. / пал.</th>
                  <th className="dispatch-sortable-th" title="≈ означает расчётное значение; наведите на ячейку для источника" onClick={() => toggleStSort("WEIGHT_KG")}>Вес{stSortField === "WEIGHT_KG" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" title="≈ означает расчётное значение; наведите на ячейку для источника" onClick={() => toggleStSort("VOLUME_M3")}>Объём{stSortField === "VOLUME_M3" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" title="Город доставки" onClick={() => toggleStSort("REGION")}>Город{stSortField === "REGION" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" title="Район доставки" onClick={() => toggleStSort("RAION")}>Район{stSortField === "RAION" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("ADDR")}>Адрес / клиент{stSortField === "ADDR" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("ST_NUMBER")}>СТ №{stSortField === "ST_NUMBER" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("TRANSTASK_ID")}>В рейсе{stSortField === "TRANSTASK_ID" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("STDATE")}>Дата СТ{stSortField === "STDATE" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("VERIFY_PERC")}>%{stSortField === "VERIFY_PERC" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" onClick={() => toggleStSort("TRANSPORT_TYPE")}>Тип ТС{stSortField === "TRANSPORT_TYPE" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th className="dispatch-sortable-th" title="Направление" onClick={() => toggleStSort("NAPR")}>Напр.{stSortField === "NAPR" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                  <th title="Стол-лифт">Стол</th>
                  <th title="Примечание">Прим.</th>
                  <th className="dispatch-sortable-th" title="Полнопалетная отборка" onClick={() => toggleStSort("SUGAR")}>Полнопал.{stSortField === "SUGAR" ? (stSortDir === "asc" ? " ▲" : " ▼") : ""}</th>
                </tr>
              </thead>
              <tbody>
                {viewMode === "flat" && (
                  sortedSts.length === 0
                    ? <tr><td colSpan={17} className="dispatch-grid-empty">{stPages.error ? "СТ не загружены: " + stPages.error : stPages.loading ? "Загружаем СТ…" : "Нет свободных СТ по текущим фильтрам"}</td></tr>
                    : (
                        <>
                          {stVirtualTopPad > 0 && (
                            <tr className="dispatch-virtual-spacer" aria-hidden="true">
                              <td colSpan={17} style={{ height: stVirtualTopPad }} />
                            </tr>
                          )}
                          {/* Sprint 102 — render only virtualizer items */}
                          {visiblePagedSts.map((st) => {
                            const vi = (st as AvailableSt & { _vi?: { index: number } })._vi;
                            const idx = vi ? vi.index : 0;
                            return (
                              <AvailableStRow key={stRowKey(st)} st={st} idx={idx}
                                location={geography(st, snsAddresses)}
                                checked={selectedStNums.has(st.ST_NUMBER)}
                                onToggle={() => handleStToggle(st.ST_NUMBER, idx)}
                                onShiftClick={handleShiftClick}
                                onSelectByField={handleSelectByField}
                                onGotoTrip={handleGotoTrip} />
                            );
                          })}
                          {stVirtualBottomPad > 0 && (
                            <tr className="dispatch-virtual-spacer" aria-hidden="true">
                              <td colSpan={17} style={{ height: stVirtualBottomPad }} />
                            </tr>
                          )}
                        </>
                      )
                )}
                {viewMode === "geography" && (sortedSts.length === 0
                  ? <tr><td colSpan={17} className="dispatch-grid-empty">{stPages.error || "Нет загруженных заявок по текущим фильтрам"}</td></tr>
                  : <DispatchGeography rows={sortedSts} addresses={snsAddresses} selected={selectedStNums}
                      onSelect={nums => setSelectedStNums(prev => { const next = new Set(prev); const remove = nums.every(n => next.has(n)); nums.forEach(n => remove ? next.delete(n) : next.add(n)); return next; })}
                      renderRow={st => <AvailableStRow key={stRowKey(st)} st={st} location={geography(st, snsAddresses)} checked={selectedStNums.has(st.ST_NUMBER)} onToggle={() => toggleSt(st.ST_NUMBER)} onGotoTrip={handleGotoTrip} />} />)}
                {viewMode === "clusters" && (
                  clusters.length === 0
                    ? <tr><td colSpan={16} className="dispatch-grid-empty">Нет свободных СТ</td></tr>
                    : clusters.map(cluster => (
                        <ClusterGroup
                          key={cluster.RAION}
                          cluster={cluster}
                          expanded={expandedRaions.has(cluster.RAION)}
                          onToggle={() => toggleRaion(cluster.RAION)}
                          selectedNums={selectedStNums}
                          onToggleSt={toggleSt}
                          onCreateTask={() => setClusterCreateRaion(cluster.RAION)}
                        />
                      ))
                )}
              </tbody>
            </table>
          </div>}

          {/* Sprint 60 — pagination bar */}
          {/* Sprint 102 — пагинация заменена виртуализацией; показываем итог */}
          {!showOrderMap && viewMode === "flat" && sortedSts.length > 0 && (
            <div className="dispatch-st-pagination dispatch-st-virtual-info">
              <span className="dispatch-page-info">Загружено СТ: {sortedSts.length}{stPages.hasMore ? " · есть ещё на сервере" : ""} · виртуализация активна</span>
            </div>
          )}

          {/* Sprint 51 — sticky selection bar */}
          {selectedStNums.size > 0 && (
            <div className="dispatch-sel-bar">
              <span className="dispatch-sel-bar-count">{selectedStNums.size} выбр.</span>
              {dispatchQuantities(selSts) && <><span className="dispatch-sel-bar-sep">·</span><span className="dispatch-sel-bar-stat">{dispatchQuantities(selSts)}</span></>}
              <span className="dispatch-sel-bar-sep">·</span>
              <span className="dispatch-sel-bar-stat">M=<QuantityOrigin value={selM.toFixed(0)} origin={selSts.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг</span>
              <span className="dispatch-sel-bar-sep">·</span>
              <span className="dispatch-sel-bar-stat">V=<QuantityOrigin value={selV.toFixed(2)} origin={selSts.find(s => s.VOLUME_ORIGIN?.startsWith("ESTIMATED"))?.VOLUME_ORIGIN} /> м³</span>
              <button className="dispatch-sel-bar-create" onClick={() => setCreateDialog(true)}>+ Создать маршрут</button>
              {selectedTask && (
                <button className="dispatch-sel-bar-add" onClick={handleAssign} disabled={loading || stPages.switching}
                  title="Ctrl+Enter">
                  Добавить в #{selectedTask.ID}
                </button>
              )}
              <button className="dispatch-sel-bar-csv" onClick={() => exportSelectedStsCsv(selSts, stDate)} title={`Скачать в CSV выделенные загруженные СТ (${selSts.length})`}>⬇ CSV</button>
              <button className="dispatch-sel-bar-clear" onClick={() => setSelectedStNums(new Set())} title="Снять выделение">✕</button>
            </div>
          )}

          {/* ---- Trips table ---- */}
          <div className="dispatch-trips-section">
            <div className="dispatch-trips-toolbar">
              <b>Рейсы на</b>
              <button className="dispatch-day-step-btn" onClick={() => setFilterDate(d => shiftDate(d, -1))} title="Предыдущий день">◄</button>
              <input type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} />
              <button className="dispatch-day-step-btn" onClick={() => setFilterDate(d => shiftDate(d, 1))} title="Следующий день">►</button>
              {filterDate !== todayIso() && (
                <button className="dispatch-today-btn" onClick={resetTaskDateToToday} title="Перейти к сегодня">Сегодня</button>
              )}
              <button className="dispatch-new-btn" onClick={() => setCreateDialog(true)}>
                {selectedStNums.size > 0 ? `+ Создать маршрут (${selectedStNums.size})` : "+ Создать маршрут"}
              </button>
              <button className="dispatch-refresh-btn" onClick={loadTasks} title="Обновить рейсы">⟳</button>
              <span className="dispatch-tcount">{tasks.length} рейс(ов)</span>
            </div>
            <DispatchCoverageWeek date={filterDate} onSelectDate={day => { setFilterDate(day); setStDate(day); setSelectedStNums(new Set()); }} />
            {/* Sprint 40 — day summary strip */}
            {dayTotalTasks > 0 && (
              <div className="dispatch-day-summary">
                <span className="dispatch-ds-item">
                  <span className="dispatch-ds-label">Рейсов</span>
                  <span className="dispatch-ds-value">{dayTotalTasks}</span>
                </span>
                <DriverCoverage tasks={tasks} />
                <span className="dispatch-ds-sep">·</span>
                <span className="dispatch-ds-item">
                  <span className="dispatch-ds-label" title="Без условных паллет СНС">Паллет без демо СНС</span>
                  <span className="dispatch-ds-value">{dayTotalPallets ?? "—"}</span>
                </span>
                <span className="dispatch-ds-sep">·</span>
                <span className="dispatch-ds-item">
                  <span className="dispatch-ds-label">Вес кг</span>
                  <span className="dispatch-ds-value">{dayTotalWeight.toFixed(0)}</span>
                </span>
                <span className="dispatch-ds-sep">·</span>
                <span className="dispatch-ds-item">
                  <span className="dispatch-ds-label">Отгружено</span>
                  <span className="dispatch-ds-value">{dayClosedTasks} / {dayTotalTasks}</span>
                </span>
                {/* Sprint 93 — empty trips warning */}
                {dayEmptyTasks > 0 && (
                  <>
                    <span className="dispatch-ds-sep">·</span>
                    <span className="dispatch-ds-item dispatch-ds-empty-warn"
                      title="Активные рейсы без СТ">
                      ⚠ {dayEmptyTasks} пустых
                    </span>
                  </>
                )}
              </div>
            )}
            <div className="dispatch-trips-table-wrap">
              <table className="dispatch-grid">
                <thead>
                  <tr>
                    {(["SHIPMENT_TIME:Время","ID:ID","ST_COUNT:СТ","PALLET_COUNT:Пал.",
                       "TRANSTYPE:Тип","TRANSPORT:Машина","SHIPMENT_DATE:Дата","VODITEL_NAME:Водитель",
                       "DOCK:Докст.","REGIONS:Районы","PRICE:Цена","CONDITION:Статус","READY_PERC:%",
                       "TK_NAME:ТК","LOGIST:Логист"] as const
                    ).map(col => {
                      const [field, label] = col.split(":");
                      const active = tasksSortField === field;
                      return (
                        <th key={field} className="dispatch-sortable-th"
                          onClick={() => toggleTasksSort(field)}
                          title={`Сортировать по «${label}»`}>
                          {label}{active ? (tasksSortDir === "asc" ? " ▲" : " ▼") : ""}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedTasks.length === 0
                    ? <tr><td colSpan={15} className="dispatch-grid-empty">Нет рейсов на {filterDate}. Нажмите «+ Создать рейс».</td></tr>
                    : sortedTasks.map(task => (
                        <tr key={task.ID}
                          data-taskid={task.ID}
                          className={["dispatch-gr",
                            selectedTask?.ID === task.ID ? "selected" : "",
                            task.CONDITION === "Отгружен" ? "grid-closed" : "",
                            task.CONDITION === "Отменён" ? "grid-cancelled" : "",
                            // Sprint 94 — amber border for trips with unready STs
                            (task.CONDITION !== "Отгружен" && task.CONDITION !== "Отменён"
                              && task.READY_PERC != null && task.READY_PERC > 0 && task.READY_PERC < 100)
                              ? "dispatch-trip-unready" : "",
                          ].filter(Boolean).join(" ")}
                          title={task.PRIMECHANIE ? `Примечание: ${task.PRIMECHANIE}` : undefined}
                          onClick={() => selectTask(task)}>
                          <td>{fmtTime(task.SHIPMENT_TIME) || "—"}</td>
                          <td><b>#{task.ID}</b></td>
                          <td className="num-r">{task.ST_COUNT}</td>
                          <td className="num-r">{taskPalletCount(task) ?? "—"}</td>
                          <td>{task.TRANSTYPE ?? "—"}</td>
                          <td>{task.TRANSPORT ?? "—"}</td>
                          <td>{fmtDate(task.SHIPMENT_DATE)}</td>
                          <td>
                            {task.VODITEL_NAME ?? "—"}
                            <DriverOwnerBadge isOwn={task.IS_OWN_DRIVER} tkName={task.TK_NAME} />
                          </td>
                          <td>{task.DOCK ?? "—"}</td>
                          <td className="col-flex">{task.TEMP_REGION ?? "—"}</td>
                          <td>{task.PRICE != null ? task.PRICE.toLocaleString("ru-RU") + " ₽" : "—"}</td>
                          <td><span className={`dispatch-cond ${condClass(task.CONDITION)}`}>{task.CONDITION ?? "Новый"}</span></td>
                          <td>{task.READY_PERC != null
                            ? <ReadinessBar perc={task.READY_PERC} unready={task.UNREADY_COUNT} />
                            : "—"}</td>
                          <td>{task.TK_NAME ?? "—"}</td>
                          <td>{task.LOGIST ?? "—"}</td>
                        </tr>
                      ))
                  }
                </tbody>
              </table>
            </div>
          </div>

          {/* ---- Trip detail (tasks tab) ---- */}
          {selectedTask ? (
            <div className="dispatch-trip-detail-section">
              <div className="dispatch-trip-detail-hdr">
                <div className="dispatch-trip-title-row">
                  {/* Sprint 74 — collapse toggle */}
                  <button className="dispatch-trip-collapse-btn"
                    onClick={() => setTripDetailCollapsed(c => !c)}
                    title={tripDetailCollapsed ? "Развернуть состав" : "Свернуть состав"}>
                    {tripDetailCollapsed ? "▼" : "▲"}
                  </button>
                  <b>Рейс #{selectedTask.ID}</b>
                  {selectedTask.TRANSPORT?.startsWith("SNS-DEMO-") && <span className="billing-badge">Демо: ресурсы и стоимость тестовые</span>}
                  <span className={`dispatch-cond-big ${condClass(selectedTask.CONDITION)}`}>
                    {selectedTask.CONDITION ?? "Новый"}
                  </span>
                  {selectedTask.READY_PERC != null && (
                    <ReadinessBar perc={selectedTask.READY_PERC} unready={selectedTask.UNREADY_COUNT} />
                  )}
                  <span className="dispatch-pmv" style={{ marginLeft: "auto" }}>
                    {dispatchQuantities(taskSts)}&nbsp; · &nbsp;<QuantityOrigin value={tripM.toFixed(0)} origin={taskSts.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг&nbsp; · &nbsp;<QuantityOrigin value={tripV.toFixed(2)} origin={taskSts.find(s => s.VOLUME_ORIGIN?.startsWith("ESTIMATED"))?.VOLUME_ORIGIN} /> м³
                  </span>
                  {selectedTask.CONDITION !== "Отгружен" && <TripOperationButton key={selectedTask.ID} taskId={selectedTask.ID} disabled={loading || editMode} hasResources={!!selectedTask.VODITEL_ID || !!selectedTask.TRANSPORT} />}
                  {!editMode
                    ? <button className="dispatch-edit-btn" onClick={() => { setEditMode(true); setEditDraft({}); }}>Редактировать</button>
                    : <>
                        <button className="dispatch-save-btn" onClick={handleSaveEdit} disabled={loading}>Сохранить</button>
                        <button className="dispatch-cancel-edit-btn" onClick={() => setEditMode(false)}>Отмена</button>
                      </>
                  }
                  <button className="dispatch-copy-task-btn" onClick={handleCopyTask}
                    disabled={loading} title="Создать новый рейс с теми же реквизитами (без СТ)">
                    📋 Копировать
                  </button>
                  <button className="dispatch-print-btn" onClick={handlePrintRoute}
                    disabled={taskSts.length === 0} title="Распечатать маршрутный лист">
                    🖨 Печать
                  </button>
                  {selectedTask.CONDITION !== "Отгружен" && !editMode && (
                    <button className="dispatch-reschedule-btn"
                      onClick={handleRescheduleNextDay} disabled={loading}
                      title={`Перенести на ${shiftDate(selectedTask.SHIPMENT_DATE ?? todayIso(), 1)}`}>
                      →+1
                    </button>
                  )}
                  {selectedTask.CONDITION !== "Отгружен" && <>
                    <button className="dispatch-close-btn"
                      onClick={handleClose} disabled={loading || taskSts.length === 0}>
                      Закрыть рейс
                    </button>
                    <button className="dispatch-cancel-task-btn"
                      onClick={handleCancel}
                      disabled={loading || !!selectedTask.PAY_ORDER_ID}>
                      Отменить
                    </button>
                  </>}
                  {selectedTask.CONDITION === "Отгружен" && (
                    <span className="dispatch-closed-label">Рейс отгружен · только чтение</span>
                  )}
                  {selectedTask.PAY_ORDER_ID
                    ? <span className="billing-badge">💰 Счёт #{selectedTask.PAY_ORDER_ID}</span>
                    : selectedTask.CONDITION === "Отгружен" && selectedTask.IS_OWN_DRIVER === 0 && (
                        <button className="billing-open-btn" onClick={() => {setError(""); setBillingDialog(true);}}>
                          Выставить счёт
                        </button>
                      )
                  }
                  {selectedTask.PRICE != null && (
                    <span className="dispatch-price">{selectedTask.PRICE.toLocaleString("ru-RU")} ₽</span>
                  )}
                </div>

                {resourceIssue && <ResourceRefusal info={resourceIssue} onOpen={trip => void selectTask(trip as TransportTask)} onRetry={() => void handleSaveEdit()} busy={loading} />}
                <div className="dispatch-trip-meta-row">
                  <span className="dispatch-trip-ml">Машина:</span>
                  {editMode
                    ? <select className="dispatch-trip-ms"
                        value={editDraft.transport ?? selectedTask.TRANSPORT ?? ""}
                        onChange={e => setEditDraft(d => ({ ...d, transport: e.target.value }))}>
                        <option value="">— не выбрана —</option>
                        {vehicles.map(v => (
                          <option key={v.ID} value={v.NUM}>
                            {v.NUM} · {v.MARKA} · {v.TR_TYPE} · {v.PALLETS} пал{v.GIDROBORT ? " · Г" : ""}
                          </option>
                        ))}
                      </select>
                    : <span>{selectedTask.TRANSPORT ?? "—"}{selectedVehicle?.MARKA ? ` · ${selectedVehicle.MARKA}` : ""}</span>
                  }

                  <span className="dispatch-trip-ml">Водитель:</span>
                  {editMode
                    ? <EditDriverSelect drivers={drivers} value={editDraft.voditel_id === 0 ? null : editDraft.voditel_id ?? selectedTask.VODITEL_ID ?? null} onChange={id => setEditDraft(d => ({ ...d, voditel_id: id ?? 0 }))} date={(editDraft.shipment_date ?? selectedTask.SHIPMENT_DATE ?? "").slice(0, 10)} time={fmtTime(editDraft.shipment_time ?? selectedTask.SHIPMENT_TIME) || ""} tripId={selectedTask.ID} warehouseId={selectedWarehouse(taskSts, taskSts.length)} snsAddresses={snsAddresses} vehicle={editDraft.transport ?? selectedTask.TRANSPORT ?? ""} originalPair={drivers.find(d => d.ID === selectedTask.VODITEL_ID)?.TRANSPORT_NUM || null} vehicles={vehicles.map(v => v.NUM)} onVehicleChange={num => setEditDraft(d => ({ ...d, transport: num }))} />
                    : <span>
                        {selectedTask.VODITEL_NAME ?? "—"}
                        {selectedTask.VODITEL_TEL ? ` · ${selectedTask.VODITEL_TEL}` : ""}
                        <DriverOwnerBadge isOwn={selectedTask.IS_OWN_DRIVER} tkName={selectedTask.TK_NAME} />
                      </span>
                  }

                  <span className="dispatch-trip-ml">Докст.:</span>
                  {editMode
                    ? <input type="text" className="dispatch-trip-mi"
                        value={editDraft.dock ?? selectedTask.DOCK ?? ""}
                        onChange={e => setEditDraft(d => ({ ...d, dock: e.target.value || null }))}
                        placeholder="Д1" />
                    : <span>{selectedTask.DOCK ?? "—"}</span>
                  }

                  <span className="dispatch-trip-ml">Время:</span>
                  {editMode
                    ? <input type="time" className="dispatch-trip-mi"
                        value={editDraft.shipment_time ?? fmtTime(selectedTask.SHIPMENT_TIME)}
                        onChange={e => setEditDraft(d => ({ ...d, shipment_time: e.target.value || null }))} />
                    : <span>{fmtTime(selectedTask.SHIPMENT_TIME) || "—"}</span>
                  }

                  <span className="dispatch-trip-ml">Дата:</span>
                  {editMode
                    ? <input type="date" className="dispatch-trip-mi"
                        value={editDraft.shipment_date ?? fmtDate(selectedTask.SHIPMENT_DATE)}
                        onChange={e => setEditDraft(d => ({ ...d, shipment_date: e.target.value || null }))} />
                    : <span>{fmtDate(selectedTask.SHIPMENT_DATE)}</span>
                  }

                  <span className="dispatch-trip-ml">Тип ТС:</span>
                  {editMode
                    ? <select className="dispatch-trip-ms"
                        value={editDraft.transtype ?? selectedTask.TRANSTYPE ?? ""}
                        onChange={e => setEditDraft(d => ({ ...d, transtype: e.target.value || null }))}>
                        <option value="">— тип —</option>
                        {transportTypes.map(t => (
                          <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>
                            {t.TRANSPORTTYPE}{t.NAME ? ` — ${t.NAME}` : ""}
                          </option>
                        ))}
                      </select>
                    : <span>{selectedTask.TRANSTYPE ?? "—"}</span>
                  }

                  <span className="dispatch-trip-ml">Прим.:</span>
                  {editMode
                    ? <input type="text" className="dispatch-trip-mi dispatch-trip-mi-w"
                        value={editDraft.primechanie ?? selectedTask.PRIMECHANIE ?? ""}
                        onChange={e => setEditDraft(d => ({ ...d, primechanie: e.target.value || null }))}
                        placeholder="Примечание диспетчера" />
                    : <span>{selectedTask.PRIMECHANIE ?? "—"}</span>
                  }
                </div>
                <VehicleChange key={selectedTask.ID} taskId={selectedTask.ID} editing={editMode} onTask={refreshTask} />
              </div>

              {/* Sprint 74 — collapsible STs section */}
              {!tripDetailCollapsed && <>

              {/* Sprint 30/32 — Live load metrics + overload warning */}
              {selectedVehicle?.PALLETS && tripP > 0 && (
                <div className="dispatch-load-bar-wrap">
                  <LoadBar
                    label="Паллеты"
                    value={tripP}
                    max={selectedVehicle.PALLETS}
                    unit="пал"
                  />
                  {tripP > selectedVehicle.PALLETS && (
                    <div className="dispatch-overload-warn">
                      ⚠ Перегруз: {tripP} пал &gt; {selectedVehicle.PALLETS} пал (норма для {selectedVehicle.NUM})
                    </div>
                  )}
                </div>
              )}

              {selectedTripStNums.size > 0 && selectedTask.CONDITION !== "Отгружен" && !selectedTask.PAY_ORDER_ID && (
                <div className="dispatch-trip-bulk-bar">
                  <span>{selectedTripStNums.size} СТ выбрано</span>
                  <button className="dispatch-bulk-unassign-btn" onClick={handleBulkUnassign} disabled={loading}
                    title="Delete">
                    Снять выбранные
                  </button>
                  <button className="dispatch-cancel-edit-btn" onClick={() => setSelectedTripStNums(new Set())}>
                    Отмена
                  </button>
                </div>
              )}

              {/* Sprint 57 — quick-add ST by number */}
              {selectedTask.CONDITION !== "Отгружен" && !selectedTask.PAY_ORDER_ID && (
                <div className="dispatch-quick-add-row">
                  <span className="dispatch-quick-add-label">+ СТ №:</span>
                  <input
                    className="dispatch-quick-add-input"
                    type="text"
                    value={quickAddInput}
                    placeholder="Введите номер СТ…"
                    onChange={e => setQuickAddInput(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") handleQuickAddSt(); }}
                  />
                  <button className="dispatch-quick-add-btn"
                    onClick={handleQuickAddSt}
                    disabled={loading || !quickAddInput.trim()}>
                    Добавить
                  </button>
                </div>
              )}

              {/* Sprint 70 — select-all / deselect-all for trip STs */}
              {/* Sprint 72 — filter within trip STs */}
              {taskSts.length > 0 && (
                <div className="dispatch-trip-sts-toolbar">
                  {selectedTask.CONDITION !== "Отгружен" && !selectedTask.PAY_ORDER_ID && <>
                    <button className="dispatch-trip-selall-btn"
                      onClick={() => setSelectedTripStNums(new Set(filteredTaskSts.map(s => s.ST_NUMBER)))}
                      title="Выделить все СТ рейса">
                      Все
                    </button>
                    <button className="dispatch-trip-selall-btn"
                      onClick={() => setSelectedTripStNums(new Set())}
                      disabled={selectedTripStNums.size === 0}
                      title="Снять выделение">
                      Нет
                    </button>
                  </>}
                  <input
                    className="dispatch-trip-filter-input"
                    type="text"
                    value={tripStFilter}
                    onChange={e => setTripStFilter(e.target.value)}
                    placeholder="Фильтр по СТ/адресу…"
                  />
                  {tripStFilter && (
                    <button className="dispatch-trip-filter-clear" onClick={() => setTripStFilter("")} title="Сбросить">×</button>
                  )}
                  {/* Sprint 89 — unready-only toggle */}
                  {taskSts.some(s => s.VERIFY_PERC !== null && s.VERIFY_PERC < 100) && (
                    <button
                      className={`dispatch-trip-unready-btn${tripStUnreadyOnly ? " active" : ""}`}
                      onClick={() => setTripStUnreadyOnly(v => !v)}
                      title="Показать только несобранные СТ">
                      ⚠ Несобр.
                    </button>
                  )}
                  {/* Sprint 91 — sort by time window */}
                  {taskSts.some(s => s.TIME_FROM) && (
                    <button
                      className={`dispatch-trip-timesort-btn${tripStSortByTime ? " active" : ""}`}
                      onClick={() => setTripStSortByTime(v => !v)}
                      title="Сортировать по временному окну доставки">
                      ⏱ Окна
                    </button>
                  )}
                  <span className="dispatch-trip-sts-count">
                    {(tripStFilter || tripStUnreadyOnly) ? `${filteredTaskSts.length} / ${taskSts.length}` : taskSts.length} СТ
                  </span>
                  {/* Sprint 92 — copy all ST numbers to clipboard */}
                  <button
                    className={`dispatch-trip-copy-sts-btn${tripStsCopied ? " copied" : ""}`}
                    onClick={() => {
                      const nums = filteredTaskSts.map(s => s.ST_NUMBER).join("\n");
                      navigator.clipboard.writeText(nums).then(() => {
                        setTripStsCopied(true);
                        setTimeout(() => setTripStsCopied(false), 1800);
                      }).catch(() => {});
                    }}
                    title="Скопировать все номера СТ в буфер обмена">
                    {tripStsCopied ? "✓ Скопировано" : "📋 СТ"}
                  </button>
                  {/* Sprint 77 — export trip STs to CSV */}
                  <button className="dispatch-trip-csv-btn"
                    onClick={() => exportTaskStsCsv(filteredTaskSts, selectedTask.ID)}
                    title="Скачать состав рейса в CSV">
                    ⬇ CSV
                  </button>
                </div>
              )}

              <div className="dispatch-trip-sts-wrap">
                <table className="dispatch-grid">
                  <thead>
                    <tr>
                      <th style={{ width: 22 }}></th>
                      <th style={{ width: 34 }}>#</th>
                      <th style={{ width: 80 }}>СТ №</th>
                      <th>Адрес</th>
                      <th title="Сигареты СНС: короба; напитки СНС: —; остальные заявки: паллеты">Кор. / пал.</th>
                      <th>Вес</th>
                      <th title="Объём м³">Объём</th>
                      <th title="% сборки">%</th>
                      <th>Зона</th>
                      <th>Окно</th>
                      <th>Погр.</th>
                      <th style={{ width: 26 }} title="Паллеты">📦</th>
                      <th style={{ width: 26 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {taskSts.length === 0
                      ? <tr><td colSpan={13} className="dispatch-grid-empty">Рейс пуст. Выберите СТ выше и нажмите «Добавить в рейс».</td></tr>
                      : filteredTaskSts.length === 0
                        ? <tr><td colSpan={13} className="dispatch-grid-empty">Нет СТ, совпадающих с фильтром.</td></tr>
                      : filteredTaskSts.map(st => (
                          <TaskStTableRow
                            key={st.ST_NUMBER}
                            st={st}
                            disabled={loading || selectedTask.CONDITION === "Отгружен" || !!selectedTask.PAY_ORDER_ID}
                            isPalletOpen={palletStNum === st.ST_NUMBER}
                            checked={selectedTripStNums.has(st.ST_NUMBER)}
                            onToggleCheck={() => setSelectedTripStNums(prev => {
                              const next = new Set(prev);
                              if (next.has(st.ST_NUMBER)) next.delete(st.ST_NUMBER);
                              else next.add(st.ST_NUMBER);
                              return next;
                            })}
                            onUnassign={() => handleUnassign(st.ST_NUMBER)}
                            onSetLoadType={lt => handleSetLoadType(st.ST_NUMBER, lt)}
                            onSetOrder={ord => handleSetOrder(st.ST_NUMBER, ord)}
                            onShowPallets={() => handleShowPallets(st.ST_NUMBER)}
                          />
                        ))
                    }
                  </tbody>
                </table>
              </div>
              {palletStNum && (
                <PalletPanel
                  stNum={palletStNum}
                  rows={stPallets}
                  loading={palletLoading}
                  onClose={() => setPalletStNum(null)}
                />
              )}
              {palletStNum && selectedTask && <TransportStPlaceRemoval key={`${selectedTask.ID}:${palletStNum}`} tripId={selectedTask.ID} stNumber={palletStNum} disabled={loading || selectedTask.CONDITION === "Отгружен" || !!selectedTask.PAY_ORDER_ID} onChanged={() => void reloadSelectedTaskSts(selectedTask.ID)} />}
              </> /* end Sprint 74 collapsible */}
            </div>
          ) : (
            <div className="dispatch-no-task">
              {tasks.length > 0 && "← Выберите рейс в таблице выше"}
            </div>
          )}

          </> /* end activeTab === "tasks" */}

          {/* ============================================================
              ROUTES TAB
              ============================================================ */}
          {activeTab === "routes" && <>

          {/* ---- Routes toolbar ---- */}
          <div className="dispatch-trips-toolbar">
            <b>Маршруты за</b>
            <button className="dispatch-day-step-btn" onClick={() => setRouteShipDate(d => shiftDate(d, -1))} title="Предыдущий день">◄</button>
            <input type="date" value={routeShipDate} onChange={e => setRouteShipDate(e.target.value)} />
            <button className="dispatch-day-step-btn" onClick={() => setRouteShipDate(d => shiftDate(d, 1))} title="Следующий день">►</button>
            {routeShipDate !== todayIso() && (
              <button className="dispatch-today-btn" onClick={resetRouteDateToToday} title="Перейти к сегодня">Сегодня</button>
            )}
            <button className="dispatch-refresh-btn" onClick={loadTasks} title="Обновить рейсы">⟳</button>
            <span className="dispatch-tcount">{searchedRouteTasks.length}/{tasks.length} рейс(ов)</span>
            <input
              className="dispatch-route-search"
              type="text"
              value={routeSearchQuery}
              onChange={e => setRouteSearchQuery(e.target.value)}
              placeholder="Поиск: ID, авто, водитель, регион…"
            />
            {routeSearchQuery && (
              <button className="dispatch-route-search-clear" onClick={() => setRouteSearchQuery("")} title="Сбросить поиск">×</button>
            )}
            {/* Sprint 41 — status filter buttons */}
            <div className="dispatch-cond-filter">
              {(["all", "active", "closed", "cancelled"] as const).map(f => {
                const labels: Record<string, string> = { all: "Все", active: "Активен", closed: "Отгружен", cancelled: "Отменён" };
                const counts: Record<string, number> = { all: tasks.length, ...routeCondCounts };
                return (
                  <button key={f}
                    className={`dispatch-cond-filter-btn${routeCondFilter === f ? " active" : ""}${f !== "all" ? ` cond-${f}` : ""}`}
                    onClick={() => setRouteCondFilter(f)}>
                    {labels[f]}
                    {counts[f] > 0 && <span className="dispatch-cond-filter-cnt">{counts[f]}</span>}
                  </button>
                );
              })}
            </div>
            <label className="routes-brief-toggle" title="Свёрнутый режим: скрыть второстепенные колонки">
              <input type="checkbox" checked={routeBriefMode}
                onChange={e => setRouteBriefMode(e.target.checked)} />
              Кратко
            </label>
            <button className="billing-xlsx-btn routes-xlsx-btn"
              onClick={handleRoutesXlsx}
              disabled={routesXlsxLoading || tasks.length === 0}
              title="Экспорт в Excel">
              {routesXlsxLoading ? "…" : "⬇ Excel"}
            </button>
            <button className="dispatch-trip-csv-btn"
              onClick={() => exportRoutesCsv(searchedRouteTasks, routeShipDate)}
              disabled={searchedRouteTasks.length === 0}
              title="Экспорт таблицы маршрутов в CSV">
              ⬇ CSV
            </button>
          </div>

          {/* ---- Routes table ---- */}
          <div className="dispatch-trips-table-wrap dispatch-routes-table-wrap">
            <table className={`dispatch-grid${routeBriefMode ? " routes-brief" : ""}`}>
              <thead>
                <tr>
                  <th>Отгрузка</th><th>#</th><th>Пал.</th><th>Вес</th>
                  {!routeBriefMode && <th>Объём</th>}
                  {!routeBriefMode && <th>Тип</th>}
                  <th>Машина</th><th>Водитель</th><th>ДОК</th>
                  <th>Регионы</th>
                  {!routeBriefMode && <th>Цена</th>}
                  {!routeBriefMode && <th>ТК</th>}
                  {!routeBriefMode && <th>Логист</th>}
                  <th>Статус</th>
                  {!routeBriefMode && <th title="% сборки">%</th>}
                  {!routeBriefMode && <th title="Биллинг">💰</th>}
                </tr>
              </thead>
              <tbody>
                {searchedRouteTasks.length === 0
                  ? <tr><td colSpan={routeBriefMode ? 8 : 16} className="dispatch-grid-empty">Нет рейсов по фильтрам</td></tr>
                  : searchedRouteTasks.map(task => (
                      <tr key={task.ID}
                        data-taskid={task.ID}
                        className={["dispatch-gr",
                          selectedTask?.ID === task.ID ? "selected" : "",
                          task.CONDITION === "Отгружен" ? "grid-closed" : "",
                          task.CONDITION === "Отменён" ? "grid-cancelled" : "",
                          // Sprint 94 — amber border for trips with unready STs
                          (task.CONDITION !== "Отгружен" && task.CONDITION !== "Отменён"
                            && task.READY_PERC != null && task.READY_PERC > 0 && task.READY_PERC < 100)
                            ? "dispatch-trip-unready" : "",
                        ].filter(Boolean).join(" ")}
                        title={task.PRIMECHANIE ? `Примечание: ${task.PRIMECHANIE}` : undefined}
                        onClick={() => selectTask(task)}>
                        <td>{fmtDate(task.SHIPMENT_DATE)}</td>
                        <td><b>#{task.ID}</b></td>
                        <td className="num-r">{taskPalletCount(task) ?? "—"}</td>
                        <td className="num-r">{task.TEMP_WEIGHT != null ? task.TEMP_WEIGHT.toFixed(0) : "—"}</td>
                        {!routeBriefMode && <td className="num-r">{task.VOLUME_M3 != null ? task.VOLUME_M3.toFixed(2) : "—"}</td>}
                        {!routeBriefMode && (
                          <td onClick={e => { e.stopPropagation(); if (task.CONDITION !== "Отгружен") setEditingTranstypeId(task.ID); }}
                              title={task.CONDITION !== "Отгружен" ? "Изменить тип ТС" : ""}>
                            {editingTranstypeId === task.ID
                              ? <select className="dispatch-loadtype-select" autoFocus
                                  value={task.TRANSTYPE ?? ""}
                                  onClick={e => e.stopPropagation()}
                                  onChange={e => handleUpdateTranstype(task.ID, e.target.value)}
                                  onBlur={() => setEditingTranstypeId(null)}>
                                  <option value="">—</option>
                                  {transportTypes.map(t => (
                                    <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>{t.TRANSPORTTYPE}</option>
                                  ))}
                                </select>
                              : <span className="dispatch-inline-edit">{task.TRANSTYPE ?? "—"}</span>
                            }
                          </td>
                        )}
                        <td>{task.TRANSPORT ?? "—"}</td>
                        <td>
                          {task.VODITEL_NAME ?? "—"}
                          {!routeBriefMode && <DriverOwnerBadge isOwn={task.IS_OWN_DRIVER} tkName={task.TK_NAME} />}
                        </td>
                        <td>{task.DOCK ?? "—"}</td>
                        <td className="col-flex">{task.REGIONS ?? task.TEMP_REGION ?? "—"}</td>
                        {!routeBriefMode && <td>{task.PRICE != null ? task.PRICE.toLocaleString("ru-RU") + " ₽" : "—"}</td>}
                        {!routeBriefMode && <td>{task.TK_NAME ?? "—"}</td>}
                        {!routeBriefMode && <td>{task.LOGIST ?? "—"}</td>}
                        <td><span className={`dispatch-cond ${condClass(task.CONDITION)}`}>{task.CONDITION ?? "Новый"}</span></td>
                        {!routeBriefMode && <td>{task.READY_PERC != null ? <ReadinessBar perc={task.READY_PERC} unready={task.UNREADY_COUNT} /> : "—"}</td>}
                        {!routeBriefMode && <td>{task.PAY_ORDER_ID ? <span className="billing-badge-sm">💰</span> : "—"}</td>}
                      </tr>
                    ))
                }
              </tbody>
            </table>
          </div>

          {/* Sprint 85 — routes tab summary strip */}
          {searchedRouteTasks.length > 0 && (
            <div className="dispatch-routes-summary">
              <span>Рейсов: <b>{searchedRouteTasks.length}</b></span>
              <span title="Без условных единиц СНС">Паллеты: <b>{routeTotalPallets ?? "—"}</b></span>
              <span>Вес: <b>{routeTotalWeight.toFixed(0)} кг</b></span>
              <span>Отгружено: <b>{routeClosedCount}</b></span>
            </div>
          )}

          {/* ---- Route detail ---- */}
          {selectedTask ? (
            <div className="dispatch-trip-detail-section">
              <div className="dispatch-trip-detail-hdr">
                <div className="dispatch-trip-title-row">
                  <b>Рейс #{selectedTask.ID}</b>
                  {selectedTask.TRANSPORT?.startsWith("SNS-DEMO-") && <span className="billing-badge">Демо: ресурсы и стоимость тестовые</span>}
                  <span className={`dispatch-cond-big ${condClass(selectedTask.CONDITION)}`}>
                    {selectedTask.CONDITION ?? "Новый"}
                  </span>
                  {selectedTask.READY_PERC != null && (
                    <ReadinessBar perc={selectedTask.READY_PERC} unready={selectedTask.UNREADY_COUNT} />
                  )}
                  <span className="dispatch-pmv" style={{ marginLeft: "auto" }}>
                    {dispatchQuantities(taskSts)}&nbsp; · &nbsp;<QuantityOrigin value={tripM.toFixed(0)} origin={taskSts.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг&nbsp; · &nbsp;<QuantityOrigin value={tripV.toFixed(2)} origin={taskSts.find(s => s.VOLUME_ORIGIN?.startsWith("ESTIMATED"))?.VOLUME_ORIGIN} /> м³
                  </span>
                  <button className="dispatch-copy-task-btn" onClick={handleCopyTask}
                    disabled={loading} title="Создать новый рейс с теми же реквизитами (без СТ)">
                    📋 Копировать
                  </button>
                  <button className="dispatch-print-btn" onClick={handlePrintRoute}
                    disabled={taskSts.length === 0} title="Распечатать маршрутный лист">
                    🖨 Печать
                  </button>
                  {selectedTask.CONDITION !== "Отгружен" && (
                    <button className="dispatch-reschedule-btn"
                      onClick={handleRescheduleNextDay} disabled={loading}
                      title={`Перенести на ${shiftDate(selectedTask.SHIPMENT_DATE ?? todayIso(), 1)}`}>
                      →+1
                    </button>
                  )}
                  {selectedTask.CONDITION !== "Отгружен" && <>
                    <button className="dispatch-close-btn"
                      onClick={handleClose} disabled={loading || taskSts.length === 0}>
                      Закрыть рейс
                    </button>
                    <button className="dispatch-cancel-task-btn"
                      onClick={handleCancel}
                      disabled={loading || !!selectedTask.PAY_ORDER_ID}>
                      Отменить
                    </button>
                  </>}
                  {selectedTask.CONDITION === "Отгружен" && (
                    <span className="dispatch-closed-label">Рейс отгружен · только чтение</span>
                  )}
                  {selectedTask.PAY_ORDER_ID
                    ? <span className="billing-badge">💰 Счёт #{selectedTask.PAY_ORDER_ID}</span>
                    : selectedTask.CONDITION === "Отгружен" && selectedTask.IS_OWN_DRIVER === 0 && (
                        <button className="billing-open-btn" onClick={() => {setError(""); setBillingDialog(true);}}>
                          Выставить счёт
                        </button>
                      )
                  }
                </div>
                <div className="dispatch-note-row">
                  <span className="dispatch-trip-ml">Примечание:</span>
                  <textarea className="dispatch-note-textarea" value={noteText}
                    onChange={e => setNoteText(e.target.value)} rows={2}
                    placeholder="Примечание диспетчера" />
                  <button className="dispatch-save-note-btn" onClick={handleSaveNote} disabled={loading}>
                    Сохранить примечание
                  </button>
                </div>
                {billingOrder && (
                  <BillingOrderCard
                    order={billingOrder}
                    loading={billingActionLoading}
                    onClose={() => void handleBillingState("close")}
                    onPay={() => void handleBillingState("pay")}
                    onReconcile={() => void handleBillingState("reconcile")}
                    onDetach={() => void handleDetachFromBilling()}
                  />
                )}
                {billingOrder && pendingCarrierLifecycle(billingOrder.order_id) && <button disabled={billingActionLoading} onClick={() => { const pending = pendingCarrierLifecycle(billingOrder.order_id); if (pending && pending !== "invalid") void handleBillingState(pending); }}>Повторить незавершённую команду счёта</button>}
                <CarrierTripPrice task={selectedTask} opening={openingBilling || billingActionLoading} recalcLoading={priceRecalcLoading} priceLoading={priceLoading} manualPrice={manualPrice} onOpen={id => void handleOpenBilling(id)} onRetryDetach={id => void handleDetachFromBilling(id)} onRecalculate={() => void handleRecalculatePrice()} onSubmit={handleSetPrice} onPriceChange={setManualPrice}/>
              </div>
              {/* Sprint 32 — load bar in routes tab */}
              {selectedVehicle?.PALLETS && tripP > 0 && (
                <div className="dispatch-load-bar-wrap">
                  <LoadBar label="Паллеты" value={tripP} max={selectedVehicle.PALLETS} unit="пал" />
                  {tripP > selectedVehicle.PALLETS && (
                    <div className="dispatch-overload-warn">
                      ⚠ Перегруз: {tripP} пал &gt; {selectedVehicle.PALLETS} пал (норма для {selectedVehicle.NUM})
                    </div>
                  )}
                </div>
              )}

              <div className="dispatch-trip-sts-wrap">
                <table className="dispatch-grid">
                  <thead>
                    <tr>
                      <th title="Склад">Скл</th>
                      <th title="Сигареты СНС: короба; напитки СНС: —; остальные заявки: паллеты">Кор. / пал.</th>
                      <th style={{ width: 40 }}>ПОР</th>
                      <th>Адрес</th>
                      <th style={{ width: 80 }}>СТ №</th>
                      <th title="Проверка %">ПРОВ</th>
                      <th>Зона</th>
                      <th>Вр.От</th>
                      <th>Вр.До</th>
                      <th>Погр.</th>
                      <th style={{ width: 26 }} title="Паллеты">📦</th>
                      <th style={{ width: 26 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {taskSts.length === 0
                      ? <tr><td colSpan={12} className="dispatch-grid-empty">Рейс пуст.</td></tr>
                      : taskSts.map(st => (
                          <RouteTaskStRow
                            key={st.ST_NUMBER}
                            st={st}
                            disabled={loading || selectedTask.CONDITION === "Отгружен" || !!selectedTask.PAY_ORDER_ID}
                            isPalletOpen={palletStNum === st.ST_NUMBER}
                            onUnassign={() => handleUnassign(st.ST_NUMBER)}
                            onSetLoadType={lt => handleSetLoadType(st.ST_NUMBER, lt)}
                            onSetOrder={ord => handleSetOrder(st.ST_NUMBER, ord)}
                            onShowPallets={() => handleShowPallets(st.ST_NUMBER)}
                          />
                        ))
                    }
                  </tbody>
                </table>
              </div>
              {palletStNum && (
                <PalletPanel
                  stNum={palletStNum}
                  rows={stPallets}
                  loading={palletLoading}
                  onClose={() => setPalletStNum(null)}
                />
              )}{palletStNum && selectedTask && <TransportStPlaceRemoval key={`${selectedTask.ID}:${palletStNum}`} tripId={selectedTask.ID} stNumber={palletStNum} disabled={loading || selectedTask.CONDITION === "Отгружен" || !!selectedTask.PAY_ORDER_ID} onChanged={() => void reloadSelectedTaskSts(selectedTask.ID)} />}
            </div>
          ) : (
            <div className="dispatch-no-task">
              {tasks.length > 0 && "← Выберите рейс в таблице выше"}
            </div>
          )}

          </> /* end activeTab === "routes" */}

          {/* ============================================================
              BILLING TAB  (Sprint 17)
              ============================================================ */}
          {activeTab === "billing" && (
            <BillingRegistryTab
              orders={billingOrders}
              loading={billingLoading}
              dateFrom={billingDateFrom}
              dateTo={billingDateTo}
              company={billingCompany}
              status={billingStatus}
              selectedOrderId={selectedBillingOrder?.order_id ?? null}
              onDateFromChange={setBillingDateFrom}
              onDateToChange={setBillingDateTo}
              onCompanyChange={setBillingCompany}
              onStatusChange={setBillingStatus}
              onRefresh={loadBillingOrders}
              onOrderSelect={handleBillingOrderSelect}
            />
          )}

        </div>

        {/* ============================================================
            RIGHT FILTER PANEL  (~C# panel2, light-green background)
            ============================================================ */}
        {activeTab === "tasks" ? (
        <div className={`dispatch-right-panel${fpCollapsed ? " dispatch-fp-collapsed" : ""}`}>
          <div className="dispatch-fp-header-row">
            {!fpCollapsed && (
              <span className="dispatch-fp-title">
                Фильтры
                {activeFilterCount > 0 && (
                  <span className="dispatch-fp-badge">{activeFilterCount}</span>
                )}
              </span>
            )}
            {fpCollapsed && activeFilterCount > 0 && (
              <span className="dispatch-fp-badge dispatch-fp-badge-alone">{activeFilterCount}</span>
            )}
            {!fpCollapsed && activeFilterCount > 0 && (
              <button className="dispatch-fp-reset-btn" onClick={handleResetFilters} title="Сбросить все фильтры">
                × Сбросить
              </button>
            )}
            <button className="dispatch-fp-collapse-btn" onClick={() => setFpCollapsed(v => !v)}
              title={fpCollapsed ? "Развернуть панель фильтров" : "Свернуть панель фильтров"}>
              {fpCollapsed ? "›" : "‹"}
            </button>
          </div>
          {!fpCollapsed && <><div className="dispatch-fp-label">Тип ТС</div>
          <select className="dispatch-fp-select" value={trTypeFilter}
            onChange={e => setTrTypeFilter(e.target.value)}>
            <option value="">Все</option>
            {transportTypes.map(t => (
              <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>
                {t.TRANSPORTTYPE}{t.NAME ? ` — ${t.NAME}` : ""}
              </option>
            ))}
          </select>

          <div className="dispatch-fp-label">Город / адрес</div>
          <input className="dispatch-fp-input" type="text" value={addrMask}
            onChange={e => { setAddrMask(e.target.value); if (e.target.value && viewMode === "clusters") setViewMode("geography"); }} placeholder="Город / адрес" aria-label="Город или адрес" />

          <div className="dispatch-fp-label">Район</div>
          <input className="dispatch-fp-input" type="text" value={raionFilter}
            onChange={e => { setRaionFilter(e.target.value); if (e.target.value && viewMode === "clusters") setViewMode("geography"); }} placeholder="Точное название района" aria-label="Район" />

          <div className="dispatch-fp-label">СТ</div>
          <textarea className="dispatch-fp-textarea" value={stMask} rows={3}
            onChange={e => setStMask(e.target.value)}
            placeholder={"Номер СТ\n(несколько через\nперенос строки)"} />
          <label className="dispatch-fp-check dispatch-fp-check-sm">
            <input type="checkbox" checked={stMaskExclude}
              onChange={e => setStMaskExclude(e.target.checked)} />
            НЕ эти СТ (исключить)
          </label>

          <div className="dispatch-fp-label">Артикул</div>
          <input className="dispatch-fp-input" type="text" value={articulFilter}
            onChange={e => setArticulFilter(e.target.value)} placeholder="Код артикула" />

          <div className="dispatch-fp-sep" />

          <label className="dispatch-fp-check">
            <input type="checkbox" checked={unassignedOnly}
              onChange={e => setUnassignedOnly(e.target.checked)} />
            НЕ РАСПРЕДЕЛЕННЫЕ
          </label>
          <label className="dispatch-fp-check">
            <input type="checkbox" checked={assembledOnly}
              onChange={e => {
                setAssembledOnly(e.target.checked);
                if (e.target.checked) setNotAssembledOnly(false);
              }} />
            Только собранные
          </label>
          <label className="dispatch-fp-check">
            <input type="checkbox" checked={notAssembledOnly}
              onChange={e => {
                setNotAssembledOnly(e.target.checked);
                if (e.target.checked) setAssembledOnly(false);
              }} />
            Только НЕ собранные
          </label>

          <div className="dispatch-fp-sep" />

          <div className="dispatch-fp-label">Дата до</div>
          <input className="dispatch-fp-input" type="date" value={dateTo}
            onChange={e => setDateTo(e.target.value)} />

          <div className="dispatch-fp-label">V&lt; (м³)</div>
          <input className="dispatch-fp-input" type="number" min={0} step={0.1}
            value={maxVolM3 ?? ""}
            onChange={e => setMaxVolM3(e.target.value ? Number(e.target.value) : null)}
            placeholder="—" />

          <div className="dispatch-fp-label">M&lt; (кг)</div>
          <input className="dispatch-fp-input" type="number" min={0} step={10}
            value={maxWeightKg ?? ""}
            onChange={e => setMaxWeightKg(e.target.value ? Number(e.target.value) : null)}
            placeholder="—" />
          </>}
        </div>
        ) : activeTab === "billing" && selectedBillingOrder ? (
        <div className="dispatch-right-panel billing-detail-panel">
          <BillingOrderDetailPanel
            key={selectedBillingOrder.order_id}
            order={selectedBillingOrder}
            status={billingStatusLabel(selectedBillingOrder)}
            download={downloadBlob}
            tasks={billingOrderTasks}
            loading={billingOrderTasksLoading}
            onClose={() => { setSelectedBillingOrder(null); setBillingOrderTasks([]); }}
            onDetachTask={async (tt_id: number) => {
              if (!selectedBillingOrder) return;
              await detachCarrierInvoice(tt_id, selectedBillingOrder.order_id);
              const current = await apiFetch<BillingOrderTask[]>(`/api/admin/transport/billing/orders/${selectedBillingOrder.order_id}/tasks`);
              setBillingOrderTasks(current);
              if (current.some(t => t.tt_id === tt_id)) throw new Error("Рейс снова включён в счёт. Обновите данные.");
              setBillingOrders(prev => prev.map(o => o.order_id === selectedBillingOrder.order_id ? { ...o, task_count: current.length } : o));
            }}
          />
        </div>
        ) : activeTab === "routes" ? (
        <div className="dispatch-right-panel">
          <div className="dispatch-fp-label">Фильтр по ID</div>
          <input className="dispatch-fp-input" type="number" value={routeTaskId}
            onChange={e => setRouteTaskId(e.target.value)} placeholder="Номер рейса" />

          <div className="dispatch-fp-label">Авто</div>
          <input className="dispatch-fp-input" type="text" value={routeCarMask}
            onChange={e => setRouteCarMask(e.target.value)} placeholder="Гос. номер" />

          <div className="dispatch-fp-label">Компания (ТК)</div>
          <input className="dispatch-fp-input" type="text" value={routeCompanyMask}
            onChange={e => setRouteCompanyMask(e.target.value)} placeholder="ООО Транс" />

          <div className="dispatch-fp-sep" />

          <label className="dispatch-fp-check">
            <input type="checkbox" checked={routeNoPayments}
              onChange={e => setRouteNoPayments(e.target.checked)} />
            Без оплат
          </label>

          <div className="dispatch-fp-sep" />

          <div className="dispatch-fp-label">До даты</div>
          <input className="dispatch-fp-input" type="date" value={routeDateTo}
            onChange={e => setRouteDateTo(e.target.value)} />
        </div>
        ) : null}
      </div>

      {createDialog && (
        <CreateTaskDialog
          filterDate={filterDate}
          transportTypes={transportTypes}
          vehicles={vehicles}
          drivers={drivers}
          snsAddresses={snsAddresses}
          selectedCount={selectedStNums.size}
          warehouseId={selectedWarehouse(selSts, selectedStNums.size)}
          loading={createLoading}
          unresolvedCreate={pendingCreate.kind !== null}
          onResolveCreate={pendingCreate.resolve}
          onConfirm={handleCreate}
          onClose={closeCreateDialog}
        />
      )}

      {billingDialog && selectedTask && (
        <OpenBillingDialog
          task={selectedTask}
          loading={openingBilling}
          error={error ?? ""}
          onConfirm={handleOpenBilling}
          onClose={() => setBillingDialog(false)}
        />
      )}

      {clusterCreateRaion && (() => {
        const cluster = clusters.find(c => c.RAION === clusterCreateRaion);
        if (!cluster) return null;
        return (
          <ClusterQuickCreateDialog
            cluster={cluster}
            stDate={stDate}
            transportTypes={transportTypes}
            vehicles={vehicles}
            drivers={drivers}
            snsAddresses={snsAddresses}
            loading={clusterCreateLoading}
            onConfirm={handleCreateFromCluster}
            onClose={closeClusterDialog}
          />
        );
      })()}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Warehouse color mapping (§3.4)
// ---------------------------------------------------------------------------

const WARE_COLOR_CLASS: Record<number, string> = {
  5: "dispatch-ware-5",
  6: "dispatch-ware-6",
  7: "dispatch-ware-7",
  9201: "dispatch-ware-9201",
  9202: "dispatch-ware-9202",
  9203: "dispatch-ware-9203",
};

function wareColorClass(wareId: number): string {
  return WARE_COLOR_CLASS[wareId] ?? "";
}

// ---------------------------------------------------------------------------
// AvailableStRow
// ---------------------------------------------------------------------------

function AvailableStRow({
  st, checked, onToggle, location, isChild = false, idx = 0, onShiftClick, onSelectByField, onGotoTrip,
}: {
  st: AvailableSt;
  location?: DispatchAddress;
  checked: boolean;
  onToggle: () => void;
  isChild?: boolean;
  idx?: number;
  onShiftClick?: (idx: number) => void;
  onSelectByField?: (field: "RAION" | "REGION", value: string | null) => void;
  onGotoTrip?: (taskId: number) => void;
}) {
  const place = location ?? geography(st, {});
  // Sprint 50 — green left-border for fully-assembled STs
  // Sprint 83 — amber left-border for unready STs (VERIFY_PERC < 100 and not null)
  const rowClass = [
    "dispatch-gr",
    checked ? "selected" : wareColorClass(st.WARE_ID),
    !checked && (st.VERIFY_PERC ?? 0) >= 100 ? "dispatch-st-ready" : "",
    !checked && st.VERIFY_PERC !== null && st.VERIFY_PERC < 100 ? "dispatch-avail-unready" : "",
    isChild ? "dispatch-grid-cluster-child" : "",
  ].filter(Boolean).join(" ");

  function handleRowClick(e: React.MouseEvent) {
    if (e.shiftKey && onShiftClick) onShiftClick(idx);
    else onToggle();
  }

  function handleFieldClick(e: React.MouseEvent, field: "RAION" | "REGION", value: string | null) {
    if (!onSelectByField) return;
    e.stopPropagation();
    onSelectByField(field, value);
  }

  return (
    <tr className={rowClass} onClick={handleRowClick}>
      <td onClick={e => e.stopPropagation()}>
        <input type="checkbox" checked={checked} onChange={onToggle} />
      </td>
      <td className="num-c dispatch-ware-cell" title={`Склад ${st.WARE_ID}`}>{st.WARE_ID}</td>
      <td className="num-r" title={st.ST_NUMBER.startsWith("SNSD-TOB-") ? "Короба сигарет" : st.ST_NUMBER.startsWith("SNSD-") ? "Паллеты СНС в демо условные" : "Паллеты"}><QuantityOrigin value={st.ST_NUMBER.startsWith("SNSD-TOB-") ? (st.BOXES_COUNT ?? "—") : st.ST_NUMBER.startsWith("SNSD-") ? "—" : st.PALLETS_COUNT} origin={st.BOXES_ORIGIN} /></td>
      <td className="num-r"><QuantityOrigin value={st.WEIGHT_KG.toFixed(0)} origin={st.WEIGHT_ORIGIN} /></td>
      <td className="num-r"><QuantityOrigin value={st.VOLUME_M3 != null ? st.VOLUME_M3.toFixed(2) : "—"} origin={st.VOLUME_ORIGIN} /></td>
      <td className={onSelectByField && !st.ST_NUMBER.startsWith("SNSD-") ? "dispatch-region-cell" : ""}
          onClick={e => { if (st.ST_NUMBER.startsWith("SNSD-")) e.stopPropagation(); else handleFieldClick(e, "REGION", st.REGION); }}
          title={st.ST_NUMBER.startsWith("SNSD-") ? "Город по связанным данным SNS" : onSelectByField ? "Выделить все СТ города" : ""}>{place.city || "Не определён"}</td>
      <td className={onSelectByField ? "dispatch-region-cell" : ""}
          onClick={e => handleFieldClick(e, "RAION", st.RAION)}
          title={onSelectByField ? "Выделить все СТ района" : ""}>{place.district || "Не определён"}</td>
      <td className="dispatch-address-cell" title={[place.receiver, place.address].filter(Boolean).join(" · ") || "Адрес не указан"}>
        <RetailNetworkBadge name={place.receiver || place.address} />
        {place.receiver}{place.receiver && place.address ? " · " : ""}{place.address || <span className="dispatch-address-secondary"> · адрес не подтверждён</span>}
      </td>
      <td className="dispatch-gc-stnum">{st.ST_NUMBER}</td>
      <td>{st.TRANSTASK_ID
        ? <button className="dispatch-goto-trip-btn"
            title={`Перейти к рейсу #${st.TRANSTASK_ID}`}
            onClick={e => { e.stopPropagation(); onGotoTrip?.(st.TRANSTASK_ID!); }}>
            #{st.TRANSTASK_ID} →
          </button>
        : "—"}</td>
      <td>{fmtDate(st.STDATE)}{st.ST_NUMBER.startsWith("SNSD-") && <><DateOrigin origin={st.DATE_ORIGIN} /><SnsOrderTime info={st} /></>}</td>
      <td>{st.VERIFY_PERC != null ? <VerifyBar perc={st.VERIFY_PERC} /> : "—"}</td>
      <td><TransportTypeBadge value={st.TRANSPORT_TYPE} /></td>
      <td title={st.NAPR ?? ""}>{st.NAPR ? <span className="dispatch-napr-badge">{st.NAPR}</span> : ""}</td>
      <td className="num-c" title={st.STOL ? "Требуется стол-лифт / гидроборт" : ""}>{st.STOL ? "♿" : ""}</td>
      <td className="dispatch-prim1" title={st.PRIM1 ?? ""}>{st.PRIM1 ? st.PRIM1.slice(0, 20) : ""}</td>
      <td className="num-c">{st.SUGAR ? <span className="dispatch-polnopallet" title="Полнопалетная отборка">П</span> : ""}</td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// ClusterGroup — cluster header row + child ST rows
// ---------------------------------------------------------------------------

function ClusterGroup({
  cluster, expanded, onToggle, selectedNums, onToggleSt, onCreateTask,
}: {
  cluster: TransportCluster;
  expanded: boolean;
  onToggle: () => void;
  selectedNums: Set<string>;
  onToggleSt: (stNum: string) => void;
  onCreateTask?: () => void;
}) {
  const selCount = cluster.STS.filter(s => selectedNums.has(s.ST_NUMBER)).length;
  return (
    <>
      <tr className="dispatch-grid-cluster-hdr" onClick={onToggle}>
        <td colSpan={16}>
          <span className="dispatch-grid-cluster-arrow">{expanded ? "▼" : "▶"}</span>
          <b>{cluster.RAION}</b>
          <span className="dispatch-grid-cluster-meta">
            {" "}— {cluster.ST_COUNT} СТ · {dispatchQuantities(cluster.STS) || "Паллеты: —"} · <QuantityOrigin value={cluster.WEIGHT_KG.toFixed(0)} origin={cluster.STS.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг
          </span>
          {selCount > 0 && <span className="dispatch-cluster-sel">{selCount} выбр.</span>}
          {onCreateTask && (
            <button
              className="cluster-create-task-btn"
              onClick={e => { e.stopPropagation(); onCreateTask(); }}
              title={`Создать рейс из всех СТ района «${cluster.RAION}»`}
            >
              ⚡ Рейс
            </button>
          )}
        </td>
      </tr>
      {expanded && cluster.STS.map(st => (
        <AvailableStRow key={stRowKey(st)} st={st}
          checked={selectedNums.has(st.ST_NUMBER)}
          onToggle={() => onToggleSt(st.ST_NUMBER)}
          isChild />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// LoadBar — Sprint 30, live capacity bar (pallets vs vehicle max)
// ---------------------------------------------------------------------------

function LoadBar({ label, value, max, unit }: { label: string; value: number; max: number; unit: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const color = pct >= 100 ? "#ef4444" : pct >= 85 ? "#f59e0b" : "#22c55e";
  return (
    <div className="load-bar-row">
      <span className="load-bar-label">{label}</span>
      <div className="load-bar-track">
        <div className="load-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="load-bar-text" style={{ color }}>{value} / {max} {unit} ({pct}%)</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ClusterSidebar — Sprint 31, left panel with cluster summary cards
// ---------------------------------------------------------------------------

function ClusterSidebar({
  clusters, expandedRaions, onToggle, onCreateTask,
}: {
  clusters: TransportCluster[];
  expandedRaions: Set<string>;
  onToggle: (raion: string) => void;
  onCreateTask: (raion: string) => void;
}) {
  const total = clusters.reduce((s, c) => ({ st: s.st + c.ST_COUNT, kg: s.kg + c.WEIGHT_KG }), { st: 0, kg: 0 });

  return (
    <aside className="cluster-sidebar">
      <div className="cluster-sidebar-header">
        <span className="cluster-sidebar-title">Кластеры</span>
        <span className="cluster-sidebar-total">{clusters.length} р-нов · {total.st} СТ · {dispatchQuantities(clusters.flatMap(c => c.STS)) || "Паллеты: —"}</span>
      </div>
      <div className="cluster-sidebar-list">
        {clusters.length === 0 && (
          <div className="cluster-sidebar-empty">Нет свободных СТ</div>
        )}
        {clusters.map(c => {
          const active = expandedRaions.has(c.RAION);
          return (
            <div
              key={c.RAION}
              className={`cluster-card${active ? " cluster-card-active" : ""}`}
              onClick={() => onToggle(c.RAION)}
            >
              <div className="cluster-card-name">{c.RAION}</div>
              <div className="cluster-card-meta">
                <span>{c.ST_COUNT} СТ</span>
                <span>{dispatchQuantities(c.STS) || "Паллеты: —"}</span>
                <span><QuantityOrigin value={c.WEIGHT_KG.toFixed(0)} origin={c.STS.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг</span>
              </div>
              <button
                className="cluster-card-create-btn"
                onClick={e => { e.stopPropagation(); onCreateTask(c.RAION); }}
                title={`Создать рейс из района «${c.RAION}»`}
              >
                ⚡ Рейс
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// RouteTaskStRow — row in routes tab trip detail (§3.8.2)
// ---------------------------------------------------------------------------

function RouteTaskStRow({
  st, disabled, isPalletOpen, onUnassign, onSetLoadType, onSetOrder, onShowPallets,
}: {
  st: TaskSt;
  disabled: boolean;
  isPalletOpen: boolean;
  onUnassign: () => void;
  onSetLoadType: (lt: string) => void;
  onSetOrder: (ord: number) => void;
  onShowPallets: () => void;
}) {
  const [ordEdit, setOrdEdit] = useState(false);
  const [ordVal, setOrdVal] = useState(String(st.ORD ?? ""));
  // Sprint 90 — copy ST number to clipboard on click
  const [stCopied, setStCopied] = useState(false);

  function copyStNum() {
    navigator.clipboard.writeText(st.ST_NUMBER).then(() => {
      setStCopied(true);
      setTimeout(() => setStCopied(false), 1500);
    }).catch(() => {});
  }

  function commitOrder() {
    setOrdEdit(false);
    const n = parseInt(ordVal, 10);
    if (!isNaN(n) && n !== st.ORD) onSetOrder(n);
    else setOrdVal(String(st.ORD ?? ""));
  }

  return (
    <tr className="dispatch-gr">
      <td className="num-c dispatch-ware-cell" title={`Склад ${st.WARE_ID}`}>{st.WARE_ID ?? "—"}</td>
      <td className="num-r"><QuantityOrigin value={st.ST_NUMBER.startsWith("SNSD-TOB-") ? (st.BOXES_COUNT ?? "—") : st.ST_NUMBER.startsWith("SNSD-") ? "—" : st.PALLETS_COUNT} origin={st.BOXES_ORIGIN} /></td>
      <td>
        {ordEdit ? (
          <input className="dispatch-ord-input" type="number" min={0} value={ordVal} autoFocus
            onChange={e => setOrdVal(e.target.value)}
            onBlur={commitOrder}
            onKeyDown={e => {
              if (e.key === "Enter") commitOrder();
              if (e.key === "Escape") { setOrdEdit(false); setOrdVal(String(st.ORD ?? "")); }
            }} />
        ) : (
          <span className="dispatch-ord-val"
            onClick={() => { if (!disabled) setOrdEdit(true); }}
            title={disabled ? "" : "Изменить порядок"}>
            {st.ORD ?? "—"}
          </span>
        )}
      </td>
      <td className="col-flex">
        {st.REGION || st.ADDR || "—"}
        {st.RAION && <span className="dispatch-st-raion-sm"> · {st.RAION}</span>}
      </td>
      <td className="dispatch-gc-stnum dispatch-st-copy-cell"
        onClick={copyStNum} title="Копировать номер СТ">
        {st.ST_NUMBER}{st.ST_NUMBER.startsWith("SNSD-") && <DateOrigin origin={st.DATE_ORIGIN} />}
        {stCopied && <span className="dispatch-st-copied">✓</span>}
      </td>
      <td>{st.VERIFY_PERC != null ? <VerifyPill perc={st.VERIFY_PERC} /> : "—"}</td>
      <td>{st.ZONE ?? "—"}</td>
      <td style={{ whiteSpace: "nowrap" }}>{fmtTime(st.TIME_FROM) || "—"}</td>
      <td style={{ whiteSpace: "nowrap" }}>{fmtTime(st.TIME_TO) || "—"}</td>
      <td>
        {disabled
          ? <LoadTypeBadge value={st.LOAD_TYPE} />
          : <select className="dispatch-loadtype-select" value={st.LOAD_TYPE ?? ""}
              onChange={e => onSetLoadType(e.target.value)}>
              <option value="">—</option>
              <option value="Г">Г</option>
              <option value="П">П</option>
            </select>
        }
      </td>
      <td>
        <button
          className={`dispatch-pallet-btn${isPalletOpen ? " active" : ""}`}
          onClick={onShowPallets}
          title={isPalletOpen ? "Скрыть паллеты" : "Показать паллеты"}>
          📦
        </button>
      </td>
      <td>
        <button className="dispatch-unassign-btn" disabled={disabled} onClick={onUnassign} title="Снять СТ с рейса">✕</button>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// TaskStTableRow — row in trip detail table
// ---------------------------------------------------------------------------

function TaskStTableRow({
  st, disabled, isPalletOpen, checked, onToggleCheck, onUnassign, onSetLoadType, onSetOrder, onShowPallets,
}: {
  st: TaskSt;
  disabled: boolean;
  isPalletOpen: boolean;
  checked?: boolean;
  onToggleCheck?: () => void;
  onUnassign: () => void;
  onSetLoadType: (lt: string) => void;
  onSetOrder: (ord: number) => void;
  onShowPallets: () => void;
}) {
  const [ordEdit, setOrdEdit] = useState(false);
  const [ordVal, setOrdVal] = useState(String(st.ORD ?? ""));
  // Sprint 90 — copy ST number to clipboard on click
  const [stCopied, setStCopied] = useState(false);

  const timeWindow = (() => {
    const f = fmtTime((st.ST_NUMBER.startsWith("SNSD-") ? st.TIME_WINDOW_SOURCE_FROM : st.TIME_FROM) ?? null);
    const t = fmtTime((st.ST_NUMBER.startsWith("SNSD-") ? st.TIME_WINDOW_SOURCE_TO : st.TIME_TO) ?? null);
    if (f && t) return `${f}–${t}`;
    if (f) return `от ${f}`;
    return "—";
  })();

  function commitOrder() {
    setOrdEdit(false);
    const n = parseInt(ordVal, 10);
    if (!isNaN(n) && n !== st.ORD) onSetOrder(n);
    else setOrdVal(String(st.ORD ?? ""));
  }

  function copyStNum() {
    navigator.clipboard.writeText(st.ST_NUMBER).then(() => {
      setStCopied(true);
      setTimeout(() => setStCopied(false), 1500);
    }).catch(() => {});
  }

  const unready = st.VERIFY_PERC != null && st.VERIFY_PERC < 100;

  return (
    <tr className={`dispatch-gr${checked ? " selected" : ""}${unready ? " dispatch-gr-unready" : ""}`}>
      <td onClick={e => e.stopPropagation()}>
        {onToggleCheck && !disabled && (
          <input type="checkbox" checked={!!checked} onChange={onToggleCheck} />
        )}
      </td>
      <td>
        {ordEdit ? (
          <input className="dispatch-ord-input" type="number" min={0} value={ordVal} autoFocus
            onChange={e => setOrdVal(e.target.value)}
            onBlur={commitOrder}
            onKeyDown={e => {
              if (e.key === "Enter") commitOrder();
              if (e.key === "Escape") { setOrdEdit(false); setOrdVal(String(st.ORD ?? "")); }
            }} />
        ) : (
          <span className="dispatch-ord-val"
            onClick={() => { if (!disabled) setOrdEdit(true); }}
            title={disabled ? "" : "Изменить порядок"}>
            {st.ORD ?? "—"}
          </span>
        )}
      </td>
      <td className="dispatch-gc-stnum dispatch-st-copy-cell"
        onClick={copyStNum} title="Копировать номер СТ">
        {st.ST_NUMBER}{st.ST_NUMBER.startsWith("SNSD-") && <DateOrigin origin={st.DATE_ORIGIN} />}
        {stCopied && <span className="dispatch-st-copied">✓</span>}
      </td>
      <td className="col-flex">
        {st.REGION || st.ADDR || "—"}
        {st.RAION && <span className="dispatch-st-raion-sm"> · {st.RAION}</span>}
      </td>
      <td className="num-r">{st.ST_NUMBER.startsWith("SNSD-TOB-") ? (st.BOXES_COUNT ?? "—") : st.ST_NUMBER.startsWith("SNSD-") ? "—" : st.PALLETS_COUNT}</td>
      <td className="num-r"><QuantityOrigin value={st.WEIGHT_KG.toFixed(0)} origin={st.WEIGHT_ORIGIN} /></td>
      <td className="num-r"><QuantityOrigin value={st.VOLUME_M3 != null ? st.VOLUME_M3.toFixed(2) : "—"} origin={st.VOLUME_ORIGIN} /></td>
      <td>{st.VERIFY_PERC != null ? <VerifyBar perc={st.VERIFY_PERC} /> : "—"}</td>
      <td>{st.ZONE ?? "—"}</td>
      <td style={{ whiteSpace: "nowrap" }}>{timeWindow}</td>
      <td>
        {disabled
          ? <LoadTypeBadge value={st.LOAD_TYPE} />
          : <select className="dispatch-loadtype-select" value={st.LOAD_TYPE ?? ""}
              onChange={e => onSetLoadType(e.target.value)}>
              <option value="">—</option>
              <option value="Г">Г</option>
              <option value="П">П</option>
            </select>
        }
      </td>
      <td>
        <button
          className={`dispatch-pallet-btn${isPalletOpen ? " active" : ""}`}
          onClick={onShowPallets}
          title={isPalletOpen ? "Скрыть паллеты" : "Показать паллеты"}>
          📦
        </button>
      </td>
      <td>
        <button className="dispatch-unassign-btn" disabled={disabled} onClick={onUnassign} title="Снять СТ с рейса">✕</button>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Sprint 6: Pallet panel
// ---------------------------------------------------------------------------

function PalletPanel({
  stNum, rows, loading, onClose,
}: {
  stNum: string;
  rows: StPalletRow[];
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <div className="dispatch-pallet-panel">
      <div className="dispatch-pallet-panel-hdr">
        <b>Паллеты СТ {stNum}</b>
        <button className="dispatch-pallet-close-btn" onClick={onClose} title="Закрыть">✕</button>
      </div>
      {loading ? (
        <div className="dispatch-grid-empty">Загрузка...</div>
      ) : rows.length === 0 ? (
        <div className="dispatch-grid-empty">Нет данных о паллетах</div>
      ) : (
        <PalletGroupedTable rows={rows} />
      )}
    </div>
  );
}

function PalletGroupedTable({ rows }: { rows: StPalletRow[] }) {
  type PalletGroup = { zone: string | null; loadType: string | null; ord: number | null; rows: StPalletRow[] };
  const pallets = new Map<string, PalletGroup>();
  for (const row of rows) {
    if (!pallets.has(row.PALLET_UID)) {
      pallets.set(row.PALLET_UID, { zone: row.ZONE, loadType: row.LOAD_TYPE, ord: row.ORD, rows: [] });
    }
    if (row.ARTICUL) pallets.get(row.PALLET_UID)!.rows.push(row);
  }

  return (
    <table className="dispatch-grid dispatch-pallet-grid">
      <thead>
        <tr>
          <th>Паллет UID</th>
          <th>Зона</th>
          <th>Борт</th>
          <th style={{ width: 40 }}>ПОР</th>
          <th>Артикул</th>
          <th className="num-r">Вес,кг</th>
          <th className="num-r">Упак.</th>
          <th className="num-r">Объём</th>
        </tr>
      </thead>
      <tbody>
        {Array.from(pallets.entries()).map(([uid, p]) => {
          const totalWeight = p.rows.reduce((s, r) => s + r.ORDER_WEIGHT, 0);
          const totalPack = p.rows.reduce((s, r) => s + r.PACK_COUNT, 0);
          return (
            <Fragment key={uid}>
              <tr className="dispatch-pallet-hdr-row">
                <td><b>{uid}</b></td>
                <td>{p.zone ?? "—"}</td>
                <td><LoadTypeBadge value={p.loadType} /></td>
                <td className="num-c">{p.ord ?? "—"}</td>
                <td className="dispatch-pallet-art-count">{p.rows.length} артикулов</td>
                <td className="num-r"><b><QuantityOrigin value={totalWeight.toFixed(0)} origin={p.rows.find(r => r.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /></b></td>
                <td className="num-r"><b><QuantityOrigin value={totalPack} origin={p.rows.find(r => r.BOXES_ORIGIN === "MISSING_SOURCE")?.BOXES_ORIGIN} /></b></td>
                <td className="num-r"></td>
              </tr>
              {p.rows.map((r, i) => (
                <tr key={i} className="dispatch-pallet-art-row">
                  <td colSpan={4} />
                  <td className="dispatch-pallet-art">{r.ARTICUL}</td>
                  <td className="num-r"><QuantityOrigin value={r.ORDER_WEIGHT.toFixed(0)} origin={r.WEIGHT_ORIGIN} /></td>
                  <td className="num-r"><QuantityOrigin value={r.PACK_COUNT} origin={r.BOXES_ORIGIN} /></td>
                  <td className="num-r"><QuantityOrigin value={r.ROW_VOLUME_M3.toFixed(3)} origin={r.VOLUME_ORIGIN} /></td>
                </tr>
              ))}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function LoadTypeBadge({ value }: { value: string | null }) {
  if (!value) return <span className="dispatch-lt-empty">—</span>;
  return <span className={`dispatch-lt-badge dispatch-lt-${value.toLowerCase()}`}>{value}</span>;
}

function VerifyPill({ perc }: { perc: number }) {
  const cls = perc >= 100 ? "done" : perc >= 50 ? "partial" : "low";
  return (
    <span className={`dispatch-verify-pill dispatch-verify-${cls}`} title={`Сборка: ${perc}%`}>
      {perc}%
    </span>
  );
}

function ReadinessBar({ perc, unready }: { perc: number; unready: number | null | undefined }) {
  const cls = perc >= 100 ? "done" : perc > 0 ? "partial" : "zero";
  return (
    <div className="dispatch-readiness">
      <div className="dispatch-readiness-track">
        <div className={`dispatch-readiness-fill dispatch-readiness-${cls}`}
          style={{ width: `${Math.min(perc, 100)}%` }} />
      </div>
      <span className="dispatch-readiness-label">
        {perc >= 100 ? "Собран" : `${perc}%${unready ? ` (−${unready})` : ""}`}
      </span>
    </div>
  );
}

const AVAIL_DOT: Record<string, string> = { green: "🟢", yellow: "🟡", red: "🔴" };

function CreateTaskDialog({
  filterDate, transportTypes, vehicles, drivers, snsAddresses, selectedCount, warehouseId, loading, unresolvedCreate, onResolveCreate, onConfirm, onClose,
}: {
  filterDate: string;
  transportTypes: TransportType[];
  vehicles: Vehicle[];
  drivers: Driver[];
  snsAddresses: Record<string, DispatchAddress>;
  selectedCount: number;
  warehouseId: number | null;
  loading: boolean;
  unresolvedCreate: boolean;
  onResolveCreate: () => void;
  onConfirm: (params: { transtype: string; shipment_date: string; shipment_time: string; vehicle: string; driver_id: number | null; dock: string }) => void;
  onClose: () => void;
}) {
  const [transtype, setTranstype] = useState(transportTypes[0]?.TRANSPORTTYPE || "10");
  const [shipDate, setShipDate] = useState(filterDate);
  const [shipTime, setShipTime] = useState("09:00");
  const [vehicle, setVehicle] = useState("");
  const vehicleSelectedManually = useRef(false);
  const [driverId, setDriverId] = useState<number | null>(null);
  const [dock, setDock] = useState("");
  const { avail, availLoading, availError } = useVehicleAvailability(shipDate, shipTime, 0);

  const selectedAvail = avail.find(a => a.vehicle_num === vehicle);
  const invalid = !transtype || !shipDate || !/^\d{2}:\d{2}$/.test(shipTime);

  // Merge availability into vehicle list
  const availMap = new Map(avail.map(a => [a.vehicle_num, a]));

  return (
    <div className="dispatch-dialog-overlay" onClick={() => { if (!loading) onClose(); }}>
      <div className="dispatch-dialog" onClick={e => e.stopPropagation()}>
        <h3>Создать маршрут{selectedCount > 0 ? ` · ${selectedCount} СТ` : ""}</h3>
        {unresolvedCreate && (
          <div className="dispatch-avail-warn">
            ⚠ Есть незавершённое создание рейса. Проверьте список рейсов (обновлён), затем подтвердите сверку.
            <button className="dispatch-cancel-edit-btn" type="button" onClick={onResolveCreate}>Сверено</button>
          </div>
        )}
        <label className="dispatch-dialog-field">
          <span>Тип транспорта</span>
          <select value={transtype} onChange={e => setTranstype(e.target.value)}>
            {transportTypes.map(t => (
              <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>
                {t.TRANSPORTTYPE}{t.NAME ? ` — ${t.NAME}` : ""}
              </option>
            ))}
            {transportTypes.length === 0 && <option value="10">10</option>}
          </select>
        </label>
        <label className="dispatch-dialog-field">
          <span>Дата отгрузки</span>
          <div style={{ display: "flex", gap: 6 }}>
            <input type="date" value={shipDate} onChange={e => setShipDate(e.target.value)} />
            <input type="time" value={shipTime} onChange={e => setShipTime(e.target.value)}
              style={{ width: 90 }} />
          </div>
        </label>
        <label className="dispatch-dialog-field">
          <span>Машина {availLoading && <span style={{ fontSize: 10, color: "#94a3b8" }}>обновление…</span>}</span>
          <select value={vehicle} onChange={e => { vehicleSelectedManually.current = true; setVehicle(e.target.value); }}>
            <option value="">— не выбрана —</option>
            {vehicles.map(v => {
              const a = availMap.get(v.NUM);
              const dot = a ? AVAIL_DOT[a.status] : "";
              return (
                <option key={v.ID} value={v.NUM}>
                  {dot} {v.NUM} · {v.MARKA ?? "?"}{v.PALLETS ? ` · ${v.PALLETS}пал` : ""}
                  {a?.free_at ? ` · св. ${a.free_at}` : ""}
                </option>
              );
            })}
          </select>
          {selectedAvail && selectedAvail.status === "red" && (
            <div className="dispatch-avail-warn">
              ⚠ {selectedAvail.detail} — конфликт возможен
            </div>
          )}
          {selectedAvail && selectedAvail.status === "yellow" && (
            <div className="dispatch-avail-info">
              ℹ {selectedAvail.detail}
            </div>
          )}
          {availError && (
            <div className="dispatch-avail-warn">⚠ {availError}</div>
          )}
        </label>
        <DriverSelect drivers={drivers} value={driverId} onChange={setDriverId} date={shipDate} time={shipTime} availability={avail} warehouseId={warehouseId} snsAddresses={snsAddresses} onPairedVehicle={num => { if (!vehicleSelectedManually.current) setVehicle(num && vehicles.some(v => v.NUM === num) ? num : ""); }} />
        <label className="dispatch-dialog-field">
          <span>Докст.</span>
          <input type="text" value={dock} onChange={e => setDock(e.target.value)} placeholder="Д1" />
        </label>
        <div className="dispatch-dialog-actions">
          <button className="dispatch-new-btn" disabled={loading || invalid}
            title={invalid ? "Укажите тип транспорта, дату и время отгрузки" : ""}
            onClick={() => onConfirm({ transtype, shipment_date: shipDate, shipment_time: shipTime, vehicle, driver_id: driverId, dock })}>
            {loading ? "Создаём…" : `Создать${selectedCount > 0 ? ` (${selectedCount} СТ)` : ""}`}
          </button>
          <button className="dispatch-cancel-edit-btn" onClick={onClose} disabled={loading}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ClusterQuickCreateDialog — Sprint 29, Phase 2 полуавто
// ---------------------------------------------------------------------------

function ClusterQuickCreateDialog({
  cluster, stDate, transportTypes, vehicles, drivers, snsAddresses, loading, onConfirm, onClose,
}: {
  cluster: TransportCluster;
  stDate: string;
  transportTypes: TransportType[];
  vehicles: Vehicle[];
  drivers: Driver[];
  snsAddresses: Record<string, DispatchAddress>;
  loading: boolean;
  onConfirm: (params: { raion: string; transtype: string; shipment_time: string; vehicle: string; driver_id: number | null; dock: string }) => void;
  onClose: () => void;
}) {
  const [transtype, setTranstype] = useState(transportTypes[0]?.TRANSPORTTYPE || "10");
  const [shipTime, setShipTime] = useState("09:00");
  const [vehicle, setVehicle] = useState("");
  const vehicleSelectedManually = useRef(false);
  const [driverId, setDriverId] = useState<number | null>(null);
  const [dock, setDock] = useState("");
  const { avail, availLoading, availError } = useVehicleAvailability(stDate, shipTime, clusterCapacityPallets(cluster.STS));

  const invalid = !stDate || !/^\d{2}:\d{2}$/.test(shipTime);

  const availMap = new Map(avail.map(a => [a.vehicle_num, a]));
  const selectedAvail = availMap.get(vehicle);

  return (
    <div className="dispatch-dialog-overlay" onClick={() => { if (!loading) onClose(); }}>
      <div className="dispatch-dialog" onClick={e => e.stopPropagation()}>
        <h3>⚡ Рейс из кластера «{cluster.RAION}»</h3>
        <div className="cluster-dialog-summary">
          {cluster.ST_COUNT} СТ · {dispatchQuantities(cluster.STS) || "Паллеты: —"} · <QuantityOrigin value={cluster.WEIGHT_KG.toFixed(0)} origin={cluster.STS.find(s => s.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /> кг · <QuantityOrigin value={cluster.VOLUME_M3.toFixed(2)} origin={cluster.STS.find(s => s.VOLUME_ORIGIN?.startsWith("ESTIMATED"))?.VOLUME_ORIGIN} /> м³
        </div>
        <div className="cluster-dialog-date">Дата: {stDate}</div>
        <label className="dispatch-dialog-field">
          <span>Время отгрузки</span>
          <input type="time" value={shipTime} onChange={e => setShipTime(e.target.value)} />
        </label>
        <label className="dispatch-dialog-field">
          <span>Тип транспорта</span>
          <select value={transtype} onChange={e => setTranstype(e.target.value)}>
            {transportTypes.map(t => (
              <option key={t.TRANSPORTTYPE} value={t.TRANSPORTTYPE}>
                {t.TRANSPORTTYPE}{t.NAME ? ` — ${t.NAME}` : ""}
              </option>
            ))}
            {transportTypes.length === 0 && <option value="10">10</option>}
          </select>
        </label>
        <label className="dispatch-dialog-field">
          <span>Машина {availLoading && <span style={{ fontSize: 10, color: "#94a3b8" }}>обновление…</span>}</span>
          <select value={vehicle} onChange={e => { vehicleSelectedManually.current = true; setVehicle(e.target.value); }}>
            <option value="">— не выбрана —</option>
            {vehicles.map(v => {
              const a = availMap.get(v.NUM);
              const dot = a ? AVAIL_DOT[a.status] : "";
              return (
                <option key={v.ID} value={v.NUM}>
                  {dot} {v.NUM} · {v.MARKA ?? "?"}{v.PALLETS ? ` · ${v.PALLETS}пал` : ""}
                  {a?.free_at ? ` · св. ${a.free_at}` : ""}
                </option>
              );
            })}
          </select>
          {selectedAvail && selectedAvail.status === "red" && (
            <div className="dispatch-avail-warn">⚠ {selectedAvail.detail} — конфликт возможен</div>
          )}
          {selectedAvail && selectedAvail.status === "yellow" && (
            <div className="dispatch-avail-info">ℹ {selectedAvail.detail}</div>
          )}
          {availError && (
            <div className="dispatch-avail-warn">⚠ {availError}</div>
          )}
        </label>
        {clusterCapacityPallets(cluster.STS) === null && <div className="dispatch-avail-warn" role="status">Вместимость для заявок СНС не подтверждена; доступность машины не рассчитана.</div>}<DriverSelect drivers={drivers} value={driverId} onChange={setDriverId} date={stDate} time={shipTime} availability={avail} snsAddresses={snsAddresses} onPairedVehicle={num => { if (!vehicleSelectedManually.current) setVehicle(num && vehicles.some(v => v.NUM === num) ? num : ""); }} />
        <label className="dispatch-dialog-field">
          <span>Докст.</span>
          <input type="text" value={dock} onChange={e => setDock(e.target.value)} placeholder="Д1" />
        </label>
        <div className="dispatch-dialog-actions">
          <button className="dispatch-new-btn" disabled={loading || invalid}
            title={invalid ? "Укажите время отгрузки" : ""}
            onClick={() => onConfirm({ raion: cluster.RAION, transtype, shipment_time: shipTime, vehicle, driver_id: driverId, dock })}>
            {loading ? "Создаём…" : `Создать рейс (${cluster.ST_COUNT} СТ)`}
          </button>
          <button className="dispatch-cancel-edit-btn" onClick={onClose} disabled={loading}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OpenBillingDialog (Sprint 15)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// BillingOrderCard (Sprint 16)
// ---------------------------------------------------------------------------

function billingStatusLabel(order: BillingOrder): { text: string; cls: string } {
  if (order.payed)  return { text: "🟢 Оплачен",  cls: "billing-status-paid" };
  if (order.closed) return { text: "🔵 Закрыт",   cls: "billing-status-closed" };
  return              { text: "🟡 Выставлен", cls: "billing-status-open" };
}

function BillingOrderCard({
  order, loading, onClose, onPay, onReconcile, onDetach,
}: {
  order: BillingOrder;
  loading: boolean;
  onClose: () => void;
  onPay: () => void;
  onReconcile: () => void;
  onDetach?: () => void;
}) {
  const { text, cls } = billingStatusLabel(order);
  return (
    <div className="billing-order-card">
      <div className="billing-order-card-header">
        <span className="billing-order-num">{order.num ?? `#${order.order_id}`}</span>
        <span className={`billing-order-status ${cls}`}>{text}</span>
        <span className="billing-order-company">{order.company ?? "—"}</span>
        <span className="billing-order-period">{order.date_from} – {order.date_to}</span>
        {(order.total_exact != null || (order.total_price != null && order.total_price > 0)) && (
          <span className="billing-order-price">{order.total_exact ?? order.total_price?.toLocaleString("ru-RU")} ₽</span>
        )}
        {order.num_plat && (
          <span className="billing-order-numplat">№ платёж.: {order.num_plat}</span>
        )}
      </div>
      <div className="billing-order-card-actions">
        {!order.closed && !order.payed && (
          <button className="billing-close-btn" onClick={onClose} disabled={loading}>
            Закрыть счёт
          </button>
        )}
        {order.closed && !order.payed && (
          <button className="billing-pay-btn" onClick={onPay} disabled={loading}>
            Отметить оплаченным
          </button>
        )}
        {order.closed && !order.payed && <button onClick={onReconcile} disabled={loading}>Сверить старый счёт</button>}
        {order.payed && (
          <span className="billing-done-label">Счёт закрыт и оплачен</span>
        )}
        {onDetach && !order.closed && !order.payed && (
          <button className="billing-detach-btn" onClick={onDetach} disabled={loading}>
            Снять с биллинга
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// BillingRegistryTab (Sprint 17)
// ---------------------------------------------------------------------------

type BillingStatusFilter = "all" | "open" | "closed" | "paid";

function billingOrderStatusText(order: BillingOrder): string {
  if (order.payed)  return "Оплачен";
  if (order.closed) return "Закрыт";
  return "Выставлен";
}

function exportBillingCsv(orders: BillingOrder[]) {
  const BOM = "﻿";
  const header = "Счёт;Компания;Дата от;Дата до;Рейсов;Сумма ₽;Статус;№ платёжного";
  const rows = orders.map(o =>
    [
      o.num ?? o.order_id,
      o.company ?? "",
      o.date_from ?? "",
      o.date_to ?? "",
      o.task_count ?? 0,
      o.total_price ?? 0,
      billingOrderStatusText(o),
      o.num_plat ?? "",
    ].join(";")
  );
  const csv = BOM + [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `billing-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function BillingRegistryTab({
  orders, loading, dateFrom, dateTo, company, status, selectedOrderId,
  onDateFromChange, onDateToChange, onCompanyChange, onStatusChange, onRefresh, onOrderSelect,
}: {
  orders: BillingOrder[];
  loading: boolean;
  dateFrom: string;
  dateTo: string;
  company: string;
  status: BillingStatusFilter;
  selectedOrderId: number | null;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  onCompanyChange: (v: string) => void;
  onStatusChange: (v: BillingStatusFilter) => void;
  onRefresh: () => void;
  onOrderSelect: (order: BillingOrder) => void;
}) {
  const [registryXlsxLoading, setRegistryXlsxLoading] = useState(false);

  async function handleRegistryXlsx() {
    setRegistryXlsxLoading(true);
    try {
      const p = new URLSearchParams();
      if (dateFrom) p.set("date_from", dateFrom);
      if (dateTo)   p.set("date_to",   dateTo);
      if (company)  p.set("company",   company);
      if (status === "open")   { p.set("closed", "0"); p.set("payed", "0"); }
      if (status === "closed") { p.set("closed", "1"); p.set("payed", "0"); }
      if (status === "paid")   p.set("payed", "1");
      await downloadBlob(
        `/api/admin/transport/billing/orders/export.xlsx?${p}`,
        "billing_registry.xlsx",
      );
    } catch (e) { alert(String(e)); } finally { setRegistryXlsxLoading(false); }
  }

  // Totals by company
  const totals: Record<string, number> = {};
  for (const o of orders) {
    const key = o.company ?? "—";
    totals[key] = (totals[key] ?? 0) + (o.total_price ?? 0);
  }

  return (
    <div className="billing-registry">
      <div className="billing-registry-toolbar">
        <span className="billing-registry-title">Реестр счетов</span>
        <label>
          <span className="billing-fp-label">С</span>
          <input type="date" className="billing-fp-input" value={dateFrom}
            onChange={e => onDateFromChange(e.target.value)} />
        </label>
        <label>
          <span className="billing-fp-label">По</span>
          <input type="date" className="billing-fp-input" value={dateTo}
            onChange={e => onDateToChange(e.target.value)} />
        </label>
        <input type="text" className="billing-fp-input billing-fp-wide" placeholder="Компания (ТК)"
          value={company} onChange={e => onCompanyChange(e.target.value)} />
        <select className="billing-fp-select" value={status}
          onChange={e => onStatusChange(e.target.value as BillingStatusFilter)}>
          <option value="all">Все статусы</option>
          <option value="open">Выставлен</option>
          <option value="closed">Закрыт</option>
          <option value="paid">Оплачен</option>
        </select>
        <button className="billing-refresh-btn" onClick={onRefresh} disabled={loading}>⟳</button>
        <button className="billing-xlsx-btn" onClick={handleRegistryXlsx}
          disabled={registryXlsxLoading || orders.length === 0}>
          {registryXlsxLoading ? "…" : "⬇ Excel"}
        </button>
        <button className="billing-csv-btn" onClick={() => exportBillingCsv(orders)}
          disabled={orders.length === 0}>
          ⬇ CSV
        </button>
      </div>

      {loading
        ? <div className="billing-registry-loading">Загрузка…</div>
        : orders.length === 0
          ? <div className="billing-registry-empty">Нет счетов за выбранный период</div>
          : <>
              <table className="billing-registry-table">
                <thead>
                  <tr>
                    <th>Счёт</th>
                    <th>Компания</th>
                    <th>Дата от</th>
                    <th>Дата до</th>
                    <th>Рейсов</th>
                    <th>Сумма ₽</th>
                    <th>Статус</th>
                    <th>№ платёжного</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.order_id}
                      className={selectedOrderId === o.order_id ? "billing-row-selected" : "billing-row-clickable"}
                      onClick={() => onOrderSelect(o)}>
                      <td className="billing-num-cell">{o.num ?? `#${o.order_id}`}</td>
                      <td>{o.company ?? "—"}</td>
                      <td>{o.date_from ?? "—"}</td>
                      <td>{o.date_to ?? "—"}</td>
                      <td className="billing-count-cell">{o.task_count ?? 0}</td>
                      <td className="billing-price-cell">
                        {(o.total_price ?? 0) > 0
                          ? (o.total_price ?? 0).toLocaleString("ru-RU") + " ₽"
                          : "—"}
                      </td>
                      <td>
                        <span className={`billing-status-tag ${
                          o.payed ? "billing-status-paid" :
                          o.closed ? "billing-status-closed" : "billing-status-open"
                        }`}>{billingOrderStatusText(o)}</span>
                      </td>
                      <td className="billing-numplat-cell">{o.num_plat ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="billing-totals">
                <b>Итого по ТК:</b>
                {Object.entries(totals).map(([tk, sum]) => (
                  <span key={tk} className="billing-totals-row">
                    {tk}: <b>{sum.toLocaleString("ru-RU")} ₽</b>
                  </span>
                ))}
              </div>
            </>
      }
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sprint 54 — export selected STs to CSV
// ---------------------------------------------------------------------------

function exportSelectedStsCsv(sts: AvailableSt[], date: string) {
  const BOM = "﻿";
  const header = "СТ №;Адрес;Регион;Район;Короба / паллеты;Вес кг;Объём м³;% сборки;Тип ТС;Рейс";
  const rows = sts.map(s => [
    s.ST_NUMBER,
    s.ADDR ?? "",
    s.REGION ?? "",
    s.RAION ?? "",
    dispatchQuantities([s]),
    s.WEIGHT_KG,
    (s.VOLUME_M3 ?? 0).toFixed(2),
    s.VERIFY_PERC != null ? s.VERIFY_PERC.toFixed(0) + "%" : "",
    s.TRANSPORT_TYPE ?? "",
    s.TRANSTASK_ID ? `#${s.TRANSTASK_ID}` : "",
  ].join(";"));
  const totalWeight = sts.reduce((sum, s) => sum + s.WEIGHT_KG, 0);
  rows.push(["ИТОГО", "", "", "", dispatchQuantities(sts), totalWeight.toFixed(0), "", "", "", ""].join(";"));
  const csv = BOM + [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `selected-sts-${date}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Sprint 77 — Export trip detail STs to CSV
function exportTaskStsCsv(sts: TaskSt[], taskId: number) {
  const BOM = "﻿";
  const header = "#;СТ №;Адрес;Район;Короба / паллеты;Вес кг;Объём м³;% сборки;Зона;Тип погр.";
  const rows = sts.map(s => [
    s.ORD ?? "",
    s.ST_NUMBER,
    `${s.REGION ?? ""}${s.ADDR ? " " + s.ADDR : ""}`.trim(),
    s.RAION ?? "",
    dispatchQuantities([s]),
    s.WEIGHT_KG.toFixed(0),
    s.VOLUME_M3 != null ? s.VOLUME_M3.toFixed(2) : "",
    s.VERIFY_PERC != null ? s.VERIFY_PERC + "%" : "",
    s.ZONE ?? "",
    s.LOAD_TYPE ?? "",
  ].join(";"));
  const totalWeight = sts.reduce((sum, s) => sum + s.WEIGHT_KG, 0);
  rows.push(["ИТОГО", "", "", "", dispatchQuantities(sts), totalWeight.toFixed(0), "", "", "", ""].join(";"));
  const csv = BOM + [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `trip-${taskId}-sts.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Sprint 86 — Export routes tab trips table to CSV
function exportRoutesCsv(tasks: TransportTask[], date: string) {
  const BOM = "﻿";
  const header = "ID;Дата;Время;Машина;Водитель;ТК;Пал.;Вес кг;Объём м³;Регионы;Цена ₽;Статус;% сборки;ДОК;Логист";
  const rows = tasks.map(t => [
    t.ID,
    t.SHIPMENT_DATE ? fmtDate(t.SHIPMENT_DATE) : "",
    t.SHIPMENT_TIME ? fmtTime(t.SHIPMENT_TIME) : "",
    t.TRANSPORT ?? "",
    t.VODITEL_NAME ?? "",
    t.TK_NAME ?? "",
    taskPalletCount(t) ?? "",
    t.TEMP_WEIGHT != null ? t.TEMP_WEIGHT.toFixed(0) : "",
    t.VOLUME_M3 != null ? t.VOLUME_M3.toFixed(2) : "",
    t.REGIONS ?? t.TEMP_REGION ?? "",
    t.PRICE != null ? t.PRICE : "",
    t.CONDITION ?? "",
    t.READY_PERC != null ? t.READY_PERC + "%" : "",
    t.DOCK ?? "",
    t.LOGIST ?? "",
  ].join(";"));
  const csv = BOM + [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `routes-${date}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// BillingOrderDetailPanel (Sprint 23)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Sprint 5 components
// ---------------------------------------------------------------------------

const TR_TYPE_MAP: Record<string, { label: string; cls: string }> = {
  "10":    { label: "Тент 10т",  cls: "tr-10"  },
  "15":    { label: "Тент 15т",  cls: "tr-15"  },
  "20реф": { label: "Реф 20т",   cls: "tr-ref" },
  "20":    { label: "Тент 20т",  cls: "tr-20"  },
};

function TransportTypeBadge({ value }: { value: string | null }) {
  if (!value || value === "0") return <span className="dispatch-tr-empty">—</span>;
  const info = TR_TYPE_MAP[value];
  return info
    ? <span className={`dispatch-tr-badge dispatch-tr-${info.cls}`} title={value}>{info.label}</span>
    : <span className="dispatch-tr-badge dispatch-tr-other" title={value}>{value}</span>;
}

function VerifyBar({ perc }: { perc: number }) {
  const cls = perc >= 100 ? "done" : perc >= 50 ? "partial" : "low";
  return (
    <div className="dispatch-verify-bar" title={`Сборка: ${perc}%`}>
      <div className="dispatch-verify-bar-track">
        <div className={`dispatch-verify-bar-fill dispatch-verify-${cls}`} style={{ width: `${Math.min(perc, 100)}%` }} />
      </div>
      <span className="dispatch-verify-bar-label">{perc}%</span>
    </div>
  );
}

function DriverOwnerBadge({ isOwn, tkName }: { isOwn: number | null; tkName: string | null }) {
  if (isOwn === 1) return <span className="dispatch-own-badge">Свой</span>;
  if (isOwn === 0) return <span className="dispatch-hired-badge">{tkName ? tkName : "Наёмный"}</span>;
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function condClass(cond: string | null): string {
  if (!cond) return "new";
  if (cond === "Отгружен") return "closed";
  if (cond === "Отменён") return "cancelled";
  return "planned";
}
