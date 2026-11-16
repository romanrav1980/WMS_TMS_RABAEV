import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../api";

type Proof = { lat?: string | number; lon?: string | number; osm?: string; city?: string; district?: string; address?: string; receiver?: string };
type MapOrder = { ST_NUMBER: string; ADDR?: string | null; LAT: number | null; LON: number | null };
type AlternativePoint = {lat: number; lon: number; note: string; source: string};
type Evidence = { addr: string; lat: number; lon: number; kind: string; confidence?: string; source: string; alternatives?: string[]; alternative_points?: AlternativePoint[]; location_quality?: string; precision?: string; verification?: string; blocked?: false } | { blocked: true };

export function SnsInferredNotes({ info }: { info: { kind: string; alternatives?: string[]; alternative_points?: AlternativePoint[]; location_quality?: string; precision?: string; verification?: string } }) {
  return <div><b>По сопоставлению источников</b>: привязка объекта оценочная, ворота не подтверждены.
    {info.kind === "orenburg_direct_blc_address" && " BLC: Тихая, 14; справочник GLN: Тихая, 30. Принадлежность объекта не подтверждена."}
    {["delta_kostroma_site_inferred", "gulliver_ulyanovsk_site_inferred", "x5_elochka_shared_complex_inferred"].includes(info.kind) && " Оценка на уровне площадки; расположение склада и здания не подтверждено."}
    {/neighbor_site|other_occupant|plot_inferred/.test(info.kind) && " Ориентир относится к соседнему объекту или участку; точное здание получателя и расстояние до него не подтверждены."}
    {info.kind === "samokat_izhevsk_site_inferred" && " Использован ориентир другой компании; координаты по указанному источнику отдельно не подтверждены."}
    {info.kind === "runtime_geodata_inferred" && " Точность и соответствие конкретному зданию не подтверждены; точка показана как оценка."}
    {info.kind === "runtime_landmark_inferred" && " Использован ориентир соседнего объекта или площадки отходов; вход и зона приёмки не подтверждены."}
    {info.location_quality?.includes("other_facility") && " Ориентир относится к другому объекту; расположение получателя и расстояние до него не подтверждены."}
    {info.location_quality?.includes("filling_station") && " Указанная точка — АЗС, а не подтверждённый склад."}
    {info.alternative_points?.map((point, i) => <div key={i}>Альтернативная точка: {point.lat}, {point.lon}. {point.note} {point.source && <a href={point.source} target="_blank" rel="noreferrer">Источник</a>}</div>)}
    {info.kind === "x5_omsk_conflicting_sources_inferred" && " Источники расходятся: другая точка 5Post находится примерно в 2,7 км; причина расхождения не установлена."}
    {info.alternatives?.map((url, index) => <span key={url}> · <a href={url} target="_blank" rel="noreferrer">Источник {index + 2}</a></span>)}
    {(info.precision || info.verification) && <details><summary>Ограничения источника</summary><div>{info.precision}</div><div>{info.verification}</div></details>}
  </div>;
}

export function SnsEvidenceNotes({ info }: { info: { kind: string; confidence?: string; alternatives?: string[]; alternative_points?: AlternativePoint[]; location_quality?: string; precision?: string; verification?: string } }) {
  if (info.confidence === "inferred") return <SnsInferredNotes info={info} />;
  return <div>{info.alternatives?.map((url, index) => <span key={url}> · <a href={url} target="_blank" rel="noreferrer">Источник {index + 2}</a></span>)}{info.alternative_points?.map((point, i) => <div key={i}>Альтернативная точка: {point.lat}, {point.lon}. {point.note} {point.source && <a href={point.source} target="_blank" rel="noreferrer">Источник</a>}</div>)}</div>;
}

export function isTrustedSnsMapOrder(order: MapOrder, source?: Proof, snapshot?: Evidence): boolean {
  if (!order.ST_NUMBER.startsWith("SNSD-")) return true;
  if (!source) return false;
  const lat = Number(source.lat), lon = Number(source.lon);
  if (source.lat == null || source.lat === "" || source.lon == null || source.lon === "" || order.LAT == null || order.LON == null ||
    !Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(order.LAT) || !Number.isFinite(order.LON) || Math.abs(order.LAT - lat) >= 0.000001 || Math.abs(order.LON - lon) >= 0.000001) return false;
  if (snapshot) return !snapshot.blocked && (snapshot.confidence !== "inferred" || Array.isArray(snapshot.alternatives)) && snapshot.addr === order.ADDR && Math.abs(snapshot.lat - lat) < 0.000001 && Math.abs(snapshot.lon - lon) < 0.000001;
  return /^https:\/\/(www\.)?openstreetmap\.org\/(node|way|relation)\/\d+\/?$/.test(source.osm || "");
}

