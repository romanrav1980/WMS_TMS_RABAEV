import { useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { SiteTiming } from "./manualNearby";
import { siteKey, type NearbyOrder } from "./manualNearby";

const fields = [
  ["SNS_ARRIVAL_LEAD", "Прибытие заранее, мин"], ["SNS_CLIENT_DOCUMENTS", "Передача документов, мин"],
  ["SNS_CLIENT_UNLOAD", "Разгрузка, мин"], ["SNS_CLIENT_DEPART_DOCS", "Отъезд и получение документов, мин"],
  ["SNS_LOAD_PALLETS", "Погрузка паллетами до 33 мест, мин"], ["SNS_LOAD_DOCUMENTS", "Документы после погрузки, мин"], ["SNS_LOAD_12_BOXES", "Табак навалом: минут на 12 коробов"],
  ["SNS_LOAD_ORDER", "Табак навалом: минут на заказ"], ["SNS_LOAD_EXTRA_ADDRESS", "Табак навалом: минут на дополнительный адрес"],
] as const;
export type SnsNorms = Record<(typeof fields)[number][0], number>;

export function useSnsOperationNorms() {
  const [values, setValues] = useState<SnsNorms | null>(null), [error, setError] = useState(""), [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setValues(null); setError("");
    apiFetch<SnsNorms>("/api/admin/transport/sns-operation-norms", { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setValues(data); }).catch(() => { if (!controller.signal.aborted) setError("Нормативы СНС недоступны. Расчёт остановлен."); });
    return () => controller.abort();
  }, [revision]);
  return { values, error, setValues, refresh: () => setRevision(v => v + 1) };
}

export function snsDefaultTiming(norms: SnsNorms): SiteTiming {
  return { open: 0, close: 1440, lead: norms.SNS_ARRIVAL_LEAD, documents: norms.SNS_CLIENT_DOCUMENTS, unload: norms.SNS_CLIENT_UNLOAD, returns: norms.SNS_CLIENT_DEPART_DOCS };
}

export function snsLoadingMinutes(orders: (NearbyOrder & { BOXES_COUNT?: number | null })[], norms: SnsNorms | null): number | null {
  if (!norms || !orders.length) return null;
  if (orders.every(order => order.ST_NUMBER.startsWith("SNSD-DRI-"))) return norms.SNS_LOAD_PALLETS;
  if (!orders.every(order => order.ST_NUMBER.startsWith("SNSD-TOB-")) || orders.some(order => order.BOXES_COUNT == null || !Number.isFinite(order.BOXES_COUNT) || order.BOXES_COUNT < 0)) return null;
  const boxes = orders.reduce((sum, order) => sum + order.BOXES_COUNT!, 0);
  const addresses = new Set(orders.map(siteKey)).size;
  return Math.ceil(boxes / 12 * norms.SNS_LOAD_12_BOXES + orders.length * norms.SNS_LOAD_ORDER + Math.max(0, addresses - 1) * norms.SNS_LOAD_EXTRA_ADDRESS);
}

export function SnsNormsControl({ norms }: { norms: ReturnType<typeof useSnsOperationNorms> }) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const start = () => { if (norms.values) setDraft(Object.fromEntries(fields.map(([code]) => [code, String(norms.values![code])]))); };
  const save = async () => {
    if (!draft || !norms.values || busy) return;
    const parsed = Object.fromEntries(fields.map(([code]) => [code, Number(draft[code])]));
    if (fields.some(([code]) => !draft[code]?.trim() || !Number.isFinite(parsed[code]) || parsed[code] < 0 || parsed[code] > 1440 || Math.abs(parsed[code] * 100 - Math.round(parsed[code] * 100)) > 1e-7)) { setMessage("Введите значения от 0 до 1440 с точностью до сотых."); return; }
    setBusy(true); setMessage("");
    try { const result = await apiFetch<SnsNorms>("/api/admin/transport/sns-operation-norms", { method: "PUT", body: JSON.stringify({ expected: norms.values, values: parsed }) }); norms.setValues(result); setDraft(null); setMessage("Нормативы сохранены."); }
    catch { setMessage("Не удалось сохранить. Данные могли измениться или доступ отсутствует; обновите нормативы."); }
    finally { setBusy(false); }
  };
  return <details className="sns-norms-control"><summary>Нормативы</summary><div><strong>Нормативы СНС</strong>{norms.error && <p role="alert">{norms.error}</p>}{!norms.values && <button type="button" onClick={norms.refresh}>Обновить</button>}{norms.values && <><div className="sns-norms-fields">{fields.map(([code, label]) => <label key={code}><span>{label}</span>{draft ? <input type="number" min="0" max="1440" step="0.01" value={draft[code]} onChange={e => setDraft({ ...draft, [code]: e.target.value })} /> : <b>{norms.values![code]}</b>}</label>)}</div><p>Табак навалом: короба / 12 × норматив + заказы × норматив + дополнительные адреса × норматив.</p>{draft ? <><button type="button" disabled={busy} onClick={() => void save()}>Сохранить</button> <button type="button" disabled={busy} onClick={() => setDraft(null)}>Отмена</button></> : <button type="button" onClick={start}>Изменить</button>} <button type="button" onClick={() => { setDraft(null); norms.refresh(); }}>Обновить</button></>}{message && <p role="status">{message}</p>}</div></details>;
}
