import { useEffect, useState } from "react";
import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

type Depot = { warehouse_id: number; version: number; depot_address: string | null; latitude: number | null; longitude: number | null; configured: boolean; physical_site_verified: boolean; can_edit: boolean };
type Intent = { operation_id: string; warehouse_id: number; expected_version: number; depot_address: string; reason: string };
const key = () => "retailcase.planner.depot.pending:" + JSON.stringify([API_BASE, currentSessionCredentials().username]);
function pending(): Intent | null { try { return JSON.parse(localStorage.getItem(key()) || "null") as Intent | null; } catch { return null; } }

export function PlannerDepot({ warehouses, warehouse, onWarehouse, onReady, disabled = false }: {
  warehouses: number[]; warehouse: number | null; onWarehouse: (id: number | null) => void; onReady: (ready: boolean) => void; disabled?: boolean;
}) {
  const [depot, setDepot] = useState<Depot | null>(null);
  const [address, setAddress] = useState("");
  const [manualWarehouse, setManualWarehouse] = useState("");
  const [reason, setReason] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [intent, setIntent] = useState<Intent | null>(() => pending());
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    setDepot(null); setAccepted(false); onReady(false);
    if (!warehouse) return;
    const abort = new AbortController();
    apiFetch<Depot>(`/api/transport/warehouse-depots/${warehouse}/dispatch-view`, { signal: abort.signal })
      .then(data => { setDepot(data); setError(""); }).catch(e => { if (!abort.signal.aborted) setError(String(e)); });
    return () => abort.abort();
  }, [warehouse, revision, onReady]);
  useEffect(() => { onReady(Boolean(depot?.configured && accepted && !intent)); }, [depot, accepted, intent, onReady]);
  async function save(value: Intent) {
    setBusy(true); setError(""); setAccepted(false); onReady(false);
    try {
      const raw = JSON.stringify(value); localStorage.setItem(key(), raw);
      if (localStorage.getItem(key()) !== raw) throw new Error("Не удалось сохранить операцию для повтора");
      setIntent(value);
      await apiFetch("/api/transport/warehouse-depots", { method: "POST", body: raw });
      localStorage.removeItem(key()); setIntent(null); setRevision(v => v + 1);
    } catch (e) {
      if (!intent && e instanceof ApiRequestError && e.status >= 400 && e.status < 500) { localStorage.removeItem(key()); setIntent(null); }
      setError(`Настройка не подтверждена: ${String(e)}`);
    } finally { setBusy(false); }
  }
  async function resolve(value: Intent) {
    setBusy(true); setError("");
    try {
      const result = await apiFetch<{ state: string }>("/api/transport/warehouse-depots/resolve", { method: "POST", body: JSON.stringify(value) });
      if (result.state !== "RECORDED" && result.state !== "NOT_RECORDED") throw new Error("Неизвестное состояние операции");
      localStorage.removeItem(key()); setIntent(null); setRevision(v => v + 1);
      setError(result.state === "RECORDED" ? "Настройка сохранена. Проверьте показанную точку." : "Настройка не была записана; при необходимости введите её снова.");
    } catch (e) { setError(`Не удалось сверить настройку: ${String(e)}`); }
    finally { setBusy(false); }
  }
  return <section className="planner-hint" aria-label="Точка отправления">
    <label htmlFor="planner-warehouse">Склад выбранных заявок</label>
    <select id="planner-warehouse" value={warehouse ?? ""} disabled={disabled} onChange={e => onWarehouse(e.target.value ? Number(e.target.value) : null)} title="Выберите склад заявок для расчёта">
      <option value="">Выберите склад</option>{warehouse && !warehouses.includes(warehouse) && <option value={warehouse}>{warehouse}</option>}{warehouses.map(id => <option key={id} value={id}>{id}</option>)}
    </select>
    {!warehouses.length && <div><label>Номер склада <input inputMode="numeric" value={manualWarehouse} disabled={disabled} onChange={e => setManualWarehouse(e.target.value)} title="Введите номер склада для проверки точки отправления" /></label> <button type="button" disabled={disabled || !/^[1-9]\d{0,9}$/.test(manualWarehouse)} onClick={() => onWarehouse(Number(manualWarehouse))} title="Проверить доступ и показать точку склада">Показать точку</button></div>}
    {depot && <div>Точка отправления: {depot.depot_address || "не настроена"}{depot.configured && ` (${depot.latitude}, ${depot.longitude})`}. Настройка сама по себе не подтверждает физический склад или въезд. Если точку изменили после расчёта, сервер потребует пересчитать план.</div>}
    {depot?.configured && <label><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} title="Подтвердить использование показанной точки в этом расчёте" /> Я проверил точку и использую её для выбранных заявок</label>}
    {depot && !depot.can_edit && <div>Изменение точки доступно сотруднику с правом настройки склада.</div>}
    {depot?.can_edit && <details><summary>Изменить общую точку отправления склада</summary>
      <p>Изменение действует для всех пользователей склада и требует права настройки. Укажите существующий код адреса с координатами; физическое соответствие проверяет диспетчер.</p>
      <label>Код адреса <input value={address} onChange={e => setAddress(e.target.value)} maxLength={200} title="Код существующего адреса из справочника" /></label>
      <label>Основание <input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} title="Укажите основание изменения, не менее восьми символов" /></label>
      <button type="button" disabled={busy || !!intent || !address.trim() || reason.trim().length < 8} title="Сохранить общую настройку с проверкой версии и прав" onClick={() => {
        if (window.confirm(`Изменить общую точку склада ${warehouse} на ${address.trim()}?`)) void save({ operation_id: crypto.randomUUID(), warehouse_id: depot.warehouse_id, expected_version: depot.version, depot_address: address.trim(), reason: reason.trim() });
      }}>Сохранить точку</button>
    </details>}
    {intent && <div role="status">Исход настройки склада {intent.warehouse_id} не подтверждён. Повтор отправит те же данные и ключ. <button type="button" disabled={busy} onClick={() => void save(intent)}>Повторить настройку</button> <button type="button" disabled={busy} onClick={() => void resolve(intent)}>Сверить результат</button></div>}
    {error && <div role="alert">{error}</div>}
  </section>;
}