export function groupPlannerMapOrders<T extends MapOrder>(orders: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const key = order.ST_NUMBER.startsWith("SNSD-") ? `sns:${order.LAT}:${order.LON}` : `order:${order.ST_NUMBER}`;
    const group = groups.get(key);
    if (group) group.push(order); else groups.set(key, [order]);
  }
  return [...groups.values()];
}

export function useSnsMapProof(warehouse: number | null = null, enabled = true, day?: string) {
  const [proof, setProof] = useState<Record<string, Proof>>({});
  const [evidence, setEvidence] = useState<Record<string, Evidence>>({});
  const [sourceReady, setSourceReady] = useState(false);
  const [evidenceReady, setEvidenceReady] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setProof({}); setEvidence({}); setSourceReady(false); setEvidenceReady(false);
    if (!enabled) return () => abort.abort();
    const suffix = warehouse ? `?ware_id=${warehouse}${day ? `&day=${encodeURIComponent(day)}` : ""}` : "";
    apiFetch<Record<string, Proof>>(`/api/admin/transport/sns-addresses${suffix}`, { signal: abort.signal })
      .then(data => { if (!abort.signal.aborted) { setProof(data); setSourceReady(true); } }).catch(() => { if (!abort.signal.aborted) { setProof({}); setSourceReady(false); } });
    apiFetch<Record<string, Evidence>>(`/api/admin/transport/sns-coordinate-evidence${suffix}`, { signal: abort.signal })
      .then(data => { if (!abort.signal.aborted) { setEvidence(data); setEvidenceReady(true); } }).catch(() => { if (!abort.signal.aborted) { setEvidence({}); setEvidenceReady(false); } });
    return () => abort.abort();
  }, [warehouse, enabled, day]);
  const isProven = useCallback((order: MapOrder) => !order.ST_NUMBER.startsWith("SNSD-") || (evidenceReady && isTrustedSnsMapOrder(order, proof[order.ST_NUMBER], evidence[order.ST_NUMBER])), [proof, evidence, evidenceReady]);
  const evidenceFor = useCallback((order: MapOrder) => { const item = evidence[order.ST_NUMBER]; return item && !item.blocked && isProven(order) ? item : null; }, [evidence, isProven]);
  const placeFor = useCallback((order: MapOrder) => order.ST_NUMBER.startsWith("SNSD-") && isProven(order) ? proof[order.ST_NUMBER] : null, [isProven, proof]);
  return { isProven, evidenceFor, proofReady: sourceReady && evidenceReady, matrixBlocked: true, placeFor,
    sourceFor: (order: MapOrder) => {
      const item = evidence[order.ST_NUMBER];
      return item && !item.blocked && item.addr === order.ADDR && order.LAT != null && order.LON != null && Math.abs(item.lat - order.LAT) < 0.000001 && Math.abs(item.lon - order.LON) < 0.000001 ? item.source : proof[order.ST_NUMBER]?.osm || "";
    } };
}

export function usePlannerMapData<T extends MapOrder>(orders: T[], warehouse: number | null = null, enabled = true, day?: string) {
  const { isProven, evidenceFor, placeFor, sourceFor, matrixBlocked, proofReady } = useSnsMapProof(warehouse, enabled, day);
  return {
    placeFor,
    sourceFor,
    evidenceFor,
    inferredCount: orders.filter(o => isProven(o) && evidenceFor(o)?.confidence === "inferred").length,
    matrixBlocked,
    proofReady,
    hasSns: orders.some(o => o.ST_NUMBER.startsWith("SNSD-")),
    hiddenSns: orders.filter(o => o.ST_NUMBER.startsWith("SNSD-") && !isProven(o)).length,
    visibleOrders: useMemo(() => orders.filter(o => o.LAT && o.LON && isProven(o)), [orders, isProven]),
    noCoords: orders.filter(o => !o.LAT || !o.LON || !isProven(o)),
  };
}

export function SnsMapNotice({ hidden, proofReady, inferred }: { hidden: number; proofReady: boolean; inferred: number }) {
  return <div role="status" className="planner-nogeo-warn" style={{ padding: "8px 12px" }}>
    {!proofReady && <strong>Подтверждения координат загружаются или недоступны; точки СНС скрыты. </strong>}
    СНС: скрыто точек без проверяемого источника — {hidden}; по сопоставлению источников — {inferred} (пунктирный фиолетовый контур). Въезд не проверен.
    Выберите склад и проверьте точку отправления перед дорожным расчётом. Доступность пути зависит от покрытия выбранного сервиса.
  </div>;
}
